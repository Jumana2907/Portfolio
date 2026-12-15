// Small helpers shared by the page code.
var $ = function (id) { return document.getElementById(id); };

function element(tag, text, className) {
  var e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

// Builds a table row. A cell can be text, a DOM node, or { text, className }.
function row(cells, tag, className) {
  var tr = element('tr', undefined, className);
  cells.forEach(function (c) {
    if (c instanceof Node) { var td = element(tag || 'td'); td.append(c); tr.append(td); }
    else if (c && typeof c === 'object') tr.append(element(tag || 'td', c.text, c.className));
    else tr.append(element(tag || 'td', c));
  });
  return tr;
}

function num(id) { var n = Number($(id).value); return isFinite(n) ? n : 0; }

// Reads a number from a cell: commas, brackets for negatives and blanks (= 0) are all fine. Returns null for text.
function amountOf(value) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (value === null || value === undefined) return 0;
  var text = String(value).replace(/[A-Za-z]{3}(?=\d)|AED|USD|,|\s/gi, '');
  if (text === '' || /^[-–—]$/.test(text)) return 0;
  var negative = /^\(.*\)$/.test(text);
  if (negative) text = text.slice(1, -1);
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return negative ? -Number(text) : Number(text);
}

function fmt(n, d) {
  if (n === null || n === undefined || !isFinite(n)) return 'n/a';
  d = d === undefined ? 0 : d;
  var s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  return (n < 0 && Number(Math.abs(n).toFixed(d)) !== 0 ? '-' : '') + s;
}
function pct(n, d) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : fmt(n * 100, d === undefined ? 1 : d) + '%'; }
function signed(n, d) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + fmt(n, d); }
function signedPct(n, d) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + pct(n, d); }

function styleHeader(sheet, rowNumber) {
  sheet.getRow(rowNumber || 1).eachCell(function (cell) {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16233E' } };
  });
}

async function saveWorkbook(workbook, name) {
  var buffer = await workbook.xlsx.writeBuffer();
  var link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

function svgEl(tag, attrs, text) {
  var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
  if (text !== undefined) e.textContent = text;
  return e;
}

// Round axis ticks: returns { max, step } with max >= value and about 4 steps.
function niceScale(value) {
  if (!(value > 0)) return { max: 1, step: 0.25 };
  var raw = value / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
  var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  return { max: Math.ceil(value / step - 1e-9) * step, step: step };
}
function short(n) {
  var a = Math.abs(n), s = n < 0 ? '-' : '';
  if (a >= 1e9) return s + +(a / 1e9).toFixed(1) + 'bn';
  if (a >= 1e6) return s + +(a / 1e6).toFixed(1) + 'm';
  if (a >= 1e3) return s + +(a / 1e3).toFixed(1) + 'k';
  return s + +a.toFixed(1);
}
