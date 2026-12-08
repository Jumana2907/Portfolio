// Sampling logic. All money is held in fils (AED x 100) to avoid rounding errors.

function toNumber(value) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (value === null || value === undefined || value instanceof Date) return null;
  var text = String(value).replace(/AED|,|\s/gi, '');
  var negative = /^\(.*\)$/.test(text);
  if (negative) text = text.slice(1, -1);
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return negative ? -Number(text) : Number(text);
}

function toFils(value) {
  return Math.round(value * 100);
}

function monetaryUnitSample(rows, amountIndex, pm, interval, start) {
  var pmFils = toFils(pm);
  var intervalFils = toFils(interval);
  var startFils = toFils(start);
  var highValue = [], remaining = [], excluded = [];

  rows.forEach(function (row) {
    var amount = toNumber(row.values[amountIndex]);
    var item = { row: row, fils: amount === null ? null : toFils(amount) };
    if (item.fils === null || item.fils <= 0) excluded.push(item);
    else if (item.fils >= pmFils) highValue.push(item);
    else remaining.push(item);
  });

  var remainingTotal = remaining.reduce(function (sum, item) { return sum + item.fils; }, 0);
  if (remainingTotal / intervalFils > 20000) {
    throw new Error('This interval gives more than 20,000 selections. Increase it.');
  }

  var sample = [];
  var cumulative = 0;
  var point = startFils;
  remaining.forEach(function (item) {
    cumulative += item.fils;
    var hits = 0, firstPoint = null;
    while (point <= cumulative) {
      if (firstPoint === null) firstPoint = point;
      hits++;
      point += intervalFils;
    }
    if (hits) sample.push({ row: item.row, fils: item.fils, point: firstPoint, hits: hits, cumulative: cumulative });
  });

  var points = sample.reduce(function (sum, item) { return sum + item.hits; }, 0);
  return { highValue: highValue, remaining: remaining, excluded: excluded, sample: sample, points: points, remainingTotal: remainingTotal };
}

// Small seeded generator (mulberry32) so a random sample can be re-performed.
function seededRandom(seed) {
  var state = seed >>> 0;
  return function () {
    state = (state + 0x6D2B79F5) >>> 0;
    var t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomSample(rows, count, seed) {
  var order = rows.map(function (_, i) { return i; });
  var next = seededRandom(seed);
  for (var i = 0; i < count; i++) {
    var j = i + Math.floor(next() * (order.length - i));
    var swap = order[i];
    order[i] = order[j];
    order[j] = swap;
  }
  return order.slice(0, count).sort(function (a, b) { return a - b; }).map(function (i) { return rows[i]; });
}

function fieldStatistics(rows, amountIndex) {
  var numbers = [], skipped = 0;
  rows.forEach(function (row) {
    var n = toNumber(row.values[amountIndex]);
    if (n === null) skipped++;
    else numbers.push(toFils(n));
  });
  var sum = function (list) { return list.reduce(function (a, b) { return a + b; }, 0); };
  var positive = numbers.filter(function (n) { return n > 0; });
  var negative = numbers.filter(function (n) { return n < 0; });
  var total = sum(numbers);
  var mean = numbers.length ? total / numbers.length : 0;
  var variance = numbers.length > 1
    ? sum(numbers.map(function (n) { return (n - mean) * (n - mean); })) / (numbers.length - 1)
    : 0;
  return {
    records: rows.length,
    numeric: numbers.length,
    nonNumeric: skipped,
    positiveCount: positive.length,
    negativeCount: negative.length,
    zeroCount: numbers.length - positive.length - negative.length,
    total: total / 100,
    positiveTotal: sum(positive) / 100,
    negativeTotal: sum(negative) / 100,
    minimum: numbers.length ? numbers.reduce(function (a, b) { return Math.min(a, b); }) / 100 : 0,
    maximum: numbers.length ? numbers.reduce(function (a, b) { return Math.max(a, b); }) / 100 : 0,
    average: Math.round(mean) / 100,
    standardDeviation: Math.round(Math.sqrt(variance)) / 100
  };
}

if (typeof module !== 'undefined') {
  module.exports = { toNumber: toNumber, monetaryUnitSample: monetaryUnitSample, randomSample: randomSample, fieldStatistics: fieldStatistics };
}
