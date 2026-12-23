import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../src/store.js';
import { createServer } from '../src/server.js';
import { checkLink } from '../src/calendars.js';

const ICS = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART:20270105T100000Z\r\nDTEND:20270105T110000Z\r\nSUMMARY:<b>Dentist</b>\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
async function up(t, fetcher, voiceFetch, startup = { status: () => ({ supported: false, on: false }) }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-')), file = path.join(dir, 'a.db');
  const store = openStore(file), server = createServer(store, { fetcher, watchEvery: 30, voiceFile: path.join(dir, 'voice.json'), voiceFetch, startup });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  t.after(() => { server.close(); server.closeAllConnections(); store.close(); fs.rmSync(dir, { recursive: true }); });
  const call = (method, p, body, headers = {}) => new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers } }, res => {
      let d = ''; res.on('data', c => (d += c)); res.on('end', () => { let j; try { j = JSON.parse(d); } catch { j = d; } ok({ status: res.statusCode, body: j, headers: res.headers }); });
    });
    r.on('error', no); r.end(body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
  });
  return { call, port, file, store, dir };
}

test('starting at login is turned on and off from the planner only', async t => {
  let on = false; const { call } = await up(t, undefined, undefined, { status: () => ({ supported: true, on }), set: v => { on = v; return { supported: true, on }; } });
  assert.deepEqual((await call('GET', '/api/autostart')).body, { supported: true, on: false });
  assert.equal((await call('PUT', '/api/autostart', { on: true })).body.on, true);
  assert.equal((await call('PUT', '/api/autostart', { on: 'no' })).status, 400); assert.equal(on, true);
  assert.equal((await call('PUT', '/api/autostart', { on: false }, { origin: 'https://evil.example' })).status, 403); assert.equal(on, true);
});

test('year pages save, read back and feed Goals', async t => {
  const { call } = await up(t);
  assert.equal((await call('PATCH', '/api/year/2027/map', { 'area:Health': 'Run 10 km' })).status, 200);
  assert.deepEqual((await call('GET', '/api/year/2027')).body.pages.map, { 'area:Health': 'Run 10 km' });
  assert.equal((await call('POST', '/api/year/2027/map/ideas', { area: 'Health' })).body.added, 1);
  assert.equal((await call('GET', '/api/goals')).body[0].title, 'Run 10 km');
  assert.equal((await call('PATCH', '/api/year/2027/nope', { a: 1 })).status, 404);
  assert.match((await call('GET', '/api/prompt/year/2027-01-01')).body.text, /Run 10 km/);
});

test('add, change and read back', async t => {
  const { call } = await up(t);
  const a = await call('POST', '/api/tasks', { title: 'Write', date: '2027-01-05' });
  assert.equal(a.status, 200);
  await call('PATCH', `/api/tasks/${a.body.id}`, { start: 540 });
  assert.equal((await call('GET', '/api/day/2027-01-05')).body.keep[0].start, 540);
  const bad = await call('POST', '/api/tasks', { title: '' });
  assert.equal(bad.status, 400); assert.match(bad.body.error, /empty/);
  assert.equal((await call('GET', '/api/day/2027-13-45')).status, 400);
});
test('other websites are refused', async t => {
  const { call, port } = await up(t);
  assert.equal((await call('GET', '/api/state', undefined, { host: 'evil.example' })).status, 403);
  assert.equal((await call('GET', '/api/state', undefined, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('GET', '/api/blocks.ics', undefined, { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' })).status, 403);
  assert.equal((await call('POST', '/api/tasks', { title: 'x' }, { origin: 'null' })).status, 403);
  assert.equal((await call('POST', '/api/tasks', '{"title":"x"}', { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await call('GET', '/api/state', undefined, { origin: `http://127.0.0.1:${port}` })).status, 200);
});
test('only the app\'s own files are served', async t => {
  const { call } = await up(t);
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/shared/../package.json', '/shared/%2e%2e%2fsrc/store.js', '/..%2fsrc%2fstore.js', '/shared/..%2fshared-secret.js', '/%E0%A4%A'])
    assert.notEqual((await call('GET', p)).status, 200, p);
  assert.equal((await call('GET', '/shared/levels.js')).status, 200);
});
test('calendar links stay secret, and events arrive as plain text', async t => {
  const { call } = await up(t, async () => new Response(ICS));
  const r = await call('POST', '/api/calendars', { name: 'Home', url: 'webcal://cal.example/private-abc123/basic.ics' });
  assert.equal(r.status, 200); assert.equal(r.body[0].host, 'cal.example');
  for (const p of ['/api/calendars', '/api/state', '/api/export.json', '/api/day/2027-01-05', '/api/prompt/day/2027-01-05']) {
    assert.ok(!JSON.stringify((await call('GET', p)).body).includes('abc123'), p);
  }
  assert.equal((await call('GET', '/api/day/2027-01-05')).body.events[0].title, '<b>Dentist</b>');
});
test('a calendar that stops working keeps its last events and says so', async t => {
  let ok = true;
  const { call } = await up(t, async () => (ok ? new Response(ICS) : new Response('', { status: 404 })));
  await call('POST', '/api/calendars', { name: 'Home', url: 'https://cal.example/a.ics' });
  ok = false;
  assert.match((await call('POST', '/api/calendars/sync', {})).body[0].error, /didn't work/);
  assert.equal((await call('GET', '/api/day/2027-01-05')).body.events.length, 1);
});
test('wrong links are explained', async t => {
  const { call } = await up(t, async () => new Response('<html>Sign in</html>'));
  assert.match((await call('POST', '/api/calendars', { url: 'https://calendar.example/x' })).body.error, /web page, not a calendar/);
  assert.throws(() => checkLink('http://a.example/x.ics'), /https/); assert.throws(() => checkLink('hello'), /link/); assert.throws(() => checkLink('file:///etc/passwd'), /https/);
});
test('a redirect to an unsafe address is not followed', async t => {
  const { call } = await up(t, async () => new Response('', { status: 302, headers: { location: 'http://127.0.0.1/x' } }));
  assert.match((await call('POST', '/api/calendars', { url: 'https://a.example/x' })).body.error, /https/);
});
test('a public link cannot send the planner to something on the home network', async t => {
  for (const to of ['https://127.0.0.1/x', 'https://192.168.1.1/x', 'https://[::1]/x', 'https://[::ffff:10.0.0.1]/x', 'https://0x7f000001/x']) {
    const { call } = await up(t, async () => new Response('', { status: 302, headers: { location: to } }));
    assert.match((await call('POST', '/api/calendars', { url: 'https://93.184.216.34/x' })).body.error, /unsafe/, to);
  }
});
test('the page hears about changes made by another program', async t => {
  const { port, file } = await up(t);
  const heard = new Promise(ok => http.get({ host: '127.0.0.1', port, path: '/api/live' }, r => r.on('data', d => String(d).includes('changed') && ok(true))));
  await new Promise(r => setTimeout(r, 80));
  const other = openStore(file); other.addTask({ title: 'From elsewhere' }); other.close();
  assert.equal(await Promise.race([heard, new Promise(r => setTimeout(() => r(false), 2000))]), true);
});
test('an answer pasted from a chat becomes a suggestion', async t => {
  const { call } = await up(t);
  const text = 'Sure! Here is a plan {nice}.\n```json\n{"summary":"Plan","changes":[{"type":"add_task","title":"Walk","date":"2027-01-05"}]}\n```\nEnjoy';
  assert.equal((await call('POST', '/api/suggestions/paste', { text })).status, 200);
  assert.equal((await call('GET', '/api/state')).body.suggestions[0].changes[0].title, 'Walk');
  assert.match((await call('POST', '/api/suggestions/paste', { text: 'no json' })).body.error, /couldn't find/);
});

test('voice: the key is kept, never shown, and a call starts through OpenAI', async t => {
  const KEY = 'sk-test-' + 'x'.repeat(40) + 'WXYZ'; let sent;
  const fake = async (url, o) => { sent = { url, auth: o.headers.Authorization, session: JSON.parse(o.body.get('session')), sdp: o.body.get('sdp') }; return new Response('v=0\r\nanswer'); };
  const { call, dir } = await up(t, undefined, fake);
  assert.equal((await call('GET', '/api/voice')).body.connected, false);
  assert.equal((await call('POST', '/api/voice/call', { sdp: 'v=0\r\noffer' })).status, 400);
  const saved = await call('PUT', '/api/voice', { key: KEY, voice: 'marin' });
  assert.equal(saved.status, 200); assert.doesNotMatch(JSON.stringify(saved.body), /sk-test/); assert.equal(saved.body.last4, 'WXYZ');
  assert.doesNotMatch(JSON.stringify((await call('GET', '/api/voice')).body), /sk-test/);
  assert.equal(fs.statSync(path.join(dir, 'voice.json')).mode & 0o777, 0o600);
  const c = await call('POST', '/api/voice/call', { sdp: 'v=0\r\noffer', screen: 'sunday' });
  assert.equal(c.status, 200); assert.equal(c.body.sdp, 'v=0\r\nanswer'); assert.doesNotMatch(JSON.stringify(c.body), /sk-test/);
  assert.equal(sent.url, 'https://api.openai.com/v1/realtime/calls'); assert.equal(sent.auth, `Bearer ${KEY}`); assert.equal(sent.session.audio.output.voice, 'marin');
  assert.match(sent.session.instructions, /Sunday review/);
  const r = await call('POST', '/api/voice/tool', { call: c.body.call, name: 'read_planner', args: {} });
  assert.equal(r.status, 200); assert.ok(r.body.date);
  assert.equal((await call('POST', '/api/voice/end', { call: c.body.call })).status, 200);
  assert.equal((await call('POST', '/api/voice/tool', { call: c.body.call, name: 'read_planner', args: {} })).status, 409);
  assert.equal((await call('POST', '/api/voice/call', { sdp: 'v=0', screen: 'today' }, { origin: 'https://evil.example' })).status, 403);
  const c2 = await call('POST', '/api/voice/call', { sdp: 'v=0\r\noffer' });
  const card = await call('POST', '/api/voice/tool', { call: c2.body.call, name: 'suggest_changes', args: { summary: 'Level', changes: [{ type: 'set_level', date: '2026-12-21', level: 'rough' }] } });
  assert.equal((await call('POST', '/api/voice/alive', { call: c2.body.call })).status, 200);
  assert.equal((await call('POST', '/api/voice/end', { call: c2.body.call })).body.put_away, 1);
  assert.equal((await call('POST', `/api/suggestions/${card.body.id}/accept`, {})).status, 409);
  assert.equal((await call('DELETE', '/api/voice')).body.connected, false);
});
