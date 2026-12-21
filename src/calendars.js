import dns from 'node:dns/promises';
import net from 'node:net';
import { parseIcs, TooMuch } from './ics.js';
import { Problem } from './store.js';
import { toDate, addDays } from '../shared/dates.js';

const COLORS = ['#7A6FF0', '#0E9AA7', '#E0719E', '#8A6D3B', '#4C7A34', '#B3541E'];
const MAX = 15 * 1024 * 1024;

export function checkLink(link) {
  let u;
  try { u = new URL(String(link).trim().replace(/^webcals?:/i, 'https:')); } catch { throw new Problem("That doesn't look like a link. Copy the whole calendar address, starting with https."); }
  if (u.protocol !== 'https:') throw new Problem('The link has to start with https, so nobody can read your calendar on the way.');
  if (u.username || u.password) throw new Problem("Links with a password inside aren't supported. Use the calendar's private address instead.");
  return u.href;
}

const PRIVATE = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['192.0.0.0', 24], ['198.18.0.0', 15], ['224.0.0.0', 3]]) PRIVATE.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['2001::', 32], ['2002::', 16]]) PRIVATE.addSubnet(a, n, 'ipv6');
/** 'private', 'public', or 'unknown' when the name can't be looked up. */
export async function reach(url) {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  const ips = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (!ips.length) return 'unknown';
  return ips.some(i => PRIVATE.check(i.address, i.family === 6 ? 'ipv6' : 'ipv4')) ? 'private' : 'public';
}

export async function fetchCalendar(link, fetcher = fetch) {
  let url = checkLink(link);
  const atHome = await reach(url) === 'private', signal = AbortSignal.timeout(15000);
  try {
    for (let hop = 0; hop < 6; hop++) {
      const r = await fetcher(url, { redirect: 'manual', signal, headers: { accept: 'text/calendar, */*;q=0.5' } });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
        // People do host calendars at home, so a private address typed in is fine. Being sent to one by someone else's site is not.
        const next = checkLink(new URL(r.headers.get('location'), url).href);
        // Every hop is https, so even if a name changes address after this check, the device there can't present that name's certificate.
        if (!atHome && await reach(next) !== 'public') throw new Problem('The calendar link points somewhere unsafe, so it was not opened.');
        url = next; continue;
      }
      if (r.status === 404 || r.status === 401 || r.status === 403) throw new Problem("The calendar link didn't work. It may have been reset, or it isn't the private address.");
      if (!r.ok) throw new Problem(`The calendar service answered with an error (${r.status}). Try again later.`);
      const parts = []; let size = 0;
      for await (const c of r.body) { size += c.length; if (size > MAX) throw new Problem('That calendar is too big to read (over 15 MB).'); parts.push(c); }
      return Buffer.concat(parts).toString('utf8');
    }
    throw new Problem('The calendar link keeps redirecting.');
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem(e.name === 'TimeoutError' ? 'The calendar took too long to answer.' : "Couldn't reach the calendar. Check your internet connection.");
  }
}

export function calendarTools(store, { fetcher = fetch } = {}) {
  const cache = new Map();
  const check = raw => { try { parseIcs(raw, Date.now(), Date.now() + 864e5); } catch (e) { if (e instanceof TooMuch) throw new Problem(e.message); throw new Problem("That link opens a web page, not a calendar. In Google Calendar, use the one called 'Secret address in iCal format'."); } };
  const list = () => store.all('SELECT id,name,url,color,synced,error,hidden FROM calendars ORDER BY id').map(({ url, ...c }) => ({ ...c, host: url ? new URL(url).hostname : null }));

  async function add({ name, url, raw }) {
    if (store.all('SELECT id FROM calendars').length >= 12) throw new Problem('Twelve calendars is the limit.');
    const label = String(name || '').trim().slice(0, 60) || 'Calendar';
    const link = url ? checkLink(url) : null;
    if (!link && typeof raw !== 'string') throw new Problem('Paste a calendar link or choose a calendar file.');
    const body = link ? await fetchCalendar(link, fetcher) : raw;
    check(body);
    const used = store.all('SELECT color FROM calendars').map(c => c.color);
    store.run('INSERT INTO calendars (name,url,color,raw,synced) VALUES (?,?,?,?,?)', label, link, COLORS.find(c => !used.includes(c)) || COLORS[0], body, Date.now());
    return list();
  }
  async function sync(olderThan = 0) {
    for (const c of store.all('SELECT id,url,synced FROM calendars WHERE url IS NOT NULL')) {
      if (Date.now() - (c.synced || 0) < olderThan) continue;
      try { const raw = await fetchCalendar(c.url, fetcher); check(raw); store.run(`UPDATE calendars SET raw=?, synced=?, error='' WHERE id=?`, raw, Date.now(), c.id); }
      catch (e) { const m = e instanceof Problem ? e.message : 'Something went wrong reading it.'; store.run('UPDATE calendars SET error=? WHERE id=? AND error<>?', m, c.id, m); }
    }
    return list();
  }
  function update(id, { hidden, name }) {
    store.get('calendars', id);
    if (hidden !== undefined) store.run('UPDATE calendars SET hidden=? WHERE id=?', hidden ? 1 : 0, id);
    if (name !== undefined) store.run('UPDATE calendars SET name=? WHERE id=?', String(name).trim().slice(0, 60) || 'Calendar', id);
    return list();
  }
  const remove = id => { store.get('calendars', id); store.run('DELETE FROM calendars WHERE id=?', id); return list(); };

  /** Events an AI read through its own calendar connection. Each send replaces the last one for that calendar name. */
  function fromAi({ name, events }) {
    const label = String(name || '').trim().slice(0, 60);
    if (!label) throw new Problem('Give the calendar a name, like "Google Calendar".');
    if (!Array.isArray(events) || events.length > 3000) throw new Problem('"events" must be a list of up to 3,000 events.');
    const esc = v => String(v ?? '').slice(0, 300).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
    const day = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v).replace(/-/g, '') : null;
    const utc = v => { const t = Date.parse(v); if (!Number.isFinite(t) || !/[zZ]|[+-]\d\d:?\d\d$/.test(String(v))) return null; return new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); };
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daylevel//From your AI//EN'];
    events.forEach((e, i) => {
      if (!e || typeof e !== 'object' || !String(e.title ?? '').trim()) throw new Problem(`Event ${i + 1} needs a title.`);
      const allDay = day(e.start);
      const s = allDay || utc(e.start), en = allDay ? (day(e.end) || allDay) : utc(e.end ?? e.start);
      if (!s || !en) throw new Problem(`Event ${i + 1}: give start and end as a date like 2027-01-04 (all day) or a time with its offset, like 2027-01-04T09:00:00+05:30.`);
      const endDay = allDay ? addDays(day(e.end) ? String(e.end) : String(e.start), 1).replace(/-/g, '') : en;
      lines.push('BEGIN:VEVENT', `UID:ai-${i}-${s}@daylevel`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')}`,
        allDay ? `DTSTART;VALUE=DATE:${s}` : `DTSTART:${s}`, allDay ? `DTEND;VALUE=DATE:${endDay}` : `DTEND:${en}`, `SUMMARY:${esc(e.title)}`, ...(e.location ? [`LOCATION:${esc(e.location)}`] : []), 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const raw = lines.join('\r\n'); check(raw);
    const had = store.one('SELECT id,synced FROM calendars WHERE name=? AND url IS NULL', label);
    if (had) store.run(`UPDATE calendars SET raw=?, synced=?, error='' WHERE id=?`, raw, Math.max(Date.now(), (had.synced || 0) + 1), had.id); // a new stamp, so nothing old is read from memory
    else {
      if (store.all('SELECT id FROM calendars').length >= 12) throw new Problem('Twelve calendars is the limit.');
      const used = store.all('SELECT color FROM calendars').map(c => c.color);
      store.run('INSERT INTO calendars (name,url,color,raw,synced) VALUES (?,?,?,?,?)', label, null, COLORS.find(c => !used.includes(c)) || COLORS[0], raw, Date.now());
    }
    return { saved: events.length, calendar: label };
  }

  function windowFor(cal, month) {
    const key = `${cal.id}|${cal.synced}|${month}`;
    if (!cache.has(key)) {
      if (cache.size > 60) cache.clear();
      const [y, m] = month.split('-').map(Number);
      let ev = [];
      try { ev = parseIcs(store.one('SELECT raw FROM calendars WHERE id=?', cal.id).raw, new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime()); } catch (e) { if (!(e instanceof TooMuch)) console.error(e); store.run('UPDATE calendars SET error=? WHERE id=?', 'Part of this calendar could not be read.', cal.id); }
      cache.set(key, ev);
    }
    return cache.get(key);
  }
  /** Events on one local day. Timed ones are clipped to the day and given in minutes after midnight. */
  function dayEvents(date) {
    const a = toDate(date), b = toDate(addDays(date, 1));
    const from = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime(), to = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
    const mins = t => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
    return store.all('SELECT id,name,color,synced FROM calendars WHERE hidden=0 ORDER BY id').flatMap(c => windowFor(c, date.slice(0, 7)).filter(e =>
      e.allDay ? e.start <= date && e.end > date : e.start < to && (e.end > from || (e.end === e.start && e.start >= from)))
      .map(e => ({
        title: e.title, location: e.location, allDay: e.allDay, calendar: c.name, color: c.color,
        ...(e.allDay ? {} : { start: e.start <= from ? 0 : mins(e.start), end: e.end >= to ? 1440 : Math.max(mins(e.end), mins(Math.max(e.start, from)) + 15) }),
      }))).sort((x, y) => (x.start ?? -1) - (y.start ?? -1));
  }
  return { list, add, sync, update, remove, dayEvents, fromAi };
}
