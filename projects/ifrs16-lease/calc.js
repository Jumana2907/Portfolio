// IFRS 16 lease maths: liability, right-of-use asset, monthly schedule and annual summary.
// Payments are treated as falling in the month they are due.

function addMonths(ts, n) {
  var d = new Date(ts), y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
  var yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
  var last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  return Date.UTC(yy, mm, Math.min(day, last));
}

function monthlyRate(ibrPercent, convention) {
  var i = ibrPercent / 100;
  return convention === 'nominal' ? i / 12 : Math.pow(1 + i, 1 / 12) - 1;
}

// p: {start(ts), term, payment, every, timing('arrears'|'advance'), escalation(%), ibr(%), convention,
//     idc, prepaid, incentives, restoration, fyEnd(1-12)}
function leaseSchedule(p) {
  var N = Math.round(p.term), f = Math.max(1, Math.round(p.every));
  var arrears = p.timing !== 'advance';
  var lo = arrears ? f : 0, hi = arrears ? N : N - f, shift = arrears ? f : 0;
  var rm = monthlyRate(p.ibr, p.convention), esc = (p.escalation || 0) / 100;
  var rows = [], L0 = 0;
  for (var t = 0; t <= N; t++) {
    var pay = (t % f === 0 && t >= lo && t <= hi) ? p.payment * Math.pow(1 + esc, Math.floor((t - shift) / 12)) : 0;
    rows.push({ t: t, pay: pay });
    L0 += pay * Math.pow(1 + rm, -t);
  }
  var rou = L0 + (p.idc || 0) + (p.prepaid || 0) - (p.incentives || 0) + (p.restoration || 0);
  var dep = N > 0 ? rou / N : 0, cum = 0, total = 0, interest = 0, prev = L0;
  rows.forEach(function (r) {
    r.date = addMonths(p.start, r.t) - (r.t > 0 ? 86400000 : 0);
    var d = new Date(r.date);
    r.fy = d.getUTCFullYear() + (d.getUTCMonth() + 1 > p.fyEnd ? 1 : 0);
    r.opening = r.t === 0 ? L0 : prev;
    r.interest = r.t === 0 ? 0 : r.opening * rm;
    r.closing = r.opening + r.interest - r.pay;
    r.dep = r.t >= 1 ? dep : 0;
    cum += r.dep;
    r.rou = rou - cum;
    prev = r.closing; total += r.pay; interest += r.interest;
  });
  var years = {}, order = [];
  rows.forEach(function (r) {
    if (!years[r.fy]) { years[r.fy] = { fy: r.fy, interest: 0, dep: 0, cash: 0, last: r }; order.push(r.fy); }
    var y = years[r.fy]; y.interest += r.interest; y.dep += r.dep; y.cash += r.pay; y.last = r;
  });
  var byT = function (t) { return rows[t] ? rows[t].closing : 0; };
  var annual = order.map(function (k) {
    var y = years[k], maxt = y.last.t;
    var closing = y.last.closing;
    var later = maxt + 12 > N ? 0 : byT(maxt + 12);
    return { fy: k, maxt: maxt, interest: y.interest, dep: y.dep, charge: y.interest + y.dep, cash: y.cash,
      closing: closing, current: closing - later, noncurrent: later, rou: y.last.rou };
  });
  return { rm: rm, rows: rows, L0: L0, rou: rou, dep: dep, total: total, interest: interest, annual: annual,
    endBalance: rows[N] ? rows[N].closing : 0, lo: lo, hi: hi, shift: shift, every: f, N: N };
}
if (typeof module !== 'undefined') module.exports = { addMonths: addMonths, monthlyRate: monthlyRate, leaseSchedule: leaseSchedule };
