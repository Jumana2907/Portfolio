// Budget against actual maths and file reading rules. No page code in here, so it can be tested on its own.

// [key, label, required, patterns tried in order against the column headings]
var FIELDS = [
  ['item', 'Line item', true, [/^(line[ _-]*)?item/, /^(account[ _-]*)?(name|description)/, /description|particulars|narration|^account|^line\b|^head/]],
  ['budget', 'Budget', true, [/^budget/, /budget|plan\b|target|forecast/]],
  ['actual', 'Actual', true, [/^actuals?\b/, /actual|^act\b|ytd|result/]],
  ['type', 'Income or expense (optional)', false, [/^(income|revenue)?[ \/_-]*(or|\/)?[ _-]*(expense|cost)s?$/, /^type$|^nature|^class|income[ \/_-]*expense/]],
  ['group', 'Group or department (optional)', false, [/^(group|department|dept|cost[ _-]*cent(re|er)|category|segment|division|section)/]]
];
var NOT_A_VALUE_HEADER = /var|%|diff|change|prior|last year|\bpy\b/;

function findHeaderRow(rows) {
  var best = 0, bestScore = -1;
  for (var i = 0; i < Math.min(rows.length, 30); i++) {
    var score = 0;
    (rows[i] || []).forEach(function (c) {
      var t = String(c).toLowerCase();
      if (/budget|actual/.test(t)) score += 3;
      else if (/item|description|account|particulars|type|department|group/.test(t)) score += 1;
    });
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return bestScore > 0 ? best : 0;
}

function guessColumns(headers) {
  var used = {}, out = {};
  FIELDS.forEach(function (f) {
    out[f[0]] = -1;
    for (var p = 0; p < f[3].length && out[f[0]] < 0; p++) {
      for (var i = 0; i < headers.length; i++) {
        var h = String(headers[i]).trim().toLowerCase();
        if (!h || used[i]) continue;
        if ((f[0] === 'budget' || f[0] === 'actual') && NOT_A_VALUE_HEADER.test(h)) continue;
        if (f[3][p].test(h)) { out[f[0]] = i; used[i] = true; break; }
      }
    }
  });
  return out;
}

var SUBTOTAL = /^(total|sub-?total|grand total|gross (profit|margin|loss)|net (profit|income|loss|result|surplus|deficit)|operating (profit|income|loss|result)|ebitda|ebit\b|profit (before|after|for)|(loss|surplus|deficit) (before|after|for)|surplus|deficit)|\btotal\b/i;
var INCOME_WORDS = /revenue|sales|income|turnover|fees|commission (earned|income)|gain|grant|rental|royalt|interest (earned|received)|^discount received/i;
var INCOME_NOT = /cost|expense|tax|^discount allowed|bad debt|loss|depreciation|salar|payroll|staff|marketing|selling|distribution|sales commission|commission paid|insurance|professional|legal|audit|consult\w* fees|licen[cs]e|subscription|bank charge/i;

function guessType(label) {
  var t = String(label);
  return INCOME_WORDS.test(t) && !INCOME_NOT.test(t) ? 'income' : 'expense';
}
function typeFromCell(value, label) {
  var t = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
  if (/^(income|revenue|sales?|gain|receipt|i|r|cr)$|income|revenue/.test(t) && t) return 'income';
  if (/^(expense|cost|exp|e|c|dr|charge)s?$|expense|cost/.test(t) && t) return 'expense';
  return null;
}

// Builds the line list from the sheet rows. amountOf reads a number from a cell (null if it is text).
function buildLines(rows, headerRow, columns, amountOf) {
  var lines = [], group = '';
  for (var i = headerRow + 1; i < rows.length; i++) {
    var r = rows[i] || [];
    var label = columns.item >= 0 ? String(r[columns.item] === undefined ? '' : r[columns.item]).replace(/\s+/g, ' ').trim() : '';
    if (!label) continue;
    var raw = function (c) { return c >= 0 && r[c] !== undefined && r[c] !== null && String(r[c]).trim() !== '' ? amountOf(r[c]) : null; };
    var b = raw(columns.budget), a = raw(columns.actual);
    if (b === null && a === null) { // a heading row names the section below it
      if (columns.group < 0 && !/^total/i.test(label)) group = label;
      continue;
    }
    var typeCell = columns.type >= 0 ? typeFromCell(r[columns.type], label) : null;
    lines.push({
      row: i + 1, item: label,
      group: columns.group >= 0 ? String(r[columns.group] === undefined ? '' : r[columns.group]).trim() : group,
      type: typeCell || guessType(label), typeGuessed: !typeCell,
      budget: b === null ? 0 : b, actual: a === null ? 0 : a,
      include: !SUBTOTAL.test(label), subtotal: SUBTOTAL.test(label)
    });
  }
  return lines;
}

// True when most non-zero expense figures are negative, meaning the file shows costs as negatives.
function costsLookNegative(lines) {
  var neg = 0, all = 0;
  lines.forEach(function (l) {
    if (l.type !== 'expense' || !l.include) return;
    [l.budget, l.actual].forEach(function (v) { if (v !== 0) { all++; if (v < 0) neg++; } });
  });
  return all > 0 && neg / all >= 0.7;
}

// s: { pctLimit, amountLimit, mode: 'both' | 'either', costsNegative }
// Favourable variances are positive: income above budget, or expenses below budget.
function analyse(lines, s) {
  var out = lines.map(function (l) {
    var size = function (v) { return l.type === 'expense' && s.costsNegative ? -v : v; };
    var budget = size(l.budget), actual = size(l.actual);
    var variance = l.type === 'income' ? actual - budget : budget - actual;
    var pct = budget === 0 ? null : variance / Math.abs(budget);
    var pctOk = budget === 0 ? true : Math.abs(pct) * 100 >= s.pctLimit - 1e-9;
    var amtOk = Math.abs(variance) >= s.amountLimit;
    var sig = l.include && variance !== 0 && (s.mode === 'either' ? pctOk || amtOk : pctOk && amtOk);
    return {
      line: l, row: l.row, item: l.item, group: l.group, type: l.type, include: l.include,
      budget: budget, actual: actual, variance: variance, pct: pct,
      status: variance > 0 ? 'Favourable' : variance < 0 ? 'Adverse' : 'On budget',
      significant: sig
    };
  });
  var totals = { income: { budget: 0, actual: 0 }, expense: { budget: 0, actual: 0 } };
  out.forEach(function (x) { if (x.include) { totals[x.type].budget += x.budget; totals[x.type].actual += x.actual; } });
  var net = { budget: totals.income.budget - totals.expense.budget, actual: totals.income.actual - totals.expense.actual };
  var t = function (b, a, income) {
    var v = income ? a - b : b - a;
    return { budget: b, actual: a, variance: v, pct: b === 0 ? null : v / Math.abs(b) };
  };
  var groups = {}, order = [];
  out.forEach(function (x) {
    if (!x.include) return;
    var g = x.group || '(No group)';
    if (!groups[g]) { groups[g] = { name: g, budget: 0, actual: 0, variance: 0, income: 0, expense: 0 }; order.push(g); }
    groups[g].budget += x.budget; groups[g].actual += x.actual; groups[g].variance += x.variance; groups[g][x.type]++;
  });
  var groupList = order.map(function (g) { var o = groups[g]; o.pct = o.budget === 0 ? null : o.variance / Math.abs(o.budget); return o; });
  return {
    lines: out,
    income: t(totals.income.budget, totals.income.actual, true),
    expense: t(totals.expense.budget, totals.expense.actual, false),
    net: t(net.budget, net.actual, true),
    groups: groupList,
    significant: out.filter(function (x) { return x.significant; }),
    favourable: out.filter(function (x) { return x.include && x.variance > 0; }).length,
    adverse: out.filter(function (x) { return x.include && x.variance < 0; }).length
  };
}

// A starting point for the explanation, to be replaced with the real reason.
function prompt(x) {
  if (x.type === 'income') {
    return x.variance > 0 ? 'Above budget: check price, volume and mix, and whether it is one-off or timing.'
                          : 'Below budget: check lost volume, discounts, price cuts, delayed deliveries and cut-off.';
  }
  return x.variance > 0 ? 'Below budget: check whether spend is only delayed (a missing accrual), a real saving, or lower activity.'
                        : 'Above budget: check price, usage or volume, one-off items, items missing from the budget, and classification.';
}

if (typeof module !== 'undefined') module.exports = { FIELDS: FIELDS, findHeaderRow: findHeaderRow, guessColumns: guessColumns, buildLines: buildLines, costsLookNegative: costsLookNegative, analyse: analyse, prompt: prompt, guessType: guessType };
