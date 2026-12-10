// Journal entry tests. Nothing in this file touches the page, so it can be tested on its own.

/* ---------- Dates ---------- */
var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
var DAY = 86400000;

// Every date is stored as milliseconds in UTC, so the time zone of the computer never moves a date.
// Returns { ts, time } where time is the time of day in milliseconds (null when the cell has no time).
function parseDate(value, dayFirst) {
  var date = null, hasTime = false;
  if (value instanceof Date) {
    date = value;
    hasTime = value.getUTCHours() + value.getUTCMinutes() + value.getUTCSeconds() > 0;
  } else if (typeof value === 'number') {
    if (value < 20000 || value > 80000) return null; // not a date serial
    date = new Date(Math.round((value - 25569) * DAY));
    hasTime = value % 1 !== 0;
  } else if (typeof value === 'string' && value.trim()) {
    var text = value.trim(), m, y, mo, d, h = 0, mi = 0, s = 0, tail;
    if ((m = text.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(.*)$/))) { y = +m[1]; mo = +m[2]; d = +m[3]; tail = m[4]; }
    else if ((m = text.match(/^(\d{1,2})[-\/. ]([A-Za-z]{3})[a-z]*[-\/. ,]*(\d{2,4})(.*)$/))) { d = +m[1]; mo = MONTHS.indexOf(m[2].toLowerCase()) + 1; y = +m[3]; tail = m[4]; }
    else if ((m = text.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})(.*)$/))) {
      var a = +m[1], b = +m[2];
      if (a > 12) { d = a; mo = b; } else if (b > 12) { mo = a; d = b; } else if (dayFirst === false) { mo = a; d = b; } else { d = a; mo = b; }
      y = +m[3]; tail = m[4];
    } else return null;
    if (y < 100) y += 2000;
    var t = (tail || '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
    if (t) {
      h = +t[1]; mi = +t[2]; s = +(t[3] || 0);
      if (t[4] && /pm/i.test(t[4]) && h < 12) h += 12;
      if (t[4] && /am/i.test(t[4]) && h === 12) h = 0;
      hasTime = h + mi + s > 0;
    }
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
    if (date.getUTCMonth() !== mo - 1) return null; // such as 31 February
  } else return null;
  if (isNaN(date.getTime())) return null;
  var day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return { ts: day, time: hasTime ? date.getTime() - day : null };
}

function dateText(ts) {
  if (ts === null || ts === undefined) return '';
  var d = new Date(ts);
  return ('0' + d.getUTCDate()).slice(-2) + '-' + MONTHS[d.getUTCMonth()][0].toUpperCase() + MONTHS[d.getUTCMonth()].slice(1) + '-' + d.getUTCFullYear();
}
function isoDate(ts) {
  var d = new Date(ts);
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
}

function money(n) { return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

// Reads a number from a cell: commas, brackets for negatives and blanks (= 0) are all fine. Returns null for text.
function amountOf(value) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (value === null || value === undefined) return 0;
  var text = String(value).replace(/AED|,|\s/gi, '');
  if (text === '' || /^[-–—]$/.test(text)) return 0;
  var negative = /^\(.*\)$/.test(text);
  if (negative) text = text.slice(1, -1);
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return negative ? -Number(text) : Number(text);
}

/* ---------- Columns ---------- */
// [key, label, required, patterns tried in order against the column headings]
var FIELDS = [
  ['entry', 'Entry number', true, [/^(journal|je|jv|entry|voucher|document|doc|transaction|batch)[ _.-]*(no\.?|num(ber)?|id|ref(erence)?|#)$/i, /^(je|jv|journal|voucher)$/i, /(journal|voucher|document|batch).*(no|num|id)/i]],
  ['date', 'Posting date', true, [/posting.*date|post.*date|gl[ _-]?date|accounting date|transaction date|effective date|value date/i, /^date$/i, /date/i]],
  ['created', 'Date entered (optional, adds time and back-dating tests)', false, [/(date|time)[ _-]*(entered|created|input|logged)|(entered|created|creation|entry|input|system|logged)[ _-]*(date|time|on)|time ?stamp/i]],
  ['account', 'Account', true, [/^(gl[ _-]?)?(account|acct)([ _-]?(code|no\.?|num(ber)?|id))?$/i, /account|acct/i]],
  ['accountName', 'Account name (optional)', false, [/(account|acct).*(name|desc)/i, /^(name|account title)$/i]],
  ['description', 'Description', false, [/desc|narration|memo|particulars|narrative|remarks|details|text/i]],
  ['debit', 'Debit', false, [/^(debit|dr)([ _-]?(amount|amt|aed))?$/i, /debit/i]],
  ['credit', 'Credit', false, [/^(credit|cr)([ _-]?(amount|amt|aed))?$/i, /credit/i]],
  ['amount', 'Amount (only if debit and credit share one signed column)', false, [/^(signed )?(net )?(amount|amt|value)( aed)?$/i]],
  ['user', 'Posted by', false, [/(posted|entered|created|prepared|input)[ _-]*by|^user|preparer|^(created|posted) user/i]]
];

function guessColumns(headers) {
  var map = {}, used = {};
  FIELDS.forEach(function (f) {
    var key = f[0];
    map[key] = -1;
    f[3].some(function (pattern) {
      return headers.some(function (h, i) {
        if (used[i] || !pattern.test(String(h))) return false;
        map[key] = i; used[i] = true;
        return true;
      });
    });
  });
  return map;
}

// The heading row is the first one with several text cells (title rows above it usually have one).
function findHeaderRow(rows) {
  for (var r = 0; r < Math.min(rows.length, 40); r++) {
    var cells = rows[r].filter(function (c) { return String(c).trim() !== ''; });
    var text = cells.filter(function (c) { return typeof c === 'string' && isNaN(Number(c.replace(/,/g, ''))); });
    if (cells.length >= 4 && text.length >= cells.length * 0.7) return r;
  }
  return 0;
}

/* ---------- Building entries ---------- */
// rows: [[cell]], headerRow: index of heading row, map: { field: column index or -1 }
function buildEntries(rows, headerRow, map, dayFirst) {
  var problems = [], lines = [], byId = {}, order = [];
  var skippedNoEntry = 0, badDates = 0, badAmounts = 0, hasTime = false;
  for (var r = headerRow + 1; r < rows.length; r++) {
    var row = rows[r];
    var cell = function (key) { return map[key] >= 0 ? row[map[key]] : ''; };
    var id = String(cell('entry') === null || cell('entry') === undefined ? '' : cell('entry')).trim();
    if (!id) { if (row.some(function (c) { return String(c).trim() !== ''; })) skippedNoEntry++; continue; }
    var debit = 0, credit = 0;
    if (map.debit >= 0 || map.credit >= 0) {
      debit = amountOf(cell('debit')); credit = amountOf(cell('credit'));
    } else if (map.amount >= 0) {
      var a = amountOf(cell('amount'));
      if (a !== null) { debit = a > 0 ? a : 0; credit = a < 0 ? -a : 0; } else debit = null;
    }
    if (debit === null || credit === null) { badAmounts++; continue; }
    var posted = parseDate(cell('date'), dayFirst), created = map.created >= 0 ? parseDate(cell('created'), dayFirst) : null;
    if (!posted) badDates++;
    var line = {
      row: r + 1, entry: id, date: posted ? posted.ts : null,
      created: created ? created.ts : null,
      time: created && created.time !== null ? created.time : (posted && posted.time !== null ? posted.time : null),
      account: String(cell('account')).trim(), accountName: String(cell('accountName')).trim(),
      description: String(cell('description')).trim(), debit: debit, credit: credit, user: String(cell('user')).trim()
    };
    if (line.time !== null) hasTime = true;
    lines.push(line);
    if (!byId[id]) { byId[id] = { id: id, lines: [], debit: 0, credit: 0, date: null, created: null, time: null, user: '', description: '' }; order.push(id); }
    var e = byId[id];
    e.lines.push(line);
    e.debit += debit; e.credit += credit;
    if (line.date !== null && (e.date === null || line.date < e.date)) e.date = line.date;
    if (line.created !== null && (e.created === null || line.created < e.created)) e.created = line.created;
    if (e.time === null && line.time !== null) e.time = line.time;
    if (!e.user && line.user) e.user = line.user;
    if (!e.description && line.description) e.description = line.description;
  }
  var entries = order.map(function (id) {
    var e = byId[id];
    e.amount = e.debit > 0 ? e.debit : e.credit;
    return e;
  });
  if (skippedNoEntry) problems.push(skippedNoEntry + ' row' + (skippedNoEntry === 1 ? '' : 's') + ' had no entry number and were skipped (often totals rows).');
  if (badDates) problems.push(badDates + ' line' + (badDates === 1 ? '' : 's') + ' had a posting date that could not be read; date tests skip them.');
  if (badAmounts) problems.push(badAmounts + ' line' + (badAmounts === 1 ? '' : 's') + ' had a debit or credit that is not a number and were skipped.');
  return { entries: entries, lines: lines, problems: problems, hasTime: hasTime };
}

/* ---------- Settings ---------- */
function defaultSettings() {
  return {
    limit: 0, nearPct: 5,
    roundBase: 1000, roundMin: 10000,
    weekend: [6, 0], holidays: [],
    afterStart: 22, afterEnd: 5,
    rareUser: 5, rareAccount: 2, pairMax: 2,
    keywords: ['adj', 'adjust', 'adjustment', 'adjustments', 'correction', 'corrections', 'test', 'misc', 'miscellaneous', 'various', 'manual', 'plug', 'tbc', 'reclass', 'other', 'na', 'none'],
    periodType: 'year', fyeMonth: 12, periodDays: 3,
    backdatedDays: 30, materiality: 0,
    highRisk: 3
  };
}

/* ---------- The tests ---------- */
function monthEnds(entries, settings) {
  var years = entries.filter(function (e) { return e.date !== null; }).map(function (e) { return new Date(e.date).getUTCFullYear(); });
  if (!years.length) return [];
  var out = [], first = Math.min.apply(null, years) - 1, last = Math.max.apply(null, years) + 1;
  for (var y = first; y <= last; y++) {
    for (var m = 1; m <= 12; m++) {
      var ok = settings.periodType === 'month' ||
        (settings.periodType === 'quarter' && ((m - settings.fyeMonth) % 3 + 3) % 3 === 0) ||
        (settings.periodType === 'year' && m === settings.fyeMonth);
      if (ok) out.push(Date.UTC(y, m, 0)); // day 0 of the next month = last day of this one
    }
  }
  return out;
}

var TESTS = [
  { id: 'round', name: 'Round amounts',
    why: 'Real transactions rarely come to an exact thousand. Round figures can mean estimates or made-up entries.',
    run: function (c) {
      var s = c.settings, flags = {};
      c.entries.forEach(function (e) {
        if (e.amount >= s.roundMin && Math.round(e.amount * 100) % Math.round(s.roundBase * 100) === 0) flags[e.id] = 'Round amount of ' + money(e.amount);
      });
      return flags;
    } },
  { id: 'limit', name: 'Just below approval limit',
    why: 'Entries sitting just under an approval limit can be a way of avoiding review.',
    skip: function (c) { return c.settings.limit > 0 ? '' : 'Enter an approval limit in the settings to run this test.'; },
    run: function (c) {
      var s = c.settings, flags = {}, floor = s.limit * (1 - s.nearPct / 100);
      c.entries.forEach(function (e) {
        if (e.amount >= floor && e.amount < s.limit) flags[e.id] = money(e.amount) + ' is ' + ((1 - e.amount / s.limit) * 100).toFixed(1) + '% under the limit of ' + money(s.limit);
      });
      return flags;
    } },
  { id: 'weekend', name: 'Weekend or holiday postings',
    why: 'Few people post entries on days off, so these are worth asking about.',
    run: function (c) {
      var s = c.settings, flags = {}, days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      var holidays = {};
      s.holidays.forEach(function (h) { holidays[h] = true; });
      c.entries.forEach(function (e) {
        if (e.date === null) return;
        var day = new Date(e.date).getUTCDay();
        if (holidays[e.date]) flags[e.id] = 'Posted on a listed holiday (' + dateText(e.date) + ')';
        else if (s.weekend.indexOf(day) !== -1) flags[e.id] = 'Posted on a ' + days[day] + ' (' + dateText(e.date) + ')';
      });
      return flags;
    } },
  { id: 'afterhours', name: 'Unusual posting time',
    why: 'Entries made late at night or very early in the morning are outside normal working patterns.',
    skip: function (c) { return c.hasTime ? '' : 'The file has no time of day, so this test could not run.'; },
    run: function (c) {
      var s = c.settings, flags = {};
      c.entries.forEach(function (e) {
        if (e.time === null) return;
        var h = e.time / 3600000, from = s.afterStart, to = s.afterEnd;
        var late = from > to ? (h >= from || h < to) : (h >= from && h < to);
        if (late) flags[e.id] = 'Entered at ' + ('0' + Math.floor(h)).slice(-2) + ':' + ('0' + Math.floor((h % 1) * 60)).slice(-2);
      });
      return flags;
    } },
  { id: 'duplicate', name: 'Possible duplicates',
    why: 'Two entries with the same date, amount and accounts may be one transaction recorded twice.',
    run: function (c) {
      var groups = {}, flags = {};
      c.entries.forEach(function (e) {
        if (e.date === null || e.amount === 0) return;
        var accounts = e.lines.map(function (l) { return l.account + (l.debit ? 'D' : 'C'); }).sort().join('|');
        var key = e.date + '|' + Math.round(e.amount * 100) + '|' + accounts;
        (groups[key] = groups[key] || []).push(e.id);
      });
      Object.keys(groups).forEach(function (key) {
        var ids = groups[key];
        if (ids.length > 1) ids.forEach(function (id) {
          flags[id] = 'Same date, amount and accounts as ' + ids.filter(function (x) { return x !== id; }).slice(0, 3).join(', ');
        });
      });
      return flags;
    } },
  { id: 'user', name: 'Infrequent users',
    why: 'A person who rarely posts entries, but posted this one, may not be someone who should be posting at all.',
    skip: function (c) { return c.users >= 3 ? '' : 'The file needs a "Posted by" column with at least 3 users.'; },
    run: function (c) {
      var count = {}, flags = {};
      c.entries.forEach(function (e) { if (e.user) count[e.user] = (count[e.user] || 0) + 1; });
      c.entries.forEach(function (e) {
        if (e.user && count[e.user] <= c.settings.rareUser) flags[e.id] = e.user + ' posted only ' + count[e.user] + ' entr' + (count[e.user] === 1 ? 'y' : 'ies') + ' in the file';
      });
      return flags;
    } },
  { id: 'account', name: 'Rarely used accounts',
    why: 'Accounts that are hardly ever used are a common place to hide an unusual entry.',
    skip: function (c) { return c.accounts >= 5 ? '' : 'The file has too few accounts for this test.'; },
    run: function (c) {
      var count = {}, flags = {};
      c.lines.forEach(function (l) { count[l.account] = (count[l.account] || 0) + 1; });
      c.entries.forEach(function (e) {
        var rare = e.lines.filter(function (l) { return count[l.account] <= c.settings.rareAccount; })[0];
        if (rare) flags[e.id] = 'Account ' + rare.account + (rare.accountName ? ' (' + rare.accountName + ')' : '') + ' has only ' + count[rare.account] + ' line' + (count[rare.account] === 1 ? '' : 's') + ' in the file';
      });
      return flags;
    } },
  { id: 'pair', name: 'Unusual account combinations',
    why: 'Each debit account is normally paired with a small set of credit accounts. A rare pairing, such as revenue against a loan, deserves a look.',
    skip: function (c) { return c.entries.length >= 30 ? '' : 'The file needs at least 30 entries for this test.'; },
    run: function (c) {
      var count = {}, flags = {}, pairsOf = function (e) {
        var d = {}, cr = {}, out = [];
        e.lines.forEach(function (l) { if (l.debit > 0) d[l.account] = 1; if (l.credit > 0) cr[l.account] = 1; });
        Object.keys(d).forEach(function (a) { Object.keys(cr).forEach(function (b) { out.push(a + ' / ' + b); }); });
        return out;
      };
      var cache = {};
      c.entries.forEach(function (e) {
        if (e.lines.length > 12) return; // too many lines to pair up sensibly
        cache[e.id] = pairsOf(e);
        cache[e.id].forEach(function (p) { count[p] = (count[p] || 0) + 1; });
      });
      c.entries.forEach(function (e) {
        var rare = (cache[e.id] || []).filter(function (p) { return count[p] <= c.settings.pairMax; })[0];
        if (rare) flags[e.id] = 'Debit / credit pair ' + rare + ' appears in only ' + count[rare] + ' entr' + (count[rare] === 1 ? 'y' : 'ies');
      });
      return flags;
    } },
  { id: 'description', name: 'Blank or vague descriptions',
    why: 'Entries that do not say what they are for are harder to support and easier to misuse.',
    run: function (c) {
      var flags = {}, words = c.settings.keywords;
      c.entries.forEach(function (e) {
        var clean = e.description.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (!clean) { flags[e.id] = 'No description'; return; }
        var parts = clean.split(' ');
        var hit = parts.length <= 3 && parts.filter(function (w) { return words.indexOf(w) !== -1; })[0];
        if (hit || words.indexOf(clean) !== -1) flags[e.id] = 'Vague description: "' + e.description + '"';
      });
      return flags;
    } },
  { id: 'period', name: 'Period-end entries',
    why: 'Adjustments close to a reporting date are where results are most often managed.',
    run: function (c) {
      var s = c.settings, flags = {}, ends = monthEnds(c.entries, s);
      var label = { year: 'year-end', quarter: 'quarter-end', month: 'month-end' }[s.periodType];
      c.entries.forEach(function (e) {
        if (e.date === null) return;
        for (var i = 0; i < ends.length; i++) {
          var days = Math.round((ends[i] - e.date) / DAY);
          if (days >= 0 && days <= s.periodDays) {
            flags[e.id] = days === 0 ? 'Posted on the ' + label + ' (' + dateText(ends[i]) + ')' : 'Posted ' + days + ' day' + (days === 1 ? '' : 's') + ' before the ' + label + ' (' + dateText(ends[i]) + ')';
            return;
          }
        }
      });
      return flags;
    } },
  { id: 'backdated', name: 'Back-dated entries',
    why: 'An entry made weeks after the date it is posted to may be changing a period that was already reviewed.',
    skip: function (c) { return c.hasCreated ? '' : 'Map a "Date entered" column to run this test.'; },
    run: function (c) {
      var flags = {};
      c.entries.forEach(function (e) {
        if (e.date === null || e.created === null) return;
        var days = Math.round((e.created - e.date) / DAY);
        if (days > c.settings.backdatedDays) flags[e.id] = 'Posted to ' + dateText(e.date) + ' but entered on ' + dateText(e.created) + ' (' + days + ' days later)';
      });
      return flags;
    } },
  { id: 'unbalanced', name: 'Debits not equal to credits',
    why: 'Every entry must balance. One that does not means an incomplete extract or a problem with the system.',
    run: function (c) {
      var flags = {};
      c.entries.forEach(function (e) {
        if (Math.abs(e.debit - e.credit) > 0.005) flags[e.id] = 'Debits ' + money(e.debit) + ' and credits ' + money(e.credit) + ' differ by ' + money(Math.abs(e.debit - e.credit));
      });
      return flags;
    } },
  { id: 'material', name: 'Above materiality',
    why: 'Large entries are the ones that could change the opinion, so they are looked at whatever else is true.',
    skip: function (c) { return c.settings.materiality > 0 ? '' : 'Enter a materiality amount in the settings to run this test.'; },
    run: function (c) {
      var flags = {};
      c.entries.forEach(function (e) {
        if (e.amount >= c.settings.materiality) flags[e.id] = money(e.amount) + ' is at or above ' + money(c.settings.materiality);
      });
      return flags;
    } }
];

// Entry numbers that look like a running sequence: report any that are missing.
function findGaps(entries) {
  var numbers = [];
  entries.forEach(function (e) {
    var m = e.id.match(/(\d+)\s*$/);
    if (m) numbers.push(Number(m[1]));
  });
  if (numbers.length < entries.length * 0.9 || numbers.length < 10) return { ran: false, missing: [] };
  numbers.sort(function (a, b) { return a - b; });
  var seen = {}, missing = [];
  numbers.forEach(function (n) { seen[n] = true; });
  var min = numbers[0], max = numbers[numbers.length - 1];
  if (max - min > numbers.length * 2 + 100) return { ran: false, missing: [] }; // not a running sequence
  for (var n = min; n <= max && missing.length < 1000; n++) if (!seen[n]) missing.push(n);
  return { ran: true, missing: missing, min: min, max: max };
}

// built: result of buildEntries. enabled: { testId: true }. Returns the results used by the page.
function runTests(built, settings, enabled) {
  var entries = built.entries;
  var users = {}, accounts = {};
  built.lines.forEach(function (l) { if (l.user) users[l.user] = 1; accounts[l.account] = 1; });
  var context = {
    entries: entries, lines: built.lines, settings: settings, hasTime: built.hasTime,
    hasCreated: entries.some(function (e) { return e.created !== null; }),
    users: Object.keys(users).length, accounts: Object.keys(accounts).length
  };
  var flags = {}, notRun = {}, scores = {}, failed = {};
  TESTS.forEach(function (test) {
    if (!enabled[test.id]) { notRun[test.id] = 'Switched off.'; return; }
    var reason = test.skip ? test.skip(context) : '';
    if (reason) { notRun[test.id] = reason; return; }
    flags[test.id] = test.run(context);
    Object.keys(flags[test.id]).forEach(function (id) {
      scores[id] = (scores[id] || 0) + 1;
      (failed[id] = failed[id] || []).push(test.id);
    });
  });
  var byId = {};
  entries.forEach(function (e) { byId[e.id] = e; });
  var flagged = Object.keys(scores).map(function (id) { return byId[id]; }).sort(function (a, b) {
    return scores[b.id] - scores[a.id] || b.amount - a.amount;
  });
  return { flags: flags, notRun: notRun, scores: scores, failed: failed, flagged: flagged, gaps: findGaps(entries), byId: byId };
}

if (typeof module !== 'undefined') module.exports = { parseDate: parseDate, amountOf: amountOf, guessColumns: guessColumns, findHeaderRow: findHeaderRow, buildEntries: buildEntries, defaultSettings: defaultSettings, TESTS: TESTS, runTests: runTests, findGaps: findGaps, FIELDS: FIELDS, isoDate: isoDate, dateText: dateText };
