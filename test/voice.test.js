import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../src/store.js';
import { voiceTools, buildSession, MODELS } from '../src/voice.js';
import { pending, recent, suggest } from '../src/suggestions.js';

const KEY = 'sk-proj-' + 'a'.repeat(40);
function make(fetcher, { now = () => Date.now() } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dlv-')), store = openStore(':memory:', { now: () => new Date('2026-12-21T09:00:00') });
  const v = voiceTools({ file: path.join(dir, 'voice.json'), store, fetch: fetcher, now, timeout: 200 });
  v.save({ key: KEY });
  return { v, store, dir };
}
const answer = async () => new Response('v=0\r\nok');
const card = (v, call) => v.runTool(call, 'suggest_changes', { summary: 'Level', changes: [{ type: 'set_level', date: '2026-12-21', level: 'steady' }] });

test('bad keys and voices are refused, and nothing echoes the key', () => {
  const { v } = make(answer);
  assert.throws(() => v.save({ key: 'hello' }), /OpenAI API key/);
  assert.throws(() => v.save({ voice: 'robot' }), /Choose one of/);
  assert.doesNotMatch(JSON.stringify(v.status()), /sk-proj/);
});
test('OpenAI errors come back in plain words, never the provider text', async () => {
  for (const [status, re] of [[401, /didn't accept this key/], [429, /account limit/], [500, /couldn't start/]]) {
    const { v } = make(async () => new Response('secret provider detail', { status }));
    await assert.rejects(v.startCall({ sdp: 'v=0\r\noffer' }), e => re.test(e.message) && !/secret/.test(e.message));
  }
  const slow = make(() => new Promise(() => {}));
  await assert.rejects(slow.v.startCall({ sdp: 'v=0\r\noffer' }), /didn't answer/);
  const junk = make(async () => new Response('<html>'));
  await assert.rejects(junk.v.startCall({ sdp: 'v=0\r\noffer' }), /unusable answer/);
  await assert.rejects(make(answer).v.startCall({ sdp: 'hello' }), /audio offer/);
});
test('a model this key cannot use falls back to the next one', async () => {
  const seen = [];
  const { v } = make(async (_, o) => { const m = JSON.parse(o.body.get('session')).model; seen.push(m); return m === MODELS[0] ? new Response('', { status: 404 }) : new Response('v=0\r\nok'); });
  assert.equal((await v.startCall({ sdp: 'v=0\r\noffer' })).model, MODELS[1]); assert.deepEqual(seen, MODELS);
});
test('only one call starts at a time, and only one runs at a time', async () => {
  let release; const { v } = make(() => new Promise(r => { release = () => r(new Response('v=0\r\nok')); }));
  const first = v.startCall({ sdp: 'v=0\r\noffer' });
  await assert.rejects(v.startCall({ sdp: 'v=0\r\noffer' }), /already starting/);
  release(); assert.ok((await first).call);
});
test('a call keeps only its own cards, and puts the rest away when it ends', async () => {
  const { v, store } = make(answer);
  const a = (await v.startCall({ sdp: 'v=0\r\noffer' })).call;
  const other = suggest(store, { source: 'Claude', summary: 'Level', changes: [{ type: 'set_level', date: '2026-12-22', level: 'full' }] });
  const mine = await card(v, a), left = await v.runTool(a, 'suggest_changes', { summary: 'Win', changes: [{ type: 'update_week', monday: '2026-12-21', win: 'Ran twice' }] });
  assert.equal(pending(store).find(s => s.id === mine.id).source, 'Voice');
  await assert.rejects(v.runTool(a, 'keep_change', { id: other.id }), /made in this call/);
  assert.equal((await v.runTool(a, 'keep_change', { id: mine.id })).status, 'accepted');
  assert.equal(store.day('2026-12-21').level, 'steady');
  assert.deepEqual(v.endCall(a), { ended: true, put_away: 1 });
  assert.equal(recent(store).find(s => s.id === left.id).status, 'withdrawn');
  assert.ok(pending(store).some(s => s.id === other.id));
  await assert.rejects(v.runTool(a, 'read_planner', {}), /ended/);
  const b = (await v.startCall({ sdp: 'v=0\r\noffer' })).call;
  await assert.rejects(v.runTool(b, 'keep_change', { id: left.id }), /made in this call/);
  await assert.rejects(v.runTool(b, 'show_screen', {}), /can't use/);
});
test('a call stops working after 30 minutes', async () => {
  let t = 0; const { v } = make(answer, { now: () => t });
  const c = (await v.startCall({ sdp: 'v=0\r\noffer' })).call; t = 31 * 60 * 1000;
  await assert.rejects(v.runTool(c, 'read_planner', {}), /30-minute/);
});
test('the voice gets the mentor script without the text-app saving rules', () => {
  const s = buildSession(openStore(':memory:'), 'welcome');
  assert.match(s.instructions, /The parts, in order/); assert.match(s.instructions, /Saving by voice/);
  assert.doesNotMatch(s.instructions, /open_planner/); assert.match(s.instructions, /brand new/);
  assert.ok(s.tools.some(t => t.name === 'keep_change')); assert.ok(!s.tools.some(t => t.name === 'open_planner'));
});

test('closing the week, removals and a new main goal need a tap, not a spoken yes', async () => {
  const { v, store } = make(answer);
  store.saveWeek('2026-12-21', { nextFocus: 'Rest' });
  const c = (await v.startCall({ sdp: 'v=0\r\noffer' })).call;
  const close = await v.runTool(c, 'suggest_changes', { summary: 'Close', changes: [{ type: 'close_week', monday: '2026-12-21' }] });
  await assert.rejects(v.runTool(c, 'keep_change', { id: close.id }), /needs a tap/);
  assert.ok(pending(store).some(s => s.id === close.id));
  const drop = await v.runTool(c, 'drop_change', { id: close.id });
  assert.equal(drop.dropped, true); assert.ok(!pending(store).some(s => s.id === close.id));
});

test('a second call is refused while one is live, and allowed once that page is gone', async () => {
  let t = 0; const { v } = make(answer, { now: () => t });
  const a = (await v.startCall({ sdp: 'v=0\r\noffer' })).call;
  await assert.rejects(v.startCall({ sdp: 'v=0\r\noffer' }), /another window/);
  t = 60_000; v.alive(a); t = 120_000;
  await assert.rejects(v.startCall({ sdp: 'v=0\r\noffer' }), /another window/);
  t = 400_000; const b = (await v.startCall({ sdp: 'v=0\r\noffer' })).call;
  await assert.rejects(v.runTool(a, 'read_planner', {}), /ended/); assert.ok(b);
  v.endCall(b); assert.ok((await v.startCall({ sdp: 'v=0\r\noffer' })).call);
});
test('a 400 from OpenAI is not hidden by trying another model', async () => {
  let n = 0; const { v } = make(async () => { n++; return new Response('bad', { status: 400 }); });
  await assert.rejects(v.startCall({ sdp: 'v=0\r\noffer' }), /couldn't start/); assert.equal(n, 1);
});
test('get_started gives the voice its own saving rules, not the ones for text apps', async () => {
  const { v } = make(answer); const c = (await v.startCall({ sdp: 'v=0\r\noffer' })).call;
  const g = await v.runTool(c, 'get_started', {});
  assert.doesNotMatch(JSON.stringify(g), /open_planner|accept it there/); assert.match(g.script, /instructions/);
});
test('removing a task or an area, or clearing review text, needs a tap', async () => {
  const { v, store } = make(answer); const c = (await v.startCall({ sdp: 'v=0\r\noffer' })).call;
  const t = store.addTask({ title: 'Call Mum', date: '2026-12-21' });
  store.saveWeek('2026-12-21', { win: 'Ran twice' });
  const areas = store.settings().areas;
  store.saveWeek('2026-12-21', { didnt: 'Slept late', scores: { [areas[0]]: 7 } });
  for (const change of [{ type: 'remove_task', id: t.id }, { type: 'update_settings', areas: areas.slice(1) }, { type: 'update_week', monday: '2026-12-21', win: '' }, { type: 'update_week', monday: '2026-12-21', didnt: '   ' }, { type: 'update_week', monday: '2026-12-21', didnt: null }, { type: 'update_week', monday: '2026-12-21', scores: {} }]) {
    const s = await v.runTool(c, 'suggest_changes', { summary: 'x', changes: [change] });
    assert.ok(Number.isInteger(s.id), JSON.stringify(s));
    await assert.rejects(v.runTool(c, 'keep_change', { id: s.id }), /needs a tap/);
  }
});
