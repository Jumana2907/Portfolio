// Page behaviour: read the receivables, check columns, set the matrix, show the ECL, export.

var layout = 'ageing';
var book = null, rows = [], headerRow = 0;
var cols = { customer: -1, buckets: [], due: -1, invoice: -1, amount: -1 };
var buckets = cloneBuckets();
var rateInputs = [];
var customers = [], credits = 0, skipped = [], sourceName = '';
var specifics = {};     // customer name -> specific percent typed by the user
var result = null;

function cur() { return currency2(); }
function currency2() { return ($('currency').value || '').trim(); }
function amt(n) { return fmt(n); }

/* ---------- Loading ---------- */
function reset() {
  customers = []; credits = 0; skipped = []; result = null;
  ['map', 'settings', 'results', 'file-options'].forEach(function (id) { $(id).hidden = true; });
  $('error').textContent = '';
  $('file-status').textContent = '';
}

function setLayoutUi() {
  $('asat-field').hidden = $('terms-field').hidden = $('dateorder-field').hidden = layout !== 'invoice';
  $('template').href = layout === 'invoice' ? 'invoice-template.csv' : 'ageing-template.csv';
}

function load(name, sheets) {
  reset();
  sheets = sheets.filter(function (s) { return s.rows.length > 1; });
  if (!sheets.length) throw new Error('The file has no rows to read.');
  book = { name: name, sheets: sheets };
  sourceName = name;
  var select = $('sheet');
  select.textContent = '';
  sheets.forEach(function (s, i) { select.add(new Option(s.name + ' (' + s.rows.length + ' rows)', i)); });
  var biggest = 0;
  sheets.forEach(function (s, i) { if (s.rows.length > sheets[biggest].rows.length) biggest = i; });
  select.value = biggest;
  $('sheet-field').hidden = sheets.length < 2;
  $('file-options').hidden = false;
  setLayoutUi();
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
  if (guess) cols = layout === 'ageing' ? guessAgeing(headers) : guessInvoices(headers);
  var table = $('map-table');
  table.textContent = '';
  table.append(row(['Field', 'Column in your file', 'First value'], 'th'));
  var fields = layout === 'ageing'
    ? [{ label: 'Customer *', get: function () { return cols.customer; }, set: function (v) { cols.customer = v; } }].concat(buckets.map(function (b, k) {
        return { label: b.label, get: function () { return cols.buckets[k] === undefined ? -1 : cols.buckets[k]; }, set: function (v) { cols.buckets[k] = v; }, optional: true };
      }))
    : [{ label: 'Customer *', get: function () { return cols.customer; }, set: function (v) { cols.customer = v; } },
       { label: 'Due date (or invoice date below)', get: function () { return cols.due; }, set: function (v) { cols.due = v; }, optional: true },
       { label: 'Invoice date (used if no due date)', get: function () { return cols.invoice; }, set: function (v) { cols.invoice = v; }, optional: true },
       { label: 'Outstanding amount *', get: function () { return cols.amount; }, set: function (v) { cols.amount = v; } }];
  fields.forEach(function (f) {
    var select = element('select');
    select.add(new Option(f.optional ? 'Not in my file' : 'Choose a column', -1));
    headers.forEach(function (h, i) { if (h) select.add(new Option(h, i)); });
    select.value = f.get();
    var first = element('td', '', 'n');
    var show = function () {
      var v = f.get() >= 0 && rows[headerRow + 1] ? rows[headerRow + 1][f.get()] : '';
      first.textContent = v instanceof Date ? isoDate(v.getTime()) : String(v === null || v === undefined ? '' : v);
    };
    select.onchange = function () { f.set(Number(select.value)); show(); prepare(); };
    show();
    var tr = element('tr', undefined, f.get() >= 0 ? 'matched' : '');
    tr.append(element('td', f.label));
    var td = element('td'); td.append(select); tr.append(td); tr.append(first);
    table.append(tr);
  });
  $('map').hidden = false;
  prepare();
}

function asAtTs() {
  var m = String($('asat').value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
}

function prepare() {
  var problems = [];
  if (cols.customer < 0) problems.push('Choose the customer column.');
  if (layout === 'ageing' && !cols.buckets.some(function (c) { return c >= 0; })) problems.push('Choose at least one age band column.');
  if (layout === 'invoice') {
    if (cols.amount < 0) problems.push('Choose the outstanding amount column.');
    if (cols.due < 0 && cols.invoice < 0) problems.push('Choose a due date or an invoice date column.');
    if (asAtTs() === null) problems.push('Enter the reporting date.');
  }
  var read = null;
  if (!problems.length) {
    read = layout === 'ageing'
      ? readAgeing(rows, headerRow, cols, buckets, amountOf)
      : readInvoices(rows, headerRow, cols, buckets, asAtTs(), Number($('terms').value) || 0, $('date-order').value === 'day', amountOf);
    if (!read.customers.length) problems.push('No balances were found under the heading row.');
  }
  var list = $('problems');
  list.textContent = '';
  problems.forEach(function (p) { list.append(element('li', p)); });
  $('settings').hidden = $('results').hidden = problems.length > 0;
  if (problems.length) return;
  customers = read.customers;
  credits = read.credits;
  skipped = layout === 'invoice' ? read.skipped : [];
  customers.forEach(function (c) { if (specifics[c.name] !== undefined) c.specific = specifics[c.name]; });
  var notes = [];
  if (credits) notes.push('credit balances of ' + amt(-credits) + ' were left out (no credit risk)');
  if (skipped.length) notes.push(skipped.length + ' rows had no usable date and were left out (first: row ' + skipped[0] + ')');
  $('file-status').textContent = 'Read ' + customers.length + ' customers from ' + sourceName + (notes.length ? '. Note: ' + notes.join('; ') : '') + '.';
  drawMatrix();
  update();
}

/* ---------- Provision matrix ---------- */
function drawMatrix() {
  var table = $('matrix-table');
  table.textContent = '';
  table.append(row(['Age band', 'Up to (days past due)', 'Loss rate (%)', 'Balance at start (optional)', 'Written off later (optional)', 'Rate used (%)'], 'th'));
  rateInputs = [];
  buckets.forEach(function (b, i) {
    var label = element('input'); label.className = 'text'; label.value = b.label;
    label.oninput = function () { b.label = label.value; if (!$('results').hidden) update(); };
    var upTo = element('input'); upTo.type = 'number'; upTo.min = '1'; upTo.step = '1';
    var upCell;
    if (i === 0) upCell = element('span', 'not yet due');
    else if (i === buckets.length - 1) upCell = element('span', 'no limit');
    else {
      upTo.value = b.upTo;
      upTo.disabled = layout !== 'invoice';
      upTo.title = layout === 'invoice' ? '' : 'Only used for an invoice list';
      upTo.onchange = function () { b.upTo = Number(upTo.value) || b.upTo; prepare(); };
      upCell = upTo;
    }
    var rate = element('input'); rate.type = 'number'; rate.min = '0'; rate.max = '100'; rate.step = 'any'; rate.value = b.rate;
    rateInputs.push(rate);
    var hb = element('input'); hb.type = 'number'; hb.min = '0'; hb.step = 'any'; hb.value = b.histBal === undefined ? '' : b.histBal;
    var hw = element('input'); hw.type = 'number'; hw.min = '0'; hw.step = 'any'; hw.value = b.histWo === undefined ? '' : b.histWo;
    var used = element('td', '', 'n');
    var refresh = function () { used.textContent = fmt(finalRate(b, Number($('uplift').value) || 0) * 100, 2); };
    rate.oninput = function () { b.rate = Number(rate.value) || 0; refresh(); update(); };
    var fromHistory = function () {
      b.histBal = hb.value === '' ? undefined : Number(hb.value); b.histWo = hw.value === '' ? undefined : Number(hw.value);
      var h = b.histBal !== undefined && b.histWo !== undefined ? historicRate(b.histBal, b.histWo) : null;
      if (h !== null) { b.rate = Math.round(h * 100) / 100; rate.value = b.rate; refresh(); update(); }
    };
    hb.oninput = hw.oninput = fromHistory;
    var tr = element('tr');
    [label, upCell, rate, hb, hw].forEach(function (c) { var td = element('td'); td.append(c); tr.append(td); });
    tr.append(used);
    refresh();
    table.append(tr);
  });
}

/* ---------- Results ---------- */
function stat(value, label) {
  var d = element('div', undefined, 'stat');
  d.append(element('b', value), element('span', label));
  return d;
}

function update() {
  result = compute(customers, buckets, { uplift: Number($('uplift').value) || 0 });
  $('results').hidden = false;
  var mv = movement(result.ecl, Number($('opening').value) || 0, Number($('writeoff').value) || 0);
  var c = currency2() ? currency2() + ' ' : '';
  var stats = $('stats');
  stats.textContent = '';
  stats.append(stat(c + fmt(result.gross), 'Gross receivables'), stat(c + fmt(result.ecl), 'ECL allowance'), stat(pct(result.coverage, 2), 'Coverage'), stat(c + fmt(mv.charge), 'Charge to profit or loss'));
  var work = $('work');
  work.textContent = '';
  var top = result.buckets.slice().sort(function (a, b) { return b.ecl - a.ecl; })[0];
  if (top && top.balance > 0) {
    var up = Number($('uplift').value) || 0;
    work.append(element('div', 'Example, ' + top.label + ': loss rate ' + fmt(top.baseRate * 100, 2) + '% × (1 + ' + up + '%) = ' + fmt(top.rate * 100, 2) + '%. ECL = ' + fmt(top.balance) + ' × ' + fmt(top.rate * 100, 2) + '% = ' + fmt(top.ecl) + '.'));
  }
  work.append(element('div', 'Each customer\'s ECL = its balance in each age band × that band\'s rate, added up. The allowance is the total of all customers: ' + fmt(result.ecl) + ' on ' + fmt(result.gross) + ', which is ' + pct(result.coverage, 2) + '.'));
  drawBuckets();
  drawChart();
  drawCustomers();
  drawJournal(mv);
}

function drawBuckets() {
  var t = $('bucket-table');
  t.textContent = '';
  t.append(row(['Age band', { text: 'Balance', className: 'n' }, { text: 'Rate used', className: 'n' }, { text: 'ECL', className: 'n' }], 'th'));
  result.buckets.forEach(function (b) { t.append(row([b.label, { text: fmt(b.balance), className: 'n' }, { text: fmt(b.rate * 100, 2) + '%', className: 'n' }, { text: fmt(b.ecl), className: 'n' }])); });
  t.append(row(['Specific provisions', { text: fmt(result.specificBalance), className: 'n' }, { text: result.specificBalance ? fmt(result.specificEcl / result.specificBalance * 100, 1) + '%' : '', className: 'n' }, { text: fmt(result.specificEcl), className: 'n' }]));
  t.append(row(['Total', { text: fmt(result.gross), className: 'n' }, { text: pct(result.coverage, 2), className: 'n' }, { text: fmt(result.ecl), className: 'n' }], undefined, 'group'));
}

function drawChart() {
  var svg = $('chart');
  svg.textContent = '';
  var b = result.buckets, L = 60, R = 16, T = 22, B = 50, W = 720 - L - R, H = 300 - T - B;
  var max = Math.max.apply(null, b.map(function (x) { return x.balance; }).concat([1]));
  var ns = niceScale(max), yMax = ns.max;
  var Y = function (v) { return T + H - v / yMax * H; };
  for (var v = 0; v <= yMax + ns.step / 2; v += ns.step) {
    svg.append(svgEl('line', { x1: L, x2: L + W, y1: Y(v), y2: Y(v), stroke: '#C7CBBC', 'stroke-width': 0.7, 'stroke-dasharray': v === 0 ? '' : '3 3' }));
    svg.append(svgEl('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, short(v)));
  }
  var slot = W / b.length, bar = slot * 0.55;
  b.forEach(function (x, i) {
    var cx = L + slot * i + slot / 2;
    svg.append(svgEl('rect', { x: cx - bar / 2, y: Y(x.balance), width: bar, height: Math.max(0, T + H - Y(x.balance)), fill: '#B9C0CE' }));
    svg.append(svgEl('rect', { x: cx - bar / 2, y: Y(x.ecl), width: bar, height: Math.max(0, T + H - Y(x.ecl)), fill: '#8A2432' }));
    svg.append(svgEl('text', { x: cx, y: Y(x.balance) - 6, 'text-anchor': 'middle' }, short(x.balance)));
    var words = x.label.replace(/ past due| days/g, '').split(' ');
    svg.append(svgEl('text', { x: cx, y: T + H + 16, 'text-anchor': 'middle' }, words.slice(0, 2).join(' ')));
    if (x.ecl > 0) svg.append(svgEl('text', { x: cx, y: T + H + 31, 'text-anchor': 'middle', style: 'fill:#8A2432' }, 'ECL ' + short(x.ecl)));
  });
  var legend = $('legend');
  legend.textContent = '';
  [['Balance', '#B9C0CE'], ['Expected credit loss', '#8A2432']].forEach(function (l) {
    var span = element('span'), i = element('i');
    i.style.background = l[1]; i.style.height = '10px';
    span.append(i, document.createTextNode(l[0]));
    legend.append(span);
  });
  legend.append(element('span', 'Matrix customers only; specific provisions are in the table above'));
}

var custCells = [];
function drawCustomers() {
  var mode = $('cust-filter').value;
  var list = result.customers.slice().sort(function (a, b) { return b.ecl - a.ecl; });
  if (mode === 'specific') list = list.filter(function (x) { return x.specific !== null; });
  else if (mode === 'top') list = list.slice(0, 15);
  var t = $('cust-table');
  t.textContent = '';
  custCells = [];
  t.append(row(['Customer', { text: 'Balance', className: 'n' }, { text: 'Overdue', className: 'n' }, 'Specific %', { text: 'ECL', className: 'n' }, 'Basis'], 'th'));
  list.forEach(function (x) {
    var input = element('input'); input.type = 'number'; input.min = '0'; input.max = '100'; input.step = 'any';
    input.value = x.specific === null ? '' : x.specific;
    input.setAttribute('aria-label', 'Specific percentage for ' + x.name);
    var ecl = element('td', fmt(x.ecl), 'n'), basis = element('td', x.basis);
    input.oninput = function () {
      var v = input.value === '' ? null : Math.min(100, Math.max(0, Number(input.value)));
      x.ref.specific = v;
      if (v === null) delete specifics[x.name]; else specifics[x.name] = v;
      var keep = $('cust-filter').value === 'specific';
      var mv = null;
      result = compute(customers, buckets, { uplift: Number($('uplift').value) || 0 });
      var me = result.customers.filter(function (c) { return c.name === x.name; })[0];
      ecl.textContent = fmt(me.ecl); basis.textContent = me.basis;
      refreshTop();
      if (keep) { /* the row stays until the filter changes */ }
    };
    var tr = element('tr');
    var inputCell = element('td'); inputCell.append(input);
    tr.append(element('td', x.name), element('td', fmt(x.total), 'n'), element('td', pct(x.overduePct, 0), 'n'), inputCell, ecl, basis);
    t.append(tr);
  });
  if (!list.length) t.append(row(['Nothing to show for this choice.']));
}

// Refresh everything except the customer table after a specific percentage is typed.
function refreshTop() {
  var mv = movement(result.ecl, Number($('opening').value) || 0, Number($('writeoff').value) || 0);
  var c = currency2() ? currency2() + ' ' : '';
  var stats = $('stats');
  stats.textContent = '';
  stats.append(stat(c + fmt(result.gross), 'Gross receivables'), stat(c + fmt(result.ecl), 'ECL allowance'), stat(pct(result.coverage, 2), 'Coverage'), stat(c + fmt(mv.charge), 'Charge to profit or loss'));
  drawBuckets();
  drawChart();
  drawJournal(mv);
}

function drawJournal(mv) {
  var j = $('journal'), c = currency2() ? currency2() + ' ' : '';
  j.textContent = '';
  j.append(element('div', 'Charge to profit or loss = closing allowance − opening allowance + written off = ' + fmt(mv.closing) + ' − ' + fmt(mv.opening) + ' + ' + fmt(mv.writtenOff) + ' = ' + fmt(mv.charge)));
  if (mv.charge >= 0) {
    j.append(element('div', 'Dr Impairment loss on trade receivables (profit or loss)   ' + c + fmt(mv.charge)));
    j.append(element('div', '   Cr Allowance for expected credit losses   ' + c + fmt(mv.charge)));
  } else {
    j.append(element('div', 'Dr Allowance for expected credit losses   ' + c + fmt(-mv.charge)));
    j.append(element('div', '   Cr Impairment gain on trade receivables (profit or loss)   ' + c + fmt(-mv.charge)));
  }
  j.append(element('div', 'On the statement of financial position, trade receivables are shown net: ' + fmt(result.gross) + ' − ' + fmt(result.ecl) + ' = ' + fmt(result.gross - result.ecl) + '.'));
}

/* ---------- Excel ---------- */
function buildWorkbook() {
  var r = result, n = r.customers.length, nb = buckets.length;
  var workbook = new ExcelJS.Workbook();
  workbook.creator = 'A. Bhattacharjee';
  var NUM = '#,##0;[Red]-#,##0', PCT = '0.00%', blue = { color: { argb: 'FF1F4E9E' } };
  var BC = 'BCDEFGHIJKLMNOP';
  var sum = workbook.addWorksheet('Summary', { views: [{ showGridLines: false }] });
  var asm = workbook.addWorksheet('Assumptions');
  var cu = workbook.addWorksheet('Customers');
  var up = Number($('uplift').value) || 0, mv = movement(r.ecl, Number($('opening').value) || 0, Number($('writeoff').value) || 0);

  asm.addRow(['IFRS 9 ECL: assumptions']).font = { bold: true, size: 13 };
  asm.addRow(['Blue cells are inputs. Loss rates are the base rates before the forward-looking adjustment.']);
  asm.addRow(['Forward-looking adjustment (%)', up]);
  asm.addRow(['Opening allowance', mv.opening]);
  asm.addRow(['Receivables written off during the year', mv.writtenOff]);
  asm.addRow([]);
  asm.addRow(['Age band', 'Base loss rate', 'Rate after adjustment']);
  styleHeader(asm, 7);
  buckets.forEach(function (b, i) {
    var rr = 8 + i;
    asm.getCell('A' + rr).value = b.label;
    asm.getCell('B' + rr).value = b.rate / 100;
    asm.getCell('C' + rr).value = { formula: 'MIN(1,B' + rr + '*(1+$B$3/100))', result: r.rates[i] };
    asm.getCell('B' + rr).numFmt = PCT; asm.getCell('C' + rr).numFmt = PCT;
    asm.getCell('B' + rr).font = blue;
  });
  ['B3', 'B4', 'B5'].forEach(function (a) { asm.getCell(a).font = blue; });
  asm.getCell('B4').numFmt = NUM; asm.getCell('B5').numFmt = NUM;
  asm.getColumn(1).width = 42; asm.getColumn(2).width = 18; asm.getColumn(3).width = 22;

  cu.addRow(['Customer'].concat(buckets.map(function (b) { return b.label; }), ['Total', 'Specific %', 'Basis', 'ECL', 'Coverage']));
  styleHeader(cu, 1);
  var totalCol = BC[nb], specCol = BC[nb + 1], basisCol = BC[nb + 2], eclCol = BC[nb + 3], covCol = BC[nb + 4];
  r.customers.forEach(function (x, i) {
    var rr = 2 + i;
    cu.getCell('A' + rr).value = x.name;
    x.amounts.forEach(function (v, k) { var c = cu.getCell(BC[k] + rr); c.value = v; c.numFmt = NUM; c.font = blue; });
    cu.getCell(totalCol + rr).value = { formula: 'SUM(B' + rr + ':' + BC[nb - 1] + rr + ')', result: x.total };
    var s = cu.getCell(specCol + rr);
    if (x.specific !== null) s.value = x.specific / 100;
    s.numFmt = '0.0%'; s.font = blue;
    cu.getCell(basisCol + rr).value = { formula: 'IF(ISNUMBER(' + specCol + rr + '),"Specific","Matrix")', result: x.basis };
    var terms = x.amounts.map(function (v, k) { return BC[k] + rr + '*Assumptions!$C$' + (8 + k); }).join('+');
    cu.getCell(eclCol + rr).value = { formula: 'IF(' + basisCol + rr + '="Specific",' + totalCol + rr + '*' + specCol + rr + ',' + terms + ')', result: x.ecl };
    cu.getCell(covCol + rr).value = { formula: 'IF(' + totalCol + rr + '=0,0,' + eclCol + rr + '/' + totalCol + rr + ')', result: x.total ? x.ecl / x.total : 0 };
    [totalCol, eclCol].forEach(function (c) { cu.getCell(c + rr).numFmt = NUM; });
    cu.getCell(covCol + rr).numFmt = '0.0%';
  });
  cu.getColumn(1).width = 32;
  for (var c = 2; c <= nb + 6; c++) cu.getColumn(c).width = 16;
  cu.views = [{ state: 'frozen', ySplit: 1, xSplit: 1 }];
  cu.autoFilter = 'A1:' + covCol + (n + 1);

  var last = n + 1;
  var rng = function (col) { return 'Customers!$' + col + '$2:$' + col + '$' + last; };
  sum.addRow(['IFRS 9 expected credit loss: summary']).font = { bold: true, size: 13 };
  sum.addRow(['Source: ' + sourceName + '. Made-up data is for demonstration only.']);
  sum.addRow([]);
  sum.addRow(['Age band', 'Balance (matrix customers)', 'Rate used', 'ECL']);
  styleHeader(sum, 4);
  buckets.forEach(function (b, i) {
    var rr = 5 + i;
    sum.getCell('A' + rr).value = b.label;
    sum.getCell('B' + rr).value = { formula: 'SUMIFS(' + rng(BC[i]) + ',' + rng(basisCol) + ',"Matrix")', result: r.buckets[i].balance };
    sum.getCell('C' + rr).value = { formula: 'Assumptions!C' + (8 + i), result: r.rates[i] };
    sum.getCell('D' + rr).value = { formula: 'B' + rr + '*C' + rr, result: r.buckets[i].ecl };
  });
  var sp = 5 + nb, tot = sp + 1;
  sum.getCell('A' + sp).value = 'Specific provisions';
  sum.getCell('B' + sp).value = { formula: 'SUMIFS(' + rng(totalCol) + ',' + rng(basisCol) + ',"Specific")', result: r.specificBalance };
  sum.getCell('C' + sp).value = { formula: 'IF(B' + sp + '=0,0,D' + sp + '/B' + sp + ')', result: r.specificBalance ? r.specificEcl / r.specificBalance : 0 };
  sum.getCell('D' + sp).value = { formula: 'SUMIFS(' + rng(eclCol) + ',' + rng(basisCol) + ',"Specific")', result: r.specificEcl };
  sum.getCell('A' + tot).value = 'Total';
  sum.getCell('B' + tot).value = { formula: 'SUM(B5:B' + sp + ')', result: r.gross };
  sum.getCell('C' + tot).value = { formula: 'IF(B' + tot + '=0,0,D' + tot + '/B' + tot + ')', result: r.coverage || 0 };
  sum.getCell('D' + tot).value = { formula: 'SUM(D5:D' + sp + ')', result: r.ecl };
  sum.getRow(tot).font = { bold: true };
  for (var q = 5; q <= tot; q++) { sum.getCell('B' + q).numFmt = NUM; sum.getCell('D' + q).numFmt = NUM; sum.getCell('C' + q).numFmt = PCT; }
  var chk = tot + 1;
  sum.getCell('A' + chk).value = 'Check: difference from the Customers sheet (should be 0)';
  sum.getCell('D' + chk).value = { formula: 'ROUND(D' + tot + '-SUM(' + rng(eclCol) + '),2)', result: 0 };
  var m = chk + 2;
  sum.getCell('A' + m).value = 'Movement in the allowance'; sum.getCell('A' + m).font = { bold: true };
  var lines = [
    ['Opening allowance', 'Assumptions!B4', mv.opening],
    ['Receivables written off', 'Assumptions!B5', mv.writtenOff],
    ['Closing allowance (from the matrix)', 'D' + tot, mv.closing],
    ['Charge to profit or loss', 'D' + (m + 3) + '-D' + (m + 1) + '+D' + (m + 2), mv.charge]
  ];
  lines.forEach(function (l, i) {
    sum.getCell('A' + (m + 1 + i)).value = l[0];
    sum.getCell('D' + (m + 1 + i)).value = { formula: l[1], result: l[2] };
    sum.getCell('D' + (m + 1 + i)).numFmt = NUM;
  });
  sum.getCell('A' + (m + 4)).font = sum.getCell('D' + (m + 4)).font = { bold: true };
  var jr = m + 6;
  sum.getCell('A' + jr).value = mv.charge >= 0 ? 'Dr Impairment loss on trade receivables (profit or loss)' : 'Dr Allowance for expected credit losses';
  sum.getCell('D' + jr).value = { formula: 'ABS(D' + (m + 4) + ')', result: Math.abs(mv.charge) };
  sum.getCell('A' + (jr + 1)).value = mv.charge >= 0 ? '    Cr Allowance for expected credit losses' : '    Cr Impairment gain on trade receivables (profit or loss)';
  sum.getCell('D' + (jr + 1)).value = { formula: 'D' + jr, result: Math.abs(mv.charge) };
  sum.getCell('D' + jr).numFmt = NUM; sum.getCell('D' + (jr + 1)).numFmt = NUM;
  var note = jr + 3;
  if (credits) sum.getCell('A' + note).value = 'Credit balances of ' + fmt(-credits) + ' in the source were excluded from the exposure.';
  sum.getCell('A' + (note + 1)).value = 'The matrix rates are assumptions to be supported by historical loss data and forward-looking evidence. Specific provisions need documented evidence.';
  sum.getColumn(1).width = 56; for (var k = 2; k <= 4; k++) sum.getColumn(k).width = 24;
  return workbook;
}

/* ---------- Wiring ---------- */
function loadText(name, text, kind) {
  $('file').value = '';
  layout = kind; $('layout').value = kind;
  specifics = {};
  buckets = cloneBuckets();
  load(name, [{ name: 'Sheet', rows: parseCsv(text) }]);
}
$('layout').onchange = function () {
  layout = $('layout').value;
  setLayoutUi();
  if (book) drawMap(true);
};
$('file').onchange = async function () {
  var file = this.files[0];
  if (!file) return;
  try { specifics = {}; load(file.name, await readFile(file)); }
  catch (e) { reset(); $('error').textContent = 'Could not read the file. ' + e.message; }
};
$('demo-ageing').onclick = function () { try { loadText('the sample ageing report', SAMPLE_AGEING, 'ageing'); } catch (e) { $('error').textContent = e.message; } };
$('demo-invoice').onclick = function () { try { loadText('the sample invoice list', SAMPLE_INVOICES, 'invoice'); } catch (e) { $('error').textContent = e.message; } };
$('sheet').onchange = chooseSheet;
$('header-row').onchange = function () { headerRow = Math.max(0, Math.min(rows.length - 1, Number($('header-row').value) - 1 || 0)); drawMap(true); };
['asat', 'terms', 'date-order'].forEach(function (id) { $(id).onchange = function () { if (book) prepare(); }; });
['uplift', 'opening', 'writeoff', 'currency'].forEach(function (id) {
  $(id).oninput = function () { if (!result) return; drawMatrix(); update(); };
});
$('cust-filter').onchange = function () { if (result) drawCustomers(); };
$('download').onclick = function () {
  try { saveWorkbook(buildWorkbook(), 'IFRS 9 ECL Working Paper.xlsx'); }
  catch (e) { $('error').textContent = 'Could not create the Excel file. ' + e.message; }
};
setLayoutUi();
