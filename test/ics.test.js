import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIcs, exportIcs } from '../src/ics.js';

const cal = body => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${body.trim().replace(/\n/g, '\r\n')}\r\nEND:VCALENDAR\r\n`;
const ev = (body, uid = 'a') => `BEGIN:VEVENT\nUID:${uid}\n${body.trim()}\nEND:VEVENT\n`;
const FROM = Date.UTC(2027, 0, 1), TO = Date.UTC(2028, 0, 1);
const iso = (t, from = FROM, to = TO) => parseIcs(cal(t), from, to).sort((a, b) => (a.start > b.start ? 1 : -1)).map(e => (e.allDay ? `${e.start}/${e.end}` : new Date(e.start).toISOString().slice(0, 16)));

test('folded lines, escapes and odd parameters', () => {
  const [e] = parseIcs(cal(ev('DTSTART:20270105T100000Z\nDTEND:20270105T113000Z\nSUMMARY;LANGUAGE=en;X-A="a:b;c":Plan\\, then\\n \n  build\nLOCATION:Room 1\\; upstairs')), FROM, TO);
  assert.equal(e.title, 'Plan, then\n  build'); assert.equal(e.location, 'Room 1; upstairs'); assert.equal(e.end - e.start, 90 * 6e4);
});
test('a weekly event keeps its local time across the clock change', () => {
  assert.deepEqual(iso(ev('DTSTART;TZID=America/New_York:20270308T090000\nDURATION:PT30M\nRRULE:FREQ=WEEKLY;COUNT=2')), ['2027-03-08T14:00', '2027-03-15T13:00']);
  assert.deepEqual(iso(ev('DTSTART;TZID=Europe/London:20271025T090000\nDURATION:PT30M\nRRULE:FREQ=WEEKLY;COUNT=2')), ['2027-10-25T08:00', '2027-11-01T09:00']);
});
test('half-hour zones and the skipped hour', () => {
  assert.deepEqual(iso(ev('DTSTART;TZID=Asia/Kolkata:20270105T090000')), ['2027-01-05T03:30']);
  assert.deepEqual(iso(ev('DTSTART;TZID=America/New_York:20270314T023000')), ['2027-03-14T07:30']);
});
test('a zone name only the file knows, as Outlook writes them', () => {
  const z = `BEGIN:VTIMEZONE\nTZID:Custom Eastern\nBEGIN:STANDARD\nDTSTART:16010101T020000\nTZOFFSETFROM:-0400\nTZOFFSETTO:-0500\nRRULE:FREQ=YEARLY;BYDAY=1SU;BYMONTH=11\nEND:STANDARD\nBEGIN:DAYLIGHT\nDTSTART:16010101T020000\nTZOFFSETFROM:-0500\nTZOFFSETTO:-0400\nRRULE:FREQ=YEARLY;BYDAY=2SU;BYMONTH=3\nEND:DAYLIGHT\nEND:VTIMEZONE\n`;
  assert.deepEqual(iso(z + ev('DTSTART;TZID=Custom Eastern:20270308T090000\nRRULE:FREQ=WEEKLY;COUNT=2')), ['2027-03-08T14:00', '2027-03-15T13:00']);
});
test('skipped, moved and cancelled dates', () => {
  const t = ev('DTSTART:20270104T100000Z\nDURATION:PT1H\nRRULE:FREQ=DAILY;COUNT=5\nEXDATE:20270105T100000Z')
    + ev('RECURRENCE-ID:20270106T100000Z\nDTSTART:20270106T150000Z\nDURATION:PT1H\nSUMMARY:Moved')
    + ev('RECURRENCE-ID:20270107T100000Z\nDTSTART:20270107T100000Z\nSTATUS:CANCELLED');
  assert.deepEqual(iso(t), ['2027-01-04T10:00', '2027-01-06T15:00', '2027-01-08T10:00']);
});
test('UNTIL includes the last one', () => {
  assert.equal(iso(ev('DTSTART:20270104T100000Z\nRRULE:FREQ=DAILY;UNTIL=20270106T100000Z')).length, 3);
  assert.equal(iso(ev('DTSTART;TZID=Asia/Kolkata:20270104T010000\nRRULE:FREQ=DAILY;UNTIL=20270105T193000Z')).length, 3);
});
test('all-day events keep their dates', () => {
  assert.deepEqual(iso(ev('DTSTART;VALUE=DATE:20270110\nDTEND;VALUE=DATE:20270113')), ['2027-01-10/2027-01-13']);
  assert.deepEqual(iso(ev('DTSTART;VALUE=DATE:20240229\nRRULE:FREQ=YEARLY'), Date.UTC(2024, 0, 1), Date.UTC(2029, 0, 1)), ['2024-02-29/2024-03-01', '2028-02-29/2028-03-01']);
});
test('a multi-day event that began before the window still shows', () => {
  assert.equal(iso(ev('DTSTART:20261230T100000Z\nDTEND:20270102T100000Z')).length, 1);
});
test('old daily events reach today, and odd files do not hang or crash', () => {
  assert.equal(iso(ev('DTSTART:20050101T100000Z\nRRULE:FREQ=DAILY'), FROM, FROM + 3 * 864e5).length, 3);
  assert.deepEqual(iso(ev('DTSTART:nonsense') + ev('SUMMARY:no start')), []);
  assert.deepEqual(iso(ev('DTSTART:20270101T100000Z\nRRULE:FREQ=MONTHLY;BYMONTHDAY=31;BYMONTH=2')), []);
  assert.throws(() => parseIcs('<html>Sign in</html>', FROM, TO), /isn't a calendar/);
});
test('exported blocks read back the same', () => {
  const t = exportIcs([{ id: 3, title: 'Write, edit; send 🚀 ' + 'long '.repeat(30).trim(), date: '2027-01-05', start: 570, minutes: 45 }]);
  assert.ok(t.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
  const [e] = parseIcs(t, FROM, TO);
  assert.ok(e.title.startsWith('Write, edit; send 🚀 long')); assert.ok(e.title.endsWith('long long'));
  assert.equal(e.start, new Date(2027, 0, 5, 9, 30).getTime()); assert.equal(e.end - e.start, 45 * 6e4);
});
test('a calendar built to waste time is stopped quickly', () => {
  const zone = `BEGIN:VTIMEZONE\nTZID:Slow\nBEGIN:STANDARD\nDTSTART:16010101T000000\nTZOFFSETFROM:+0000\nTZOFFSETTO:+0100\nRRULE:FREQ=DAILY\nEND:STANDARD\nEND:VTIMEZONE\n`;
  const t0 = performance.now();
  assert.equal(iso(zone + ev('DTSTART;TZID=Slow:20260101T090000\nRRULE:FREQ=DAILY')).length, 365);
  assert.throws(() => parseIcs(cal(Array.from({ length: 400 }, (_, i) => ev('DTSTART:16010101T090000Z\nRRULE:FREQ=DAILY', 'u' + i)).join('')), FROM, TO), /too complicated/);
  assert.ok(performance.now() - t0 < 4000, `${performance.now() - t0} ms`);
});
