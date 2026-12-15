// Working capital and cash conversion cycle maths, plus the reader that finds the lines in an uploaded statement.
// No page code in here, so it can be tested on its own.

var ITEMS = [
  ['revenue', 'Revenue'],
  ['cogs', 'Cost of sales'],
  ['ar', 'Trade receivables'],
  ['inv', 'Inventories'],
  ['ap', 'Trade payables']
];

function numberOrNull(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

// data: { years: [..], revenue: [..], cogs: [..], ar: [..], inv: [..], ap: [..] }  (numbers or null)
// settings: { days: 365, basis: 'closing' | 'average', apBase: 'cogs' | 'purchases' }
function compute(data, settings) {
  var days = settings.days || 365, average = settings.basis === 'average', purchasesBase = settings.apBase === 'purchases';
  var rows = data.years.map(function (year, i) {
    var g = function (k, j) { return j >= 0 ? numberOrNull(data[k][j]) : null; };
    var rev = g('revenue', i), cogs = g('cogs', i), ar = g('ar', i), inv = g('inv', i), ap = g('ap', i);
    var bal = function (k) {
      var cur = g(k, i), prev = g(k, i - 1);
      if (!average) return cur;
      return cur === null || prev === null ? null : (cur + prev) / 2;
    };
    var purchases = i > 0 && cogs !== null && inv !== null && g('inv', i - 1) !== null ? cogs + inv - g('inv', i - 1) : null;
    var apBase = purchasesBase ? purchases : cogs;
    var per = function (balance, flow) { return balance === null || flow === null || flow <= 0 ? null : balance / flow * days; };
    var r = {
      year: year, revenue: rev, cogs: cogs, ar: ar, inv: inv, ap: ap, purchases: purchases, apBase: apBase,
      dso: per(bal('ar'), rev), dio: per(bal('inv'), cogs), dpo: per(bal('ap'), apBase),
      nwc: ar !== null && inv !== null && ap !== null ? ar + inv - ap : null
    };
    r.ccc = r.dso !== null && r.dio !== null && r.dpo !== null ? r.dso + r.dio - r.dpo : null;
    r.nwcPct = r.nwc !== null && rev ? r.nwc / rev : null;
    return r;
  });
  return rows;
}

var METRICS = [
  { key: 'dso', name: 'Receivable days (DSO)', adverseUp: true },
  { key: 'dio', name: 'Inventory days (DIO)', adverseUp: true },
  { key: 'dpo', name: 'Payable days (DPO)', adverseUp: false },
  { key: 'ccc', name: 'Cash conversion cycle', adverseUp: true }
];

function growth(a, b) { return a === null || b === null || !b ? null : a / b - 1; }

// One note for every large move in a year, with the likely reason worked out from the balances.
function commentary(rows, limitDays) {
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i], p = rows[i - 1];
    METRICS.forEach(function (m) {
      if (r[m.key] === null || p[m.key] === null) return;
      var change = r[m.key] - p[m.key];
      if (Math.abs(change) < limitDays) return;
      var adverse = (change > 0) === m.adverseUp;
      var gr = {
        dso: [growth(r.ar, p.ar), growth(r.revenue, p.revenue), 'receivables', 'revenue'],
        dio: [growth(r.inv, p.inv), growth(r.cogs, p.cogs), 'inventory', 'cost of sales'],
        dpo: [growth(r.ap, p.ap), growth(r.apBase, p.apBase), 'payables', 'purchases or cost of sales']
      }[m.key];
      var text = m.name + ' ' + (change > 0 ? 'rose ' : 'fell ') + Math.abs(change).toFixed(1) + ' days to ' + r[m.key].toFixed(1) + '.';
      if (gr) {
        if (gr[0] !== null && gr[1] !== null) text += ' ' + gr[2].charAt(0).toUpperCase() + gr[2].slice(1) + ' moved ' + (gr[0] * 100).toFixed(1) + '% while ' + gr[3] + ' moved ' + (gr[1] * 100).toFixed(1) + '%.';
        text += ' ' + reason(m.key, change > 0);
      } else text += ' It combines the other three measures, so look at which of them moved.';
      out.push({ year: r.year, key: m.key, change: change, adverse: adverse, text: text });
    });
  }
  return out;
}

function reason(key, up) {
  return {
    dso: up ? 'Customers may be paying later, credit terms may have loosened, or some balances may be overdue and need checking for impairment.'
            : 'Customers are paying faster or collections have improved.',
    dio: up ? 'Stock is building up faster than it sells: check for slow-moving or obsolete items and over-ordering.'
            : 'Stock is turning faster, or stock levels have been cut.',
    dpo: up ? 'Suppliers are being paid later. Check this is within agreed terms and not a sign of cash pressure.'
            : 'Suppliers are being paid sooner, or credit terms have shortened, so less supplier funding is available.'
  }[key];
}

// Cash released by cutting days. cut = { dso, dio, dpo } in days (dpo = days of extra supplier credit).
function whatIf(row, cut, days) {
  days = days || 365;
  var fromAr = row.revenue === null ? 0 : row.revenue / days * (cut.dso || 0);
  var fromInv = row.cogs === null ? 0 : row.cogs / days * (cut.dio || 0);
  var fromAp = row.apBase === null ? 0 : row.apBase / days * (cut.dpo || 0);
  return {
    fromAr: fromAr, fromInv: fromInv, fromAp: fromAp, total: fromAr + fromInv + fromAp,
    newCcc: row.ccc === null ? null : row.ccc - (cut.dso || 0) - (cut.dio || 0) - (cut.dpo || 0)
  };
}

/* ---------- Reading an uploaded statement ---------- */
var PATTERNS = {
  revenue: { find: [/^(total |net )*(revenues?|sales|turnover)( from .*)?$/, /^revenues?\b/, /^(net )?sales\b/, /revenue|turnover/], skip: /cost|deferred|other|expense|tax|growth|%/ },
  cogs: { find: [/^cost of (sales|goods sold|revenues?|goods)/, /^cogs\b/, /cost of (sales|goods|revenue)|direct costs/], skip: /increase|decrease|change|movement/ },
  ar: { find: [/^trade (and other )?receivables?/, /^(accounts|trade) receivables?/, /^trade debtors|^debtors/, /receivables?|debtors/], skip: /allowance|provision|impairment|non-?current|long-?term|related part|loans?\b|prepay|increase|decrease|change|movement|other receivables? only/ },
  inv: { find: [/^inventor(y|ies)/, /^stocks?\b/, /inventor/], skip: /write-?down|provision|impairment|increase|decrease|change|movement|raw|work in|finished/ },
  ap: { find: [/^trade (and other )?payables?/, /^(accounts|trade) payables?/, /^trade creditors|^creditors/, /payables?|creditors/], skip: /non-?current|long-?term|related part|loans?\b|dividend|tax|deferred|increase|decrease|change|movement/ }
};

function cleanLabel(v) {
  return String(v === null || v === undefined ? '' : v).toLowerCase().replace(/^[\s\d.()a-z]{1,3}[.)]\s+/, '').replace(/\s+/g, ' ').trim();
}

function yearOf(cell) {
  if (cell instanceof Date) return cell.getUTCFullYear();
  if (typeof cell === 'number') return Number.isInteger(cell) && cell >= 1990 && cell <= 2100 ? cell : null;
  if (typeof cell === 'string') {
    var m = cell.trim().match(/^(?:fy\s*|ye\s*|year\s*(?:ended\s*)?)?(?:[0-9]{1,2}[\s\-\/.])?(?:[A-Za-z]{3,9}[\s\-\/.,]*)?((?:19|20)\d{2})(?:\s*[a-z]{0,3})?$/i);
    if (m) return Number(m[1]);
  }
  return null;
}

// Returns { years, found: { key: { label, row, values: {year: number} } }, count }
function readStatement(rows, amountOf) {
  var header = null, candidates = {}, labelRows = [];
  rows.forEach(function (cells, i) {
    var map = {}, count = 0;
    cells.forEach(function (cell, c) {
      var y = yearOf(cell);
      if (y !== null) { map[c] = y; count++; }
    });
    if (count >= 2 && new Set(Object.keys(map).map(function (k) { return map[k]; })).size >= 2) { header = map; return; }
    if (!header) return;
    var labelCol = -1, label = '';
    for (var c = 0; c < Math.min(cells.length, 4); c++) {
      if (typeof cells[c] === 'string' && cells[c].trim() && amountOf(cells[c]) === null) { labelCol = c; label = cleanLabel(cells[c]); break; }
    }
    if (labelCol < 0) return;
    var values = {}, any = false;
    Object.keys(header).forEach(function (k) {
      if (Number(k) <= labelCol) return;
      var raw = cells[Number(k)];
      if (raw === '' || raw === null || raw === undefined) return;
      var v = amountOf(raw);
      if (v !== null) { values[header[k]] = v; any = true; }
    });
    if (any) labelRows.push({ label: label, row: i + 1, values: values });
  });
  var found = {};
  Object.keys(PATTERNS).forEach(function (key) {
    var spec = PATTERNS[key];
    for (var p = 0; p < spec.find.length && !found[key]; p++) {
      for (var j = 0; j < labelRows.length; j++) {
        var lr = labelRows[j];
        if (spec.find[p].test(lr.label) && !spec.skip.test(lr.label)) { found[key] = lr; break; }
      }
    }
  });
  var yearSet = {};
  Object.keys(found).forEach(function (k) { Object.keys(found[k].values).forEach(function (y) { yearSet[y] = true; }); });
  var years = Object.keys(yearSet).map(Number).sort(function (a, b) { return a - b; });
  return { years: years, found: found, count: Object.keys(found).length };
}

if (typeof module !== 'undefined') module.exports = { compute: compute, commentary: commentary, whatIf: whatIf, readStatement: readStatement, yearOf: yearOf, ITEMS: ITEMS, METRICS: METRICS };
