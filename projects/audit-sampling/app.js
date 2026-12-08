// Page behaviour: read the file, draw the sample, show it and export it.

var $ = function (id) { return document.getElementById(id); };
var method = 'mus';
var data = null;       // { fileName, headers, rows, sheets }
var workbook = null;   // { fileName, sheets: [{ name, table }] }
var workpaper = null;  // list of sheets for the Excel download
var intervalTyped = false;

var money = function (n) {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/* ---------- Reading files ---------- */
function parseCsv(text) {
  var rows = [], row = [], cell = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (var i = 0; i < text.length; i++) {
    var c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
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

function setData(fileName, table) {
  // table: [{ number, values }] including the heading row
  var filled = table.filter(function (r) {
    return r.values.some(function (v) { return String(v).trim() !== ''; });
  });
  if (filled.length < 2) throw new Error('The file needs a heading row and at least one record.');
  var headers = [];
  for (var i = 0; i < filled[0].values.length; i++) {
    var name = String(filled[0].values[i] || '').trim() || 'Column ' + (i + 1);
    var unique = name, n = 2;
    while (headers.indexOf(unique) !== -1) unique = name + ' ' + n++;
    headers.push(unique);
  }
  data = { fileName: fileName, headers: headers, rows: filled.slice(1) };
  fillColumns();
  $('file-status').textContent = fileName + ': ' + data.rows.length + ' records loaded.';
}

/* ---------- Choosing a sheet ---------- */
var ALL_SHEETS = 'all';

function headingRow(table) {
  return table.find(function (r) {
    return r.values.some(function (v) { return String(v).trim() !== ''; });
  });
}

// Stacks every sheet into one table. Columns are matched by heading, and a Sheet column is added.
function combineSheets(sheets) {
  var filled = sheets.filter(function (s) { return headingRow(s.table); });
  if (!filled.length) throw new Error('The workbook is empty.');
  var clean = function (v) { return String(v).trim().toLowerCase(); };
  var names = function (values) {
    var list = values.map(clean);
    while (list.length && !list[list.length - 1]) list.pop();
    return list;
  };
  var first = headingRow(filled[0].table);
  var wanted = names(first.values);
  var combined = [{ number: first.number, values: first.values.slice(0, wanted.length).concat('Sheet') }];
  filled.forEach(function (sheet) {
    var heading = headingRow(sheet.table);
    var found = names(heading.values);
    var order = wanted.map(function (name) { return found.indexOf(name); });
    if (found.length !== wanted.length || order.indexOf(-1) !== -1) {
      throw new Error('Sheet "' + sheet.name + '" has different column headings from "' + filled[0].name + '". Pick one sheet, or make the headings match.');
    }
    sheet.table.slice(sheet.table.indexOf(heading) + 1).forEach(function (r) {
      if (!r.values.some(function (v) { return String(v).trim() !== ''; })) return;
      combined.push({ number: r.number, values: order.map(function (i) { return r.values[i]; }).concat(sheet.name) });
    });
  });
  return { table: combined, used: filled.map(function (s) { return s.name; }) };
}

function useSheet() {
  clearResults();
  data = null;
  $('file-status').textContent = '';
  var choice = $('sheet').value;
  var picked = choice === ALL_SHEETS
    ? combineSheets(workbook.sheets)
    : { table: workbook.sheets[choice].table, used: [workbook.sheets[choice].name] };
  setData(workbook.fileName, picked.table);
  data.sheets = picked.used;
  if (workbook.sheets.length > 1) {
    $('file-status').textContent = workbook.fileName + ': ' + data.rows.length + ' records loaded from ' +
      picked.used.join(', ') + ' (' + picked.used.length + ' of ' + workbook.sheets.length + ' sheets).';
  }
}

function hideSheetChoice() {
  workbook = null;
  $('sheet-field').hidden = true;
}

function fillColumns() {
  ['id-col', 'amount-col'].forEach(function (id) {
    var select = $(id);
    select.textContent = '';
    data.headers.forEach(function (h, i) { select.add(new Option(h, i)); });
  });
  var guess = data.headers.findIndex(function (h) { return /amount|value|balance|aed/i.test(h); });
  $('amount-col').value = guess === -1 ? data.headers.length - 1 : guess;
  setMethod(method);
}

async function readFile(file) {
  if (/\.csv$/i.test(file.name)) {
    var lines = parseCsv(await file.text());
    return setData(file.name, lines.map(function (values, i) { return { number: i + 1, values: values }; }));
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Use an .xlsx or .csv file.');
  var book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  var sheets = book.worksheets.map(function (sheet) {
    var table = [];
    sheet.eachRow(function (row, number) {
      var values = [];
      for (var c = 1; c <= sheet.columnCount; c++) values.push(plainValue(row.getCell(c).value));
      table.push({ number: number, values: values });
    });
    return { name: sheet.name, table: table };
  });
  workbook = { fileName: file.name, sheets: sheets };
  var select = $('sheet');
  select.textContent = '';
  sheets.forEach(function (s, i) { select.add(new Option(s.name, i)); });
  if (sheets.length > 1) select.add(new Option('All sheets combined', ALL_SHEETS));
  $('sheet-field').hidden = sheets.length < 2;
  useSheet();
}

function clearResults() {
  workpaper = null;
  $('results').hidden = true;
  $('error').textContent = '';
}

/* ---------- Inputs ---------- */
function setMethod(next) {
  method = next;
  ['mus', 'random'].forEach(function (m) {
    $('tab-' + m).classList.toggle('primary', m === method);
    $('tab-' + m).setAttribute('aria-pressed', String(m === method));
    $(m + '-inputs').hidden = m !== method;
  });
  $('amount-label').textContent = method === 'mus' ? 'Amount column' : 'Amount column (for totals)';
  clearResults();
}

function updateInterval() {
  if (intervalTyped) return;
  var pm = toNumber($('pm').value);
  $('interval').value = pm > 0 ? money(Math.round(pm / Number($('factor').value) * 100) / 100) : '';
}

function randomInteger(max) {
  var buffer = new Uint32Array(2);
  crypto.getRandomValues(buffer);
  return (buffer[0] * 2097152 + (buffer[1] >>> 11)) % max;
}

/* ---------- Building the working paper ---------- */
function recordSheet(name, items, extraHeaders, extraValues) {
  return {
    name: name,
    headers: ['Source row'].concat(data.headers, extraHeaders || []),
    rows: items.map(function (item) {
      var row = item.row || item;
      var amountIndex = Number($('amount-col').value);
      var values = row.values.map(function (v, i) {
        // CSV amounts arrive as text, so store them as numbers for Excel.
        var n = i === amountIndex ? toNumber(v) : null;
        return n === null ? v : n;
      });
      return [row.number].concat(values, extraValues ? extraValues(item) : []);
    })
  };
}

function statisticsSheet(amountIndex) {
  var s = fieldStatistics(data.rows, amountIndex);
  return {
    name: 'Field Statistics',
    headers: ['Statistic', data.headers[amountIndex]],
    rows: [
      ['Records', s.records], ['Numeric records', s.numeric], ['Non-numeric or blank', s.nonNumeric],
      ['Positive items', s.positiveCount], ['Negative items', s.negativeCount], ['Zero items', s.zeroCount],
      ['Net total', s.total], ['Positive total', s.positiveTotal], ['Negative total', s.negativeTotal],
      ['Minimum', s.minimum], ['Maximum', s.maximum], ['Average', s.average],
      ['Standard deviation', s.standardDeviation]
    ]
  };
}

function historySheet(entries) {
  return {
    name: 'Sampling History',
    headers: ['Detail', 'Value'],
    rows: [
      ['Run on', new Date().toLocaleString('en-GB')],
      ['Source file', data.fileName],
      ['Sheets used', data.sheets ? data.sheets.join(', ') : 'Not applicable (CSV or sample data)'],
      ['Records read', data.rows.length]
    ].concat(entries)
  };
}

function sumFils(items) {
  return items.reduce(function (sum, item) { return sum + (item.fils || 0); }, 0);
}

function runMus() {
  var amountIndex = Number($('amount-col').value);
  var pm = toNumber($('pm').value);
  var interval = toNumber($('interval').value);
  if (!(pm > 0)) throw new Error('Enter performance materiality above zero.');
  if (!(interval >= 0.01)) throw new Error('Enter a sampling interval above zero.');

  var start = toNumber($('start').value);
  if ($('start').value.trim() === '') start = (randomInteger(Math.round(interval * 100)) + 1) / 100;
  else if (!(start >= 0.01 && start <= interval)) throw new Error('Random start must be between 0.01 and the interval.');

  var r = monetaryUnitSample(data.rows, amountIndex, pm, interval, start);
  if (!r.highValue.length && !r.remaining.length) throw new Error('No positive amounts in this column. Check the column.');

  var highTotal = sumFils(r.highValue) / 100;
  var remainingTotal = r.remainingTotal / 100;
  var excludedTotal = sumFils(r.excluded) / 100;
  var sampleTotal = sumFils(r.sample) / 100;
  var positiveTotal = (sumFils(r.highValue) + r.remainingTotal) / 100;
  var coverage = (highTotal + sampleTotal) / positiveTotal;
  var netTotal = fieldStatistics(data.rows, amountIndex).total;

  var warnings = [];
  if (interval > pm) warnings.push('The interval is larger than performance materiality. Check this is intended.');
  if (r.excluded.length) warnings.push(r.excluded.length + ' zero, negative or non-numeric item(s) are outside the MUS population. Test them separately.');
  var repeats = r.points - r.sample.length;
  if (repeats) warnings.push(repeats + ' selection point(s) fell on an item already picked, so it is listed once.');
  if (data.rows.some(function (row) { return row.values.some(function (v) { return /^(grand )?total$/i.test(String(v).trim()); }); })) {
    warnings.push('A row is labelled "Total". Remove total rows from the file and run again.');
  }

  var sheets = [
    recordSheet('Sample', r.sample, ['Selection point', 'Cumulative amount', 'Hits'], function (item) {
      return [item.point / 100, item.cumulative / 100, item.hits];
    }),
    recordSheet('High Value', r.highValue),
    statisticsSheet(amountIndex),
    historySheet([
      ['Method', 'Monetary unit sampling, fixed interval'],
      ['Amount column', data.headers[amountIndex]],
      ['Performance materiality', pm],
      ['High value rule', 'Amount equal to or above performance materiality'],
      ['Confidence factor', intervalTyped ? 'Not used (interval entered manually)' : Number($('factor').value)],
      ['Sampling interval', interval],
      ['Random start', start],
      ['Expected sample size', Math.ceil(remainingTotal / interval)],
      ['Selection points', r.points],
      ['Items selected', r.sample.length],
      ['High value items', r.highValue.length]
    ]),
    {
      name: 'Control Total',
      headers: ['Line', 'Items', 'AED'],
      rows: [
        ['High value items', r.highValue.length, highTotal],
        ['Sampling population', r.remaining.length, remainingTotal],
        ['Zero, negative and non-numeric', r.excluded.length, excludedTotal],
        ['Total of the three lines', { formula: 'SUM(B2:B4)', result: data.rows.length }, { formula: 'SUM(C2:C4)', result: netTotal }],
        ['Population per source file', data.rows.length, netTotal],
        ['Difference', { formula: 'B5-B6', result: 0 }, { formula: 'ROUND(C5-C6,2)', result: 0 }],
        [],
        ['Sample value', r.sample.length, sampleTotal],
        ['Coverage of positive value (%)', '', Math.round(coverage * 10000) / 100]
      ]
    }
  ];
  if (r.excluded.length) sheets.push(recordSheet('Excluded', r.excluded));

  return {
    sheets: sheets,
    warnings: warnings,
    stats: [
      [r.sample.length, 'Items sampled'],
      [r.highValue.length, 'High value items'],
      [money(interval), 'Interval (AED)'],
      [money(start), 'Random start'],
      [money(remainingTotal), 'Sampling population (AED)'],
      [(coverage * 100).toFixed(1) + '%', 'Value coverage']
    ],
    preview: ['Sample', 'High Value']
  };
}

function runRandom() {
  var amountIndex = Number($('amount-col').value);
  var count = toNumber($('count').value);
  if (!(Number.isInteger(count) && count >= 1 && count <= data.rows.length)) {
    throw new Error('Enter a whole number between 1 and ' + data.rows.length + '.');
  }
  var seed = toNumber($('seed').value);
  if ($('seed').value.trim() === '') seed = randomInteger(1000000) + 1;
  else if (!(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295)) throw new Error('Seed must be a whole number up to 4294967295.');

  var picked = randomSample(data.rows, count, seed);
  var items = function (rows) {
    return rows.map(function (row) {
      var n = toNumber(row.values[amountIndex]);
      return { fils: n === null ? 0 : toFils(n) };
    });
  };
  var allTotal = sumFils(items(data.rows)) / 100;
  var pickedTotal = sumFils(items(picked)) / 100;

  return {
    sheets: [
      recordSheet('Sample', picked),
      statisticsSheet(amountIndex),
      historySheet([
        ['Method', 'Simple random sampling without replacement'],
        ['Items selected', count],
        ['Seed', seed]
      ]),
      {
        name: 'Control Total',
        headers: ['Line', 'Items', data.headers[amountIndex]],
        rows: [
          ['Selected', count, pickedTotal],
          ['Not selected', data.rows.length - count, Math.round((allTotal - pickedTotal) * 100) / 100],
          ['Total of the two lines', { formula: 'B2+B3', result: data.rows.length }, { formula: 'C2+C3', result: allTotal }],
          ['Population per source file', data.rows.length, allTotal],
          ['Difference', { formula: 'B4-B5', result: 0 }, { formula: 'ROUND(C4-C5,2)', result: 0 }]
        ]
      }
    ],
    warnings: [],
    stats: [[count, 'Items selected'], [data.rows.length, 'Population'], [seed, 'Seed']],
    preview: ['Sample']
  };
}

/* ---------- Showing results ---------- */
function element(tag, text, className) {
  var e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

function display(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value;
}

function show(result) {
  $('stats').textContent = '';
  result.stats.forEach(function (s) {
    var box = element('div', undefined, 'stat');
    box.append(element('b', s[0]), element('span', s[1]));
    $('stats').append(box);
  });
  $('warnings').textContent = '';
  result.warnings.forEach(function (w) { $('warnings').append(element('li', w)); });
  $('tables').textContent = '';
  result.sheets.filter(function (s) { return result.preview.indexOf(s.name) !== -1; }).forEach(function (sheet) {
    var table = element('table');
    var head = element('tr');
    sheet.headers.forEach(function (h) { head.append(element('th', h)); });
    table.append(head);
    sheet.rows.slice(0, 200).forEach(function (row) {
      var tr = element('tr');
      row.forEach(function (v, i) {
        var isNumber = typeof v === 'number';
        var plain = /^(Source row|Hits)$/.test(sheet.headers[i]) || !isNumber;
        tr.append(element('td', plain ? display(v) : money(v), isNumber ? 'n' : ''));
      });
      table.append(tr);
    });
    var wrap = element('div', undefined, 'table-wrap');
    wrap.append(table);
    var shown = sheet.rows.length > 200 ? ', first 200 shown' : '';
    $('tables').append(element('h3', sheet.name + ' (' + sheet.rows.length + shown + ')'), wrap);
  });
  $('results').hidden = false;
}

/* ---------- Excel download ---------- */
async function download() {
  var book = new ExcelJS.Workbook();
  workpaper.forEach(function (s) {
    var sheet = book.addWorksheet(s.name, { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.addRow(s.headers);
    s.rows.forEach(function (row) { sheet.addRow(row); });
    sheet.getRow(1).eachCell(function (cell) {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16233E' } };
    });
    sheet.columns.forEach(function (column, i) {
      var width = String(s.headers[i] || '').length;
      s.rows.forEach(function (row) {
        var v = row[i];
        if (v !== undefined && v !== null && typeof v !== 'object') width = Math.max(width, String(v).length);
      });
      column.width = Math.min(Math.max(width + 3, 12), 50);
    });
    sheet.eachRow(function (row, n) {
      if (n === 1) return;
      row.eachCell(function (cell, col) {
        var v = cell.value;
        var isCount = /^(Source row|Items|Hits)$/.test(s.headers[col - 1]);
        if (v instanceof Date) cell.numFmt = 'yyyy-mm-dd';
        else if (!isCount && typeof v === 'number' && !Number.isInteger(v)) cell.numFmt = '#,##0.00';
        else if (!isCount && v && v.formula && s.headers[col - 1] !== 'Items') cell.numFmt = '#,##0.00';
      });
    });
  });
  var buffer = await book.xlsx.writeBuffer();
  var link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  link.download = (method === 'mus' ? 'MUS Sample' : 'Random Sample') + ' - ' + new Date().toISOString().slice(0, 10) + '.xlsx';
  link.click();
  setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
}

/* ---------- Wiring ---------- */
$('tab-mus').onclick = function () { setMethod('mus'); };
$('tab-random').onclick = function () { setMethod('random'); };
$('file').onchange = async function () {
  clearResults();
  data = null;
  hideSheetChoice();
  $('file-status').textContent = '';
  if (!this.files[0]) return;
  try { await readFile(this.files[0]); }
  catch (err) { $('error').textContent = 'Could not read the file. ' + err.message; }
};
$('sheet').onchange = function () {
  try { useSheet(); }
  catch (err) { $('error').textContent = err.message; }
};
$('demo').onclick = function () {
  var stock = method === 'random';
  var lines = parseCsv(stock ? SAMPLE_STOCK : SAMPLE_LEDGER);
  $('file').value = '';
  hideSheetChoice();
  clearResults();
  setData(stock ? 'sample-stock-list.csv' : 'sample-ledger.csv', lines.map(function (values, i) { return { number: i + 1, values: values }; }));
  if (stock) $('count').value = '10';
  else { $('pm').value = '100,000'; intervalTyped = false; updateInterval(); }
};
$('pm').oninput = updateInterval;
$('factor').onchange = function () { intervalTyped = false; updateInterval(); };
$('interval').oninput = function () {
  intervalTyped = this.value.trim() !== '';
  if (!intervalTyped) updateInterval();
};
document.querySelectorAll('input:not([type=file]), select:not(#sheet)').forEach(function (e) {
  e.addEventListener('input', clearResults);
});
$('run').onclick = function () {
  clearResults();
  try {
    if (!data) throw new Error('Load a population file first.');
    var result = method === 'mus' ? runMus() : runRandom();
    workpaper = result.sheets;
    show(result);
  } catch (err) {
    $('error').textContent = err.message;
  }
};
$('download').onclick = function () {
  download().catch(function (err) { $('error').textContent = 'Download failed. ' + err.message; });
};
