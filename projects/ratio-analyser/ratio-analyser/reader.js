// Turns spreadsheet rows into financial statement lines and guesses what each line is.

// Wording patterns, matched against a cleaned label (lower case, no punctuation, no "Less:" or note numbers).
var CHANGE = '((change|changes|increase|decrease|movement|movements)( in)? )?';
function wc(words) { return new RegExp('^' + CHANGE + '(' + words + ')$'); }

var PATTERNS = {
  // Income statement
  revenue: /^(total )?(revenue|revenues|sales|turnover|net sales|net revenue|revenue from contracts with customers|revenue from operations)$/,
  cogs: /^(cost of (sales|revenue|revenues|goods sold|operations|services|sales and services)|direct costs?)$/,
  grossProfit: /^gross (profit|income|margin|result)$/,
  otherIncome: /^(other (operating )?(income|gains?)( net)?|miscellaneous income|other gains and losses( net)?)$/,
  sellingExpenses: /^(selling (and|&) (distribution|marketing)( expenses| costs)?|selling expenses|distribution (expenses|costs)|marketing (and distribution )?expenses|sales and marketing expenses)$/,
  adminExpenses: /^(general (and|&) administrati(ve|on)( expenses| costs)?|administrati(ve|on) (and|&) general( expenses| costs)?|administrati(ve|on) (expenses|costs)|general (and|&) admin( expenses)?|admin (and|&) general( expenses)?|admin(istrative)? (expenses|costs)|general expenses|g ?& ?a( expenses)?|selling general (and|&) administrati(ve|on)( expenses)?)$/,
  otherExpenses: /^(other (operating )?(expenses?|costs|losses)( net)?)$/,
  impairment: /^(net )?(impairment|expected credit loss|ecl)( loss(es)?| charges?| expenses?| allowance)?( (on|of|for) .+)?$|^provision for (expected credit loss(es)?|doubtful (debts|receivables))$/,
  operatingProfit: /^(operating (profit|income|result)|(profit|income) from operations|(profit|income|results?) from operating activities|ebit)$/,
  dna: /^(depreciation|amorti[sz]ation)( (and|&) amorti[sz]ation)?( expenses?)?( (of|on) .+)?$/,
  shareOfAssociates: /^share of (the )?(profit|results?|income|loss)( (and|or) (loss|profit))?( (of|from|in) .+)?$/,
  interestIncome: /^(finance income|interest income|investment income|finance and investment income|income from (bank )?deposits|interest on (bank )?deposits)( net)?$/,
  interest: /^(finance (cost|costs|expense|expenses|charges)|interest (cost|costs|expense|expenses)|borrowing costs|interest and finance (costs|charges))( net)?$/,
  profitBeforeTax: /^(net )?(profit|income|earnings|results?|loss)( for the (year|period))? before (income |corporate )?tax(ation)?( for the (year|period))?$/,
  incomeTax: /^((income|corporate) tax|tax(ation)?)( (expense|expenses|charge|credit|benefit))*( for the (year|period))?$/,
  netProfit: /^(net )?(profit|income|earnings|results?|loss)( (after|for) (the )?(tax(ation)?|(year|period)))*( (for|of) the (year|period))?( after (income |corporate )?tax(ation)?)?( (before|after) transfers? .+)?$/,
  oci: /^(total )?other comprehensive (income|profit|loss|expense)( for the (year|period))?( net of (income )?tax(ation)?)?$/,
  totalComprehensive: /^total comprehensive (income|profit|loss|expense)( for the (year|period))?( net of tax)?$|^comprehensive (income|loss) for the (year|period)$/,

  // Assets
  ppe: /^(property plant (and|&) equipment|property (and|&) equipment|plant (and|&) equipment|ppe|fixed assets|tangible (fixed )?assets)( net)?$/,
  rouAssets: /^right of use assets?( net)?$/,
  intangibles: /^(intangible assets?( (and|&) goodwill)?|goodwill( (and|&) intangible assets)?|intangibles)$/,
  investmentProperty: /^investment propert(y|ies)$/,
  investments: /^((long term |non current )?investments?|financial assets( at .+)?|investments? in (associates?|joint ventures?|subsidiar(y|ies))( .+)?|equity accounted investments?|investments? at fair value.*)$/,
  deferredTaxAsset: /^deferred tax assets?( net)?$/,
  otherNonCurrentAssets: /^other non current assets?$/,
  totalNonCurrentAssets: /^total non current assets$/,
  inventory: /^(inventory|inventories|stock|stocks)( net)?$/,
  receivables: /^(trade receivables|trade and other receivables|accounts? receivables?|receivables|debtors|trade debtors)( net)?( and prepayments)?$/,
  dueFromRP: /^((amounts?|balances?) )?due from (a )?(related part(y|ies)|shareholders?|directors?|affiliates?|group companies)( .+)?$/,
  prepayments: /^(prepayments?( (and|&) (other )?(receivables|current assets|assets|deposits))?|prepaid expenses( (and|&) .+)?|advances (and|&) prepayments|other receivables( (and|&) prepayments)?|deposits (and|&) prepayments|prepayments deposits (and|&) other receivables)$/,
  otherCurrentAssets: /^other current assets$/,
  cash: /^(cash|cash and cash equivalents|cash and bank balances|bank balances and cash|cash at bank( (and|&) in hand)?|cash and balances with banks|cash in hand and at bank|cash and bank)$/,
  currentAssets: /^total current assets$/,
  totalAssets: /^total assets$/,

  // Liabilities
  payables: /^(trade payables|trade and other payables|accounts? payables?|payables|creditors|trade creditors)( (and|&) accruals)?$/,
  dueToRP: /^((amounts?|balances?) )?due to (a )?(related part(y|ies)|shareholders?|directors?|affiliates?|group companies)( .+)?$/,
  otherPayables: /^(accruals( (and|&) (other )?(payables|liabilities))?|accrued (expenses|liabilities)( (and|&) .+)?|other payables( (and|&) accruals)?|other current liabilities|contract liabilities|deferred revenue|advances from customers)$/,
  taxPayable: /^((income|corporate) tax(ation)? (payable|liability|liabilities)|(current )?tax liabilit(y|ies)|provision for (income |corporate )?tax(ation)?|(current )?tax payable|zakat and tax payable)$/,
  currentLiabilities: /^total current liabilities$/,
  debt: /^((current|non current)( portion of)? )?(interest bearing )?(bank )?(borrowing|borrowings|loan|loans|loans and borrowings|term loan|term loans|overdraft|overdrafts|debt|lease liability|lease liabilities|sukuk|bonds|islamic financing|murabaha|bank facilities)( current| non current)?( portion)?$/,
  eosb: /^((provision for )?(employees?|staff) (end (of )?service|terminal) (benefits?|indemnity|gratuity)( (provision|liability|obligations?))?|(provision for )?end of service (benefits?|indemnity|gratuity)( (provision|liability))?|employee benefits?( obligations?| liabilit(y|ies))?)$/,
  provisions: /^(other )?provisions?$/,
  deferredTaxLiability: /^deferred tax liabilit(y|ies)( net)?$/,
  totalNonCurrentLiabilities: /^total non current liabilities$/,
  totalLiabilities: /^total liabilities$/,
  totalEquityLiabilities: /^total equity (and|&) liabilities$|^total liabilities (and|&) equity$/,

  // Equity
  shareCapital: /^(share capital|issued (share )?capital|paid up (share )?capital|called up share capital|issued and paid up (share )?capital|capital)$/,
  sharePremium: /^(share premium( account)?|additional paid in capital)$/,
  treasuryShares: /^(treasury shares?|own shares|treasury stock)$/,
  statutoryReserve: /^(statutory (and legal )?reserves?|legal reserve|statutory (and|&) legal reserve|legal (and|&) statutory reserve|regulatory reserve)$/,
  otherReserves: /^(other reserves?|general reserve|capital reserve|revaluation (reserve|surplus)|fair value reserve|hedging reserve|cash flow hedge reserve|foreign currency translation reserve|translation reserve|merger reserve|reserves|other components of equity|fvoci reserve|special reserve|voluntary reserve|(partners|shareholders|members|owners)( loan| current| capital)? accounts?|(current|loan) accounts? of (partners|shareholders|owners))$/,
  retainedEarnings: /^(retained (earnings|profits?)|accumulated (losses|profits?|deficit)|retained earnings accumulated (losses|deficit)|accumulated (losses|deficit) retained earnings)$/,
  equityAttributable: /^(total )?equity attributable to (the )?(owners|shareholders|equity holders|equity shareholders|members|parent)( of the (company|parent))?$/,
  nci: /^(non controlling interests?|minority interests?|nci)$/,
  equity: /^(total equity|total (shareholders|owners) (equity|funds)|shareholders (equity|funds)|total equity and reserves|equity and reserves|net assets)$/,

  // Equity movements
  dividends: /^(dividends?( (declared|paid|proposed|distributed|declared and paid))?|cash dividends?( (paid|declared))?|dividend distribution|dividends (paid )?to (shareholders|owners))$/,
  sharesIssued: /^(issue of (share capital|shares|ordinary shares|new shares)|shares issued|capital (introduced|contribution|contributions|injection)|increase in (share )?capital|issuance of shares|new shares issued)$/,
  transferToReserve: /^transfers? (to|from) (the )?(statutory |legal |general |other )*reserves?$|^transfers? to reserves?$/,

  // Cash flow: operating
  cfStart: /^total comprehensive (income|profit|loss)( for the (year|period))?$|^(net )?(profit|income|earnings|results?|loss)( (before|after) (income |corporate )?tax(ation)?)?( for the (year|period))?( before (income |corporate )?tax(ation)?)?$/,
  cfDepreciation: /^depreciation( (and|&) amorti[sz]ation)?( expenses?)?( (of|on|for) .+)?$/,
  cfAmortisation: /^amorti[sz]ation( expenses?)?( (of|on|for) .+)?$/,
  cfImpairment: /^(impairment|expected credit loss(es)?|ecl|provision for (expected credit loss(es)?|doubtful (debts|receivables|accounts)|impairment)|allowance for .+|(bad debts?|receivables) written off|write offs?)( .+)?$/,
  cfGainOnSale: /^(gain|loss|profit)( (and|or|loss|gain))? (on|from|upon|arising on) (the )?(sale|disposal)( (of|on) .+)?$/,
  cfFinanceCost: /^(finance (cost|costs|expenses?|charges)|interest (expense|expenses|cost|costs))( .+)?$/,
  cfFinanceIncome: /^(finance income|interest income|investment income)( .+)?$/,
  cfEosbProvision: /^(provision for |charge for |provision charge for )?((employees?|staff) )?(end (of )?service|terminal) (benefits?|indemnity|gratuity)( (provision|charge|expenses?|accrual))?$/,
  cfOtherNonCash: /^((other )?non cash (items|adjustments|movements)|other adjustments|adjustments)( .+)?$/,
  cfOperatingBeforeWC: /(before (the )?(changes|movements) in working capital|before working capital( changes| movements)?)$/,
  cfInventory: wc('inventor(y|ies)|stocks?'),
  cfReceivables: wc('trade (and other )?(receivables|debtors)|accounts? receivables?|receivables|debtors'),
  cfDueFromRP: wc('((amounts?|balances?) )?due from .+'),
  cfPrepayments: wc('prepayments?( (and|&) (other )?(receivables|current assets|assets))?|other (current )?assets|other receivables( (and|&) prepayments)?|prepaid expenses( (and|&) .+)?|advances( (and|&) prepayments)?'),
  cfPayables: wc('trade (and other )?(payables|creditors)|accounts? payables?|payables|creditors'),
  cfDueToRP: wc('((amounts?|balances?) )?due to .+'),
  cfOtherPayables: wc('accruals( (and|&) (other )?(payables|liabilities))?|accrued (expenses|liabilities)|other (payables|current liabilities|liabilities)( (and|&) accruals)?|contract liabilities|deferred revenue'),
  cfCashFromOperations: /^(net )?cash( flows?)?( (generated|provided|used|from|by|in|and|operations))* operations$/,
  cfInterestPaid: /^(interest|finance (cost|costs|charges)|borrowing costs|profit) paid( .+)?$/,
  cfTaxPaid: /^((income|corporate) tax(es)?|tax(es)?|taxation|zakat( (and|&) tax)?) paid( .+)?$|^payments? of (income )?tax(es)?$/,
  cfEosbPaid: /(end (of )?service|terminal) (benefits?|indemnity|gratuity) paid$|^payments? of (employees )?(end (of )?service|terminal) .+$/,
  cfOperating: /^(net )?cash( flows?)?( (generated|provided|used|from|by|in|and|operating))* operating activities$/,

  // Cash flow: investing
  cfPurchasePPE: /^(purchases?|acquisitions?|additions?|payments?|expenditure)( (of|to|for|on))? (property|plant|ppe|fixed assets|capital expenditure|capital work|tangible|equipment|assets)( .+)?$|^capital expenditure$|^capex$/,
  cfSalePPE: /^(proceeds?|receipts?)( (from|on|of|upon))? (the )?(sales?|disposals?)( (of|on))? (property|plant|ppe|fixed assets|equipment|tangible|assets|assets held for sale)( .+)?$/,
  cfPurchaseIntangibles: /^(purchases?|acquisitions?|additions?|payments?|expenditure)( (of|to|for|on))? (intangible( assets)?|software|development (costs?|expenditure)|computer software)( .+)?$/,
  cfPurchaseInvestments: /^(purchases?|acquisitions?|additions?|payments?)( (of|to|for|in))? (investments?|financial assets|shares|securities|investment propert(y|ies)|subsidiar(y|ies)|associates?|joint ventures?)( .+)?$/,
  cfSaleInvestments: /^(proceeds?|receipts?)( (from|on|of|upon))? (the )?(sale|disposal|redemption|maturity|maturities|realisation)( (of|on))? (investments?|financial assets|securities|shares|investment propert(y|ies))( .+)?$/,
  cfTermDeposits: /^((placement|placements|investment|change|changes|increase|decrease|movement|movements|maturity|withdrawal|withdrawals)( (of|in))? )?(term|fixed|bank|margin|short term|restricted|call) (deposits?|cash|balances?)( .+)?$/,
  cfInterestReceived: /^(interest|finance income|profit|income from deposits) received( .+)?$|^interest income received$/,
  cfDividendsReceived: /^dividends? (income )?received( .+)?$/,
  cfInvesting: /^(net )?cash( flows?)?( (generated|provided|used|from|by|in|and|investing))* investing activities$/,

  // Cash flow: financing
  cfBorrowingsProceeds: /^(proceeds?|receipts?|drawdowns?|new|amounts? drawn)( (from|of|on|under))? (new )?(bank |term |islamic )?(borrowings?|loans?|debt|sukuk|bonds?|facilit(y|ies)|financing|murabaha|overdrafts?)( .+)?$/,
  cfBorrowingsRepaid: /^(repayments?|payments?|settlement)( (of|on|to))? (bank |term |islamic )?(borrowings?|loans?|debt|sukuk|bonds?|facilit(y|ies)|financing|murabaha|overdrafts?)( .+)?$/,
  cfLeasePaid: /^(repayments?|payments?|settlement)( (of|on))? (principal( portion| element)?( of)? )?(lease liabilit(y|ies)|lease (rentals?|payments?|obligations?|principal)|finance leases?)( .+)?$|^principal (element|portion|payments?) (of|on) lease.*$/,
  cfRPFinancing: /(loans?|advances?|funding|financing|borrowings?) (from|to|by) (a )?(related part(y|ies)|shareholders?|directors?|affiliates?|group companies)|related part(y|ies) (loans?|advances?|funding|financing)/,
  cfShareIssue: /^(proceeds?( (from|of|on))? (the )?(issue|issuance)( of)? (share capital|shares|ordinary shares|equity)|(issue|issuance) of (share capital|shares|ordinary shares)|capital (introduced|contribution|contributions|injection)|shares issued|increase in (share )?capital|proceeds from share capital)( .+)?$/,
  cfDividendsPaid: /^(dividends?( paid)?( to .+)?|payments? of dividends?( .+)?|dividends paid .+)$/,
  cfFinancing: /^(net )?cash( flows?)?( (generated|provided|used|from|by|in|and|financing))* financing activities$/,

  // Cash flow: cash movement
  cfNetChange: /^net (change|movement|increase|decrease)( in)? cash( (and|&) (cash )?equivalents| (and|&) bank balances)?$|^(change|movement)( in)? cash( (and|&) (cash )?equivalents)?$/,
  cfFx: /^(effects?|impact) of (exchange rate|foreign (exchange|currency)|currency)( (changes|movements|differences|fluctuations))?( on .+)?$|^foreign (exchange|currency) (differences|translation)( .+)?$|^exchange (difference|differences)( on cash.*)?$/,
  cfOpening: /^cash( (and|&) (cash )?equivalents| (and|&) bank( balances)?)?( (at|as at))?( the)? (beginning|start|opening)( of)?( the)?( year| period)?( net)?$|^opening (cash|balance)( (and|&) (cash )?equivalents)?( balance)?$|^cash( (and|&) (cash )?equivalents)? (at|as at) january$/,
  cfClosing: /^cash( (and|&) (cash )?equivalents| (and|&) bank( balances)?)?( (at|as at))?( the)? end( of)?( the)?( year| period)?( net)?$|^closing (cash|balance)( (and|&) (cash )?equivalents)?( balance)?$|^cash( (and|&) (cash )?equivalents)? (at|as at) december$|^cash (and|&) (cash )?equivalents$|^cash (and|&) bank balances$/
};

// Which statement each item belongs to. A line under a known heading only matches items from that statement.
var GROUP_SECTION = {
  'Income statement': ['pl'], 'Assets': ['bs'], 'Liabilities': ['bs'], 'Equity': ['bs', 'eq'], 'Equity movements': ['eq'],
  'Cash flow: operating': ['cf'], 'Cash flow: investing': ['cf'], 'Cash flow: financing': ['cf'], 'Cash flow: cash movement': ['cf']
};
var SECTIONS = {};
ITEMS.forEach(function (item) { SECTIONS[item[0]] = GROUP_SECTION[item[2]]; });
['netProfit', 'oci', 'totalComprehensive'].forEach(function (key) { SECTIONS[key] = ['pl', 'eq']; });

// Lines matched to these are added together; every other item takes a single line.
var SUM_ITEMS = ['debt', 'dna', 'otherReserves', 'cfDepreciation', 'cfAmortisation'];

function cleanLabel(text) {
  return String(text).toLowerCase()
    .replace(/\(loss\)\s*\/\s*(profit|income)/g, '$1')
    .replace(/\(loss\)|\/\s*loss|\/\s*\(loss\)/g, '')
    .replace(/\(?\bincrease\)?\s*\/\s*\(?decrease\)?|\(?\bdecrease\)?\s*\/\s*\(?increase\)?/g, 'change')
    .replace(/^\s*\(?(less|add)\)?\s*[:\-]\s*/, '')
    .replace(/\(?\bnotes?\.?\s*\d+[a-z]?\)?/g, '')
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

// Works out which statement a sheet name or heading refers to.
function sectionOfText(text) {
  var t = String(text).toLowerCase();
  if (/cash ?flows?|operating activities|investing activities|financing activities|^cf$/.test(t)) return 'cf';
  if (/changes in equity|statements? of equity|soce/.test(t)) return 'eq';
  if (/financial position|balance sheet|sofp|^bs$/.test(t)) return 'bs';
  if (/profit or loss|profit and loss|p ?& ?l|income statement|comprehensive income|statements? of operations|sopl|soci|pnl|^is$/.test(t)) return 'pl';
  return '';
}

// Finds the row holding the year headings. A title such as "Year ended 31 December 2025" sits in the first column, so it is not a header.
function findHeader(sheet) {
  for (var r = 0; r < sheet.rows.length; r++) {
    var found = [];
    sheet.rows[r].forEach(function (cell, c) {
      var year = yearOf(cell);
      if (year && !found.some(function (f) { return f.year === year; })) found.push({ column: c, year: year });
    });
    if (found.length && found.some(function (f) { return f.column > 0; })) return { row: r, columns: found };
  }
  return null;
}

// A statement of changes in equity is a grid: components across the top, movements down the side.
// Closing balances become one line per component, and movements become one line each (using the Total column).
function readEquityMatrix(sheet) {
  var rows = sheet.rows, headerAt = -1, columns = [];
  for (var r = 0; r < rows.length && headerAt === -1; r++) {
    var found = [];
    rows[r].forEach(function (cell, c) {
      var text = String(cell).trim();
      if (c > 0 && text && toNumber(cell) === null && !yearOf(cell)) found.push({ column: c, name: text });
    });
    if (found.length >= 3) { headerAt = r; columns = found; }
  }
  if (headerAt === -1) return null;
  var totalAt = -1;
  columns.forEach(function (col, j) { if (/^total( equity)?$/i.test(col.name)) totalAt = j; });

  var map = {}, order = [], pending = [], closedYears = [];
  var add = function (label, year, value) {
    var key = label.toLowerCase();
    if (!map[key]) { map[key] = { sheet: sheet.name, label: label, values: {}, section: 'eq' }; order.push(key); }
    map[key].values[year] = (map[key].values[year] || 0) + value;
  };
  rows.slice(headerAt + 1).forEach(function (row) {
    var label = String(row[0] || '').trim();
    var nums = columns.map(function (col) { return toNumber(row[col.column]); });
    if (!label || nums.every(function (n) { return n === null; })) return;
    if (/^balances?\b|^as at |^at /i.test(label)) {
      var dates = label.match(/20\d\d/g);
      var opening = /\b0?1(st)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(label) || /opening|beginning|brought forward/i.test(label);
      if (opening || !dates) { pending = []; return; }
      var year = Number(dates[dates.length - 1]);
      columns.forEach(function (col, j) {
        if (nums[j] !== null) add(j === totalAt ? 'Total equity' : col.name, year, nums[j]);
      });
      pending.forEach(function (m) { add(m.label, year, m.value); });
      pending = [];
      closedYears.push(year);
    } else {
      var total = totalAt >= 0 ? nums[totalAt] : nums.reduce(function (s, n) { return s + (n || 0); }, 0);
      if (total !== null) pending.push({ label: label, value: total });
    }
  });
  if (!closedYears.length) return null;
  return { years: closedYears, lines: order.map(function (key) { return map[key]; }) };
}

// sheets: [{ name, rows: [[cell, ...]] }] -> { years: [..oldest first], lines: [{ sheet, section, label, values: {year: n} }] }
function readStatements(sheets) {
  var years = [], lines = [];
  sheets.forEach(function (sheet) {
    var header = findHeader(sheet);
    if (header) header.columns.forEach(function (col) { if (years.indexOf(col.year) === -1) years.push(col.year); });
  });
  var baseYears = years.slice();

  sheets.forEach(function (sheet) {
    var header = findHeader(sheet);
    if (!header) {
      var matrix = readEquityMatrix(sheet);
      if (!matrix) return;
      matrix.lines.forEach(function (line) {
        // Years that no other sheet has (such as the opening year) are dropped.
        Object.keys(line.values).forEach(function (y) {
          if (baseYears.length && baseYears.indexOf(Number(y)) === -1) delete line.values[y];
        });
        if (Object.keys(line.values).length) lines.push(line);
      });
      matrix.years.forEach(function (y) { if (!baseYears.length && years.indexOf(y) === -1) years.push(y); });
      return;
    }

    var columns = header.columns;
    var section = sectionOfText(sheet.name);
    for (var r = 0; r <= header.row && !section; r++) {
      sheet.rows[r].forEach(function (cell) { if (!section) section = sectionOfText(cell); });
    }
    sheet.rows.slice(header.row + 1).forEach(function (row) {
      var label = '';
      for (var c = 0; c < columns[0].column && !label; c++) {
        if (String(row[c] || '').trim() && toNumber(row[c]) === null) label = String(row[c]).trim();
      }
      var values = {};
      columns.forEach(function (col) {
        var n = toNumber(row[col.column]);
        if (n !== null) values[col.year] = n;
      });
      if (!label) return;
      if (!Object.keys(values).length) {
        section = sectionOfText(label) || section; // a heading such as "Cash flows from investing activities"
        return;
      }
      lines.push({ sheet: sheet.name, section: section, label: label, values: values });
    });
  });
  years.sort(function (a, b) { return a - b; });
  return { years: years.slice(-5), lines: lines };
}

// A label also gets a second chance with any bracketed text removed, such as "(A)" or "(Deem Finance)".
function fits(pattern, text) {
  if (pattern.test(cleanLabel(text))) return true;
  var bare = text.replace(/\([^)]*\)/g, ' ');
  return bare !== text && pattern.test(cleanLabel(bare));
}

// Returns one item key (or '') for each line.
function guessMapping(lines) {
  var mapping = lines.map(function () { return ''; });
  ITEMS.forEach(function (item) {
    var key = item[0], sections = SECTIONS[key], hits = [];
    lines.forEach(function (line, i) {
      if (mapping[i] || !fits(PATTERNS[key], line.label)) return;
      if (line.section && sections.indexOf(line.section) === -1) return;
      hits.push(i);
    });
    if (!hits.length) return;
    // Lines under the item's own statement come first, then lines with no heading, then other statements.
    var rank = function (i) { return lines[i].section === sections[0] ? 0 : lines[i].section ? 2 : 1; };
    hits.sort(function (a, b) { return rank(a) - rank(b) || a - b; });
    if (SUM_ITEMS.indexOf(key) !== -1) {
      // Add together every match, but only from the first sheet and statement, so notes are not counted twice.
      var first = lines[hits[0]];
      hits = hits.filter(function (i) { return lines[i].sheet === first.sheet && lines[i].section === first.section; });
      var combined = hits.filter(function (i) { return key === 'dna' && /depreciation (and|&) amorti/.test(cleanLabel(lines[i].label)); });
      if (combined.length) hits = [combined[0]];
    } else {
      hits = [hits[0]];
    }
    hits.forEach(function (i) { mapping[i] = key; });
  });
  return mapping;
}

if (typeof module !== 'undefined') module.exports = { readStatements: readStatements, guessMapping: guessMapping, cleanLabel: cleanLabel };
