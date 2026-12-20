// Each of these once went wrong.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { openStore } from '../src/store.js';
import { suggest, accept, pending } from '../src/suggestions.js';
import { restore, listBackups } from '../src/restore.js';
import { readNumber } from '../shared/numbers.js';

const at = d => openStore(':memory:', { now: () => new Date(`${d}T09:00:00`) });
const MON = '2027-01-04', NEXT = '2027-01-11';
const day = (s, d) => s.all('SELECT title, kind FROM tasks WHERE date=? ORDER BY id', d);

test('an old unfinished task is still offered weeks later', () => {
  const s = at('2027-03-20'); s.addTask({ title: 'Old', date: '2027-01-05' });
  assert.equal(s.day('2027-03-20').leftover[0].title, 'Old');
});
test("the review's one thing wins over what was already on Monday", () => {
  const s = at('2027-01-10'); s.addTask({ title: 'Leftover', date: NEXT, kind: 'one' });
  s.saveWeek(MON, { nextFocus: 'Chosen' }); s.finishReview(MON);
  assert.deepEqual(day(s, NEXT), [{ title: 'Leftover', kind: 'todo' }, { title: 'Chosen', kind: 'one' }]);
});
test('updating next week leaves renamed and deleted tasks alone, and still follows a real change', () => {
  const s = at('2027-01-10'); s.saveWeek(MON, { nextFocus: 'Draft', health: 'Swim', person: 'Jo' }); s.finishReview(MON);
  const id = t => s.one('SELECT id FROM tasks WHERE title=?', t)?.id;
  s.updateTask(id('Draft'), { title: 'Draft at the library' }); s.deleteTask(id('Swim')); s.saveWeek(MON, { person: 'Sam' }); s.finishReview(MON); s.finishReview(MON);
  assert.deepEqual(s.all('SELECT title FROM tasks ORDER BY id').map(t => t.title), ['Draft at the library', 'Sam']);
  s.saveWeek(MON, { nextFocus: 'Something new' }); s.finishReview(MON); s.finishReview(MON);
  assert.ok(id('Draft at the library'));
});
test('renaming an area keeps its scores and goals; removing one does not mix them up', () => {
  const s = at('2027-01-10'), a = s.settings().areas; s.saveWeek(MON, { scores: { [a[0]]: 7 } }); const g = s.addGoal({ title: 'x', area: a[0] });
  s.saveSettings({ areas: ['Body', ...a.slice(1)] });
  assert.deepEqual(s.week(MON).scores, { Body: 7 }); assert.equal(s.get('goals', g.id).area, 'Body');
  s.saveSettings({ areas: a.slice(1) }); assert.deepEqual(s.week(MON).scores, { Body: 7 });
});
test('moving a one thing reports what it displaced', () => {
  const s = at(MON), a = s.addTask({ title: 'A', date: MON, kind: 'one' }), b = s.addTask({ title: 'B', date: NEXT, kind: 'one' });
  assert.deepEqual(s.updateTask(a.id, { date: NEXT }).demoted, [b.id]);
});
test('a suggestion says what else it touches', () => {
  const s = at(MON); s.addTask({ title: 'My pick', date: MON, kind: 'one' }); const g = s.addGoal({ title: 'Main' }); s.updateGoal(g.id, { status: 'active' });
  const other = s.addGoal({ title: 'Other' }), step = s.addStep(other.id, { week: 1, title: 'First' }), t = s.addTask({ title: 'T', date: MON });
  suggest(s, { source: 'AI', summary: 'x', changes: [{ type: 'add_task', title: 'AI pick', date: MON, kind: 'one' }, { type: 'update_goal', id: other.id, status: 'active' }, { type: 'update_task', id: t.id, step_id: step.id }, { type: 'add_step', goal_id: other.id, week: 2, title: 'Second' }] });
  const c = pending(s)[0].changes;
  assert.deepEqual(c[0]._also, ['"My pick" becomes an ordinary to-do']); assert.deepEqual(c[1]._also, ['Parks your goal "Main"']);
  assert.equal(c[2]._names.step, 'First'); assert.equal(c[3]._names.goal, 'Other');
  assert.throws(() => suggest(s, { source: 'AI', summary: 'x', changes: [{ type: 'update_task', id: t.id }] }), /wouldn't change anything/);
  assert.throws(() => suggest(s, { source: 'AI', summary: 'x', changes: [{ type: 'update_task', id: t.id, title: 'T' }] }), /wouldn't change anything/);
});
test('a suggestion that would now do more than it showed is held back', () => {
  const s = at(MON); const { id } = suggest(s, { source: 'AI', summary: 'x', changes: [{ type: 'add_task', title: 'AI pick', date: MON, kind: 'one' }] });
  s.addTask({ title: 'Mine, added later', date: MON, kind: 'one' }); const r = accept(s, id);
  assert.equal(r.done, 0); assert.match(r.skipped[0], /Mine, added later/);
  assert.deepEqual(day(s, MON), [{ title: 'Mine, added later', kind: 'one' }]);
});
test('numbers are read the way people write them', () => {
  for (const [t, n] of [['6.5', 6.5], ['6,5', 6.5], ['1,500', 1500], ['1,500.25', 1500.25], ['1 500', 1500], ['-3', -3], ['.5', 0.5], ['0', 0], ['abc', null], ['', null], ['1e5', null], ['1,2,3', null]]) assert.equal(readNumber(t), n, t);
});
test('going back to a backup works, keeps the current plan, and waits for anything using it', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-')), file = path.join(home, 'daylevel.db');
  let s = openStore(file, { now: () => new Date('2027-01-05T09:00:00') }); s.addTask({ title: 'Before' }); s.backup(path.join(home, 'backups')); s.addTask({ title: 'After' });
  assert.throws(() => restore(home, '2027-01-05'), /still has your plan open/); assert.equal(s.all('SELECT * FROM tasks').length, 2); s.close();
  assert.throws(() => restore(home, '2027-01-06'), /no backup/); assert.deepEqual(listBackups(home), ['2027-01-05']);
  const kept = restore(home, '2027-01-05'); s = openStore(file); assert.deepEqual(s.all('SELECT title FROM tasks'), [{ title: 'Before' }]); s.close();
  s = openStore(kept); assert.equal(s.all('SELECT * FROM tasks').length, 2); s.close(); fs.rmSync(home, { recursive: true });
});
test('restoring after a crash does not mix the old changes in', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-')), bin = path.join(import.meta.dirname, '..', 'bin', 'daylevel.js'), env = { ...process.env, DAYLEVEL_HOME: home, DAYLEVEL_PORT: '4821' };
  const run = async () => { const p = spawn(process.execPath, [bin, '--no-open'], { env }); await new Promise(r => p.stdout.on('data', d => String(d).includes('running at') && r())); return p; };
  const kill = async (p, how) => { const gone = new Promise(r => p.on('exit', r)); p.kill(how); await gone; };
  let p = await run(); const port = JSON.parse(fs.readFileSync(path.join(home, 'running.json'))).port;
  for (let i = 0; i < 30; i++) await fetch(`http://127.0.0.1:${port}/api/tasks`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: `T${i}` }) });
  await kill(p, 'SIGKILL');
  // A different plan on the same port must not be taken for this one.
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-')), q = spawn(process.execPath, [bin, '--no-open'], { env: { ...env, DAYLEVEL_HOME: other } });
  await new Promise(r => q.stdout.on('data', d => String(d).includes('running at') && r()));
  p = await run(); assert.notEqual(JSON.parse(fs.readFileSync(path.join(home, 'running.json'))).port, JSON.parse(fs.readFileSync(path.join(other, 'running.json'))).port);
  const stop = spawnSync(process.execPath, [bin, 'stop'], { env, encoding: 'utf8' }); assert.match(stop.stdout, /has stopped/);
  await kill(q, 'SIGKILL');
  const d = listBackups(home)[0], r = spawnSync(process.execPath, [bin, 'restore', d], { env, encoding: 'utf8' }); assert.match(r.stdout, /back to how it was/, r.stderr);
  const s = openStore(path.join(home, 'daylevel.db')); assert.equal(s.one('PRAGMA integrity_check').integrity_check, 'ok'); assert.equal(s.all('SELECT * FROM tasks').length, 0); s.close();
  fs.rmSync(home, { recursive: true }); fs.rmSync(other, { recursive: true });
});
