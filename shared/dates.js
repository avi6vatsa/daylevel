// Dates are local 'YYYY-MM-DD' strings. Times are minutes after midnight.
const p2 = n => String(n).padStart(2, '0');

export function toDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); }
export function fromDate(d) { return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
export function today(now = new Date()) { return fromDate(now); }
export function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromDate(toDate(s)) === s; }
export function addDays(s, n) { const d = toDate(s); d.setDate(d.getDate() + n); return fromDate(d); }
export function monday(s) { return addDays(s, -((toDate(s).getDay() + 6) % 7)); }
export function daysBetween(a, b) { return Math.round((toDate(b) - toDate(a)) / 864e5); }
export function weekDays(mon) { return Array.from({ length: 7 }, (_, i) => addDays(mon, i)); }
/** A date and time in another time zone (like America/New_York), as this computer's local date and minutes. */
export function fromZone(date, start, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const offset = t => { const p = Object.fromEntries(f.formatToParts(new Date(t)).map(x => [x.type, x.value])); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute) - t; };
  const [y, m, d] = date.split('-').map(Number), wall = Date.UTC(y, m - 1, d, 0, start);
  const local = new Date(wall - offset(wall - offset(wall)));
  return { date: fromDate(local), start: local.getHours() * 60 + local.getMinutes() };
}
export function nowMinutes(now = new Date()) { return now.getHours() * 60 + now.getMinutes(); }
export function fmt(s, opts = { weekday: 'long', day: 'numeric', month: 'long' }) { return toDate(s).toLocaleDateString('en-GB', opts); }
export function clock(min) {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return `${h % 12 || 12}${m ? ':' + p2(m) : ''} ${h < 12 ? 'am' : 'pm'}`;
}
export function length(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') || '0 min';
}
/** Which of the 13 weeks a date falls in: 0 before the start, 14 after the end. */
export function goalWeek(startMonday, date) {
  const n = Math.floor(daysBetween(startMonday, date) / 7) + 1;
  return Math.max(0, Math.min(14, n));
}
