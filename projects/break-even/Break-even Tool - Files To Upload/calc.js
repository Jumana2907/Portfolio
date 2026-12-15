// Break-even and sensitivity maths. No page code in here, so it can be tested on its own.

function toNum(v) { var n = Number(v); return isFinite(n) ? n : 0; }

var VARIABLES = {
  price: 'Selling price',
  vc: 'Variable cost per unit',
  fixed: 'Fixed costs',
  volume: 'Sales volume'
};
var OUTPUTS = {
  profit: 'Profit',
  be: 'Break-even units',
  mos: 'Margin of safety'
};

// inp: { products: [{ name, price, vc, mix }], fixed, volume, target }
function analyse(inp) {
  var ps = (inp.products || []).map(function (p) {
    return { name: p.name || 'Product', price: toNum(p.price), vc: toNum(p.vc), mix: toNum(p.mix) };
  }).filter(function (p) { return p.mix > 0; });
  var out = { products: ps, fixed: toNum(inp.fixed), volume: toNum(inp.volume), target: toNum(inp.target) };
  if (!ps.length) { out.error = 'Add at least one product with a sales mix above zero.'; return out; }

  out.totalMix = ps.reduce(function (s, p) { return s + p.mix; }, 0);
  ps.forEach(function (p) {
    p.share = p.mix / out.totalMix;
    p.cm = p.price - p.vc;
    p.cmRatio = p.price ? p.cm / p.price : null;
  });
  out.avgPrice = ps.reduce(function (s, p) { return s + p.share * p.price; }, 0);
  out.avgVc = ps.reduce(function (s, p) { return s + p.share * p.vc; }, 0);
  out.cm = out.avgPrice - out.avgVc;
  out.cmRatio = out.avgPrice ? out.cm / out.avgPrice : null;

  out.revenue = out.volume * out.avgPrice;
  out.contribution = out.volume * out.cm;
  out.profit = out.contribution - out.fixed;

  if (out.cm > 0) {
    out.be = out.fixed / out.cm;
    out.beRevenue = out.be * out.avgPrice;
    out.targetUnits = (out.fixed + out.target) / out.cm;
    out.mosUnits = out.volume - out.be;
    out.mos = out.volume > 0 ? out.mosUnits / out.volume : null;
  } else {
    out.be = out.beRevenue = out.targetUnits = out.mosUnits = out.mos = null;
    out.warning = 'Average variable cost is at or above the average selling price, so every sale loses money and there is no break-even point.';
  }
  out.dol = out.profit !== 0 ? out.contribution / out.profit : null;

  ps.forEach(function (p) {
    p.units = out.volume * p.share;
    p.contribution = p.units * p.cm;
    p.beUnits = out.be === null ? null : out.be * p.share;
    p.beRevenue = p.beUnits === null ? null : p.beUnits * p.price;
  });
  return out;
}

// adj: fractional changes, such as { price: 0.05, vc: -0.1 }
function scenario(base, adj) {
  adj = adj || {};
  var price = base.avgPrice * (1 + (adj.price || 0));
  var vc = base.avgVc * (1 + (adj.vc || 0));
  var fixed = base.fixed * (1 + (adj.fixed || 0));
  var volume = base.volume * (1 + (adj.volume || 0));
  var cm = price - vc;
  var be = cm > 0 ? fixed / cm : null;
  return {
    price: price, vc: vc, fixed: fixed, volume: volume, cm: cm,
    profit: volume * cm - fixed,
    be: be,
    mos: be !== null && volume > 0 ? (volume - be) / volume : null
  };
}

// Two-way grid: rows change one variable, columns another. Seven steps each way: -3 to +3 steps.
function grid(base, rowVar, colVar, stepPercent, output) {
  var steps = [-3, -2, -1, 0, 1, 2, 3].map(function (k) { return k * stepPercent / 100; });
  var cells = steps.map(function (r) {
    return steps.map(function (c) {
      var adj = {};
      adj[rowVar] = r;
      adj[colVar] = (adj[colVar] || 0) + c;
      return scenario(base, adj)[output];
    });
  });
  return { steps: steps, cells: cells, base: cells[3][3] };
}

// What change in one variable alone reaches the target profit? (others held at today's values)
function requirements(base) {
  var need = base.fixed + base.target, q = base.volume, rows = [];
  if (base.cm > 0) rows.push({ what: 'Sales volume', now: q, needed: need / base.cm, unit: 'units' });
  if (q > 0) {
    rows.push({ what: 'Average selling price', now: base.avgPrice, needed: need / q + base.avgVc, unit: '' });
    rows.push({ what: 'Average variable cost per unit', now: base.avgVc, needed: base.avgPrice - need / q, unit: '' });
    rows.push({ what: 'Fixed costs', now: base.fixed, needed: q * base.cm - base.target, unit: '' });
  }
  rows.forEach(function (r) { r.change = r.now ? r.needed / r.now - 1 : null; });
  return rows;
}

if (typeof module !== 'undefined') module.exports = { analyse: analyse, scenario: scenario, grid: grid, requirements: requirements, VARIABLES: VARIABLES, OUTPUTS: OUTPUTS };
