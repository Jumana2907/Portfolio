// Page behaviour: load statements, confirm matches and figures, show ratios, export.

var $ = function (id) { return document.getElementById(id); };
var statements = null; // { years, lines }
var mapping = [];
var years = [];        // column headings
var figures = {};      // { key: [text per year] }
var results = null;
var view = '';         // sheet being shown; '' means all sheets
var showEmpty = false; // show figure lines that have no data
var lastWarnings = [];
var STATEMENTS = { pl: 'Income statement', bs: 'Financial position', cf: 'Cash flow', eq: 'Equity', '': '' };
var DERIVABLE = { grossProfit: 1, operatingProfit: 1, dna: 1 };
var RATIO_ITEMS = {};  // items that feed a ratio are always shown
RATIOS.forEach(function (r) { itemsUsed(r).forEach(function (k) { RATIO_ITEMS[k] = true; }); });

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
    } else tr.append(element(tag || 'td', c));
  });
  return tr;
}

var label = function (key) { return ITEMS.find(function (i) { return i[0] === key; })[1]; };
var number = function (n) { return n.toLocaleString('en-US', { maximumFractionDigits: 2 }); };

function format(ratio, value) {
  if (value === null) return 'n/a';
  if (ratio.unit === '%') return (value * 100).toFixed(1) + '%';
  if (ratio.unit === 'x') return value.toFixed(2) + 'x';
  return value.toFixed(1) + ' days';
}

/* ---------- Reading files ---------- */
function parseCsv(text) {
  var rows = [], line = [], cell = '', quoted = false;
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
      line.push(cell); rows.push(line); line = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || line.length) { line.push(cell); rows.push(line); }
  return rows;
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
  if (/\.pdf$/i.test(file.name)) return readPdf(file);
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Use an .xlsx, .csv or .pdf file.');
  var buffer = await file.arrayBuffer();
  var book = new ExcelJS.Workbook();
  try { await book.xlsx.load(buffer); }
  catch (problem) {
    try { return await readXlsxLite(buffer); } // backup reader, used when the main one cannot open the file
    catch (second) { throw problem; }
  }
  return book.worksheets.map(function (sheet) {
    var rows = [];
    var width = sheet.columnCount; // read once: asking for it again for every cell is very slow
    sheet.eachRow(function (r) {
      var values = [];
      for (var c = 1; c <= width; c++) values.push(plainValue(r.getCell(c).value));
      rows.push(values);
    });
    return { name: sheet.name, rows: rows };
  });
}

function reset() {
  statements = null;
  results = null;
  ['match', 'figures', 'results', 'sheet-pick'].forEach(function (id) { $(id).hidden = true; });
  $('error').textContent = '';
  $('file-status').textContent = '';
}

var loaded = null;     // { name, sheets } for the file being read

function load(name, sheets) {
  reset();
  var usable = sheets.filter(function (s) { return readStatements([s]).lines.length; });
  if (!usable.length) throw new Error('No figures found. Check there is a year heading (such as 2025) above each figure column.');
  loaded = { name: name, sheets: usable, skipped: sheets.length - usable.length };
  // With several sheets, start with the ones named like a statement; the person can tick others.
  var exact = /^(statements? of )?(balance sheets?|financial position|profit (and|or|&) loss|p ?& ?l|income statements?|profit or loss( and other comprehensive income)?|cash ?flows?( statements?)?|cash flows?|changes in equity|equity|sofp|sopl|soci|soce|bs|is|cf)$/i;
  var chosen = usable.filter(function (s) { return exact.test(s.name.trim()); });
  if (!chosen.length) chosen = usable.filter(function (s) { return sectionOfText(s.name) || /equity/i.test(s.name); });
  if (!chosen.length) chosen = usable;
  setUpSheetPicker(chosen);
  process(chosen.map(function (s) { return s.name; }));
}

function setUpSheetPicker(chosen) {
  var box = $('sheet-pick-list');
  box.textContent = '';
  loaded.sheets.forEach(function (sheet) {
    var label = element('label', undefined, 'check');
    var input = element('input');
    input.type = 'checkbox';
    input.value = sheet.name;
    input.checked = chosen.indexOf(sheet) !== -1;
    input.onchange = function () {
      var names = [].filter.call(box.querySelectorAll('input'), function (i) { return i.checked; }).map(function (i) { return i.value; });
      if (names.length) process(names); else $('error').textContent = 'Tick at least one sheet.';
    };
    label.append(input, ' ' + sheet.name);
    box.append(label);
  });
  $('sheet-pick').hidden = loaded.sheets.length < 2;
}

function process(names) {
  var sheets = loaded.sheets.filter(function (s) { return names.indexOf(s.name) !== -1; });
  ['match', 'figures', 'results'].forEach(function (id) { $(id).hidden = true; });
  results = null;
  $('error').textContent = '';
  var read = readStatements(sheets);
  if (!read.lines.length) { $('error').textContent = 'No figures found in the ticked sheets.'; return; }
  statements = read;
  years = read.years.map(String);
  mapping = guessMapping(read.lines);
  var matched = mapping.filter(Boolean).length;
  $('file-status').textContent = loaded.name + ': ' + read.lines.length + ' lines read from ' + sheets.length + ' sheet' +
    (sheets.length === 1 ? '' : 's') + ', ' + matched + ' matched, years ' + years.join(', ') + '.';
  setUpSheetViews();
  drawMatches();
  fillFigures();
}

/* ---------- Choosing a sheet ---------- */
function sheetNames() {
  if (!statements) return [];
  return statements.lines.map(function (l) { return l.sheet; })
    .filter(function (name, i, all) { return all.indexOf(name) === i; });
}

function setUpSheetViews() {
  var names = sheetNames();
  view = '';
  document.querySelectorAll('.sheet-view').forEach(function (select) {
    select.textContent = '';
    select.add(new Option('All sheets', ''));
    names.forEach(function (name) { select.add(new Option(name, name)); });
    $(select.id + '-field').hidden = names.length < 2;
  });
}

function changeView(name) {
  view = name;
  document.querySelectorAll('.sheet-view').forEach(function (select) { select.value = name; });
  if (statements) drawMatches();
  if (results) drawRatios();
}

// A ratio belongs to one sheet only if every figure it needs was matched from that sheet.
function fromSheet(ratio, name) {
  return itemsUsed(ratio).every(function (key) {
    var matched = statements.lines.filter(function (_, i) { return mapping[i] === key; });
    return matched.length && matched.every(function (line) { return line.sheet === name; });
  });
}

/* ---------- Matching ---------- */
var optionList = null;
function itemOptions() {
  if (!optionList) {
    optionList = document.createDocumentFragment();
    optionList.append(new Option('Ignore', ''));
    GROUPS.forEach(function (g) {
      var group = document.createElement('optgroup');
      group.label = g[0];
      g[1].forEach(function (item) { group.append(new Option(item[1], item[0])); });
      optionList.append(group);
    });
  }
  return optionList.cloneNode(true);
}

function drawMatches() {
  var table = $('match-table');
  table.textContent = '';
  table.append(row(['Sheet', 'Statement', 'Line in your file'].concat(years, 'Read as'), 'th'));
  statements.lines.forEach(function (line, i) {
    if (view && line.sheet !== view) return;
    var select = element('select');
    select.setAttribute('aria-label', 'Match for ' + line.label);
    select.append(itemOptions());
    select.value = mapping[i];
    var values = years.map(function (y) { return y in line.values ? number(line.values[y]) : ''; });
    var tr = row([line.sheet, STATEMENTS[line.section || ''], line.label].concat(values, select), 'td', mapping[i] ? 'matched' : '');
    select.onchange = function () {
      mapping[i] = select.value;
      tr.className = select.value ? 'matched' : '';
      fillFigures();
    };
    table.append(tr);
  });
  $('match').hidden = false;
}

function fillFigures() {
  figures = {};
  var warnings = [];
  var matchedKeys = {};
  ITEMS.forEach(function (item) {
    var key = item[0];
    var matched = statements.lines.filter(function (_, i) { return mapping[i] === key; });
    if (matched.length) matchedKeys[key] = true;
    figures[key] = years.map(function (year) {
      var found = matched.filter(function (line) { return year in line.values; });
      if (!found.length) return '';
      var total = found.reduce(function (sum, line) {
        var v = line.values[year];
        return sum + (COSTS.indexOf(key) !== -1 ? Math.abs(v) : v);
      }, 0);
      return String(Math.round(total * 100) / 100);
    });
    if (matched.length > 1) {
      warnings.push(label(key) + ' adds ' + matched.length + ' lines: ' + matched.map(function (l) { return l.label; }).join(' + '));
    }
    if (!matched.length && RATIO_ITEMS[key] && !DERIVABLE[key]) warnings.push('No line matched to ' + label(key) + '.');
  });
  derive(matchedKeys).forEach(function (note) { warnings.push(note); });
  showEmpty = false;
  $('show-empty').checked = false;
  drawFigures(warnings);
}

// Fills gaps from other lines, only where nothing in the file was matched to that item.
function derive(matchedKeys) {
  var notes = [], made = {};
  var num = function (key, y) { return toNumber(figures[key][y]); };
  var put = function (key, y, value) {
    figures[key][y] = String(Math.round(value * 100) / 100);
    (made[key] = made[key] || []).push(years[y]);
  };
  years.forEach(function (_, y) {
    if (!matchedKeys.grossProfit && num('revenue', y) !== null && num('cogs', y) !== null) {
      put('grossProfit', y, num('revenue', y) - num('cogs', y));
    }
    var costs = ['sellingExpenses', 'adminExpenses', 'otherExpenses', 'impairment'];
    if (!matchedKeys.operatingProfit && num('grossProfit', y) !== null &&
        costs.concat('otherIncome').some(function (k) { return num(k, y) !== null; })) {
      put('operatingProfit', y, num('grossProfit', y) + (num('otherIncome', y) || 0) -
        costs.reduce(function (sum, k) { return sum + (num(k, y) || 0); }, 0));
    }
    if (!matchedKeys.dna && (num('cfDepreciation', y) !== null || num('cfAmortisation', y) !== null)) {
      put('dna', y, Math.abs((num('cfDepreciation', y) || 0) + (num('cfAmortisation', y) || 0)));
    }
  });
  var how = {
    grossProfit: 'revenue less cost of sales',
    operatingProfit: 'gross profit plus other income, less selling, administrative, other expenses and impairment',
    dna: 'depreciation plus amortisation from the cash flow'
  };
  Object.keys(made).forEach(function (key) {
    notes.push(label(key) + ' was worked out as ' + how[key] + ' (' + made[key].join(', ') + '). Check it.');
  });
  return notes;
}

/* ---------- Figures ---------- */
function hideResults() {
  results = null;
  $('results').hidden = true;
}

function drawFigures(warnings) {
  lastWarnings = warnings;
  hideResults();
  var table = $('figure-table');
  table.textContent = '';
  var headings = years.map(function (year, y) {
    if (statements) return year;
    var input = element('input');
    input.value = year;
    input.setAttribute('aria-label', 'Year ' + (y + 1));
    input.oninput = function () { years[y] = input.value; hideResults(); };
    return input;
  });
  table.append(row(['Figure'].concat(headings), 'th'));
  var group = '', shown = 0, heading = null;
  ITEMS.forEach(function (item) {
    var key = item[0];
    var hasData = figures[key].some(function (text) { return text.trim() !== ''; });
    if (!(showEmpty || hasData || RATIO_ITEMS[key])) return;
    shown++;
    if (item[2] !== group) {
      group = item[2];
      heading = element('tr', undefined, 'group');
      var cell = element('td', group);
      cell.colSpan = years.length + 1;
      heading.append(cell);
      table.append(heading);
    }
    var inputs = years.map(function (year, y) {
      var input = element('input');
      input.inputMode = 'decimal';
      input.value = figures[key][y];
      input.setAttribute('aria-label', item[1] + ' ' + year);
      input.oninput = function () { figures[key][y] = input.value; hideResults(); };
      return input;
    });
    table.append(row([item[1]].concat(inputs)));
  });
  $('figure-count').textContent = 'Showing ' + shown + ' of ' + ITEMS.length + ' lines.' +
    (shown < ITEMS.length ? ' Tick the box to show the rest and type in any figure.' : '');
  $('warnings').textContent = '';
  warnings.forEach(function (w) { $('warnings').append(element('li', w)); });
  $('figures').hidden = false;
}

/* ---------- Ratios ---------- */
function run() {
  $('error').textContent = '';
  var values = years.map(function (year, y) {
    var out = {};
    ITEMS.forEach(function (item) {
      var text = figures[item[0]][y].trim();
      if (text === '') return;
      var n = toNumber(text);
      if (n === null) throw new Error(item[1] + ' ' + year + ': "' + text + '" is not a number.');
      out[item[0]] = COSTS.indexOf(item[0]) !== -1 ? Math.abs(n) : n;
    });
    return out;
  });
  var table = RATIOS.map(function (ratio) {
    return values.map(function (v) { return calculate(ratio, v); });
  });
  if (table.every(function (r) { return r.every(function (v) { return v === null; }); })) {
    throw new Error('Enter some figures first.');
  }
  results = { values: values, ratios: table };
  drawRatios();
}

function drawRatios() {
  var table = $('ratio-table');
  table.textContent = '';
  table.append(row(['Ratio'].concat(years), 'th'));
  var group = '';
  var shown = 0;
  RATIOS.forEach(function (ratio, r) {
    if (view && !fromSheet(ratio, view)) return;
    shown++;
    if (ratio.group !== group) {
      group = ratio.group;
      var heading = element('tr', undefined, 'group');
      var cell = element('td', group);
      cell.colSpan = years.length + 1;
      heading.append(cell);
      table.append(heading);
    }
    var tr = element('tr');
    tr.append(element('td', ratio.name));
    results.ratios[r].forEach(function (value, y) {
      var flag = y > 0 && isSwing(ratio, value, results.ratios[r][y - 1]);
      tr.append(element('td', format(ratio, value), flag ? 'n flag' : 'n'));
    });
    table.append(tr);
  });
  $('sheet-note').textContent = view
    ? shown + ' of ' + RATIOS.length + ' ratios use only figures from "' + view + '". Choose All sheets to see the rest.'
    : '';
  $('results').hidden = false;
}

/* ---------- Excel download ---------- */
function styleHeader(sheet) {
  sheet.getRow(1).eachCell(function (cell) {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16233E' } };
  });
}

function buildWorkbook() {
  var book = new ExcelJS.Workbook();
  var ratios = book.addWorksheet('Ratios');
  var inputs = book.addWorksheet('Figures');

  inputs.addRow(['Figure'].concat(years));
  var rowOf = {}, group = '';
  ITEMS.forEach(function (item) {
    var key = item[0];
    if (!(RATIO_ITEMS[key] || results.values.some(function (v) { return key in v; }))) return;
    if (item[2] !== group) {
      group = item[2];
      inputs.addRow([group]).font = { bold: true, color: { argb: 'FF8A2432' } };
    }
    rowOf[key] = inputs.addRow([item[1]].concat(results.values.map(function (v) { return key in v ? v[key] : null; }))).number;
  });
  inputs.columns.forEach(function (c, i) { c.width = i ? 16 : 52; if (i) c.numFmt = '#,##0;(#,##0);0'; });
  styleHeader(inputs);

  ratios.addRow(['Ratio'].concat(years));
  var ratioGroup = '';
  RATIOS.forEach(function (ratio, r) {
    if (ratio.group !== ratioGroup) {
      ratioGroup = ratio.group;
      ratios.addRow([group]).font = { bold: true, color: { argb: 'FF8A2432' } };
    }
    var excelRow = ratios.addRow([ratio.name]);
    results.ratios[r].forEach(function (value, y) {
      var column = inputs.getColumn(y + 2).letter;
      var ref = function (expr) {
        return expr.replace(/[a-zA-Z]+/g, function (key) {
          return 'Figures!' + column + rowOf[key];
        });
      };
      var used = itemsUsed(ratio);
      var checks = ['COUNT(' + used.map(ref).join(',') + ')<' + used.length]
        .concat(ratio.positive.map(function (p) { return ref(p) + '<=0'; }));
      // Nested IFs, so a blank cell never reaches the arithmetic.
      var formula = checks.reduceRight(function (rest, check) { return 'IF(' + check + ',"n/a",' + rest + ')'; }, ref(ratio.expr));
      var cell = excelRow.getCell(y + 2);
      cell.value = { formula: formula, result: value === null ? 'n/a' : value };
      cell.numFmt = ratio.unit === '%' ? '0.0%' : ratio.unit === 'x' ? '0.00"x"' : '0.0" days"';
      cell.alignment = { horizontal: 'right' };
      if (y > 0 && isSwing(ratio, value, results.ratios[r][y - 1])) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3E4C8' } };
      }
    });
  });
  ratios.columns.forEach(function (c, i) { c.width = i ? 16 : 32; });
  styleHeader(ratios);

  if (statements) {
    var matches = book.addWorksheet('Line Matching');
    matches.addRow(['Sheet', 'Statement', 'Line in source file', 'Read as']);
    statements.lines.forEach(function (line, i) {
      matches.addRow([line.sheet, STATEMENTS[line.section || ''], line.label, mapping[i] ? label(mapping[i]) : 'Ignored']);
    });
    matches.columns.forEach(function (c, i) { c.width = [18, 20, 48, 48][i]; });
    styleHeader(matches);
  }
  return book;
}

async function download() {
  var buffer = await buildWorkbook().xlsx.writeBuffer();
  var link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  link.download = 'Ratio Analysis - ' + new Date().toISOString().slice(0, 10) + '.xlsx';
  link.click();
  setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
}

/* ---------- Wiring ---------- */
$('file').onchange = async function () {
  reset();
  var file = this.files[0];
  if (!file) return;
  try { load(file.name, await readFile(file)); }
  catch (err) { $('error').textContent = 'Could not read the file. ' + err.message; }
};
document.querySelectorAll('.sheet-view').forEach(function (select) {
  select.onchange = function () { changeView(select.value); };
});
$('show-empty').onchange = function () {
  showEmpty = this.checked;
  drawFigures(lastWarnings);
};
$('demo').onclick = function () {
  $('file').value = '';
  load('Sample company', [{ name: 'CSV', rows: parseCsv(SAMPLE_COMPANY) }]);
};
$('blank').onclick = function () {
  $('file').value = '';
  reset();
  setUpSheetViews();
  years = ['2023', '2024', '2025'];
  figures = {};
  ITEMS.forEach(function (item) { figures[item[0]] = ['', '', '']; });
  showEmpty = true;
  $('show-empty').checked = true;
  drawFigures([]);
};
$('run').onclick = function () {
  hideResults();
  try { run(); }
  catch (err) { $('error').textContent = err.message; $('error').scrollIntoView({ block: 'center' }); }
};
$('download').onclick = function () {
  download().catch(function (err) { $('error').textContent = 'Download failed. ' + err.message; });
};
