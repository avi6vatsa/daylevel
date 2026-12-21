import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { openStore } from '../src/store.js';
import { createHandler } from '../src/mcp.js';
import { accept } from '../src/suggestions.js';

const D = '2027-01-05';
const set = () => { const store = openStore(':memory:', { now: () => new Date(`${D}T09:00:00`) }); return { store, h: createHandler(store, { open: async () => 'opened' }) }; };
const call = async (h, name, args) => { const r = (await h({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; return { error: !!r.isError, text: r.content[0].text, data: r.isError ? null : JSON.parse(r.content[0].text) }; };

test('says hello and lists its tools', async () => {
  const { h } = set();
  const hi = await h({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'codex-mcp-client' } } });
  assert.equal(hi.result.protocolVersion, '2025-06-18');
  assert.equal((await h({ id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } })).result.protocolVersion, '2025-11-25');
  assert.equal(await h({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.deepEqual((await h({ id: 2, method: 'tools/list' })).result.tools.map(t => t.name), ['get_started', 'read_planner', 'read_goals', 'read_week', 'read_year', 'list_suggestions', 'suggest_changes', 'save_calendar', 'open_planner']);
  assert.equal((await h({ id: 3, method: 'resources/list' })).error.code, -32601);
  assert.equal((await h({ id: 4, method: 'tools/call', params: { name: 'constructor' } })).error.code, -32602);
});
test('reads the day, suggests, and changes nothing by itself', async () => {
  const { store, h } = set();
  await h({ id: 0, method: 'initialize', params: { clientInfo: { name: 'codex-mcp-client' } } });
  const t = store.addTask({ title: 'Write', date: D });
  assert.equal((await call(h, 'read_planner')).data.tasks[0].id, t.id);
  const r = await call(h, 'suggest_changes', { summary: 'Start early', changes: [{ type: 'update_task', id: t.id, start: 540 }] });
  assert.equal(store.get('tasks', t.id).start, null);
  assert.equal((await call(h, 'list_suggestions')).data.waiting[0].source, 'Codex');
  accept(store, r.data.id); assert.equal(store.get('tasks', t.id).start, 540);
});
test('reads the year in the person\'s own words, leaving out empty boxes', async () => {
  const { store, h } = set();
  store.saveYearPage(2027, 'oneline', { word: 'Steady', byDec: 'Run 10 km' }); store.saveYearPage(2027, 'trips', { soloWhere: 'Lisbon' });
  const y = (await call(h, 'read_year')).data;
  assert.equal(y.year, 2027);
  assert.deepEqual(y.pages, [{ page: 'The year in one line', 'One word for 2027': 'Steady', 'Work back to today: By December': 'Run 10 km' }, { page: 'Trips', 'Solo: Where': 'Lisbon' }]);
  assert.equal((await call(h, 'read_year', { year: 1200 })).error, true);
});
test('mistakes come back as words the AI can act on', async () => {
  const { h } = set();
  assert.match((await call(h, 'suggest_changes', { summary: 'x', changes: [{ type: 'add_task' }] })).text, /Change 1: "title"/);
  assert.match((await call(h, 'suggest_changes', { summary: 'x' })).text, /at least one change/);
  assert.match((await call(h, 'read_planner', { date: 'tomorrow' })).text, /2027-01-31/);
});
test('never hands over calendar links', async () => {
  const { store, h } = set();
  store.run("INSERT INTO calendars (name,url,color,raw,synced) VALUES ('Home','https://cal.example/private-abc123/basic.ics','#000','BEGIN:VCALENDAR\nEND:VCALENDAR',1)");
  for (const n of ['read_planner', 'read_goals', 'read_week', 'list_suggestions']) assert.ok(!(await call(h, n)).text.includes('abc123'), n);
});
test('works as a real program, and prints nothing but answers', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-'));
  const p = spawn(process.execPath, ['bin/daylevel.js', 'mcp'], { env: { ...process.env, DAYLEVEL_HOME: dir }, cwd: path.join(import.meta.dirname, '..') });
  let out = '', err = ''; p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (err += d));
  p.stdin.write('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\nnot json\n{"jsonrpc":"2.0","method":"notifications/initialized"}\n{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"read_planner"}}\n'); p.stdin.end();
  assert.equal(await new Promise(r => p.on('close', r)), 0);
  const a = out.trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(a.map(x => x.id), [1, null, 2]); assert.equal(err, '');
  fs.rmSync(dir, { recursive: true });
});

test('get_started tells the AI where the person is and what to do', async () => {
  const { h } = set(), g = (await call(h, 'get_started')).data;
  assert.equal(g.progress.next, 'about'); assert.match(g.script, /suggest_changes/);
  const init = (await h({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'x' } } })).result;
  assert.match(init.instructions, /get_started/);
});

test('an AI can copy in calendar events it reads elsewhere, and a second send replaces the first', async () => {
  const { openStore } = await import('../src/store.js'); const { calendarTools } = await import('../src/calendars.js');
  const store = openStore(':memory:', { now: () => new Date('2027-01-05T09:00:00') }), cal = calendarTools(store);
  const at = new Date(Date.UTC(2027, 0, 5, 4, 0)); // 9:30 am in India
  assert.deepEqual(cal.fromAi({ name: 'Google Calendar', events: [
    { title: 'Call with Devin', start: '2027-01-05T09:30:00+05:30', end: '2027-01-05T10:30:00+05:30', location: 'Zoom' },
    { title: 'Trip', start: '2027-01-05', end: '2027-01-06' }] }), { saved: 2, calendar: 'Google Calendar' });
  const day = cal.dayEvents('2027-01-05');
  assert.equal(day.length, 2);
  const timed = day.find(e => !e.allDay); assert.equal(timed.title, 'Call with Devin'); assert.equal(timed.start, at.getHours() * 60 + at.getMinutes()); assert.equal(timed.location, 'Zoom');
  assert.equal(cal.dayEvents('2027-01-06').filter(e => e.allDay).length, 1, 'the last day of an all-day event counts');
  cal.fromAi({ name: 'Google Calendar', events: [{ title: 'Only this', start: '2027-01-05T12:00:00Z', end: '2027-01-05T13:00:00Z' }] });
  assert.equal(cal.list().length, 1); assert.deepEqual(cal.dayEvents('2027-01-05').map(e => e.title), ['Only this']);
  cal.fromAi({ name: 'Google Calendar', events: [{ title: 'Hi\rDTSTART:20270101T000000Z\rSUMMARY:Fake\u0007', start: '2027-01-05T12:00:00Z', end: '2027-01-05T13:00:00Z' }] });
  assert.deepEqual(cal.dayEvents('2027-01-05').length, 1, 'a stray line break in a title cannot add another event');
  assert.throws(() => cal.fromAi({ name: 'X', events: [{ title: 'No zone', start: '2027-01-05T09:00:00' }] }), /offset/);
  assert.throws(() => cal.fromAi({ name: '', events: [] }), /name/);
});
