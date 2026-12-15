// Page behaviour: read the statements, fill the table, show the cycle, what moved, what-if and Excel export.

var MAX_YEARS = 5;
var years = ['2023', '2024', '2025'];
var cells = { revenue: ['', '', ''], cogs: ['', '', ''], ar: ['', '', ''], inv: ['', '', ''], ap: ['', '', ''] };
var sources = {};     // item -> where in the file it was found
var book = null;      // uploaded file: array of sheets
var rows = [], data = null, settings = null, notes = [];

var SAMPLE = {
  years: ['2021', '2022', '2023', '2024', '2025'],
  revenue: [12000000, 13200000, 14300000, 15000000, 15600000],
  cogs: [8400000, 9100000, 9900000, 10650000, 11300000],
  ar: [1650000, 1900000, 2350000, 2900000, 3550000],
  inv: [1380000, 1500000, 1700000, 2050000, 2500000],
  ap: [1150000, 1250000, 1380000, 1450000, 1500000]
};

function val(text) {
  text = String(text === undefined ? '' : text).trim();
  if (text === '') return null;
  return amountOf(text);
}

/* ---------- Data table ---------- */
function drawTable() {
  var table = $('data-table');
  table.textContent = '';
  var head = element('tr');
  head.append(element('th', 'Item'));
  years.forEach(function (y, j) {
    var input = element('input');
    input.value = y;
    input.setAttribute('aria-label', 'Year ' + (j + 1));
    input.oninput = function () { years[j] = input.value; update(); };
    var th = element('th');
    th.append(input);
    head.append(th);
  });
  table.append(head);
  ITEMS.forEach(function (item, i) {
    var tr = element('tr', undefined, sources[item[0]] ? 'matched' : '');
    var first = element('td', item[1]);
    if (sources[item[0]]) first.append(element('small', sources[item[0]], 'src'));
    tr.append(first);
    years.forEach(function (y, j) {
      var input = element('input');
      input.value = cells[item[0]][j];
      input.inputMode = 'decimal';
      input.setAttribute('aria-label', item[1] + ' ' + y);
      input.oninput = function () { cells[item[0]][j] = input.value; update(); };
      input.onpaste = function (e) { paste(e, i, j); };
      var td = element('td');
      td.append(input);
      tr.append(td);
    });
    table.append(tr);
  });
  $('add-year').disabled = years.length >= MAX_YEARS;
  $('remove-year').disabled = years.length <= 2;
}

// Pasting a block from Excel fills the grid starting at the clicked cell.
function paste(e, i, j) {
  var text = (e.clipboardData || window.clipboardData).getData('text');
  if (!/[\t\n]/.test(text.trim())) return;
  e.preventDefault();
  text.trim().split(/\r?\n/).forEach(function (line, di) {
    line.split('\t').forEach(function (v, dj) {
      var item = ITEMS[i + di], col = j + dj;
      if (item && col < years.length) cells[item[0]][col] = v.trim();
    });
  });
  drawTable();
  update();
}

function setData(d, from) {
  years = d.years.map(String);
  ITEMS.forEach(function (item) {
    cells[item[0]] = d[item[0]].map(function (v) { return v === null || v === undefined ? '' : String(v); });
  });
  sources = from || {};
  drawTable();
  update();
}

function changeYears(delta) {
  if (delta > 0 && years.length < MAX_YEARS) {
    var last = Number(years[years.length - 1]);
    years.push(isFinite(last) && last ? String(last + 1) : '');
    ITEMS.forEach(function (item) { cells[item[0]].push(''); });
  } else if (delta < 0 && years.length > 2) {
    years.pop();
    ITEMS.forEach(function (item) { cells[item[0]].pop(); });
  }
  drawTable();
  update();
}

/* ---------- Reading a file ---------- */
function loadBook(name, sheets) {
  sheets = sheets.filter(function (s) { return s.rows.length > 1; });
  if (!sheets.length) throw new Error('The file has no rows to read.');
  var results = sheets.map(function (s) { return readStatement(s.rows, amountOf); });
  book = { name: name, sheets: sheets, results: results };
  var select = $('sheet');
  select.textContent = '';
  select.add(new Option('All sheets (recommended)', 'all'));
  sheets.forEach(function (s, i) { select.add(new Option(s.name + ' (' + results[i].count + ' of 5 lines found)', i)); });
  select.value = 'all';
  $('sheet-field').hidden = sheets.length < 2;
  useSheet();
}

// The statements are often on different sheets (profit or loss on one, financial position on another),
// so by default every line is taken from whichever sheet has it.
function chosenResult() {
  var choice = $('sheet').value, found = {}, from = {}, yearSet = {};
  var order = book.results.map(function (r, i) { return i; });
  if (choice !== 'all') order = [Number(choice)];
  else order.sort(function (a, b) { return book.results[b].count - book.results[a].count || a - b; });
  order.forEach(function (i) {
    var r = book.results[i];
    Object.keys(r.found).forEach(function (k) { if (!found[k]) { found[k] = r.found[k]; from[k] = i; } });
  });
  Object.keys(found).forEach(function (k) { Object.keys(found[k].values).forEach(function (y) { yearSet[y] = true; }); });
  return { found: found, from: from, count: Object.keys(found).length, years: Object.keys(yearSet).map(Number).sort(function (a, b) { return a - b; }) };
}

function useSheet() {
  var r = chosenResult();
  if (!r.count || r.years.length < 1) {
    $('file-status').textContent = '';
    $('error').textContent = 'No statement lines with numbers were found. Check the file has years across the top, or type the numbers in below.';
    return;
  }
  var use = r.years.slice(-MAX_YEARS);
  var d = { years: use };
  var from = {}, usedSheets = {};
  ITEMS.forEach(function (item) {
    var f = r.found[item[0]];
    d[item[0]] = use.map(function (y) { return f && f.values[y] !== undefined ? f.values[y] : null; });
    if (f) {
      var sheet = book.sheets[r.from[item[0]]];
      usedSheets[sheet.name] = true;
      var label = sheet.rows[f.row - 1].find(function (c) { return typeof c === 'string' && c.trim(); });
      from[item[0]] = (book.sheets.length > 1 ? sheet.name + ', row ' : 'Row ') + f.row + ': ' + String(label).trim();
    }
  });
  $('error').textContent = '';
  var missing = ITEMS.filter(function (item) { return !r.found[item[0]]; }).map(function (item) { return item[1]; });
  $('file-status').textContent = 'Read ' + book.name + '. Found ' + r.count + ' of 5 lines for ' + use.join(', ') + '.' +
    (missing.length ? ' Not found: ' + missing.join(', ') + '. Type these in below.' : '');
  setData(d, from);
}

/* ---------- Results ---------- */
function readInputs() {
  data = { years: years.slice() };
  ITEMS.forEach(function (item) { data[item[0]] = cells[item[0]].map(val); });
  // Costs and liabilities are often shown in brackets (negative) in statements: use the size only.
  ['cogs', 'ap'].forEach(function (k) { data[k] = data[k].map(function (v) { return v === null ? null : Math.abs(v); }); });
  settings = { days: Number($('days').value), basis: $('basis').value, apBase: $('apbase').value };
}

function update() {
  readInputs();
  rows = compute(data, settings);
  var usable = rows.filter(function (r) { return r.ccc !== null; });
  var typed = ITEMS.some(function (item) { return cells[item[0]].some(function (v) { return String(v).trim() !== ''; }); });
  var bad = ITEMS.some(function (item) { return cells[item[0]].some(function (v) { return String(v).trim() !== '' && val(v) === null; }); });
  var problem = '';
  if (bad) problem = 'One of the cells is not a number.';
  else if (!usable.length) problem = typed ? 'Fill in all five lines for at least one year' + (settings.basis === 'average' ? ' (and the year before it, because averages are on)' : '') + ' to see the cycle.' : 'Upload a file, load the sample, or type your numbers in.';
  $('out').hidden = $('what').hidden = !!problem;
  $('error').textContent = problem;
  if (problem) return;
  notes = commentary(rows, Number($('limit').value) || 5);
  drawResults();
  drawWhatIf(true);
}

function stat(value, label) {
  var d = element('div', undefined, 'stat');
  d.append(element('b', value), element('span', label));
  return d;
}

function lastGood() {
  for (var i = rows.length - 1; i >= 0; i--) if (rows[i].ccc !== null) return i;
  return -1;
}

function drawResults() {
  var li = lastGood(), r = rows[li], p = li > 0 ? rows[li - 1] : null, d = settings.days;
  var stats = $('stats');
  stats.textContent = '';
  METRICS.forEach(function (m) {
    var change = p && p[m.key] !== null ? r[m.key] - p[m.key] : null;
    stats.append(stat(fmt(r[m.key], 1) + ' days', m.name + ', ' + r.year + (change === null ? '' : ' (' + signed(change, 1) + ' on ' + p.year + ')')));
  });

  var work = $('work');
  work.textContent = '';
  var avg = settings.basis === 'average';
  var lines = [
    'Receivable days = ' + (avg ? 'average ' : '') + 'receivables ÷ revenue × ' + d + ' = ' + fmt(avg ? (r.ar + p.ar) / 2 : r.ar) + ' ÷ ' + fmt(r.revenue) + ' × ' + d + ' = ' + fmt(r.dso, 1) + ' days',
    'Inventory days = ' + (avg ? 'average ' : '') + 'inventory ÷ cost of sales × ' + d + ' = ' + fmt(avg ? (r.inv + p.inv) / 2 : r.inv) + ' ÷ ' + fmt(r.cogs) + ' × ' + d + ' = ' + fmt(r.dio, 1) + ' days',
    'Payable days = ' + (avg ? 'average ' : '') + 'payables ÷ ' + (settings.apBase === 'purchases' ? 'purchases' : 'cost of sales') + ' × ' + d + ' = ' + fmt(avg ? (r.ap + p.ap) / 2 : r.ap) + ' ÷ ' + fmt(r.apBase) + ' × ' + d + ' = ' + fmt(r.dpo, 1) + ' days',
    'Cash conversion cycle = ' + fmt(r.dso, 1) + ' + ' + fmt(r.dio, 1) + ' − ' + fmt(r.dpo, 1) + ' = ' + fmt(r.ccc, 1) + ' days. That is how long cash stays tied up between paying suppliers and collecting from customers (' + r.year + ').'
  ];
  lines.forEach(function (t) { work.append(element('div', t)); });

  var table = $('result-table');
  table.textContent = '';
  var head = row(['', ].concat(rows.map(function (x) { return { text: String(x.year), className: 'n' }; })), 'th');
  table.append(head);
  var limit = Number($('limit').value) || 5;
  var add = function (label, key, f, cls) {
    var tds = [label];
    rows.forEach(function (x, i) {
      var v = x[key], c = 'n';
      if (cls && i > 0 && v !== null && rows[i - 1][key] !== null) {
        var ch = v - rows[i - 1][key];
        if (Math.abs(ch) >= limit) c += ((ch > 0) === cls.adverseUp) ? ' bad' : ' good';
      }
      tds.push({ text: v === null ? 'n/a' : f(v), className: c });
    });
    table.append(row(tds));
  };
  var money = function (v) { return fmt(v); };
  add('Revenue', 'revenue', money);
  add('Cost of sales', 'cogs', money);
  add('Trade receivables', 'ar', money);
  add('Inventories', 'inv', money);
  add('Trade payables', 'ap', money);
  add('Net trade working capital', 'nwc', money);
  add('Working capital as % of revenue', 'nwcPct', function (v) { return pct(v); });
  METRICS.forEach(function (m) { add(m.name, m.key, function (v) { return fmt(v, 1); }, m); });

  drawChart();

  var list = $('notes');
  list.textContent = '';
  if (!notes.length) list.append(element('li', 'No measure moved by ' + limit + ' days or more.'));
  notes.forEach(function (n) {
    var item = element('li', n.year + ' · ' + (n.adverse ? 'Worse: ' : 'Better: ') + n.text);
    if (!n.adverse) item.style.color = '#2F6B3F';
    list.append(item);
  });
}

function drawChart() {
  var svg = $('chart');
  svg.textContent = '';
  var L = 56, R = 70, T = 16, B = 36, W = 720 - L - R, H = 320 - T - B;
  var series = [
    { key: 'dso', name: 'Receivable days', color: '#8A2432', width: 2 },
    { key: 'dio', name: 'Inventory days', color: '#B8863A', width: 2 },
    { key: 'dpo', name: 'Payable days', color: '#4B6A8A', width: 2 },
    { key: 'ccc', name: 'Cash conversion cycle', color: '#16233E', width: 3 }
  ];
  var all = [];
  series.forEach(function (s) { rows.forEach(function (r) { if (r[s.key] !== null) all.push(r[s.key]); }); });
  var lo = Math.min(0, Math.min.apply(null, all)), hi = Math.max.apply(null, all);
  var ns = niceScale(hi - lo || 1), step = ns.step;
  var yMin = Math.floor(lo / step) * step, yMax = Math.ceil(hi / step) * step;
  var X = function (i) { return L + (rows.length === 1 ? W / 2 : i / (rows.length - 1) * W); };
  var Y = function (v) { return T + H - (v - yMin) / (yMax - yMin || 1) * H; };
  for (var v = yMin; v <= yMax + step / 2; v += step) {
    svg.append(svgEl('line', { x1: L, x2: L + W, y1: Y(v), y2: Y(v), stroke: '#C7CBBC', 'stroke-width': 0.7, 'stroke-dasharray': Math.abs(v) < 1e-9 ? '' : '3 3' }));
    svg.append(svgEl('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, short(v)));
  }
  rows.forEach(function (r, i) { svg.append(svgEl('text', { x: X(i), y: T + H + 20, 'text-anchor': 'middle' }, String(r.year))); });
  var ends = [];
  series.forEach(function (s) {
    var path = '', pen = false;
    rows.forEach(function (r, i) {
      if (r[s.key] === null) { pen = false; return; }
      path += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(r[s.key]).toFixed(1) + ' ';
      pen = true;
    });
    if (path) svg.append(svgEl('path', { d: path, fill: 'none', stroke: s.color, 'stroke-width': s.width }));
    var lastIndex = -1;
    rows.forEach(function (r, i) {
      if (r[s.key] === null) return;
      lastIndex = i;
      svg.append(svgEl('circle', { cx: X(i), cy: Y(r[s.key]), r: 3.5, fill: s.color }));
    });
    if (lastIndex >= 0) ends.push({ y: Y(rows[lastIndex][s.key]), x: X(lastIndex), color: s.color, text: fmt(rows[lastIndex][s.key], 0) });
  });
  ends.sort(function (a, b) { return a.y - b.y; });
  for (var e = 1; e < ends.length; e++) if (ends[e].y - ends[e - 1].y < 13) ends[e].y = ends[e - 1].y + 13;
  ends.forEach(function (x) { svg.append(svgEl('text', { x: x.x + 8, y: x.y + 4, style: 'fill:' + x.color }, x.text)); });
  var legend = $('legend');
  legend.textContent = '';
  series.forEach(function (s) {
    var span = element('span'), i = element('i');
    i.style.background = s.color;
    span.append(i, document.createTextNode(s.name));
    legend.append(span);
  });
}

/* ---------- What-if ---------- */
function drawWhatIf(keepYear) {
  var select = $('wi-year');
  if (!keepYear || !select.options.length) {
    select.textContent = '';
    rows.forEach(function (r, i) { if (r.ccc !== null) select.add(new Option(r.year, i)); });
    select.value = lastGood();
  } else {
    var current = select.value;
    select.textContent = '';
    rows.forEach(function (r, i) { if (r.ccc !== null) select.add(new Option(r.year, i)); });
    select.value = rows[Number(current)] && rows[Number(current)].ccc !== null ? current : lastGood();
  }
  var r = rows[Number(select.value)];
  var cut = { dso: Number($('wi-dso').value) || 0, dio: Number($('wi-dio').value) || 0, dpo: Number($('wi-dpo').value) || 0 };
  var w = whatIf(r, cut, settings.days);
  var out = $('wi-out');
  out.textContent = '';
  var d = settings.days;
  if (cut.dso) out.append(element('div', 'Collecting ' + cut.dso + ' days faster: ' + fmt(r.revenue) + ' ÷ ' + d + ' × ' + cut.dso + ' = ' + fmt(w.fromAr) + ' of cash released'));
  if (cut.dio) out.append(element('div', 'Holding ' + cut.dio + ' fewer days of stock: ' + fmt(r.cogs) + ' ÷ ' + d + ' × ' + cut.dio + ' = ' + fmt(w.fromInv) + ' released'));
  if (cut.dpo) out.append(element('div', 'Paying suppliers ' + cut.dpo + ' days later: ' + fmt(r.apBase) + ' ÷ ' + d + ' × ' + cut.dpo + ' = ' + fmt(w.fromAp) + ' retained'));
  out.append(element('div', 'Total cash released: ' + fmt(w.total) + '. The cycle would fall from ' + fmt(r.ccc, 1) + ' to ' + fmt(w.newCcc, 1) + ' days.'));
  out.lastChild.style.fontWeight = '600';
}

/* ---------- Excel ---------- */
var COLS = 'ABCDEFGHIJ';
function buildWorkbook() {
  var n = rows.length, last = COLS[n];
  var workbook = new ExcelJS.Workbook();
  workbook.creator = 'A. Bhattacharjee';
  var NUM = '#,##0;[Red]-#,##0', DAYS = '0.0;[Red]-0.0', PCT = '0.0%;[Red]-0.0%';
  var blue = { color: { argb: 'FF1F4E9E' } };

  var inp = workbook.addWorksheet('Inputs');
  inp.addRow(['Working capital and cash cycle: inputs']).font = { bold: true, size: 13 };
  inp.addRow(['Blue cells are inputs. Change them and the other sheets update.']);
  inp.addRow(['Days in the year', settings.days]);
  inp.addRow(['Balances used', settings.basis === 'average' ? 'Average' : 'Closing']);
  inp.addRow(['Payable days measured against', settings.apBase === 'purchases' ? 'Purchases' : 'Cost of sales']);
  inp.addRow(['Flag a move of at least (days)', Number($('limit').value) || 5]);
  inp.addRow([]);
  inp.addRow(['Item'].concat(rows.map(function (r) { return /^\d+$/.test(String(r.year)) ? Number(r.year) : r.year; })));
  styleHeader(inp, 8);
  ITEMS.forEach(function (item, i) {
    var values = data[item[0]];
    inp.addRow([item[1]].concat(values.map(function (v) { return v === null ? null : v; })));
    for (var c = 1; c <= n; c++) { inp.getCell(COLS[c] + (9 + i)).numFmt = NUM; inp.getCell(COLS[c] + (9 + i)).font = blue; }
  });
  ['B3', 'B4', 'B5', 'B6'].forEach(function (a) { inp.getCell(a).font = blue; });
  inp.getCell('B4').dataValidation = { type: 'list', allowBlank: false, formulae: ['"Closing,Average"'] };
  inp.getCell('B5').dataValidation = { type: 'list', allowBlank: false, formulae: ['"Cost of sales,Purchases"'] };
  inp.getColumn(1).width = 34;
  for (var c = 2; c <= n + 1; c++) inp.getColumn(c).width = 16;

  var ws = workbook.addWorksheet('Working Capital');
  ws.addRow(['Working capital and cash conversion cycle']).font = { bold: true, size: 13 };
  ws.addRow([]);
  var labels = ['Item', 'Revenue', 'Cost of sales', 'Trade receivables', 'Inventories', 'Trade payables', 'Net trade working capital', 'Working capital as % of revenue',
    'Purchases (cost of sales + change in inventory)', 'Payables measured against', 'Receivable days (DSO)', 'Inventory days (DIO)', 'Payable days (DPO)', 'Cash conversion cycle (days)', 'Change in cycle on prior year (days)'];
  labels.forEach(function (l, i) { ws.getCell('A' + (3 + i)).value = l; });
  var NA = function (v) { return v === null || v === undefined ? 'n/a' : v; };
  var D = 'Inputs!$B$3', AVG = 'Inputs!$B$4="Average"';
  rows.forEach(function (r, i) {
    var c = COLS[i + 1], p = i > 0 ? COLS[i] : null;
    var set = function (row, formula, result, fmtCode) {
      var cell = ws.getCell(c + row);
      cell.value = { formula: formula, result: result };
      if (fmtCode) cell.numFmt = fmtCode;
    };
    ws.getCell(c + '3').value = { formula: 'Inputs!' + c + '8', result: /^\d+$/.test(String(r.year)) ? Number(r.year) : r.year };
    [['revenue', 4, 9], ['cogs', 5, 10], ['ar', 6, 11], ['inv', 7, 12], ['ap', 8, 13]].forEach(function (m) {
      set(m[1], 'IF(ISNUMBER(Inputs!' + c + m[2] + '),Inputs!' + c + m[2] + ',"")', r[m[0]] === null ? '' : r[m[0]], NUM);
    });
    set(9, 'IF(AND(ISNUMBER(' + c + '6),ISNUMBER(' + c + '7),ISNUMBER(' + c + '8)),' + c + '6+' + c + '7-' + c + '8,"n/a")', NA(r.nwc), NUM);
    set(10, 'IF(AND(ISNUMBER(' + c + '9),ISNUMBER(' + c + '4)),IF(' + c + '4<>0,' + c + '9/' + c + '4,"n/a"),"n/a")', NA(r.nwcPct), PCT);
    set(11, p ? 'IF(AND(ISNUMBER(' + c + '5),ISNUMBER(' + c + '7),ISNUMBER(' + p + '7)),' + c + '5+' + c + '7-' + p + '7,"n/a")' : '"n/a"', NA(r.purchases), NUM);
    set(12, 'IF(Inputs!$B$5="Purchases",' + c + '11,' + c + '5)', NA(r.apBase === null ? 'n/a' : r.apBase), NUM);
    var days = function (bal, flow) {
      var closing = 'IF(AND(ISNUMBER(' + c + bal + '),ISNUMBER(' + flow + ')),IF(' + flow + '>0,' + c + bal + '/' + flow + '*' + D + ',"n/a"),"n/a")';
      var average = p ? 'IF(AND(ISNUMBER(' + c + bal + '),ISNUMBER(' + p + bal + '),ISNUMBER(' + flow + ')),IF(' + flow + '>0,AVERAGE(' + c + bal + ',' + p + bal + ')/' + flow + '*' + D + ',"n/a"),"n/a")' : '"n/a"';
      return 'IF(' + AVG + ',' + average + ',' + closing + ')';
    };
    set(13, days(6, c + '4'), NA(r.dso), DAYS);
    set(14, days(7, c + '5'), NA(r.dio), DAYS);
    set(15, days(8, c + '12'), NA(r.dpo), DAYS);
    set(16, 'IF(COUNT(' + c + '13:' + c + '15)=3,' + c + '13+' + c + '14-' + c + '15,"n/a")', NA(r.ccc), DAYS);
    set(17, p ? 'IF(AND(ISNUMBER(' + c + '16),ISNUMBER(' + p + '16)),' + c + '16-' + p + '16,"n/a")' : '"n/a"', i > 0 && r.ccc !== null && rows[i - 1].ccc !== null ? r.ccc - rows[i - 1].ccc : 'n/a', DAYS);
  });
  styleHeader(ws, 3);
  [13, 14, 15, 16].forEach(function (r) { ws.getCell('A' + r).font = { bold: true }; });
  ws.getColumn(1).width = 46;
  for (var k = 2; k <= n + 1; k++) { ws.getColumn(k).width = 16; ws.getColumn(k).alignment = { horizontal: 'right' }; }

  var li = Number($('wi-year').value), r = rows[li], col = COLS[li + 1];
  var cut = { dso: Number($('wi-dso').value) || 0, dio: Number($('wi-dio').value) || 0, dpo: Number($('wi-dpo').value) || 0 };
  var w = whatIf(r, cut, settings.days);
  var wi = workbook.addWorksheet('What-if');
  wi.addRow(['What would a faster cycle release? Year: ' + r.year]).font = { bold: true, size: 13 };
  wi.addRow(['Change the blue cells.']);
  wi.addRow([]);
  var put = function (row, label, formula, result, fmtCode, input) {
    wi.getCell('A' + row).value = label;
    var cell = wi.getCell('B' + row);
    cell.value = formula === null ? result : { formula: formula, result: result };
    if (fmtCode) cell.numFmt = fmtCode;
    if (input) cell.font = blue;
  };
  put(4, 'Collect faster by (days)', null, cut.dso, '0.0', true);
  put(5, 'Hold less stock by (days)', null, cut.dio, '0.0', true);
  put(6, 'Pay suppliers later by (days)', null, cut.dpo, '0.0', true);
  put(8, 'Revenue', "'Working Capital'!" + col + '4', r.revenue === null ? '' : r.revenue, NUM);
  put(9, 'Cost of sales', "'Working Capital'!" + col + '5', r.cogs === null ? '' : r.cogs, NUM);
  put(10, 'Payables measured against', "'Working Capital'!" + col + '12', r.apBase === null ? 'n/a' : r.apBase, NUM);
  put(11, 'Days in the year', 'Inputs!B3', settings.days);
  put(13, 'Cash released from receivables', 'IF(ISNUMBER(B8),B8/B11*B4,0)', w.fromAr, NUM);
  put(14, 'Cash released from inventory', 'IF(ISNUMBER(B9),B9/B11*B5,0)', w.fromInv, NUM);
  put(15, 'Cash retained from later payment', 'IF(ISNUMBER(B10),B10/B11*B6,0)', w.fromAp, NUM);
  put(16, 'Total cash released', 'SUM(B13:B15)', w.total, NUM);
  wi.getCell('A16').font = wi.getCell('B16').font = { bold: true };
  put(17, 'Cycle today (days)', "'Working Capital'!" + col + '16', NA(r.ccc), DAYS);
  put(18, 'Cycle after the changes (days)', 'IF(ISNUMBER(B17),B17-B4-B5-B6,"n/a")', NA(w.newCcc), DAYS);
  wi.getColumn(1).width = 38; wi.getColumn(2).width = 18;

  var mv = workbook.addWorksheet('What Moved');
  mv.addRow(['Year', 'Measure', 'Change (days)', 'Effect', 'Note']);
  notes.forEach(function (x) {
    var m = METRICS.filter(function (q) { return q.key === x.key; })[0];
    mv.addRow([x.year, m.name, x.change, x.adverse ? 'Worse' : 'Better', x.text]);
  });
  if (!notes.length) mv.addRow(['', 'No measure moved by the flag limit']);
  mv.getColumn(3).numFmt = DAYS;
  [10, 28, 14, 10, 120].forEach(function (wd, i) { mv.getColumn(i + 1).width = wd; });
  styleHeader(mv, 1);
  return workbook;
}

/* ---------- Wiring ---------- */
$('file').onchange = async function () {
  var file = this.files[0];
  if (!file) return;
  try { $('error').textContent = ''; loadBook(file.name, await readFile(file)); }
  catch (e) { $('error').textContent = 'Could not read the file. ' + e.message; }
};
$('sheet').onchange = useSheet;
$('demo').onclick = function () {
  $('file').value = '';
  $('file-status').textContent = 'Made-up sample company loaded.';
  $('sheet-field').hidden = true;
  setData(SAMPLE, {});
};
$('add-year').onclick = function () { changeYears(1); };
$('remove-year').onclick = function () { changeYears(-1); };
['days', 'basis', 'apbase', 'limit'].forEach(function (id) { $(id).onchange = $(id).oninput = update; });
['wi-dso', 'wi-dio', 'wi-dpo'].forEach(function (id) { $(id).oninput = function () { if (!$('what').hidden) drawWhatIf(true); }; });
$('wi-year').onchange = function () { drawWhatIf(true); };
$('download').onclick = function () {
  try { saveWorkbook(buildWorkbook(), 'Working Capital Working Paper.xlsx'); }
  catch (e) { $('error').textContent = 'Could not create the Excel file. ' + e.message; }
};
drawTable();
update();
