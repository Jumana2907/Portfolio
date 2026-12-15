// Reads an uploaded .xlsx or .csv file into { name, rows } sheets. Nothing is uploaded anywhere.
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
