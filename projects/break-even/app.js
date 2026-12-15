// Page behaviour: product table, results, chart, sensitivity grid and Excel export.

var products = [{ name: 'Product A', price: 100, vc: 60, mix: 100 }];
var base = null;       // latest analysis
var lastGrid = null;   // latest sensitivity grid and its settings

var SAMPLE = {
  products: [
    { name: 'Premium dates box', price: 40, vc: 22, mix: 30 },
    { name: 'Standard dates pack', price: 25, vc: 16, mix: 50 },
    { name: 'Gift hamper', price: 80, vc: 52, mix: 20 }
  ],
  fixed: 480000, volume: 40000, target: 200000
};

function currency() { return ($('currency').value || '').trim(); }
function money(n, d) { return fmt(n, d); }

/* ---------- Product table ---------- */
function drawProducts() {
  var table = $('prod-table');
  table.textContent = '';
  table.append(row(['Product', 'Selling price', 'Variable cost per unit', 'Sales mix', ''], 'th'));
  products.forEach(function (p, i) {
    var cells = [];
    [['name', 'text'], ['price', 'number'], ['vc', 'number'], ['mix', 'number']].forEach(function (f) {
      var input = element('input');
      input.type = f[1];
      if (f[1] === 'number') { input.step = 'any'; input.min = '0'; }
      else input.className = 'text';
      input.value = p[f[0]];
      input.setAttribute('aria-label', f[0] + ' for row ' + (i + 1));
      input.oninput = function () { p[f[0]] = f[1] === 'number' ? Number(input.value) : input.value; update(); };
      cells.push(input);
    });
    var remove = element('button', 'Remove', 'btn small');
    remove.type = 'button';
    remove.disabled = products.length < 2;
    remove.onclick = function () { products.splice(i, 1); drawProducts(); update(); };
    cells.push(remove);
    table.append(row(cells));
  });
}

function load(sample) {
  products = sample.products.map(function (p) { return { name: p.name, price: p.price, vc: p.vc, mix: p.mix }; });
  $('fixed').value = sample.fixed;
  $('volume').value = sample.volume;
  $('target').value = sample.target;
  drawProducts();
  update();
}

/* ---------- Results ---------- */
function stat(value, label) {
  var d = element('div', undefined, 'stat');
  d.append(element('b', value), element('span', label));
  return d;
}

function update(quiet) {
  var inp = { products: products, fixed: num('fixed'), volume: num('volume'), target: num('target') };
  var problem = '';
  if (!$('fixed').value) problem = 'Enter your fixed costs.';
  else if (!$('volume').value) problem = 'Enter your expected sales volume.';
  base = analyse(inp);
  if (!problem && base.error) problem = base.error;
  else if (!problem && base.products.some(function (p) { return p.price <= 0; })) problem = 'Every product needs a selling price above zero.';
  $('error').textContent = quiet && problem ? 'Enter your numbers above, or load the made-up sample.' : problem;
  $('out').hidden = $('sens').hidden = !!problem;
  if (problem) return;
  drawResults();
  drawSensitivity();
}

function drawResults() {
  var b = base, cur = currency() ? currency() + ' ' : '';
  var stats = $('stats');
  stats.textContent = '';
  stats.append(
    stat(b.be === null ? 'None' : fmt(b.be) + ' units', 'Break-even volume'),
    stat(b.beRevenue === null ? 'None' : cur + fmt(b.beRevenue), 'Break-even revenue'),
    stat(b.mos === null ? 'n/a' : pct(b.mos), 'Margin of safety'),
    stat(cur + fmt(b.profit), 'Profit at expected volume'),
    stat(pct(b.cmRatio), 'Contribution margin ratio'),
    stat(b.dol === null ? 'n/a' : fmt(b.dol, 1) + 'x', 'Operating leverage')
  );

  var work = $('work');
  work.textContent = '';
  var multi = b.products.length > 1;
  var lines = [];
  lines.push((multi ? 'Average price (weighted by mix)' : 'Selling price') + ' = ' + money(b.avgPrice, 2) + ', ' + (multi ? 'average ' : '') + 'variable cost = ' + money(b.avgVc, 2));
  lines.push('Contribution per unit = ' + money(b.avgPrice, 2) + ' − ' + money(b.avgVc, 2) + ' = ' + money(b.cm, 2));
  if (b.be !== null) {
    lines.push('Break-even units = fixed costs ÷ contribution per unit = ' + money(b.fixed) + ' ÷ ' + money(b.cm, 2) + ' = ' + money(b.be) + ' units');
    lines.push('Margin of safety = (expected units − break-even units) ÷ expected units = (' + money(b.volume) + ' − ' + money(b.be) + ') ÷ ' + money(b.volume) + ' = ' + (b.mos === null ? 'n/a' : pct(b.mos)));
  } else lines.push(b.warning);
  lines.push('Profit at expected volume = ' + money(b.volume) + ' × ' + money(b.cm, 2) + ' − ' + money(b.fixed) + ' = ' + money(b.profit));
  if (b.dol !== null) lines.push('Operating leverage = contribution ÷ profit = ' + money(b.contribution) + ' ÷ ' + money(b.profit) + ' = ' + fmt(b.dol, 2) + 'x, so a 10% change in sales moves profit by about ' + fmt(b.dol * 10, 0) + '%');
  lines.forEach(function (t) { work.append(element('div', t)); });

  drawChart();

  var table = $('product-results');
  table.textContent = '';
  table.append(row(['Product', 'Mix', 'Price', 'Variable cost', 'Contribution per unit', 'Margin', 'Units at expected volume', 'Break-even units', 'Break-even revenue'], 'th'));
  b.products.forEach(function (p) {
    table.append(row([p.name, { text: pct(p.share), className: 'n' }, { text: money(p.price, 2), className: 'n' }, { text: money(p.vc, 2), className: 'n' },
      { text: money(p.cm, 2), className: 'n' + (p.cm <= 0 ? ' bad' : '') }, { text: pct(p.cmRatio), className: 'n' }, { text: money(p.units), className: 'n' },
      { text: p.beUnits === null ? 'n/a' : money(p.beUnits), className: 'n' }, { text: p.beRevenue === null ? 'n/a' : money(p.beRevenue), className: 'n' }]));
  });
  if (multi) table.append(row(['Total', { text: '100.0%', className: 'n' }, { text: money(b.avgPrice, 2), className: 'n' }, { text: money(b.avgVc, 2), className: 'n' },
    { text: money(b.cm, 2), className: 'n' }, { text: pct(b.cmRatio), className: 'n' }, { text: money(b.volume), className: 'n' },
    { text: b.be === null ? 'n/a' : money(b.be), className: 'n' }, { text: b.beRevenue === null ? 'n/a' : money(b.beRevenue), className: 'n' }], undefined, 'group'));

  var need = requirements(b);
  $('need-note').textContent = (b.target > 0
    ? 'Each row shows the one change that would reach a profit of ' + cur + money(b.target) + ', with everything else kept as it is today.'
    : 'No target profit is set, so each row shows the change that would reach break-even. Enter a target above to see more.');
  var nt = $('need-table');
  nt.textContent = '';
  nt.append(row(['What changes', 'Today', 'Needed', 'Change'], 'th'));
  need.forEach(function (r) {
    var dec = r.what === 'Sales volume' || r.what === 'Fixed costs' ? 0 : 2;
    nt.append(row([r.what, { text: money(r.now, dec), className: 'n' }, { text: money(r.needed, dec), className: 'n' }, { text: r.change === null ? 'n/a' : signedPct(r.change), className: 'n' }]));
  });
}

/* ---------- Chart ---------- */
function drawChart() {
  var b = base, svg = $('chart');
  svg.textContent = '';
  var L = 64, R = 20, T = 18, B = 42, W = 720 - L - R, H = 330 - T - B;
  var xs = niceScale(Math.max(b.be || 0, b.volume, 1) * 1.5);
  var ys = niceScale(Math.max(xs.max * b.avgPrice, b.fixed + xs.max * b.avgVc, 1));
  var X = function (u) { return L + u / xs.max * W; };
  var Y = function (v) { return T + H - v / ys.max * H; };
  var ink = '#16233E', accent = '#8A2432', grey = '#8A93A3';

  for (var v = 0; v <= ys.max + ys.step / 2; v += ys.step) {
    svg.append(svgEl('line', { x1: L, x2: L + W, y1: Y(v), y2: Y(v), stroke: '#C7CBBC', 'stroke-width': 0.7, 'stroke-dasharray': v === 0 ? '' : '3 3' }));
    svg.append(svgEl('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, short(v)));
  }
  for (var u = 0; u <= xs.max + xs.step / 2; u += xs.step) {
    svg.append(svgEl('text', { x: X(u), y: T + H + 18, 'text-anchor': 'middle' }, short(u)));
  }
  svg.append(svgEl('text', { x: L + W / 2, y: 324, 'text-anchor': 'middle' }, 'Units sold'));

  if (b.be !== null && b.be <= xs.max) {
    var rev = b.be * b.avgPrice;
    svg.append(svgEl('polygon', { points: [[X(0), Y(0)], [X(0), Y(b.fixed)], [X(b.be), Y(rev)]].join(' '), fill: accent, opacity: 0.12 }));
    svg.append(svgEl('polygon', { points: [[X(b.be), Y(rev)], [X(xs.max), Y(xs.max * b.avgPrice)], [X(xs.max), Y(b.fixed + xs.max * b.avgVc)]].join(' '), fill: '#2F6B3F', opacity: 0.12 }));
  }
  svg.append(svgEl('line', { x1: X(0), y1: Y(b.fixed), x2: X(xs.max), y2: Y(b.fixed), stroke: grey, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }));
  svg.append(svgEl('line', { x1: X(0), y1: Y(b.fixed), x2: X(xs.max), y2: Y(b.fixed + xs.max * b.avgVc), stroke: ink, 'stroke-width': 2 }));
  svg.append(svgEl('line', { x1: X(0), y1: Y(0), x2: X(xs.max), y2: Y(xs.max * b.avgPrice), stroke: accent, 'stroke-width': 2 }));

  if (b.volume > 0 && b.volume <= xs.max) {
    svg.append(svgEl('line', { x1: X(b.volume), x2: X(b.volume), y1: T, y2: T + H, stroke: ink, 'stroke-width': 1, 'stroke-dasharray': '2 4' }));
    svg.append(svgEl('text', { x: X(b.volume) + (b.volume > xs.max * 0.8 ? -6 : 6), y: T + 12, 'text-anchor': b.volume > xs.max * 0.8 ? 'end' : 'start' }, 'Expected ' + short(b.volume)));
  }
  if (b.be !== null && b.be <= xs.max) {
    var cx = X(b.be), cy = Y(b.be * b.avgPrice);
    svg.append(svgEl('circle', { cx: cx, cy: cy, r: 5, fill: '#F5F6F1', stroke: ink, 'stroke-width': 2 }));
    var left = b.be > xs.max * 0.6;
    svg.append(svgEl('text', { x: cx + (left ? -10 : 10), y: cy + 18, 'text-anchor': left ? 'end' : 'start' }, 'Break-even ' + fmt(b.be) + ' units'));
  }
  var legend = $('legend');
  legend.textContent = '';
  [['Revenue', accent, ''], ['Total cost', ink, ''], ['Fixed cost', grey, '']].forEach(function (l) {
    var s = element('span');
    var i = element('i');
    i.style.background = l[1];
    s.append(i, document.createTextNode(l[0]));
    legend.append(s);
  });
  legend.append(element('span', 'Red area is a loss, green area is a profit'));
}

/* ---------- Sensitivity ---------- */
function gridValue(output, v) {
  if (v === null) return 'n/a';
  return output === 'mos' ? pct(v) : fmt(v);
}

function drawSensitivity() {
  var rowVar = $('rowvar').value, colVar = $('colvar').value, output = $('output').value;
  var step = Math.max(1, Math.min(30, num('step') || 5));
  var g = grid(base, rowVar, colVar, step, output);
  lastGrid = { rowVar: rowVar, colVar: colVar, output: output, step: step, grid: g };
  var table = $('grid-table');
  table.textContent = '';
  var valueOf = function (variable, adj) {
    var s = scenario(base, (function () { var a = {}; a[variable] = adj; return a; })());
    return { price: s.price, vc: s.vc, fixed: s.fixed, volume: s.volume }[variable];
  };
  var head = element('tr');
  head.append(element('th', 'Down: ' + VARIABLES[rowVar].toLowerCase() + '. Across: ' + VARIABLES[colVar].toLowerCase() + '.'));
  g.steps.forEach(function (c) {
    var th = element('th', signedPct(c, 0).replace('+0%', '0%'), 'n');
    var small = element('small', fmt(valueOf(colVar, c), colVar === 'price' || colVar === 'vc' ? 2 : 0));
    th.append(small);
    head.append(th);
  });
  table.append(head);
  var lowerIsBetter = output === 'be';
  g.cells.forEach(function (cellsRow, i) {
    var tr = element('tr');
    var th = element('th', signedPct(g.steps[i], 0).replace('+0%', '0%'));
    th.append(element('small', fmt(valueOf(rowVar, g.steps[i]), rowVar === 'price' || rowVar === 'vc' ? 2 : 0)));
    tr.append(th);
    cellsRow.forEach(function (v, j) {
      var cls = 'n';
      if (v !== null && g.base !== null && Math.abs(v - g.base) > 1e-9) cls += ((v > g.base) !== lowerIsBetter) ? ' good' : ' bad';
      if (v === null) cls += ' bad';
      if (i === 3 && j === 3) cls += ' base';
      tr.append(element('td', gridValue(output, v), cls));
    });
    table.append(tr);
  });
  $('grid-note').textContent = 'Showing ' + OUTPUTS[output].toLowerCase() + '. ' + (rowVar === 'volume' || colVar === 'volume' ? '' : 'Sales volume is held at ' + fmt(base.volume) + ' units. ') +
    'Each step changes the average ' + (rowVar === 'price' || colVar === 'price' ? 'selling price' : 'figure') + ' for all products together, by ' + step + '% a step.' +
    (output === 'be' ? ' Lower break-even is better.' : '');
}

/* ---------- Excel ---------- */
var COLS = 'ABCDEFGHIJ';
function adjRef(variable, rowVar, colVar, rowRef, colRef) {
  return variable === rowVar ? rowRef : variable === colVar ? colRef : '0';
}

function buildWorkbook() {
  var b = base, n = b.products.length, last = 8 + n;
  var workbook = new ExcelJS.Workbook();
  workbook.creator = 'A. Bhattacharjee';
  var NUM = '#,##0;[Red]-#,##0', NUM2 = '#,##0.00;[Red]-#,##0.00', PCT = '0.0%;[Red]-0.0%';

  var inp = workbook.addWorksheet('Inputs');
  inp.addRow(['Break-even and sensitivity: inputs']).font = { bold: true, size: 13 };
  inp.addRow(['Blue cells are inputs. Change them and every other sheet updates.']);
  inp.addRow(['Currency', currency()]);
  inp.addRow(['Fixed costs for the period', b.fixed]);
  inp.addRow(['Expected sales volume (units)', b.volume]);
  inp.addRow(['Target profit', b.target]);
  inp.addRow([]);
  inp.addRow(['Product', 'Selling price', 'Variable cost per unit', 'Sales mix (units)']);
  styleHeader(inp, 8);
  b.products.forEach(function (p) { inp.addRow([p.name, p.price, p.vc, p.mix]); });
  [4, 5, 6].forEach(function (r) { inp.getCell('B' + r).numFmt = NUM; });
  for (var r = 9; r <= last; r++) { inp.getCell('B' + r).numFmt = NUM2; inp.getCell('C' + r).numFmt = NUM2; }
  ['B3', 'B4', 'B5', 'B6'].concat(b.products.map(function (p, i) { return ['B', 'C', 'D'].map(function (c) { return c + (9 + i); }); }).reduce(function (a, c) { return a.concat(c); }, [])).forEach(function (a) {
    inp.getCell(a).font = { color: { argb: 'FF1F4E9E' } };
  });
  [34, 18, 24, 18].forEach(function (w, i) { inp.getColumn(i + 1).width = w; });

  var be = workbook.addWorksheet('Break-even');
  be.addRow(['Break-even analysis']).font = { bold: true, size: 13 };
  be.addRow([]);
  var mixR = 'Inputs!D9:D' + last, priceR = 'Inputs!B9:B' + last, vcR = 'Inputs!C9:C' + last;
  var NA = function (v) { return v === null ? 'n/a' : v; };
  var items = [
    ['Total sales mix', '=SUM(' + mixR + ')', b.totalMix, NUM],
    ['Average selling price (weighted by mix)', '=SUMPRODUCT(' + priceR + ',' + mixR + ')/B3', b.avgPrice, NUM2],
    ['Average variable cost per unit', '=SUMPRODUCT(' + vcR + ',' + mixR + ')/B3', b.avgVc, NUM2],
    ['Contribution per unit', '=B4-B5', b.cm, NUM2],
    ['Contribution margin ratio', '=B6/B4', b.cmRatio, PCT],
    ['Break-even units', '=IF(B6>0,Inputs!B4/B6,"n/a")', NA(b.be), NUM],
    ['Break-even revenue', '=IF(B6>0,B8*B4,"n/a")', NA(b.beRevenue), NUM],
    ['Expected sales volume', '=Inputs!B5', b.volume, NUM],
    ['Expected revenue', '=B10*B4', b.revenue, NUM],
    ['Total contribution', '=B10*B6', b.contribution, NUM],
    ['Fixed costs', '=Inputs!B4', b.fixed, NUM],
    ['Profit at expected volume', '=B12-B13', b.profit, NUM],
    ['Margin of safety (units)', '=IF(B6>0,B10-B8,"n/a")', NA(b.mosUnits), NUM],
    ['Margin of safety (%)', '=IF(AND(B6>0,B10>0),B15/B10,"n/a")', NA(b.mos), PCT],
    ['Operating leverage (contribution ÷ profit)', '=IF(B14=0,"n/a",B12/B14)', NA(b.dol), '0.00"x"'],
    ['Units needed for target profit', '=IF(B6>0,(Inputs!B4+Inputs!B6)/B6,"n/a")', NA(b.targetUnits), NUM]
  ];
  items.forEach(function (it, i) {
    var rr = 3 + i;
    be.getCell('A' + rr).value = it[0];
    be.getCell('B' + rr).value = { formula: it[1].slice(1), result: it[2] };
    be.getCell('B' + rr).numFmt = it[3];
  });
  be.getCell('A14').font = be.getCell('B14').font = { bold: true };
  be.addRow([]);
  be.getRow(21).values = ['Product', 'Sales mix %', 'Selling price', 'Variable cost', 'Contribution per unit', 'Units at expected volume', 'Break-even units', 'Break-even revenue'];
  styleHeader(be, 21);
  b.products.forEach(function (p, i) {
    var rr = 22 + i, src = 9 + i;
    be.getCell('A' + rr).value = { formula: 'Inputs!A' + src, result: p.name };
    be.getCell('B' + rr).value = { formula: 'Inputs!D' + src + '/$B$3', result: p.share };
    be.getCell('C' + rr).value = { formula: 'Inputs!B' + src, result: p.price };
    be.getCell('D' + rr).value = { formula: 'Inputs!C' + src, result: p.vc };
    be.getCell('E' + rr).value = { formula: 'C' + rr + '-D' + rr, result: p.cm };
    be.getCell('F' + rr).value = { formula: '$B$10*B' + rr, result: p.units };
    be.getCell('G' + rr).value = { formula: 'IF($B$6>0,$B$8*B' + rr + ',"n/a")', result: NA(p.beUnits) };
    be.getCell('H' + rr).value = { formula: 'IF($B$6>0,G' + rr + '*C' + rr + ',"n/a")', result: NA(p.beRevenue) };
    ['B'].forEach(function (c) { be.getCell(c + rr).numFmt = PCT; });
    ['C', 'D', 'E'].forEach(function (c) { be.getCell(c + rr).numFmt = NUM2; });
    ['F', 'G', 'H'].forEach(function (c) { be.getCell(c + rr).numFmt = NUM; });
  });
  [44, 18, 16, 16, 20, 24, 18, 20].forEach(function (w, i) { be.getColumn(i + 1).width = w; });

  // Target profit sheet
  var tp = workbook.addWorksheet('Target Profit');
  tp.addRow(['What would it take to reach the target profit? (one change at a time)']).font = { bold: true, size: 13 };
  tp.addRow([]);
  tp.addRow(['What changes', 'Today', 'Needed', 'Change']);
  styleHeader(tp, 3);
  var need = requirements(b);
  var formulas = {
    'Sales volume': ['Inputs!B5', "(Inputs!B4+Inputs!B6)/'Break-even'!B6", NUM],
    'Average selling price': ["'Break-even'!B4", "(Inputs!B4+Inputs!B6)/Inputs!B5+'Break-even'!B5", NUM2],
    'Average variable cost per unit': ["'Break-even'!B5", "'Break-even'!B4-(Inputs!B4+Inputs!B6)/Inputs!B5", NUM2],
    'Fixed costs': ['Inputs!B4', "Inputs!B5*'Break-even'!B6-Inputs!B6", NUM]
  };
  need.forEach(function (r, i) {
    var rr = 4 + i, f = formulas[r.what];
    tp.getCell('A' + rr).value = r.what;
    tp.getCell('B' + rr).value = { formula: f[0], result: r.now };
    tp.getCell('C' + rr).value = { formula: f[1], result: r.needed };
    tp.getCell('D' + rr).value = { formula: 'IF(B' + rr + '=0,"n/a",C' + rr + '/B' + rr + '-1)', result: r.change === null ? 'n/a' : r.change };
    tp.getCell('B' + rr).numFmt = f[2]; tp.getCell('C' + rr).numFmt = f[2]; tp.getCell('D' + rr).numFmt = '+0.0%;[Red]-0.0%;0.0%';
  });
  [34, 18, 18, 14].forEach(function (w, i) { tp.getColumn(i + 1).width = w; });

  // Sensitivity sheet
  var lg = lastGrid, g = lg.grid;
  var se = workbook.addWorksheet('Sensitivity');
  se.addRow([OUTPUTS[lg.output] + ': ' + VARIABLES[lg.rowVar].toLowerCase() + ' (down) against ' + VARIABLES[lg.colVar].toLowerCase() + ' (across)']).font = { bold: true, size: 13 };
  se.addRow(['Each step is ' + lg.step + '%. Sales volume and the other inputs stay at the values on the Inputs sheet unless shown here.']);
  se.addRow([]);
  se.getCell('A4').value = 'Change in ' + VARIABLES[lg.rowVar].toLowerCase() + ' (down) / ' + VARIABLES[lg.colVar].toLowerCase() + ' (across)';
  g.steps.forEach(function (c, j) { var cell = se.getCell(COLS[j + 1] + '4'); cell.value = c; cell.numFmt = '+0%;-0%;0%'; });
  styleHeader(se, 4);
  var P = "'Break-even'!$B$4", V = "'Break-even'!$B$5", F = 'Inputs!$B$4', Q = 'Inputs!$B$5';
  g.steps.forEach(function (rs, i) {
    var rr = 5 + i;
    var rc = se.getCell('A' + rr); rc.value = rs; rc.numFmt = '+0%;-0%;0%'; rc.font = { bold: true };
    g.steps.forEach(function (cs, j) {
      var col = COLS[j + 1], rowRef = '$A' + rr, colRef = col + '$4';
      var p = adjRef('price', lg.rowVar, lg.colVar, rowRef, colRef), v = adjRef('vc', lg.rowVar, lg.colVar, rowRef, colRef),
          f = adjRef('fixed', lg.rowVar, lg.colVar, rowRef, colRef), q = adjRef('volume', lg.rowVar, lg.colVar, rowRef, colRef);
      var cm = '(' + P + '*(1+' + p + ')-' + V + '*(1+' + v + '))', fx = F + '*(1+' + f + ')', vol = Q + '*(1+' + q + ')';
      var formula = { profit: vol + '*' + cm + '-' + fx,
        be: 'IF(' + cm + '<=0,"n/a",' + fx + '/' + cm + ')',
        mos: 'IF(OR(' + cm + '<=0,' + vol + '<=0),"n/a",(' + vol + '-' + fx + '/' + cm + ')/' + vol + ')' }[lg.output];
      var value = g.cells[i][j];
      var cell = se.getCell(col + rr);
      cell.value = { formula: formula, result: value === null ? 'n/a' : value };
      cell.numFmt = lg.output === 'mos' ? PCT : NUM;
      if (value !== null && Math.abs(value - g.base) > 1e-9) {
        var better = (value > g.base) !== (lg.output === 'be');
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: better ? 'FFDDE8D5' : 'FFF3D9DC' } };
      }
      if (i === 3 && j === 3) cell.font = { bold: true };
    });
  });
  se.getColumn(1).width = 52;
  for (var c = 2; c <= 8; c++) se.getColumn(c).width = 16;
  return workbook;
}

/* ---------- Wiring ---------- */
['rowvar', 'colvar'].forEach(function (id) {
  Object.keys(VARIABLES).forEach(function (k) { $(id).add(new Option(VARIABLES[k], k)); });
});
Object.keys(OUTPUTS).forEach(function (k) { $('output').add(new Option(OUTPUTS[k], k)); });
$('rowvar').value = 'price';
$('colvar').value = 'volume';

function keepDifferent(changed) {
  var other = changed === 'rowvar' ? 'colvar' : 'rowvar';
  if ($(changed).value === $(other).value) {
    $(other).value = Object.keys(VARIABLES).filter(function (k) { return k !== $(changed).value; })[0];
  }
  if (base && !base.error && !$('sens').hidden) drawSensitivity();
}
$('rowvar').onchange = function () { keepDifferent('rowvar'); };
$('colvar').onchange = function () { keepDifferent('colvar'); };
$('output').onchange = $('step').oninput = function () { if (base && !$('sens').hidden) drawSensitivity(); };
['fixed', 'volume', 'target', 'currency'].forEach(function (id) { $(id).oninput = update; });
$('add').onclick = function () { products.push({ name: 'Product ' + String.fromCharCode(65 + products.length % 26), price: 0, vc: 0, mix: 1 }); drawProducts(); update(); };
$('demo').onclick = function () { load(SAMPLE); };
$('single').onclick = function () { load({ products: [{ name: 'Product A', price: 100, vc: 60, mix: 100 }], fixed: 200000, volume: 6000, target: 0 }); };
$('download').onclick = function () {
  try { saveWorkbook(buildWorkbook(), 'Break-even and Sensitivity Working Paper.xlsx'); }
  catch (e) { $('error').textContent = 'Could not create the Excel file. ' + e.message; }
};
drawProducts();
update(true);
