// Page behaviour: read the ledger, check column mapping, run the tests, show results, export.

var $ = function (id) { return document.getElementById(id); };
var book = null;      // { name, sheets: [{ name, rows }] }
var rows = [];        // rows of the chosen sheet
var headerRow = 0;    // index of the heading row
var columns = {};     // field key -> column index (-1 = none)
var built = null;     // entries built from the ledger
var results = null;
var used = null;      // settings used for the last run

function element(tag, text, className) {
  var e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

function row(cells, tag, className) {
  var tr = element('tr', undefined, className);
  cells.forEach(function (c) {
    if (c instanceof Node) {
      var td = element(tag || 'td');
      td.append(c);
      tr.append(td);
    } else if (c && typeof c === 'object') {
      var cell = element(tag || 'td', c.text, c.className);
      tr.append(cell);
    } else tr.append(element(tag || 'td', c));
  });
  return tr;
}

/* ---------- Reading files ---------- */
function parseCsv(text) {
  var out = [], line = [], cell = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (var i = 0; i < text.length; i++) {
    var c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { line.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      line.push(cell); out.push(line); line = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || line.length) { line.push(cell); out.push(line); }
  return out;
}

function plainValue(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date || typeof v !== 'object') return v;
  if (v.richText) return v.richText.map(function (part) { return part.text; }).join('');
  if ('result' in v) return plainValue(v.result);
  if ('text' in v) return plainValue(v.text);
  return '';
}

async function readFile(file) {
  if (/\.csv$/i.test(file.name)) return [{ name: 'CSV', rows: parseCsv(await file.text()) }];
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Use an .xlsx or .csv file.');
  var buffer = await file.arrayBuffer();
  var workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(buffer); }
  catch (problem) {
    try { return await readXlsxLite(buffer); } // backup reader for files the main one cannot open
    catch (second) { throw problem; }
  }
  return workbook.worksheets.map(function (sheet) {
    var out = [];
    var width = sheet.columnCount; // read once: asking again for every cell is very slow
    sheet.eachRow(function (r) {
      var values = [];
      for (var c = 1; c <= width; c++) values.push(plainValue(r.getCell(c).value));
      out.push(values);
    });
    return { name: sheet.name, rows: out };
  });
}

function reset() {
  built = null; results = null;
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
      first.textContent = v instanceof Date ? isoDate(v.getTime()) : String(v);
    };
    select.onchange = function () { columns[f[0]] = Number(select.value); show(); hideResults(); prepare(); };
    show();
    var tr = element('tr', undefined, columns[f[0]] >= 0 ? 'matched' : '');
    tr.append(element('td', f[1] + (f[2] ? ' *' : '')));
    var td = element('td'); td.append(select); tr.append(td); tr.append(first);
    table.append(tr);
  });
  prepare();
}

function hideResults() { $('results').hidden = true; results = null; }

// Builds the entries from the current mapping and shows or hides the later steps.
function prepare() {
  var missing = [];
  if (columns.entry < 0) missing.push('an entry number');
  if (columns.date < 0) missing.push('a posting date');
  if (columns.account < 0) missing.push('an account');
  if (columns.debit < 0 && columns.credit < 0 && columns.amount < 0) missing.push('debit and credit columns (or an amount column)');
  var list = $('problems');
  list.textContent = '';
  if (missing.length) {
    list.append(element('li', 'Still needed: ' + missing.join(', ') + '.'));
    $('settings').hidden = true; $('results').hidden = true; $('map').hidden = false;
    $('file-status').textContent = book.name + ': ' + (rows.length - headerRow - 1) + ' rows read.';
    return;
  }
  built = buildEntries(rows, headerRow, columns, $('date-order').value === 'day');
  built.problems.forEach(function (p) { list.append(element('li', p)); });
  if (!built.entries.length) {
    list.append(element('li', 'No entries could be built. Check the heading row number and the entry number column.'));
    $('settings').hidden = true; $('map').hidden = false;
    return;
  }
  $('file-status').textContent = book.name + ': ' + built.entries.length.toLocaleString() + ' entries from ' + built.lines.length.toLocaleString() + ' lines.';
  $('map').hidden = false; $('settings').hidden = false;
  fillHolidays();
}

// Fixed-date UAE holidays for each year in the file. The Islamic holidays move every year, so they are left to the person.
function fillHolidays() {
  var years = {};
  built.entries.forEach(function (e) { if (e.date !== null) years[new Date(e.date).getUTCFullYear()] = 1; });
  var existing = $('s-holidays').dataset.years;
  var key = Object.keys(years).join(',');
  if (existing === key) return;
  $('s-holidays').dataset.years = key;
  var out = [];
  Object.keys(years).forEach(function (y) { out.push(y + '-01-01', y + '-12-02', y + '-12-03'); });
  $('s-holidays').value = out.join('\n');
}

/* ---------- Settings ---------- */
function numberOf(id) { var n = Number($(id).value); return isFinite(n) ? n : 0; }

function readSettings() {
  var s = defaultSettings();
  s.limit = numberOf('s-limit'); s.nearPct = numberOf('s-near'); s.materiality = numberOf('s-material'); s.highRisk = Math.max(1, numberOf('s-high'));
  s.roundBase = Math.max(1, numberOf('s-roundbase')); s.roundMin = numberOf('s-roundmin');
  s.afterStart = numberOf('s-afterstart'); s.afterEnd = numberOf('s-afterend'); s.backdatedDays = numberOf('s-backdays');
  s.rareUser = numberOf('s-rareuser'); s.rareAccount = numberOf('s-rareaccount'); s.pairMax = numberOf('s-pair');
  s.periodType = $('s-period').value; s.fyeMonth = Number($('s-fye').value); s.periodDays = numberOf('s-perdays');
  s.weekend = [].filter.call(document.querySelectorAll('.weekend'), function (c) { return c.checked; }).map(function (c) { return Number(c.value); });
  var bad = [];
  s.holidays = $('s-holidays').value.split(/\n/).map(function (t) { return t.trim(); }).filter(Boolean).map(function (t) {
    var d = parseDate(t, $('date-order').value === 'day');
    if (!d) bad.push(t);
    return d ? d.ts : null;
  }).filter(function (t) { return t !== null; });
  s.badHolidays = bad;
  s.keywords = $('s-keywords').value.toLowerCase().split(/[,\n]/).map(function (t) { return t.trim(); }).filter(Boolean);
  return s;
}

function drawTestList() {
  var box = $('test-list');
  box.textContent = '';
  TESTS.forEach(function (t) {
    var label = element('label', undefined, 'test-row');
    var input = element('input');
    input.type = 'checkbox'; input.checked = true; input.dataset.id = t.id;
    var text = element('div');
    text.append(element('b', t.name), element('span', t.why));
    label.append(input, text);
    box.append(label);
  });
}

/* ---------- Results ---------- */
function showResults() {
  var s = readSettings();
  if (s.badHolidays.length) { $('error').textContent = 'These holiday dates were not understood and were ignored: ' + s.badHolidays.join(', ') + '.'; }
  else $('error').textContent = '';
  var enabled = {};
  [].forEach.call(document.querySelectorAll('#test-list input'), function (i) { enabled[i.dataset.id] = i.checked; });
  used = { settings: s, enabled: enabled };
  results = runTests(built, s, enabled);

  var high = results.flagged.filter(function (e) { return results.scores[e.id] >= s.highRisk; });
  var total = built.entries.reduce(function (sum, e) { return sum + e.amount; }, 0);
  var stats = $('stats');
  stats.textContent = '';
  [[built.entries.length.toLocaleString(), 'entries tested'], [results.flagged.length.toLocaleString(), 'entries flagged by at least one test'],
   [high.length.toLocaleString(), 'high risk (score ' + s.highRisk + ' or more)'], [money(total), 'total value of entries']].forEach(function (x) {
    var box = element('div', undefined, 'stat');
    box.append(element('b', x[0]), element('span', x[1]));
    stats.append(box);
  });

  var notRun = $('notrun');
  notRun.textContent = '';
  TESTS.forEach(function (t) {
    if (results.notRun[t.id] && results.notRun[t.id] !== 'Switched off.') notRun.append(element('li', t.name + ' was not run. ' + results.notRun[t.id]));
  });
  if (results.gaps.ran && results.gaps.missing.length) {
    notRun.append(element('li', 'Entry numbers run from ' + results.gaps.min + ' to ' + results.gaps.max + ' but ' + results.gaps.missing.length + ' are missing' +
      (results.gaps.missing.length <= 10 ? ' (' + results.gaps.missing.join(', ') + ')' : '') + '. Ask why: deleted entries or an incomplete extract.'));
  }

  var table = $('test-table');
  table.textContent = '';
  table.append(row(['Test', 'Entries flagged', 'What it looks for'], 'th'));
  TESTS.forEach(function (t) {
    var f = results.flags[t.id];
    table.append(row([t.name, { text: f ? String(Object.keys(f).length) : 'not run', className: 'n' }, { text: t.why, className: 'wrap' }]));
  });

  var filter = $('filter');
  filter.textContent = '';
  filter.add(new Option('All flagged entries (' + results.flagged.length + ')', 'all'));
  filter.add(new Option('High risk only (' + high.length + ')', 'high'));
  TESTS.forEach(function (t) {
    if (results.flags[t.id]) filter.add(new Option(t.name + ' (' + Object.keys(results.flags[t.id]).length + ')', t.id));
  });
  filter.value = high.length ? 'high' : 'all';
  drawEntries();
  $('results').hidden = false;
  $('results').scrollIntoView({ behavior: 'smooth' });
}

function drawEntries() {
  var s = used.settings, mode = $('filter').value;
  var list = results.flagged.filter(function (e) {
    if (mode === 'all') return true;
    if (mode === 'high') return results.scores[e.id] >= s.highRisk;
    return results.flags[mode][e.id] !== undefined;
  });
  var shown = list.slice(0, 300);
  $('filter-note').textContent = list.length ? 'Showing ' + shown.length + ' of ' + list.length + '. The Excel file has all of them.' : 'No entries.';
  var table = $('entry-table');
  table.textContent = '';
  table.append(row(['Entry', 'Posting date', 'Posted by', 'Description', 'Amount', 'Score', 'What was found'], 'th'));
  shown.forEach(function (e) {
    var reasons = mode === 'all' || mode === 'high' ? results.failed[e.id].map(function (id) { return results.flags[id][e.id]; }) : [results.flags[mode][e.id]];
    table.append(row([e.id, dateText(e.date), e.user, e.description, { text: money(e.amount), className: 'n' }, { text: String(results.scores[e.id]), className: 'n' }, { text: reasons.join('; '), className: 'wrap' }],
      'td', results.scores[e.id] >= s.highRisk ? 'high' : ''));
  });
}

/* ---------- Excel ---------- */
function styleHeader(sheet) {
  sheet.getRow(1).eachCell(function (cell) {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16233E' } };
  });
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

function dateValue(ts) { return ts === null || ts === undefined ? null : new Date(ts); }

function entrySheet(workbook, name, entries, reasonOf, scoreOf) {
  var sheet = workbook.addWorksheet(name);
  sheet.addRow(['Entry', 'Posting date', 'Date entered', 'Posted by', 'Description', 'Amount', 'Score', 'What was found']);
  entries.forEach(function (e) {
    sheet.addRow([e.id, dateValue(e.date), dateValue(e.created), e.user, e.description, e.amount, scoreOf ? scoreOf(e) : null, reasonOf(e)]);
  });
  if (!entries.length) sheet.addRow(['No exceptions']);
  [14, 14, 14, 16, 40, 16, 8, 80].forEach(function (w, i) { sheet.getColumn(i + 1).width = w; });
  sheet.getColumn(2).numFmt = 'dd-mmm-yyyy'; sheet.getColumn(3).numFmt = 'dd-mmm-yyyy'; sheet.getColumn(6).numFmt = '#,##0.00';
  styleHeader(sheet);
  return sheet;
}

function buildWorkbook() {
  var s = used.settings, r = results;
  var workbook = new ExcelJS.Workbook();
  var dates = built.entries.map(function (e) { return e.date; }).filter(function (d) { return d !== null; });
  var high = r.flagged.filter(function (e) { return r.scores[e.id] >= s.highRisk; });
  var allReasons = function (e) { return r.failed[e.id].map(function (id) { return r.flags[id][e.id]; }).join('; '); };

  var summary = workbook.addWorksheet('Summary');
  summary.addRow(['Journal entry testing']);
  summary.getRow(1).font = { bold: true, size: 14 };
  summary.addRow(['File', book.name]);
  summary.addRow(['Entries tested', built.entries.length]);
  summary.addRow(['Lines tested', built.lines.length]);
  summary.addRow(['Total value of entries', built.entries.reduce(function (sum, e) { return sum + e.amount; }, 0)]);
  summary.addRow(['Posting dates', dates.length ? dateText(Math.min.apply(null, dates)) + ' to ' + dateText(Math.max.apply(null, dates)) : '']);
  summary.addRow(['Entries flagged', r.flagged.length]);
  summary.addRow(['High risk (score ' + s.highRisk + ' or more)', high.length]);
  summary.addRow([]);
  var head = summary.addRow(['Test', 'Entries flagged', 'Result']);
  head.font = { bold: true };
  TESTS.forEach(function (t) {
    var f = r.flags[t.id];
    summary.addRow([t.name, f ? Object.keys(f).length : null, f ? (Object.keys(f).length ? 'Exceptions found' : 'No exceptions') : 'Not run: ' + r.notRun[t.id]]);
  });
  if (r.gaps.ran) summary.addRow(['Gaps in entry numbers', r.gaps.missing.length, r.gaps.missing.length ? 'See the Number gaps sheet' : 'No gaps']);
  summary.addRow([]);
  summary.addRow(['Flagged entries are exceptions to follow up, not conclusions. Each needs an explanation and supporting evidence.']);
  [46, 18, 60].forEach(function (w, i) { summary.getColumn(i + 1).width = w; });
  summary.getCell('B5').numFmt = '#,##0.00';

  var params = workbook.addWorksheet('Parameters');
  params.addRow(['Setting', 'Value']);
  [['Approval limit', s.limit || 'not used'], ['"Just below" band (%)', s.nearPct], ['Materiality', s.materiality || 'not used'], ['High risk score', s.highRisk],
   ['Round amount: multiple of', s.roundBase], ['Round amount: minimum', s.roundMin], ['Unusual time window', s.afterStart + ':00 to ' + s.afterEnd + ':00'],
   ['Back-dated: more than (days)', s.backdatedDays], ['Infrequent user: at most (entries)', s.rareUser], ['Rare account: at most (lines)', s.rareAccount],
   ['Rare account pair: at most (entries)', s.pairMax], ['Period end', { year: 'Year-end only', quarter: 'Quarter-ends', month: 'Every month-end' }[s.periodType]],
   ['Financial year ends in month', s.fyeMonth], ['Period end: days before', s.periodDays],
   ['Weekend days', s.weekend.map(function (d) { return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]; }).join(', ')],
   ['Public holidays', s.holidays.map(dateText).join(', ')], ['Vague description words', s.keywords.join(', ')]
  ].forEach(function (x) { params.addRow(x); });
  params.getColumn(1).width = 40; params.getColumn(2).width = 90; styleHeader(params);

  entrySheet(workbook, 'High Risk', high, allReasons, function (e) { return r.scores[e.id]; });
  entrySheet(workbook, 'All Flagged', r.flagged, allReasons, function (e) { return r.scores[e.id]; });
  TESTS.forEach(function (t, i) {
    var f = r.flags[t.id];
    if (!f) return;
    var list = Object.keys(f).map(function (id) { return r.byId[id]; }).sort(function (a, b) { return b.amount - a.amount; });
    entrySheet(workbook, ('T' + (i + 1) + ' ' + t.name).slice(0, 31), list, function (e) { return f[e.id]; }, function (e) { return r.scores[e.id]; });
  });

  if (r.gaps.ran && r.gaps.missing.length) {
    var gaps = workbook.addWorksheet('Number Gaps');
    gaps.addRow(['Missing entry number']);
    r.gaps.missing.forEach(function (n) { gaps.addRow([n]); });
    gaps.getColumn(1).width = 24; styleHeader(gaps);
  }

  var lines = workbook.addWorksheet('Flagged Lines');
  lines.addRow(['Entry', 'Score', 'Row in file', 'Posting date', 'Account', 'Account name', 'Description', 'Debit', 'Credit', 'Posted by']);
  var count = 0;
  r.flagged.forEach(function (e) {
    e.lines.forEach(function (l) {
      if (count++ < 50000) lines.addRow([e.id, r.scores[e.id], l.row, dateValue(l.date), l.account, l.accountName, l.description, l.debit || null, l.credit || null, l.user]);
    });
  });
  [14, 8, 12, 14, 14, 28, 40, 16, 16, 16].forEach(function (w, i) { lines.getColumn(i + 1).width = w; });
  lines.getColumn(4).numFmt = 'dd-mmm-yyyy'; lines.getColumn(8).numFmt = '#,##0.00'; lines.getColumn(9).numFmt = '#,##0.00';
  styleHeader(lines);
  return workbook;
}

async function download() {
  var buffer = await buildWorkbook().xlsx.writeBuffer();
  var link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  link.download = 'JE Testing Working Paper.xlsx';
  link.click();
  URL.revokeObjectURL(link.href);
}

/* ---------- Wiring ---------- */
['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].forEach(function (m, i) { $('s-fye').add(new Option(m, i + 1)); });
$('s-fye').value = 12;
$('s-keywords').value = defaultSettings().keywords.join(', ');
drawTestList();

$('file').onchange = async function () {
  var file = this.files[0];
  if (!file) return;
  try { load(file.name, await readFile(file)); }
  catch (e) { reset(); $('error').textContent = 'Could not read the file. ' + e.message; }
};
$('demo').onclick = function () {
  try {
    $('file').value = '';
    load('Sample ledger', [{ name: 'GL', rows: parseCsv(SAMPLE_GL) }]);
    $('s-limit').value = 100000; $('s-material').value = 450000;
  } catch (e) { $('error').textContent = e.message; }
};
$('sheet').onchange = chooseSheet;
$('header-row').onchange = function () {
  headerRow = Math.max(0, Math.min(rows.length - 1, Number(this.value) - 1 || 0));
  drawMap(true);
};
$('date-order').onchange = function () { hideResults(); if (book) prepare(); };
$('run').onclick = function () { try { showResults(); } catch (e) { $('error').textContent = 'Something went wrong: ' + e.message; } };
$('filter').onchange = drawEntries;
$('download').onclick = download;
