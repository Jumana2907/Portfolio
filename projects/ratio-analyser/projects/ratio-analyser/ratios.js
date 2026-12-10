// Line items and ratio formulas.

var GROUPS = [
  ['Income statement', [
    ['revenue', 'Revenue'], ['cogs', 'Cost of sales'], ['grossProfit', 'Gross profit'], ['otherIncome', 'Other income'],
    ['sellingExpenses', 'Selling and distribution expenses'], ['adminExpenses', 'Administrative and general expenses'],
    ['otherExpenses', 'Other operating expenses'], ['impairment', 'Impairment / expected credit loss'],
    ['operatingProfit', 'Operating profit'], ['dna', 'Depreciation and amortisation'],
    ['shareOfAssociates', 'Share of profit of associates / JVs'], ['interestIncome', 'Finance income'], ['interest', 'Finance costs'],
    ['profitBeforeTax', 'Profit / (loss) before tax'], ['incomeTax', 'Income tax expense'],
    ['netProfit', 'Net profit / (loss) for the year'], ['oci', 'Other comprehensive income / (loss)'],
    ['totalComprehensive', 'Total comprehensive income / (loss)']
  ]],
  ['Assets', [
    ['ppe', 'Property, plant and equipment'], ['rouAssets', 'Right-of-use assets'], ['intangibles', 'Intangible assets and goodwill'],
    ['investmentProperty', 'Investment property'], ['investments', 'Investments and financial assets'],
    ['deferredTaxAsset', 'Deferred tax assets'], ['otherNonCurrentAssets', 'Other non-current assets'],
    ['totalNonCurrentAssets', 'Total non-current assets'], ['inventory', 'Inventory'], ['receivables', 'Trade receivables'],
    ['dueFromRP', 'Due from related parties'], ['prepayments', 'Prepayments and other receivables'],
    ['otherCurrentAssets', 'Other current assets'], ['cash', 'Cash and equivalents'],
    ['currentAssets', 'Total current assets'], ['totalAssets', 'Total assets']
  ]],
  ['Liabilities', [
    ['payables', 'Trade payables'], ['dueToRP', 'Due to related parties'], ['otherPayables', 'Accruals and other payables'],
    ['taxPayable', 'Income tax payable'], ['currentLiabilities', 'Total current liabilities'],
    ['debt', 'Debt (all borrowings and leases)'], ['eosb', 'Employees\' end of service benefits'],
    ['provisions', 'Provisions'], ['deferredTaxLiability', 'Deferred tax liabilities'],
    ['totalNonCurrentLiabilities', 'Total non-current liabilities'], ['totalLiabilities', 'Total liabilities'],
    ['totalEquityLiabilities', 'Total equity and liabilities']
  ]],
  ['Equity', [
    ['shareCapital', 'Share capital'], ['sharePremium', 'Share premium'], ['treasuryShares', 'Treasury shares'],
    ['statutoryReserve', 'Statutory / legal reserve'], ['otherReserves', 'Other reserves (general, revaluation, FVOCI, translation)'],
    ['retainedEarnings', 'Retained earnings / (accumulated losses)'], ['equityAttributable', 'Equity attributable to owners'],
    ['nci', 'Non-controlling interests'], ['equity', 'Total equity']
  ]],
  ['Equity movements', [
    ['dividends', 'Dividends declared / paid'], ['sharesIssued', 'Issue of shares / capital introduced'],
    ['transferToReserve', 'Transfer to reserves']
  ]],
  ['Cash flow: operating', [
    ['cfStart', 'Profit before tax / for the year (start of cash flow)'], ['cfDepreciation', 'Depreciation'],
    ['cfAmortisation', 'Amortisation'], ['cfImpairment', 'Impairment / expected credit loss'],
    ['cfGainOnSale', '(Gain) / loss on sale of assets'], ['cfFinanceCost', 'Finance costs (add back)'],
    ['cfFinanceIncome', 'Finance income (deduct)'], ['cfEosbProvision', 'End of service benefits provision'],
    ['cfOtherNonCash', 'Other non-cash adjustments'], ['cfOperatingBeforeWC', 'Operating cash flow before working capital'],
    ['cfInventory', 'Change in inventory'], ['cfReceivables', 'Change in trade receivables'],
    ['cfDueFromRP', 'Change in due from related parties'], ['cfPrepayments', 'Change in prepayments and other assets'],
    ['cfPayables', 'Change in trade payables'], ['cfDueToRP', 'Change in due to related parties'],
    ['cfOtherPayables', 'Change in accruals and other payables'], ['cfCashFromOperations', 'Cash generated from operations'],
    ['cfInterestPaid', 'Interest paid'], ['cfTaxPaid', 'Income tax paid'], ['cfEosbPaid', 'End of service benefits paid'],
    ['cfOperating', 'Net cash from operating activities']
  ]],
  ['Cash flow: investing', [
    ['cfPurchasePPE', 'Purchase of property, plant and equipment'], ['cfSalePPE', 'Proceeds from sale of property, plant and equipment'],
    ['cfPurchaseIntangibles', 'Purchase of intangible assets'], ['cfPurchaseInvestments', 'Purchase of investments'],
    ['cfSaleInvestments', 'Proceeds from sale of investments'], ['cfTermDeposits', 'Term deposits placed / matured'],
    ['cfInterestReceived', 'Interest received'], ['cfDividendsReceived', 'Dividends received'],
    ['cfInvesting', 'Net cash from investing activities']
  ]],
  ['Cash flow: financing', [
    ['cfBorrowingsProceeds', 'Proceeds from borrowings'], ['cfBorrowingsRepaid', 'Repayment of borrowings'],
    ['cfLeasePaid', 'Payment of lease liabilities'], ['cfRPFinancing', 'Related party loans / advances'],
    ['cfShareIssue', 'Proceeds from issue of shares'], ['cfDividendsPaid', 'Dividends paid'],
    ['cfFinancing', 'Net cash from financing activities']
  ]],
  ['Cash flow: cash movement', [
    ['cfNetChange', 'Net change in cash and cash equivalents'], ['cfFx', 'Effect of exchange rate changes'],
    ['cfOpening', 'Cash and cash equivalents at start of year'], ['cfClosing', 'Cash and cash equivalents at end of year']
  ]]
];

var ITEMS = [];
GROUPS.forEach(function (g) { g[1].forEach(function (i) { ITEMS.push([i[0], i[1], g[0]]); }); });

// These are costs, so a figure shown in brackets is still treated as a positive amount.
var COSTS = ['cogs', 'dna', 'interest', 'sellingExpenses', 'adminExpenses', 'otherExpenses', 'impairment'];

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
