// IFRS 9 expected credit loss maths (simplified approach, provision matrix) and the readers for an ageing report or invoice list.
// No page code in here, so it can be tested on its own. Dates come from dates.js.

var DEFAULT_BUCKETS = [
  { label: 'Current (not yet due)', upTo: 0, rate: 0.5 },
  { label: '1-30 days past due', upTo: 30, rate: 2 },
  { label: '31-60 days past due', upTo: 60, rate: 5 },
  { label: '61-90 days past due', upTo: 90, rate: 12 },
  { label: '91-180 days past due', upTo: 180, rate: 30 },
  { label: 'Over 180 days past due', upTo: Infinity, rate: 60 }
];

function cloneBuckets() { return DEFAULT_BUCKETS.map(function (b) { return { label: b.label, upTo: b.upTo, rate: b.rate }; }); }

// Days past due 0 or less is "current". Otherwise the first bucket whose limit covers the days.
function bucketIndex(days, buckets) {
  if (days <= 0) return 0;
  for (var i = 1; i < buckets.length; i++) if (days <= buckets[i].upTo) return i;
  return buckets.length - 1;
}

// Loss rate after the forward-looking adjustment, as a fraction. Never above 100%.
function finalRate(bucket, upliftPercent) { return Math.min(1, bucket.rate / 100 * (1 + upliftPercent / 100)); }

// Loss rate worked out from history: balance written off later divided by the balance in the bucket at the start.
function historicRate(balance, writtenOff) { return balance > 0 && writtenOff >= 0 ? writtenOff / balance * 100 : null; }

/* ---------- Columns ---------- */
var CUSTOMER_PATTERNS = [/^customer[ _-]*(name)?$/, /customer|debtor|client|party|account[ _-]*name|^name$/];
var BUCKET_PATTERNS = [
  /current|not[ _-]*due|undue|within[ _-]*terms|0[ _-]*days?$|^not overdue/,
  /(^|[^0-9])(0|1)[ _-]*(-|to|–)[ _-]*30|less than 30|<[ _-]*30|1[ _-]*month/,
  /31[ _-]*(-|to|–)[ _-]*60/,
  /61[ _-]*(-|to|–)[ _-]*90/,
  /91[ _-]*(-|to|–)[ _-]*(120|180)|(^|[^0-9])(over|more than|above|>)[ _-]*90|90\+/,
  /(over|more than|above|>)[ _-]*(120|180|365)|(120|180|365)\+|181|older/
];
var DUE_PATTERNS = [/due[ _-]*date/, /^due\b|maturity/];
var INVOICE_DATE_PATTERNS = [/invoice[ _-]*date|^date$|doc(ument)?[ _-]*date|posting[ _-]*date/];
var AMOUNT_PATTERNS = [/^(outstanding|open|balance)[ _-]*(amount)?$/, /outstanding|open[ _-]*amount|balance|^amount/];

function findIndex(headers, patterns, used, skip) {
  for (var p = 0; p < patterns.length; p++) {
    for (var i = 0; i < headers.length; i++) {
      var h = String(headers[i]).trim().toLowerCase();
      if (!h || used[i] || (skip && skip.test(h))) continue;
      if (patterns[p].test(h)) { used[i] = true; return i; }
    }
  }
  return -1;
}

function findHeaderRow(rows) {
  var best = 0, bestScore = -1;
  for (var i = 0; i < Math.min(rows.length, 30); i++) {
    var score = 0;
    (rows[i] || []).forEach(function (c) {
      var t = String(c).toLowerCase();
      if (/customer|debtor|client|name/.test(t)) score += 2;
      if (/current|not due|due|days|invoice|amount|balance|outstanding/.test(t)) score += 1;
    });
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return bestScore > 1 ? best : 0;
}

function guessAgeing(headers) {
  var used = {}, cols = { customer: findIndex(headers, CUSTOMER_PATTERNS, used), buckets: [] };
  BUCKET_PATTERNS.forEach(function (p) { cols.buckets.push(findIndex(headers, [p], used, /total/)); });
  return cols;
}

function guessInvoices(headers) {
  var used = {};
  return {
    customer: findIndex(headers, CUSTOMER_PATTERNS, used),
    due: findIndex(headers, DUE_PATTERNS, used),
    invoice: findIndex(headers, INVOICE_DATE_PATTERNS, used),
    amount: findIndex(headers, AMOUNT_PATTERNS, used)
  };
}

/* ---------- Building customers ---------- */
var TOTAL_ROW = /^(grand[ _-]*)?total|^sub[ _-]*total/i;

// Ageing report: one column per bucket. Returns { customers, credits, skipped }.
function readAgeing(rows, headerRow, cols, buckets, amountOf) {
  var byName = {}, order = [], credits = 0, skipped = 0;
  for (var i = headerRow + 1; i < rows.length; i++) {
    var r = rows[i] || [];
    var name = cols.customer >= 0 ? String(r[cols.customer] === undefined ? '' : r[cols.customer]).trim() : 'Row ' + (i + 1);
    if (!name || TOTAL_ROW.test(name)) { if (name) skipped++; continue; }
    var amounts = buckets.map(function (b, k) {
      var c = cols.buckets[k];
      if (c === undefined || c < 0) return 0;
      var v = amountOf(r[c]);
      return v === null ? 0 : v;
    });
    if (amounts.every(function (v) { return v === 0; })) continue;
    if (!byName[name]) { byName[name] = { name: name, amounts: buckets.map(function () { return 0; }), specific: null }; order.push(name); }
    amounts.forEach(function (v, k) { byName[name].amounts[k] += v; });
  }
  var customers = order.map(function (n) { return byName[n]; });
  customers.forEach(function (c) {
    c.amounts = c.amounts.map(function (v) { if (v < 0) { credits += v; return 0; } return v; });
  });
  return { customers: customers.filter(function (c) { return c.amounts.some(function (v) { return v > 0; }); }), credits: credits, skipped: skipped };
}

// Invoice list: days past due worked out from the due date (or invoice date plus terms) at the as-at date.
function readInvoices(rows, headerRow, cols, buckets, asAt, termsDays, dayFirst, amountOf) {
  var byName = {}, order = [], credits = 0, skipped = [];
  for (var i = headerRow + 1; i < rows.length; i++) {
    var r = rows[i] || [];
    var name = cols.customer >= 0 ? String(r[cols.customer] === undefined ? '' : r[cols.customer]).trim() : '';
    if (!name || TOTAL_ROW.test(name)) continue;
    var amount = cols.amount >= 0 ? amountOf(r[cols.amount]) : null;
    if (amount === null || amount === 0) continue;
    var due = cols.due >= 0 && r[cols.due] !== '' && r[cols.due] !== undefined ? parseDate(r[cols.due], dayFirst) : null;
    if (!due && cols.invoice >= 0 && r[cols.invoice] !== '' && r[cols.invoice] !== undefined) {
      var inv = parseDate(r[cols.invoice], dayFirst);
      if (inv) due = { ts: inv.ts + termsDays * DAY };
    }
    if (!due) { skipped.push(i + 1); continue; }
    if (amount < 0) { credits += amount; continue; }
    var k = bucketIndex(Math.round((asAt - due.ts) / DAY), buckets);
    if (!byName[name]) { byName[name] = { name: name, amounts: buckets.map(function () { return 0; }), specific: null }; order.push(name); }
    byName[name].amounts[k] += amount;
  }
  return { customers: order.map(function (n) { return byName[n]; }), credits: credits, skipped: skipped };
}

/* ---------- The calculation ---------- */
// customers: [{ name, amounts: [per bucket], specific: null or percent }]; s: { uplift } (percent)
function compute(customers, buckets, s) {
  var rates = buckets.map(function (b) { return finalRate(b, s.uplift || 0); });
  var out = {
    rates: rates,
    buckets: buckets.map(function (b, i) { return { label: b.label, rate: rates[i], baseRate: b.rate / 100, balance: 0, ecl: 0 }; }),
    customers: [], gross: 0, ecl: 0, specificBalance: 0, specificEcl: 0
  };
  customers.forEach(function (c) {
    var total = c.amounts.reduce(function (a, v) { return a + v; }, 0);
    var specific = typeof c.specific === 'number' && isFinite(c.specific);
    var ecl = specific ? total * Math.min(100, Math.max(0, c.specific)) / 100 : c.amounts.reduce(function (a, v, i) { return a + v * rates[i]; }, 0);
    var overdue = total - c.amounts[0];
    out.customers.push({ name: c.name, amounts: c.amounts, total: total, overdue: overdue, overduePct: total ? overdue / total : 0, specific: specific ? c.specific : null, ecl: ecl, basis: specific ? 'Specific' : 'Matrix', ref: c });
    out.gross += total;
    out.ecl += ecl;
    if (specific) { out.specificBalance += total; out.specificEcl += ecl; }
    else c.amounts.forEach(function (v, i) { out.buckets[i].balance += v; out.buckets[i].ecl += v * rates[i]; });
  });
  out.coverage = out.gross ? out.ecl / out.gross : null;
  return out;
}

// Movement in the allowance and the charge to profit or loss.
function movement(closing, opening, writtenOff) { return { opening: opening, writtenOff: writtenOff, closing: closing, charge: closing - opening + writtenOff }; }

if (typeof module !== 'undefined') {
  var dates = require('../_shared/dates.js');
  var parseDate = dates.parseDate, DAY = dates.DAY;
  module.exports = { DEFAULT_BUCKETS: DEFAULT_BUCKETS, cloneBuckets: cloneBuckets, bucketIndex: bucketIndex, finalRate: finalRate, historicRate: historicRate, findHeaderRow: findHeaderRow,
    guessAgeing: guessAgeing, guessInvoices: guessInvoices, readAgeing: readAgeing, readInvoices: readInvoices, compute: compute, movement: movement };
}
