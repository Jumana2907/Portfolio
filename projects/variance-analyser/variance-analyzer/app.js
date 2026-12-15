// Page behaviour: read the file, check the columns, analyse variances, write explanations, export.

var book = null;        // { name, sheets: [{ name, rows }] }
var rows = [];          // rows of the chosen sheet
var headerRow = 0;
var columns = {};       // field key -> column index (-1 = none)
var lines = [];         // lines built from the file
var result = null;      // latest analysis
var explanations = {};  // "row|item" -> text written by the user
var shown = [];         // lines currently in the explanation table

function explainKey(x) { return x.row + '|' + x.item; }
function settings() {
  return { pctLimit: Number($('s-pct').value) || 0, amountLimit: Number($('s-amount').value) || 0, mode: $('s-mode').value, costsNegative: $('s-sign').value === 'negative' };
}

/* ---------- Loading ---------- */
function reset() {
  lines = []; result = null; explanations = {};
  ['map', 'settings', 'results', 'file-options'].forEach(function (id) { $(id).hidden = true; });
  $('error').textContent = '';
  $('file-status').textContent = '';
}

function load(name, sheets) {
  reset();
  sheets = sheets.filter(function (s) { return s.rows.length > 1; });
  if (!sheets.length) throw new Error('The file has no rows to read.');
  book = { name: name, sheets: sheets };
  var select = $('sheet');
  select.textContent = '';
  sheets.forEach(function (s, i) { select.add(new Option(s.name + ' (' + s.rows.length + ' rows)', i)); });
  var biggest = 0;
  sheets.forEach(function (s, i) { if (s.rows.length > sheets[biggest].rows.length) biggest = i; });
  select.value = biggest;
  $('sheet-field').hidden = sheets.length < 2;
  $('file-options').hidden = false;
  chooseSheet();
}

function chooseSheet() {
  rows = book.sheets[Number($('sheet').value)].rows;
  headerRow = findHeaderRow(rows);
  $('header-row').value = headerRow + 1;
  explanations = {};
  drawMap(true);
}

/* ---------- Column mapping ---------- */
function drawMap(guess) {
  var headers = (rows[headerRow] || []).map(function (h) { return String(h).trim(); });
  if (guess) columns = guessColumns(headers);
  var table = $('map-table');
  table.textContent = '';
  table.append(row(['Field', 'Column in your file', 'First value'], 'th'));
  FIELDS.forEach(function (f) {
    var select = element('select');
    select.add(new Option(f[2] ? 'Choose a column' : 'Not in my file', -1));
    headers.forEach(function (h, i) { if (h) select.add(new Option(h, i)); });
    select.value = columns[f[0]];
    var first = element('td', '', 'n');
    var show = function () {
      var v = columns[f[0]] >= 0 && rows[headerRow + 1] ? rows[headerRow + 1][columns[f[0]]] : '';
      first.textContent = String(v === null || v === undefined ? '' : v);
    };
    select.onchange = function () { columns[f[0]] = Number(select.value); show(); prepare(); };
    show();
    var tr = element('tr', undefined, columns[f[0]] >= 0 ? 'matched' : '');
    tr.append(element('td', f[1] + (f[2] ? ' *' : '')));
    var td = element('td'); td.append(select); tr.append(td); tr.append(first);
    table.append(tr);
  });
  $('map').hidden = false;
  prepare();
}

function prepare() {
  var problems = [];
  [['item', 'line item'], ['budget', 'budget'], ['actual', 'actual']].forEach(function (f) {
    if (columns[f[0]] < 0) problems.push('Choose the ' + f[1] + ' column.');
  });
  if (!problems.length) {
    lines = buildLines(rows, headerRow, columns, amountOf);
    if (!lines.length) problems.push('No lines with a budget or an actual were found under the heading row.');
  }
  var list = $('problems');
  list.textContent = '';
  problems.forEach(function (p) { list.append(element('li', p)); });
  $('settings').hidden = $('results').hidden = problems.length > 0;
  if (problems.length) return;
  $('s-sign').value = costsLookNegative(lines) ? 'negative' : 'positive';
  var guessed = lines.filter(function (l) { return l.typeGuessed && l.include; }).length;
  $('file-status').textContent = 'Read ' + lines.length + ' lines from ' + book.name + '. ' + 'Lines that look like totals are unticked: ' + lines.filter(function (l) { return !l.include; }).length + '. ' + (guessed ? guessed + ' types were guessed from the names.' : '');
  drawLines();
  update();
}

function drawLines() {
  var table = $('line-table');
  table.textContent = '';
  table.append(row(['Include', 'Line item', 'Group', 'Type', { text: 'Budget', className: 'n' }, { text: 'Actual', className: 'n' }], 'th'));
  lines.forEach(function (l) {
    var box = element('input');
    box.type = 'checkbox';
    box.checked = l.include;
    box.setAttribute('aria-label', 'Include ' + l.item);
    box.onchange = function () { l.include = box.checked; update(); };
    var type = element('select');
    type.add(new Option('Income', 'income'));
    type.add(new Option('Expense', 'expense'));
    type.value = l.type;
    type.setAttribute('aria-label', 'Type of ' + l.item);
    type.onchange = function () { l.type = type.value; update(); };
    table.append(row([box, l.item, l.group, type, { text: fmt(l.budget), className: 'n' }, { text: fmt(l.actual), className: 'n' }], undefined, l.include ? '' : 'off'));
  });
}

/* ---------- Results ---------- */
function stat(value, label) {
  var d = element('div', undefined, 'stat');
  d.append(element('b', value), element('span', label));
  return d;
}

function side(v) { return v > 0 ? 'favourable' : v < 0 ? 'adverse' : 'on budget'; }

function update() {
  result = analyse(lines, settings());
  $('results').hidden = false;
  var r = result, sig = r.significant;
  var stats = $('stats');
  stats.textContent = '';
  stats.append(
    stat(signed(r.income.variance), 'Income: ' + signedPct(r.income.pct) + ' ' + side(r.income.variance)),
    stat(signed(r.expense.variance), 'Expenses: ' + signedPct(r.expense.pct) + ' ' + side(r.expense.variance)),
    stat(signed(r.net.variance), 'Net result: ' + signedPct(r.net.pct) + ' ' + side(r.net.variance)),
    stat(String(sig.length), 'Significant variances (' + sig.filter(function (x) { return x.variance > 0; }).length + ' favourable, ' + sig.filter(function (x) { return x.variance < 0; }).length + ' adverse)')
  );

  var work = $('work');
  work.textContent = '';
  work.append(element('div', 'Income variance = actual − budget, so above budget is favourable. Expense variance = budget − actual, so below budget is favourable.'));
  var example = sig.slice().sort(function (a, b) { return Math.abs(b.variance) - Math.abs(a.variance); })[0] || r.lines.filter(function (x) { return x.include; })[0];
  if (example) {
    var calc = example.type === 'income' ? fmt(example.actual) + ' − ' + fmt(example.budget) : fmt(example.budget) + ' − ' + fmt(example.actual);
    work.append(element('div', 'Example: ' + example.item + ' (' + example.type + '), budget ' + fmt(example.budget) + ', actual ' + fmt(example.actual) + '. Variance = ' + calc + ' = ' + fmt(example.variance) +
      (example.pct === null ? '' : ' (' + signedPct(example.pct) + ' of budget), ' + example.status.toLowerCase()) + '.'));
  }

  drawChart();
  drawGroups();
  drawVariances();
}

function drawChart() {
  var svg = $('chart');
  svg.textContent = '';
  var top = result.lines.filter(function (x) { return x.include && x.variance !== 0; })
    .sort(function (a, b) { return Math.abs(b.variance) - Math.abs(a.variance); }).slice(0, 10);
  if (!top.length) { svg.setAttribute('viewBox', '0 0 720 60'); svg.append(svgEl('text', { x: 16, y: 34 }, 'Every included line is exactly on budget.')); $('legend').textContent = ''; return; }
  var rowH = 30, T = 14, L = 215, R = 120, W = 720 - L - R, height = T + top.length * rowH + 14;
  svg.setAttribute('viewBox', '0 0 720 ' + height);
  var negMax = Math.max.apply(null, top.map(function (x) { return x.variance < 0 ? -x.variance : 0; }));
  var posMax = Math.max.apply(null, top.map(function (x) { return x.variance > 0 ? x.variance : 0; }));
  var range = negMax + posMax, zero = L + negMax / range * W, scale = W / range;
  var good = '#2F6B3F', bad = '#8A2432';
  top.forEach(function (x, i) {
    var y = T + i * rowH, len = Math.abs(x.variance) * scale;
    var name = x.item.length > 32 ? x.item.slice(0, 31) + '…' : x.item;
    svg.append(svgEl('text', { x: 8, y: y + 18 }, name));
    svg.append(svgEl('rect', { x: x.variance > 0 ? zero : zero - len, y: y + 4, width: Math.max(len, 1), height: 18, fill: x.variance > 0 ? good : bad }));
    svg.append(svgEl('text', { x: 712, y: y + 18, 'text-anchor': 'end', style: 'fill:' + (x.variance > 0 ? good : bad) }, signed(x.variance) + (x.pct === null ? '' : '  ' + signedPct(x.pct, 0))));
  });
  svg.append(svgEl('line', { x1: zero, x2: zero, y1: T - 4, y2: height - 10, stroke: '#16233E', 'stroke-width': 1 }));
  var legend = $('legend');
  legend.textContent = '';
  [['Favourable', good], ['Adverse', bad]].forEach(function (l) {
    var span = element('span'), i = element('i');
    i.style.background = l[1]; i.style.height = '10px';
    span.append(i, document.createTextNode(l[0]));
    legend.append(span);
  });
  legend.append(element('span', 'Top ' + top.length + ' by size'));
}

function drawGroups() {
  var g = result.groups.filter(function (x) { return x.name !== '(No group)'; });
  $('group-block').hidden = g.length < 2;
  var table = $('group-table');
  table.textContent = '';
  if (g.length < 2) return;
  table.append(row(['Group', { text: 'Budget', className: 'n' }, { text: 'Actual', className: 'n' }, { text: 'Variance', className: 'n' }, { text: '%', className: 'n' }, 'Effect'], 'th'));
  result.groups.forEach(function (x) {
    table.append(row([x.name, { text: fmt(x.budget), className: 'n' }, { text: fmt(x.actual), className: 'n' },
      { text: signed(x.variance), className: 'n ' + (x.variance > 0 ? 'fav' : x.variance < 0 ? 'adverse' : '') }, { text: signedPct(x.pct), className: 'n' },
      x.variance > 0 ? 'Favourable' : x.variance < 0 ? 'Adverse' : 'On budget']));
  });
}

function drawVariances() {
  var mode = $('filter').value, s = settings();
  shown = result.lines.filter(function (x) {
    if (!x.include) return false;
    if (mode === 'significant') return x.significant;
    if (mode === 'adverse') return x.variance < 0;
    if (mode === 'favourable') return x.variance > 0;
    return true;
  }).sort(function (a, b) { return Math.abs(b.variance) - Math.abs(a.variance); });
  $('filter-note').textContent = result.significant.length + ' of ' + result.lines.filter(function (x) { return x.include; }).length + ' lines are significant (' +
    (s.mode === 'both' ? 'at least ' + s.pctLimit + '% and at least ' + fmt(s.amountLimit) : 'at least ' + s.pctLimit + '% or at least ' + fmt(s.amountLimit)) +
    '). The grey text in each box is a starting point for the reason. Type over it. Your notes go into the Excel file.';
  var table = $('var-table');
  table.textContent = '';
  table.append(row(['Line item', 'Group', { text: 'Budget', className: 'n' }, { text: 'Actual', className: 'n' }, { text: 'Variance', className: 'n' }, { text: '%', className: 'n' }, 'Effect', 'Explanation'], 'th'));
  shown.forEach(function (x) {
    var box = element('textarea');
    box.rows = 2;
    box.value = explanations[explainKey(x)] || '';
    box.placeholder = prompt(x);
    box.setAttribute('aria-label', 'Explanation for ' + x.item);
    box.oninput = function () { explanations[explainKey(x)] = box.value; };
    var cls = x.variance > 0 ? 'fav' : x.variance < 0 ? 'adverse' : '';
    table.append(row([{ text: x.item, className: 'wrap' }, x.group, { text: fmt(x.budget), className: 'n' }, { text: fmt(x.actual), className: 'n' },
      { text: signed(x.variance), className: 'n ' + cls }, { text: signedPct(x.pct), className: 'n' }, { text: x.status + (x.significant ? ' ●' : ''), className: cls }, box]));
  });
  if (!shown.length) table.append(row([{ text: 'Nothing to show for this choice.', className: 'wrap' }]));
}

/* ---------- Excel ---------- */
function buildWorkbook() {
  var r = result, s = settings();
  var workbook = new ExcelJS.Workbook();
  workbook.creator = 'A. Bhattacharjee';
  var NUM = '#,##0;[Red]-#,##0', PCT = '0.0%;[Red]-0.0%', blue = { color: { argb: 'FF1F4E9E' } };
  var typeName = function (t) { return t === 'income' ? 'Income' : 'Expense'; };

  var sum = workbook.addWorksheet('Summary', { views: [{ showGridLines: false }] });
  var v = workbook.addWorksheet('Variance');
  var sg = workbook.addWorksheet('Significant');
  var gr = r.groups.filter(function (x) { return x.name !== '(No group)'; });
  var gs = gr.length > 1 ? workbook.addWorksheet('By Group') : null;
  var par = workbook.addWorksheet('Parameters');
  par.addRow(['Setting', 'Value']);
  par.addRow(['Significant if variance is at least (% of budget)', s.pctLimit]);
  par.addRow(['Significant if variance is at least (amount)', s.amountLimit]);
  par.addRow(['A line is significant when', s.mode === 'both' ? 'Both' : 'Either']);
  par.addRow(['Source file', book ? book.name : '']);
  styleHeader(par, 1);
  ['B2', 'B3', 'B4'].forEach(function (a) { par.getCell(a).font = blue; });
  par.getCell('B4').dataValidation = { type: 'list', allowBlank: false, formulae: ['"Both,Either"'] };
  par.getColumn(1).width = 52; par.getColumn(2).width = 40;

  v.addRow(['Row in file', 'Line item', 'Group', 'Type', 'Include', 'Budget', 'Actual', 'Variance (favourable +)', 'Variance %', 'Effect', 'Significant', 'Explanation']);
  styleHeader(v, 1);
  r.lines.forEach(function (x, i) {
    var n = i + 2;
    var budget = x.budget, actual = x.actual;
    v.getCell('A' + n).value = x.row;
    v.getCell('B' + n).value = x.item;
    v.getCell('C' + n).value = x.group;
    v.getCell('D' + n).value = typeName(x.type);
    v.getCell('E' + n).value = x.include ? 'Yes' : 'No';
    v.getCell('F' + n).value = budget;
    v.getCell('G' + n).value = actual;
    var pctOk = budget === 0 ? true : Math.abs(x.pct) * 100 >= s.pctLimit - 1e-9, amtOk = Math.abs(x.variance) >= s.amountLimit;
    var sig = x.include && x.variance !== 0 && (s.mode === 'either' ? pctOk || amtOk : pctOk && amtOk);
    v.getCell('H' + n).value = { formula: 'IF(D' + n + '="Income",G' + n + '-F' + n + ',F' + n + '-G' + n + ')', result: x.variance };
    v.getCell('I' + n).value = { formula: 'IF(F' + n + '=0,"n/a",H' + n + '/ABS(F' + n + '))', result: x.pct === null ? 'n/a' : x.pct };
    v.getCell('J' + n).value = { formula: 'IF(H' + n + '>0,"Favourable",IF(H' + n + '<0,"Adverse","On budget"))', result: x.status };
    var pctTest = 'IF(F' + n + '=0,TRUE,ABS(I' + n + ')>=Parameters!$B$2/100-0.000000001)', amtTest = 'ABS(H' + n + ')>=Parameters!$B$3';
    v.getCell('K' + n).value = { formula: 'IF(OR(E' + n + '<>"Yes",H' + n + '=0),"",IF(IF(Parameters!$B$4="Both",AND(' + pctTest + ',' + amtTest + '),OR(' + pctTest + ',' + amtTest + ')),"Yes",""))', result: sig ? 'Yes' : '' };
    v.getCell('L' + n).value = explanations[explainKey(x)] || '';
    ['F', 'G', 'H'].forEach(function (c) { v.getCell(c + n).numFmt = NUM; });
    v.getCell('I' + n).numFmt = PCT;
    ['D', 'E', 'F', 'G'].forEach(function (c) { v.getCell(c + n).font = blue; });
    if (!x.include) v.getRow(n).font = { color: { argb: 'FF8A8F99' }, italic: true };
  });
  var lastRow = r.lines.length + 1;
  r.lines.forEach(function (x, i) {
    v.getCell('D' + (i + 2)).dataValidation = { type: 'list', allowBlank: false, formulae: ['"Income,Expense"'] };
    v.getCell('E' + (i + 2)).dataValidation = { type: 'list', allowBlank: false, formulae: ['"Yes,No"'] };
  });
  [10, 38, 22, 11, 9, 16, 16, 20, 12, 13, 12, 70].forEach(function (w, i) { v.getColumn(i + 1).width = w; });
  v.views = [{ state: 'frozen', ySplit: 1, xSplit: 2 }];
  v.autoFilter = 'A1:L' + lastRow;

  sum.addRow(['Budget against actual: summary']).font = { bold: true, size: 13 };
  sum.addRow(['Totals count only the lines marked Include = Yes on the Variance sheet.']);
  sum.addRow([]);
  sum.addRow(['', 'Budget', 'Actual', 'Variance (favourable +)', 'Variance %']);
  styleHeader(sum, 4);
  var rng = function (c) { return 'Variance!$' + c + '$2:$' + c + '$' + lastRow; };
  var sumIf = function (col, type) { return 'SUMIFS(' + rng(col) + ',' + rng('D') + ',"' + type + '",' + rng('E') + ',"Yes")'; };
  sum.getCell('A5').value = 'Income';
  sum.getCell('B5').value = { formula: sumIf('F', 'Income'), result: r.income.budget };
  sum.getCell('C5').value = { formula: sumIf('G', 'Income'), result: r.income.actual };
  sum.getCell('D5').value = { formula: 'C5-B5', result: r.income.variance };
  sum.getCell('A6').value = 'Expenses';
  sum.getCell('B6').value = { formula: sumIf('F', 'Expense'), result: r.expense.budget };
  sum.getCell('C6').value = { formula: sumIf('G', 'Expense'), result: r.expense.actual };
  sum.getCell('D6').value = { formula: 'B6-C6', result: r.expense.variance };
  sum.getCell('A7').value = 'Net result (income less expenses)';
  sum.getCell('B7').value = { formula: 'B5-B6', result: r.net.budget };
  sum.getCell('C7').value = { formula: 'C5-C6', result: r.net.actual };
  sum.getCell('D7').value = { formula: 'C7-B7', result: r.net.variance };
  [[5, r.income], [6, r.expense], [7, r.net]].forEach(function (p) {
    sum.getCell('E' + p[0]).value = { formula: 'IF(B' + p[0] + '=0,"n/a",D' + p[0] + '/ABS(B' + p[0] + '))', result: p[1].pct === null ? 'n/a' : p[1].pct };
    ['B', 'C', 'D'].forEach(function (c) { sum.getCell(c + p[0]).numFmt = NUM; });
    sum.getCell('E' + p[0]).numFmt = PCT;
  });
  sum.getRow(7).font = { bold: true };
  sum.getCell('A9').value = 'Lines included';
  sum.getCell('B9').value = { formula: 'COUNTIF(' + rng('E') + ',"Yes")', result: r.lines.filter(function (x) { return x.include; }).length };
  sum.getCell('A10').value = 'Significant variances: favourable';
  sum.getCell('B10').value = { formula: 'COUNTIFS(' + rng('K') + ',"Yes",' + rng('J') + ',"Favourable")', result: r.significant.filter(function (x) { return x.variance > 0; }).length };
  sum.getCell('A11').value = 'Significant variances: adverse';
  sum.getCell('B11').value = { formula: 'COUNTIFS(' + rng('K') + ',"Yes",' + rng('J') + ',"Adverse")', result: r.significant.filter(function (x) { return x.variance < 0; }).length };
  sum.getCell('A13').value = 'Variances are exceptions to explain, not conclusions. Each significant line needs a reason supported by evidence.';
  sum.getColumn(1).width = 44;
  for (var c = 2; c <= 5; c++) sum.getColumn(c).width = 22;

  sg.addRow(['Line item', 'Group', 'Type', 'Budget', 'Actual', 'Variance (favourable +)', 'Variance %', 'Effect', 'Explanation']);
  styleHeader(sg, 1);
  r.significant.slice().sort(function (a, b) { return Math.abs(b.variance) - Math.abs(a.variance); }).forEach(function (x) {
    sg.addRow([x.item, x.group, typeName(x.type), x.budget, x.actual, x.variance, x.pct === null ? 'n/a' : x.pct, x.status, explanations[explainKey(x)] || '']);
  });
  ['D', 'E', 'F'].forEach(function (c) { sg.getColumn(c).numFmt = NUM; });
  sg.getColumn('G').numFmt = PCT;
  [38, 22, 11, 16, 16, 20, 12, 13, 70].forEach(function (w, i) { sg.getColumn(i + 1).width = w; });

  if (gs) {
    gs.addRow(['Group', 'Budget', 'Actual', 'Variance (favourable +)', 'Variance %', 'Effect']);
    styleHeader(gs, 1);
    r.groups.forEach(function (x) { gs.addRow([x.name, x.budget, x.actual, x.variance, x.pct === null ? 'n/a' : x.pct, x.variance > 0 ? 'Favourable' : x.variance < 0 ? 'Adverse' : 'On budget']); });
    ['B', 'C', 'D'].forEach(function (c) { gs.getColumn(c).numFmt = NUM; });
    gs.getColumn('E').numFmt = PCT;
    [30, 16, 16, 22, 12, 14].forEach(function (w, i) { gs.getColumn(i + 1).width = w; });
    gs.addRow([]);
    gs.addRow(['A group total mixes income and expense lines, so its variance adds each line\'s favourable or adverse amount. Its budget and actual are plain sums.']);
  }
  return workbook;
}

/* ---------- Wiring ---------- */
$('file').onchange = async function () {
  var file = this.files[0];
  if (!file) return;
  try { load(file.name, await readFile(file)); }
  catch (e) { reset(); $('error').textContent = 'Could not read the file. ' + e.message; }
};
$('demo').onclick = function () {
  try { $('file').value = ''; load('Sample budget report', [{ name: 'Budget', rows: parseCsv(SAMPLE_BUDGET) }]); $('s-amount').value = 50000; update(); }
  catch (e) { $('error').textContent = e.message; }
};
$('sheet').onchange = chooseSheet;
$('header-row').onchange = function () {
  headerRow = Math.max(0, Math.min(rows.length - 1, Number(this.value) - 1 || 0));
  drawMap(true);
};
['s-pct', 's-amount', 's-mode', 's-sign'].forEach(function (id) { $(id).oninput = $(id).onchange = function () { if (lines.length) update(); }; });
$('filter').onchange = function () { if (result) drawVariances(); };
$('download').onclick = function () {
  try { saveWorkbook(buildWorkbook(), 'Budget vs Actual Variance Working Paper.xlsx'); }
  catch (e) { $('error').textContent = 'Could not create the Excel file. ' + e.message; }
};
