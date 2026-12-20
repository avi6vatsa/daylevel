// Reads and writes calendar (.ics) files: RFC 5545, the parts real calendars use.
// "Wall" times are the local clock reading stored as if it were UTC, so day arithmetic never trips on clock changes.
export class TooMuch extends Error { constructor() { super('That calendar is too complicated to read.'); } }
const DAY = 864e5, WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const p2 = n => String(n).padStart(2, '0');
const dayStr = w => { const d = new Date(w); return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`; };
const unescape = s => s.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

function readTree(text) {
  const root = { name: '', props: [], kids: [] }, stack = [root];
  for (const line of text.replace(/^\uFEFF/, '').replace(/\r\n|\r/g, '\n').replace(/\n[ \t]/g, '').split('\n')) {
    if (!line) continue;
    const m = /^([A-Za-z0-9-]+)((?:;[^=;:]+=(?:"[^"]*"|[^";:,]*)(?:,(?:"[^"]*"|[^";:,]*))*)*):(.*)$/.exec(line);
    if (!m) continue;
    const name = m[1].toUpperCase(), value = m[3];
    if (name === 'BEGIN') { const c = { name: value.trim().toUpperCase(), props: [], kids: [] }; stack.at(-1).kids.push(c); stack.push(c); continue; }
    if (name === 'END') { if (stack.length > 1) stack.pop(); continue; }
    const params = {};
    for (const p of m[2].matchAll(/;([^=;:]+)=((?:"[^"]*"|[^";:])*)/g)) params[p[1].toUpperCase()] = p[2].replace(/"/g, '');
    stack.at(-1).props.push({ name, params, value });
  }
  return root;
}
const prop = (c, n) => c.props.find(p => p.name === n);
const props = (c, n) => c.props.filter(p => p.name === n);

function readTime(value, params = {}) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const wall = Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  if (!m[4]) return { allDay: true, wall };
  return { allDay: false, wall, tz: m[7] ? 'UTC' : params.TZID || null };
}

// ---- time zones
const formats = new Map();
function formatter(tz) {
  if (!formats.has(tz)) {
    let f = null;
    try { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); } catch { /* not a standard name */ }
    formats.set(tz, f);
  }
  return formats.get(tz);
}
function offsetAt(f, utc) {
  const o = Object.fromEntries(f.formatToParts(new Date(utc)).map(p => [p.type, +p.value]));
  return Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - utc;
}
function viaIntl(f, wall) {
  const before = offsetAt(f, wall - DAY), after = offsetAt(f, wall + DAY);
  // In the skipped hour neither fits: use the offset from before the change, as calendars do.
  for (const off of [before, after]) if (offsetAt(f, wall - off) === off) return wall - off;
  return wall - before;
}
const readOffset = s => { const m = /^([+-])(\d\d)(\d\d)(\d\d)?$/.exec(s || ''); return m ? (m[1] === '-' ? -1 : 1) * ((+m[2] * 60 + +m[3]) * 60 + +(m[4] || 0)) * 1000 : 0; };
/** All of a zone's clock changes, worked out once per file. */
function zoneChanges(zone, horizon, budget) {
  const list = [];
  for (const o of zone.kids.slice(0, 200)) {
    const s = readTime(prop(o, 'DTSTART')?.value || ''); if (!s) continue;
    const rule = prop(o, 'RRULE'), off = readOffset(prop(o, 'TZOFFSETTO')?.value), from = readOffset(prop(o, 'TZOFFSETFROM')?.value);
    const starts = rule ? expand(readRule(rule.value), s.wall, horizon, u => u - from, budget) : [s.wall];
    for (const r of props(o, 'RDATE')) for (const v of r.value.split(',')) { const t = readTime(v); if (t) starts.push(t.wall); }
    for (const wall of starts) list.push({ wall, off, from });
  }
  return list.sort((x, y) => x.wall - y.wall);
}
function viaRules(changes, wall) {
  if (!changes.length) return wall;
  let lo = 0, hi = changes.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (changes[mid].wall <= wall) lo = mid + 1; else hi = mid; }
  return wall - (lo ? changes[lo - 1].off : changes[0].from);
}
function localWall(wall) { const d = new Date(wall); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime(); }
function toUtc(wall, tz, zones) {
  if (tz === 'UTC') return wall;
  if (!tz) return localWall(wall);
  const clean = tz.replace(/^\//, ''), known = formatter(clean) || formatter(clean.split('/').slice(-2).join('/'));
  if (known) return viaIntl(known, wall);
  return zones.has(tz) ? viaRules(zones.changes(tz), wall) : localWall(wall);
}

// ---- repeats
function readRule(value) {
  const r = Object.fromEntries(value.toUpperCase().split(';').map(p => p.split('=')));
  const nums = k => (r[k] ? r[k].split(',').map(Number).filter(Number.isFinite) : null);
  return {
    freq: r.FREQ, interval: Math.max(1, +r.INTERVAL || 1), count: r.COUNT ? +r.COUNT : Infinity, until: r.UNTIL ? readTime(r.UNTIL) : null,
    byday: r.BYDAY ? r.BYDAY.split(',').map(x => /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x.trim())).filter(Boolean).map(m => ({ n: +m[1] || 0, d: WD.indexOf(m[2]) })) : null,
    bymonthday: nums('BYMONTHDAY'), bymonth: nums('BYMONTH'), bysetpos: nums('BYSETPOS'), wkst: Math.max(0, WD.indexOf(r.WKST || 'MO')),
  };
}
const monthLen = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
function weekdaysIn(first, last, byday) {
  const out = new Set();
  for (const { n, d } of byday) {
    const hits = [];
    for (let t = first + ((d - new Date(first).getUTCDay() + 7) % 7) * DAY; t <= last; t += 7 * DAY) hits.push(t);
    if (!n) hits.forEach(h => out.add(h)); else { const h = n > 0 ? hits[n - 1] : hits.at(n); if (h !== undefined) out.add(h); }
  }
  return out;
}
function monthDays(y, m, r, fallbackDay) {
  const first = Date.UTC(y, m, 1), len = monthLen(y, m), last = Date.UTC(y, m, len);
  let set = null;
  if (r.bymonthday) set = new Set(r.bymonthday.map(n => (n > 0 ? n : len + n + 1)).filter(n => n >= 1 && n <= len).map(n => Date.UTC(y, m, n)));
  if (r.byday) { const w = weekdaysIn(first, last, r.byday); set = set ? new Set([...set].filter(x => w.has(x))) : w; }
  return [...(set || (fallbackDay <= len ? [Date.UTC(y, m, fallbackDay)] : []))];
}
/** Every start (wall time) up to `end`. */
function expand(r, start, end, utcOf, budget) {
  const s = new Date(start), clock = start - Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()), day0 = start - clock;
  const y0 = s.getUTCFullYear(), m0 = s.getUTCMonth(), dom = s.getUTCDate(), dow = s.getUTCDay();
  const out = [];
  let n = 0;
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.freq)) return start <= end ? [start] : [];
  for (let i = 0; i < 200000; i++) {
    if (--budget.left < 0) throw new TooMuch();
    const k = i * r.interval;
    let days, periodStart;
    if (r.freq === 'DAILY') {
      const d = periodStart = day0 + k * DAY, x = new Date(d), len = monthLen(x.getUTCFullYear(), x.getUTCMonth());
      const ok = (!r.bymonth || r.bymonth.includes(x.getUTCMonth() + 1)) && (!r.byday || r.byday.some(b => b.d === x.getUTCDay()))
        && (!r.bymonthday || r.bymonthday.some(q => (q > 0 ? q : len + q + 1) === x.getUTCDate()));
      days = ok ? [d] : [];
    } else if (r.freq === 'WEEKLY') {
      periodStart = day0 - ((dow - r.wkst + 7) % 7) * DAY + k * 7 * DAY;
      days = (r.byday ? [...new Set(r.byday.map(b => b.d))] : [dow]).map(d => periodStart + ((d - r.wkst + 7) % 7) * DAY)
        .filter(d => !r.bymonth || r.bymonth.includes(new Date(d).getUTCMonth() + 1));
    } else if (r.freq === 'MONTHLY') {
      const y = y0 + Math.floor((m0 + k) / 12), m = (m0 + k) % 12; periodStart = Date.UTC(y, m, 1);
      days = r.bymonth && !r.bymonth.includes(m + 1) ? [] : monthDays(y, m, r, dom);
    } else {
      const y = y0 + k; periodStart = Date.UTC(y, 0, 1);
      if (r.byday && !r.bymonth && !r.bymonthday) days = [...weekdaysIn(periodStart, Date.UTC(y, 11, 31), r.byday)];
      else days = (r.bymonth || (r.bymonthday ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [m0 + 1])).flatMap(m => monthDays(y, m - 1, r, dom));
    }
    if (periodStart > end) break;
    days.sort((a, b) => a - b);
    if (r.bysetpos) days = [...new Set(r.bysetpos.map(q => (q > 0 ? days[q - 1] : days.at(q))).filter(x => x !== undefined))].sort((a, b) => a - b);
    for (const d of days) {
      const w = d + clock;
      if (w < start) continue;
      if (r.until && (r.until.allDay ? d > r.until.wall : r.until.tz === 'UTC' ? utcOf(w) > r.until.wall : w > r.until.wall)) return out;
      if (++n > r.count) return out;
      if (w > end) return out;
      out.push(w);
    }
  }
  return out;
}
function readDuration(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v || '');
  return m ? (((+m[2] || 0) * 7 + (+m[3] || 0)) * 24 * 3600 + (+m[4] || 0) * 3600 + (+m[5] || 0) * 60 + (+m[6] || 0)) * 1000 : 0;
}

/** Events that touch the window [from, to] (epoch ms). Timed events give ms, all-day events give dates with an exclusive end. */
export function parseIcs(text, from, to) {
  const root = readTree(text), cals = root.kids.filter(c => c.name === 'VCALENDAR');
  if (!cals.length) throw new Error("That isn't a calendar file.");
  const out = [], budget = { left: 1e6 };
  for (const cal of cals) {
    const zones = new Map(cal.kids.filter(c => c.name === 'VTIMEZONE').map(z => [prop(z, 'TZID')?.value.trim(), z])), worked = new Map();
    zones.changes = tz => { if (!worked.has(tz)) worked.set(tz, zoneChanges(zones.get(tz), to + 400 * DAY, budget)); return worked.get(tz); };
    const masters = [], moved = new Map();
    for (const e of cal.kids.filter(c => c.name === 'VEVENT')) {
      const sp = prop(e, 'DTSTART'), s = sp && readTime(sp.value, sp.params); if (!s) continue;
      const uid = prop(e, 'UID')?.value || `${sp.value}-${prop(e, 'SUMMARY')?.value || ''}`;
      const ep = prop(e, 'DTEND'), en = ep && readTime(ep.value, ep.params), utc = w => toUtc(w, s.tz, zones);
      let len;
      if (en) len = s.allDay ? en.wall - s.wall : toUtc(en.wall, en.tz, zones) - utc(s.wall);
      else len = prop(e, 'DURATION') ? readDuration(prop(e, 'DURATION').value) : s.allDay ? DAY : 0;
      if (s.allDay) len = Math.max(DAY, len);
      const ev = {
        e, uid, s, len: Math.max(0, len), utc, off: (prop(e, 'STATUS')?.value || '').trim().toUpperCase() === 'CANCELLED',
        title: unescape(prop(e, 'SUMMARY')?.value || '').trim() || 'Busy', location: unescape(prop(e, 'LOCATION')?.value || '').trim(),
      };
      const rid = prop(e, 'RECURRENCE-ID'), r = rid && readTime(rid.value, rid.params);
      if (r) { const key = r.allDay ? dayStr(r.wall) : toUtc(r.wall, r.tz, zones); moved.set(`${uid}|${key}`, ev); } else masters.push(ev);
    }
    const push = (ev, wall, shift = ev.utc(wall)) => {
      if (ev.s.allDay) {
        if (localWall(wall + ev.len) > from && localWall(wall) < to) out.push({ uid: ev.uid, title: ev.title, location: ev.location, allDay: true, start: dayStr(wall), end: dayStr(wall + ev.len) });
      } else if (shift + ev.len >= from && shift < to) out.push({ uid: ev.uid, title: ev.title, location: ev.location, allDay: false, start: shift, end: shift + ev.len });
    };
    for (const ev of masters) {
      if (ev.off) continue;
      const rule = prop(ev.e, 'RRULE');
      const walls = new Set(rule ? expand(readRule(rule.value), ev.s.wall, to + 2 * DAY, ev.utc, budget) : [ev.s.wall]);
      for (const p of props(ev.e, 'RDATE')) for (const v of p.value.split(',')) { const t = readTime(v.split('/')[0], p.params); if (t) walls.add(t.wall); }
      const skip = new Set();
      for (const p of props(ev.e, 'EXDATE')) for (const v of p.value.split(',')) {
        const t = readTime(v, p.params); if (!t) continue;
        skip.add(t.allDay ? dayStr(t.wall) : toUtc(t.wall, t.tz, zones));
      }
      for (const w of walls) {
        if (w + ev.len < from - 2 * DAY) continue; // well before the window: don't work out its time zone
        const utc = ev.s.allDay ? null : ev.utc(w), key = ev.s.allDay ? dayStr(w) : utc;
        if (skip.has(key) || skip.has(dayStr(w)) || moved.has(`${ev.uid}|${key}`)) continue;
        push(ev, w, utc);
      }
    }
    for (const ev of moved.values()) if (!ev.off) push(ev, ev.s.wall);
  }
  return out;
}

// ---- writing
const esc = s => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
function fold(line) {
  const out = []; let cur = '', size = 0;
  for (const ch of line) { const n = Buffer.byteLength(ch); if (size + n > 74) { out.push(cur); cur = ' '; size = 1; } cur += ch; size += n; }
  return [...out, cur].join('\r\n');
}
const stamp = ms => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
export function exportIcs(blocks, now = Date.now()) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daylevel//Planner//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Daylevel'];
  for (const b of blocks) {
    const [y, m, d] = b.date.split('-').map(Number);
    const start = new Date(y, m - 1, d, 0, b.start).getTime();
    L.push('BEGIN:VEVENT', `UID:daylevel-${b.id}@daylevel.local`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + b.minutes * 6e4)}`, `SUMMARY:${esc(b.title)}`, 'END:VEVENT');
  }
  return [...L, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
