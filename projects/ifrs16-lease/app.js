var res = null, params = null;
var MONTHS_LONG = ['January','February','March','April','May','June','July','August','September','October','November','December'];
MONTHS_LONG.forEach(function (m, i) { $('fyend').add(new Option(m, i + 1)); });
$('fyend').value = 12;

function cur() { var c = ($('currency').value || '').trim(); return c ? c + ' ' : ''; }
function n(id) { return Number($(id).value) || 0; }
function dateText2(ts) { return dateText(ts); }

function readParams() {
  var m = String($('start').value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { error: 'Enter the commencement date.' };
  var p = { start: Date.UTC(+m[1], +m[2] - 1, +m[3]), term: Math.round(n('term')), payment: n('payment'), every: Number($('every').value),
    timing: $('timing').value, escalation: n('escalation'), ibr: n('ibr'), convention: $('convention').value,
    idc: n('idc'), prepaid: n('prepaid'), incentives: n('incentives'), restoration: n('restoration'), fyEnd: Number($('fyend').value) };
  if (p.term < 1 || p.term > 600) return { error: 'The lease term must be between 1 and 600 months.' };
  if (p.term % p.every !== 0) return { error: 'The term is not a whole number of payment periods. Change the term or how often payments are made.' };
  if ($('basis').value === 'total') {
    var tot = n('total'), cnt = p.term / p.every, sumF = 0;
    if (tot <= 0) return { error: 'Enter the total lease amount.' };
    for (var k = 0; k < cnt; k++) sumF += Math.pow(1 + p.escalation / 100, Math.floor(k * p.every / 12));
    p.payment = tot / sumF; p.fromTotal = tot;
  }
  if (p.payment <= 0) return { error: 'Enter the payment amount.' };
  if (p.ibr < 0) return { error: 'The discount rate cannot be negative.' };
  return { p: p };
}

function stat(v, l) { var d = element('div', undefined, 'stat'); d.append(element('b', v), element('span', l)); return d; }

function syncUi() {
  document.querySelectorAll('.seg').forEach(function (g) {
    var v = $(g.dataset['for']).value;
    g.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); });
  });
  var c = ($('currency').value || '').trim();
  document.querySelectorAll('.cur').forEach(function (e) { e.textContent = c || '—'; });
  var m = Number($('term').value) || 0;
  $('term-years').textContent = m >= 12 ? fmt(m / 12, m % 12 ? 1 : 0) + ' years' : 'months';
}

function update() {
  syncUi();
  $('payment-field').hidden = $('basis').value === 'total';
  $('total-field').hidden = $('basis').value !== 'total';
  var r = readParams();
  $('error').textContent = r.error || '';
  if (r.error) { $('results').hidden = true; return; }
  params = r.p; res = leaseSchedule(params);
  $('results').hidden = false;
  var c = cur(), s = res, p = params;
  var st = $('stats'); st.textContent = '';
  st.append(stat(c + fmt(s.L0), 'Lease liability at start'), stat(c + fmt(s.rou), 'Right-of-use asset at start'), stat(c + fmt(s.dep), 'Depreciation each month'), stat(c + fmt(s.interest), 'Total interest over the lease'));
  var w = $('work'); w.textContent = '';
  if (p.fromTotal) w.append(element('div', 'Total lease amount ' + c + fmt(p.fromTotal) + ' ÷ ' + (p.term / p.every) + ' payments' + (p.escalation ? ' (allowing for the yearly increase)' : '') + ' gives a first payment of ' + c + fmt(p.payment) + '.'));
  w.append(element('div', 'Monthly discount rate = ' + (p.convention === 'nominal' ? fmt(p.ibr, 2) + '% ÷ 12' : '(1 + ' + fmt(p.ibr, 2) + '%)^(1/12) − 1') + ' = ' + fmt(s.rm * 100, 4) + '%.'));
  w.append(element('div', 'Lease liability = present value of the ' + s.rows.filter(function (r) { return r.pay > 0; }).length + ' payments, each divided by (1 + monthly rate) for every month until it is paid. Total paid: ' + c + fmt(s.total) + '. Liability: ' + c + fmt(s.L0) + '.'));
  w.append(element('div', 'Right-of-use asset = ' + fmt(s.L0) + ' + initial direct costs ' + fmt(p.idc) + ' + payments before start ' + fmt(p.prepaid) + ' − incentives ' + fmt(p.incentives) + ' + restoration ' + fmt(p.restoration) + ' = ' + fmt(s.rou) + '. Depreciated straight line over ' + p.term + ' months.'));
  var d = $('day1'); d.textContent = '';
  d.append(element('div', 'Dr Right-of-use asset   ' + c + fmt(s.rou)));
  if (p.incentives) d.append(element('div', 'Dr Cash (incentive received)   ' + c + fmt(p.incentives)));
  d.append(element('div', '   Cr Lease liability   ' + c + fmt(s.L0)));
  if (p.idc + p.prepaid) d.append(element('div', '   Cr Cash / prepaid rent / initial costs   ' + c + fmt(p.idc + p.prepaid)));
  if (p.restoration) d.append(element('div', '   Cr Provision for restoration   ' + c + fmt(p.restoration)));
  if (p.timing === 'advance') d.append(element('div', 'The first payment of ' + fmt(s.rows[0].pay) + ' is made on day one and reduces the liability straight away.'));
  annualTable(); chart(); schedTable();
  var nt = $('notes'); nt.textContent = '';
  nt.append(element('div', 'Each year the profit or loss shows interest on the liability plus depreciation of the asset. Cash rent is not an expense under IFRS 16. In the early years the charge is higher than the cash paid, and later it is lower.'));
  if (p.term <= 12) nt.append(element('div', 'The term is 12 months or less. You may be able to use the short-term lease exemption and expense the rent straight line instead.'));
  if (p.restoration) nt.append(element('div', 'The restoration provision is not unwound in this tool. Add the unwinding of discount separately if it is material.'));
  nt.append(element('div', 'Payments are treated as falling in the month they are due. Variable payments and index-linked rents are not included.'));
}

function annualTable() {
  var t = $('annual-table'); t.textContent = '';
  var N = function (x) { return { text: x, className: 'n' }; };
  t.append(row(['Year to end of ' + MONTHS_LONG[params.fyEnd - 1], N('Interest'), N('Depreciation'), N('P&L charge'), N('Cash paid'), N('Closing liability'), N('Current part'), N('Non-current'), N('Asset NBV')], 'th'));
  res.annual.forEach(function (a) {
    t.append(row([String(a.fy), N(fmt(a.interest)), N(fmt(a.dep)), N(fmt(a.charge)), N(fmt(a.cash)), N(fmt(a.closing)), N(fmt(a.current)), N(fmt(a.noncurrent)), N(fmt(a.rou))]));
  });
  var tot = function (k) { return res.annual.reduce(function (x, a) { return x + a[k]; }, 0); };
  t.append(row(['Total', N(fmt(tot('interest'))), N(fmt(tot('dep'))), N(fmt(tot('charge'))), N(fmt(tot('cash'))), '', '', '', ''], undefined, 'group'));
}

function chart() {
  var svg = $('chart'); svg.textContent = '';
  var A = res.annual, L = 60, R = 16, T = 22, B = 36, W = 720 - L - R, H = 300 - T - B;
  var max = Math.max.apply(null, A.map(function (a) { return Math.max(a.charge, a.cash); }).concat([1]));
  var ns = niceScale(max), Y = function (v) { return T + H - v / ns.max * H; };
  for (var v = 0; v <= ns.max + ns.step / 2; v += ns.step) {
    svg.append(svgEl('line', { x1: L, x2: L + W, y1: Y(v), y2: Y(v), stroke: '#C7CBBC', 'stroke-width': 0.7, 'stroke-dasharray': v === 0 ? '' : '3 3' }));
    svg.append(svgEl('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, short(v)));
  }
  var slot = W / A.length, bw = Math.min(34, slot * 0.32);
  A.forEach(function (a, i) {
    var cx = L + slot * i + slot / 2;
    svg.append(svgEl('rect', { x: cx - bw - 1, y: Y(a.charge), width: bw, height: Math.max(0, T + H - Y(a.charge)), fill: '#8A2432' }));
    svg.append(svgEl('rect', { x: cx + 1, y: Y(a.cash), width: bw, height: Math.max(0, T + H - Y(a.cash)), fill: '#B9C0CE' }));
    svg.append(svgEl('text', { x: cx, y: T + H + 18, 'text-anchor': 'middle' }, String(a.fy)));
  });
  var lg = $('legend'); lg.textContent = '';
  [['IFRS 16 charge (interest + depreciation)', '#8A2432'], ['Cash rent paid', '#B9C0CE']].forEach(function (l) {
    var s = element('span'), i = element('i'); i.style.background = l[1]; i.style.height = '10px';
    s.append(i, document.createTextNode(l[0])); lg.append(s);
  });
}

function schedTable() {
  var t = $('sched-table'); t.textContent = '';
  var N = function (x) { return { text: x, className: 'n' }; };
  t.append(row(['Month', 'Period end', 'Year', N('Opening'), N('Interest'), N('Payment'), N('Closing'), N('Asset NBV')], 'th'));
  var rows = res.rows; if ($('sched-filter').value === 'first') rows = rows.slice(0, 25);
  rows.forEach(function (r) { t.append(row([String(r.t), dateText(r.date), String(r.fy), N(fmt(r.opening)), N(fmt(r.interest)), N(fmt(r.pay)), N(fmt(r.closing)), N(fmt(r.rou))])); });
}

function buildWorkbook() {
  var p = params, s = res, N = s.N, wb = new ExcelJS.Workbook(); wb.creator = 'A. Bhattacharjee';
  var NUM = '#,##0;[Red]-#,##0', DATE = 'dd-mmm-yyyy', blue = { color: { argb: 'FF1F4E9E' } };
  var sum = wb.addWorksheet('Summary', { views: [{ showGridLines: false }] });
  var sc = wb.addWorksheet('Schedule'), an = wb.addWorksheet('Annual');
  sum.getCell('A1').value = 'IFRS 16 lease: summary'; sum.getCell('A1').font = { bold: true, size: 13 };
  sum.getCell('A2').value = 'Blue cells are inputs. Everything else is a formula.' + (p.fromTotal ? ' Payment each time was worked out from a total lease amount of ' + fmt(p.fromTotal) + ' and is entered here as a fixed figure.' : '');
  var inputs = [
    [4, 'Commencement date', new Date(p.start), DATE], [5, 'Lease term (months)', p.term], [6, 'Payment each time', p.payment, NUM],
    [7, 'Paid every (months)', p.every], [8, 'Timing (Arrears or Advance)', p.timing === 'advance' ? 'Advance' : 'Arrears'],
    [9, 'Yearly increase in rent (%)', p.escalation], [10, 'Incremental borrowing rate (% a year)', p.ibr],
    [11, 'Rate is (Effective annual or Nominal)', p.convention === 'nominal' ? 'Nominal' : 'Effective annual'],
    [12, 'Initial direct costs', p.idc, NUM], [13, 'Payments before commencement', p.prepaid, NUM], [14, 'Lease incentives received', p.incentives, NUM],
    [15, 'Estimated restoration cost', p.restoration, NUM], [16, 'Financial year-end month (1-12)', p.fyEnd]];
  inputs.forEach(function (x) { var c = sum.getCell('B' + x[0]); sum.getCell('A' + x[0]).value = x[1]; c.value = x[2]; c.font = blue; if (x[3]) c.numFmt = x[3]; });
  var last = 2 + N, R = function (col) { return 'Schedule!$' + col + '$2:$' + col + '$' + last; };
  var F = function (cell, formula, result, fmtc, label) { sum.getCell('A' + cell.slice(1)).value = label; var c = sum.getCell(cell); c.value = { formula: formula, result: result }; if (fmtc) c.numFmt = fmtc; };
  F('B18', 'IF(B11="Nominal",B10/100/12,(1+B10/100)^(1/12)-1)', s.rm, '0.0000%', 'Monthly discount rate');
  F('B19', 'IF(B8="Advance",0,B7)', s.lo, null, 'First payment month');
  F('B20', 'IF(B8="Advance",B5-B7,B5)', s.hi, null, 'Last payment month');
  F('B21', 'IF(B8="Advance",0,B7)', s.shift, null, 'Months from period start to payment');
  F('B22', 'SUMPRODUCT(' + R('D') + ',(1+B18)^(-' + R('A') + '))', s.L0, NUM, 'Lease liability at start (present value of payments)');
  F('B23', 'B22+B12+B13-B14+B15', s.rou, NUM, 'Right-of-use asset at start');
  F('B24', 'B23/B5', s.dep, NUM, 'Depreciation each month');
  F('B25', 'SUM(' + R('D') + ')', s.total, NUM, 'Total payments (undiscounted)');
  F('B26', 'SUM(' + R('F') + ')', s.interest, NUM, 'Total interest over the lease');
  F('B27', 'ROUND(INDEX(' + R('G') + ',B5+1),2)', 0, NUM, 'Check: liability at end of lease (should be 0)');
  sum.getCell('A29').value = 'Day-one journal'; sum.getCell('A29').font = { bold: true };
  var j = 30, add = function (label, formula, result) { sum.getCell('A' + j).value = label; sum.getCell('B' + j).value = { formula: formula, result: result }; sum.getCell('B' + j).numFmt = NUM; j++; };
  add('Dr Right-of-use asset', 'B23', s.rou);
  add('Dr Cash (incentive received)', 'B14', p.incentives);
  add('    Cr Lease liability', 'B22', s.L0);
  add('    Cr Cash / prepaid / initial direct costs', 'B12+B13', p.idc + p.prepaid);
  add('    Cr Provision for restoration', 'B15', p.restoration);
  sum.getCell('A' + (j + 1)).value = 'Payments are treated as falling in the month due. The restoration provision is not unwound. Variable and index-linked payments are excluded.';
  sum.getColumn(1).width = 58; sum.getColumn(2).width = 22;

  sc.addRow(['Month', 'Period end', 'Year (FY)', 'Payment', 'Opening liability', 'Interest', 'Closing liability', 'Depreciation', 'Asset NBV']);
  styleHeader(sc, 1);
  // Column order: A t, B date, C FY, D payment, E opening, F interest, G closing, H depreciation, I NBV
  s.rows.forEach(function (r, i) {
    var x = 2 + i, set = function (col, formula, result, f) { var c = sc.getCell(col + x); c.value = { formula: formula, result: result }; if (f) c.numFmt = f; };
    sc.getCell('A' + x).value = r.t;
    set('B', 'EDATE(Summary!$B$4,A' + x + ')-IF(A' + x + '>0,1,0)', new Date(r.date), DATE);
    set('C', 'YEAR(B' + x + ')+IF(MONTH(B' + x + ')>Summary!$B$16,1,0)', r.fy);
    set('D', 'IF(AND(MOD(A' + x + ',Summary!$B$7)=0,A' + x + '>=Summary!$B$19,A' + x + '<=Summary!$B$20),Summary!$B$6*(1+Summary!$B$9/100)^INT((A' + x + '-Summary!$B$21)/12),0)', r.pay, NUM);
    set('E', i === 0 ? 'Summary!$B$22' : 'G' + (x - 1), r.opening, NUM);
    set('F', i === 0 ? '0' : 'E' + x + '*Summary!$B$18', r.interest, NUM);
    set('G', 'E' + x + '+F' + x + '-D' + x, r.closing, NUM);
    set('H', 'IF(A' + x + '>0,Summary!$B$24,0)', r.dep, NUM);
    set('I', 'Summary!$B$23-SUM(H$2:H' + x + ')', r.rou, NUM);
  });
  for (var k = 1; k <= 9; k++) sc.getColumn(k).width = k === 2 ? 14 : 16;
  sc.views = [{ state: 'frozen', ySplit: 1 }];

  an.addRow(['Financial year', 'Last month in year', 'Interest', 'Depreciation', 'P&L charge', 'Cash paid', 'Closing liability', 'Current part', 'Non-current part', 'Asset NBV']);
  styleHeader(an, 1);
  s.annual.forEach(function (a, i) {
    var x = 2 + i, set = function (col, formula, result) { var c = an.getCell(col + x); c.value = { formula: formula, result: result }; c.numFmt = NUM; };
    an.getCell('A' + x).value = a.fy;
    var cc = an.getCell('B' + x); cc.value = { formula: 'SUMPRODUCT(MAX((' + R('C') + '=A' + x + ')*' + R('A') + '))', result: a.maxt };
    set('C', 'SUMIFS(' + R('F') + ',' + R('C') + ',A' + x + ')', a.interest);
    set('D', 'SUMIFS(' + R('H') + ',' + R('C') + ',A' + x + ')', a.dep);
    set('E', 'C' + x + '+D' + x, a.charge);
    set('F', 'SUMIFS(' + R('D') + ',' + R('C') + ',A' + x + ')', a.cash);
    set('G', 'SUMIFS(' + R('G') + ',' + R('A') + ',B' + x + ')', a.closing);
    set('I', 'IF(B' + x + '+12>Summary!$B$5,0,SUMIFS(' + R('G') + ',' + R('A') + ',B' + x + '+12))', a.noncurrent);
    set('H', 'G' + x + '-I' + x, a.current);
    set('J', 'SUMIFS(' + R('I') + ',' + R('A') + ',B' + x + ')', a.rou);
  });
  var tr = 2 + s.annual.length;
  an.getCell('A' + tr).value = 'Total';
  ['C', 'D', 'E', 'F'].forEach(function (col, i) {
    var key = ['interest', 'dep', 'charge', 'cash'][i];
    var c = an.getCell(col + tr); c.value = { formula: 'SUM(' + col + '2:' + col + (tr - 1) + ')', result: s.annual.reduce(function (t, a) { return t + a[key]; }, 0) }; c.numFmt = NUM;
  });
  an.getRow(tr).font = { bold: true };
  for (var q = 1; q <= 10; q++) an.getColumn(q).width = 18;
  return wb;
}

document.querySelectorAll('.seg button').forEach(function (b) {
  b.onclick = function () { $(b.parentNode.dataset['for']).value = b.dataset.v; update(); };
});
$('demo').onclick = function () {
  var v = { basis: 'each', start: '2026-01-01', term: 60, payment: 100000, every: 12, timing: 'arrears', escalation: 0, ibr: 6, convention: 'effective', idc: 0, prepaid: 0, incentives: 0, restoration: 0, fyend: 12, currency: 'AED' };
  Object.keys(v).forEach(function (k) { $(k).value = v[k]; });
  update();
};
['start', 'term', 'basis', 'total', 'payment', 'every', 'timing', 'escalation', 'ibr', 'convention', 'idc', 'prepaid', 'incentives', 'restoration', 'fyend', 'currency'].forEach(function (id) { $(id).oninput = $(id).onchange = update; });
$('sched-filter').onchange = function () { if (res) schedTable(); };
$('download').onclick = function () {
  try { saveWorkbook(buildWorkbook(), 'IFRS 16 Lease Working Paper.xlsx'); }
  catch (e) { $('error').textContent = 'Could not create the Excel file. ' + e.message; }
};
update();
