// Turns spreadsheet rows into financial statement lines and guesses what each line is.

var PATTERNS = {
  revenue: /^(total )?(revenue|revenues|sales|turnover|net sales|revenue from contracts with customers)$/,
  cogs: /^(cost of (sales|revenue|revenues|goods sold)|direct costs?)$/,
  operatingProfit: /^(operating (profit|income)|(profit|income) from operations|results from operating activities|ebit)$/,
  dna: /^(depreciation|amortisation|amortization)( (and|&) (amortisation|amortization))?( (of|on) .+)?$/,
  interest: /^(finance (cost|costs|expense|expenses)|interest (cost|costs|expense|expenses))$/,
  netProfit: /^(net (profit|income)|profit|income)( for the (year|period))?( after tax)?$/,
  cash: /^(cash|cash and cash equivalents|cash and bank balances|bank balances and cash|cash at bank( and in hand)?|cash and balances with banks)$/,
  receivables: /^(trade receivables|trade and other receivables|accounts receivables?|receivables|debtors|trade debtors)( and prepayments)?$/,
  inventory: /^(inventory|inventories|stock|stocks)$/,
  currentAssets: /^total current assets$/,
  totalAssets: /^total assets$/,
  payables: /^(trade payables|trade and other payables|accounts payables?|payables|creditors|trade creditors)( and accruals)?$/,
  currentLiabilities: /^total current liabilities$/,
  debt: /^((current|non current)( portion of)? )?(interest bearing )?(bank )?(borrowing|borrowings|loan|loans|loans and borrowings|term loan|term loans|overdraft|overdrafts|debt|lease liability|lease liabilities|sukuk|bonds)( current| non current)?( portion)?$/,
  equity: /^(total equity|total (shareholders|owners) (equity|funds)|shareholders (equity|funds))$/
};

function cleanLabel(text) {
  return String(text).toLowerCase()
    .replace(/\(loss\)|\/\s*loss|\/\s*\(loss\)/g, '')
    .replace(/^\s*\(?(less|add)\)?\s*[:\-]\s*/, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toNumber(value) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (value === null || value === undefined || value instanceof Date) return null;
  var text = String(value).replace(/AED|,|\s/gi, '');
  if (/^[-–—]$/.test(text)) return 0; // a dash in a financial statement means nil
  var negative = /^\(.*\)$/.test(text);
  if (negative) text = text.slice(1, -1);
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return negative ? -Number(text) : Number(text);
}

function yearOf(value) {
  if (value instanceof Date) return value.getUTCFullYear();
  var text = String(value).trim();
  if (text.length > 30) return null;
  var full = text.match(/(?:^|\D)(20\d\d)(?:\.0)?(?!\d)/);
  if (full) return Number(full[1]);
  var short = text.match(/^FY\s?'?(\d\d)\b/i);
  return short ? 2000 + Number(short[1]) : null;
}

// sheets: [{ name, rows: [[cell, ...]] }] -> { years: [..oldest first], lines: [{ sheet, label, values: {year: n} }] }
function readStatements(sheets) {
  var years = [], lines = [];
  sheets.forEach(function (sheet) {
    var headerAt = -1, columns = [];
    for (var r = 0; r < sheet.rows.length && headerAt === -1; r++) {
      var found = [];
      sheet.rows[r].forEach(function (cell, c) {
        var year = yearOf(cell);
        if (year && !found.some(function (f) { return f.year === year; })) found.push({ column: c, year: year });
      });
      // A title such as "Year ended 31 December 2025" sits in the first column, so it is not a header.
      if (found.length && found.some(function (f) { return f.column > 0; })) { headerAt = r; columns = found; }
    }
    if (headerAt === -1) return;
    sheet.rows.slice(headerAt + 1).forEach(function (row) {
      var label = '';
      for (var c = 0; c < columns[0].column && !label; c++) {
        if (String(row[c] || '').trim() && toNumber(row[c]) === null) label = String(row[c]).trim();
      }
      var values = {};
      columns.forEach(function (col) {
        var n = toNumber(row[col.column]);
        if (n !== null) values[col.year] = n;
      });
      if (!label || !Object.keys(values).length) return;
      lines.push({ sheet: sheet.name, label: label, values: values });
    });
    columns.forEach(function (col) { if (years.indexOf(col.year) === -1) years.push(col.year); });
  });
  years.sort(function (a, b) { return a - b; });
  return { years: years.slice(-5), lines: lines };
}

// Returns one item key (or '') for each line.
function guessMapping(lines) {
  var mapping = lines.map(function () { return ''; });
  Object.keys(PATTERNS).forEach(function (key) {
    var hits = [];
    lines.forEach(function (line, i) {
      if (PATTERNS[key].test(cleanLabel(line.label))) hits.push(i);
    });
    if (!hits.length) return;
    if (key === 'debt' || key === 'dna') {
      // Add together every match, but only from the first sheet, so notes are not counted twice.
      var first = lines[hits[0]].sheet;
      hits = hits.filter(function (i) { return lines[i].sheet === first; });
      var combined = hits.filter(function (i) { return key === 'dna' && /depreciation (and|&) amorti/.test(cleanLabel(lines[i].label)); });
      if (combined.length) hits = [combined[0]];
    } else {
      hits = [hits[0]];
    }
    hits.forEach(function (i) { mapping[i] = key; });
  });
  return mapping;
}

if (typeof module !== 'undefined') module.exports = { readStatements: readStatements, guessMapping: guessMapping };
