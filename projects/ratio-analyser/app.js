// Page behaviour: load statements, confirm matches and figures, show ratios, export.

var $ = function (id) { return document.getElementById(id); };
var statements = null; // { years, lines }
var mapping = [];
var years = [];        // column headings
var figures = {};      // { key: [text per year] }
var results = null;
var view = '';         // sheet being shown; '' means all sheets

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
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Use an .xlsx or .csv file.');
  var book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  return book.worksheets.map(function (sheet) {
    var rows = [];
    sheet.eachRow(function (r) {
      var values = [];
      for (var c = 1; c <= sheet.columnCount; c++) values.push(plainValue(r.getCell(c).value));
      rows.push(values);
    });
    return { name: sheet.name, rows: rows };
  });
}

function reset() {
  statements = null;
  results = null;
  ['match', 'figures', 'results'].forEach(function (id) { $(id).hidden = true; });
  $('error').textContent = '';
  $('file-status').textContent = '';
}

function load(name, sheets) {
  reset();
  var read = readStatements(sheets);
  if (!read.lines.length) throw new Error('No figures found. Check there is a year heading (such as 2025) above each figure column.');
  statements = read;
  years = read.years.map(String);
  mapping = guessMapping(read.lines);
  var matched = mapping.filter(Boolean).length;
  $('file-status').textContent = name + ': ' + read.lines.length + ' lines read, ' + matched + ' matched, years ' + years.join(', ') + '.';
  setUpSheetViews();
  drawMatches();
  fillFigures();

  var skipped = sheets.filter(function (s) { return !readStatements([s]).lines.length; }).map(function (s) { return s.name; });
  if (skipped.length) $('file-status').textContent += ' Skipped (no year headings or figures): ' + skipped.join(', ') + '.';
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
function drawMatches() {
  var table = $('match-table');
  table.textContent = '';
  table.append(row(['Sheet', 'Line in your file'].concat(years, 'Read as'), 'th'));
  statements.lines.forEach(function (line, i) {
    if (view && line.sheet !== view) return;
    var select = element('select');
    select.setAttribute('aria-label', 'Match for ' + line.label);
    select.add(new Option('Ignore', ''));
    ITEMS.forEach(function (item) { select.add(new Option(item[1], item[0])); });
    select.value = mapping[i];
    var values = years.map(function (y) { return y in line.values ? number(line.values[y]) : ''; });
    var tr = row([line.sheet, line.label].concat(values, select), 'td', mapping[i] ? 'matched' : '');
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
  ITEMS.forEach(function (item) {
    var key = item[0];
    var matched = statements.lines.filter(function (_, i) { return mapping[i] === key; });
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
    if (!matched.length) warnings.push('No line matched to ' + label(key) + '.');
  });
  drawFigures(warnings);
}

/* ---------- Figures ---------- */
function hideResults() {
  results = null;
  $('results').hidden = true;
}

function drawFigures(warnings) {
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
  ITEMS.forEach(function (item) {
    var inputs = years.map(function (year, y) {
      var input = element('input');
      input.inputMode = 'decimal';
      input.value = figures[item[0]][y];
      input.setAttribute('aria-label', item[1] + ' ' + year);
      input.oninput = function () { figures[item[0]][y] = input.value; hideResults(); };
      return input;
    });
    table.append(row([item[1]].concat(inputs)));
  });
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
  ITEMS.forEach(function (item) {
    inputs.addRow([item[1]].concat(results.values.map(function (v) { return item[0] in v ? v[item[0]] : null; })));
  });
  inputs.columns.forEach(function (c, i) { c.width = i ? 16 : 36; if (i) c.numFmt = '#,##0;(#,##0);0'; });
  styleHeader(inputs);

  ratios.addRow(['Ratio'].concat(years));
  var group = '';
  RATIOS.forEach(function (ratio, r) {
    if (ratio.group !== group) {
      group = ratio.group;
      ratios.addRow([group]).font = { bold: true, color: { argb: 'FF8A2432' } };
    }
    var excelRow = ratios.addRow([ratio.name]);
    results.ratios[r].forEach(function (value, y) {
      var column = inputs.getColumn(y + 2).letter;
      var ref = function (expr) {
        return expr.replace(/[a-zA-Z]+/g, function (key) {
          return 'Figures!' + column + (ITEMS.findIndex(function (i) { return i[0] === key; }) + 2);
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
    matches.addRow(['Sheet', 'Line in source file', 'Read as']);
    statements.lines.forEach(function (line, i) {
      matches.addRow([line.sheet, line.label, mapping[i] ? label(mapping[i]) : 'Ignored']);
    });
    matches.columns.forEach(function (c, i) { c.width = [18, 48, 34][i]; });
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
