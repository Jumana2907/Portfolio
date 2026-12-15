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

if (typeof module !== 'undefined') module.exports = { parseDate: parseDate, dateText: dateText, isoDate: isoDate, DAY: DAY, MONTHS: MONTHS };
