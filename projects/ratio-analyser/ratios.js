// Line items and ratio formulas.

var ITEMS = [
  ['revenue', 'Revenue'], ['cogs', 'Cost of sales'], ['operatingProfit', 'Operating profit'],
  ['dna', 'Depreciation and amortisation'], ['interest', 'Finance costs'], ['netProfit', 'Net profit'],
  ['cash', 'Cash and equivalents'], ['receivables', 'Trade receivables'], ['inventory', 'Inventory'],
  ['currentAssets', 'Total current assets'], ['totalAssets', 'Total assets'], ['payables', 'Trade payables'],
  ['currentLiabilities', 'Total current liabilities'], ['debt', 'Debt (all borrowings and leases)'], ['equity', 'Total equity']
];

// These are costs, so a figure shown in brackets is still treated as a positive amount.
var COSTS = ['cogs', 'dna', 'interest'];

// expr: the formula. positive: values that must be above zero for the ratio to mean anything.
var RATIOS = [
  { group: 'Profitability', name: 'Gross margin', unit: '%', expr: '(revenue-cogs)/revenue', positive: ['revenue'] },
  { group: 'Profitability', name: 'Operating margin', unit: '%', expr: 'operatingProfit/revenue', positive: ['revenue'] },
  { group: 'Profitability', name: 'Net margin', unit: '%', expr: 'netProfit/revenue', positive: ['revenue'] },
  { group: 'Profitability', name: 'Return on equity', unit: '%', expr: 'netProfit/equity', positive: ['equity'] },
  { group: 'Profitability', name: 'Return on assets', unit: '%', expr: 'netProfit/totalAssets', positive: ['totalAssets'] },
  { group: 'Profitability', name: 'Return on capital employed', unit: '%', expr: 'operatingProfit/(totalAssets-currentLiabilities)', positive: ['(totalAssets-currentLiabilities)'] },
  { group: 'Liquidity', name: 'Current ratio', unit: 'x', expr: 'currentAssets/currentLiabilities', positive: ['currentLiabilities'] },
  { group: 'Liquidity', name: 'Quick ratio', unit: 'x', expr: '(currentAssets-inventory)/currentLiabilities', positive: ['currentLiabilities'] },
  { group: 'Liquidity', name: 'Cash ratio', unit: 'x', expr: 'cash/currentLiabilities', positive: ['currentLiabilities'] },
  { group: 'Leverage', name: 'Debt to equity', unit: 'x', expr: 'debt/equity', positive: ['equity'] },
  { group: 'Leverage', name: 'Net debt to EBITDA', unit: 'x', expr: '(debt-cash)/(operatingProfit+dna)', positive: ['(operatingProfit+dna)'] },
  { group: 'Leverage', name: 'Interest cover', unit: 'x', expr: 'operatingProfit/interest', positive: ['interest'] },
  { group: 'Efficiency', name: 'Receivable days', unit: 'days', expr: 'receivables/revenue*365', positive: ['revenue'] },
  { group: 'Efficiency', name: 'Inventory days', unit: 'days', expr: 'inventory/cogs*365', positive: ['cogs'] },
  { group: 'Efficiency', name: 'Payable days', unit: 'days', expr: 'payables/cogs*365', positive: ['cogs'] },
  { group: 'Efficiency', name: 'Cash conversion cycle', unit: 'days', expr: 'receivables/revenue*365+inventory/cogs*365-payables/cogs*365', positive: ['revenue', 'cogs'] },
  { group: 'Efficiency', name: 'Asset turnover', unit: 'x', expr: 'revenue/totalAssets', positive: ['totalAssets'] }
];

function itemsUsed(ratio) {
  return ITEMS.map(function (i) { return i[0]; }).filter(function (key) {
    return new RegExp('\\b' + key + '\\b').test(ratio.expr);
  });
}

// values: { revenue: 100, ... } with missing figures left out. Returns null when not available.
function calculate(ratio, values) {
  var keys = itemsUsed(ratio);
  if (keys.some(function (k) { return typeof values[k] !== 'number'; })) return null;
  var run = function (expr) {
    return Function.apply(null, keys.concat('return ' + expr)).apply(null, keys.map(function (k) { return values[k]; }));
  };
  if (ratio.positive.some(function (p) { return !(run(p) > 0); })) return null;
  return run(ratio.expr);
}

// A change is flagged at 5 percentage points for % ratios, otherwise at 20% of the prior figure.
function isSwing(ratio, now, before) {
  if (now === null || before === null) return false;
  if (ratio.unit === '%') return Math.abs(now - before) >= 0.05 - 1e-9;
  if (before === 0) return now !== 0;
  return Math.abs(now - before) / Math.abs(before) >= 0.2 - 1e-9;
}
