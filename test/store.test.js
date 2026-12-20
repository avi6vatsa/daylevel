import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../src/store.js';

const MON = '2027-01-04', TUE = '2027-01-05';
const fresh = (at = TUE) => openStore(':memory:', { now: () => new Date(`${at}T09:00:00`) });

test('bad input is refused in plain words', () => {
  const s = fresh();
  for (const [bad, re] of [[{ title: ' ' }, /empty/], [{ title: 'a', date: '2027-02-30' }, /real date/], [{ title: 'a', minutes: 2 }, /whole number/],
    [{ title: 'a', kind: 'x' }, /one of/], [{ title: 'a', hack: 1 }, /no "hack"/], [{ title: 'x'.repeat(201) }, /too long/], [{ title: 'a', goal_id: 99 }, /no longer exists/]])
    assert.throws(() => s.addTask(bad), re);
  assert.throws(() => s.updateTask(5, { title: 'a' }), /no longer exists/);
  assert.equal(s.day(TUE).inbox.length, 0);
});
test('one main thing a day: a new one replaces the old, which stays as a to-do', () => {
  const s = fresh();
  const a = s.addTask({ title: 'A', date: TUE, kind: 'one' }); s.addTask({ title: 'B', date: TUE, kind: 'one' });
  assert.equal(s.get('tasks', a.id).kind, 'todo');
  assert.equal(s.day(TUE).keep.length, 2);
});
test('changing level resets what was brought back; moving a task clears its time', () => {
  const s = fresh();
  const t = s.addTask({ title: 'A', date: TUE, priority: 'could', start: 600 });
  s.setDay(TUE, { level: 'rough' });
  assert.equal(s.day(TUE).aside.length, 1);
  s.updateTask(t.id, { forced: true });
  assert.equal(s.day(TUE).keep.length, 1);
  s.setDay(TUE, { level: 'empty' });
  assert.equal(s.day(TUE).aside.length, 1);
  assert.equal(s.updateTask(t.id, { date: '2027-01-06' }).start, null);
});
test('a block cannot run past midnight, and an undated task has no time', () => {
  const s = fresh();
  assert.equal(s.addTask({ title: 'Late', date: TUE, start: 1430, minutes: 60 }).start, 1380);
  assert.equal(s.addTask({ title: 'Loose', start: 600 }).start, null);
});
test('leftovers show on today only', () => {
  const s = fresh();
  s.addTask({ title: 'Old', date: MON }); s.addTask({ title: 'Old but done', date: MON, done: true });
  assert.deepEqual(s.day(TUE).leftover.map(t => t.title), ['Old']);
  assert.equal(s.day('2027-01-06').leftover.length, 0);
});
test('choosing a goal parks the rest and starts on a Monday', () => {
  const s = fresh();
  const [a, b, c] = ['a', 'b', 'c'].map(title => s.addGoal({ title }));
  const g = s.chooseGoal(b.id, [a.id, b.id, c.id]);
  assert.equal(g.start, '2027-01-11');
  assert.deepEqual(s.goals().map(x => x.status), ['parked', 'active', 'parked']);
  assert.equal(s.goals()[0].look_again, '2027-04-06');
  s.updateGoal(c.id, { status: 'active' });
  assert.equal(s.goals().filter(x => x.status === 'active').length, 1);
});
test('finishing a task finishes its step, and the next step is offered', () => {
  const s = fresh();
  const g = s.addGoal({ title: 'g' }); s.updateGoal(g.id, { status: 'active', start: MON });
  const a = s.addStep(g.id, { title: 'first', week: 1 }); s.addStep(g.id, { title: 'second', week: 1 }); s.addStep(g.id, { title: 'later', week: 2 });
  assert.equal(s.day(TUE).goal.nextStep.title, 'first');
  const t = s.addTask({ title: 'first', date: TUE, step_id: a.id });
  assert.equal(s.day(TUE).goal.nextStep.title, 'second');
  s.updateTask(t.id, { done: true });
  assert.equal(s.get('steps', a.id).done, 1);
  s.updateTask(t.id, { done: false });
  assert.equal(s.get('steps', a.id).done, 0);
});
test('habits remember the level they were done at', () => {
  const s = fresh(); const h = s.addHabit({ name: 'Run' });
  s.setDay(TUE, { level: 'rough' }); s.toggleHabit(h.id, TUE, true); s.toggleHabit(h.id, TUE, true);
  assert.deepEqual(s.habits(TUE)[0].last7, [null, null, null, null, null, null, 'rough']);
  s.toggleHabit(h.id, TUE, false);
  assert.equal(s.habits(TUE)[0].done, false);
});
test('finishing the review twice makes one set of tasks and keeps finished ones', () => {
  const s = fresh('2027-01-10');
  s.saveWeek(MON, { nextFocus: 'Draft', health: 'Swim', hard: 'Call' });
  s.finishReview(MON);
  const made = () => s.all('SELECT * FROM tasks');
  assert.equal(made().length, 3);
  s.updateTask(made().find(t => t.title === 'Swim').id, { done: true });
  s.saveWeek(MON, { nextFocus: 'Draft two', health: 'Bike', hard: '' });
  s.finishReview(MON);
  assert.deepEqual(made().map(t => t.title).sort(), ['Draft two', 'Swim']);
  assert.equal(s.week(MON).finished, true);
});
test('numbers: missing stays missing, zero is zero, four is the limit', () => {
  const s = fresh(); const { id } = s.addMeasure({ name: 'Walks' });
  assert.deepEqual(s.measures()[0].readings, []);
  s.setReading(id, MON, 0);
  assert.equal(s.measures()[0].readings[0].value, 0);
  s.setReading(id, MON, '');
  assert.deepEqual(s.measures()[0].readings, []);
  assert.throws(() => s.setReading(id, TUE, 1), /Monday/);
  for (const n of ['b', 'c', 'd']) s.addMeasure({ name: n });
  assert.throws(() => s.addMeasure({ name: 'e' }), /Four/);
});
test('a failed change leaves nothing half done', () => {
  const s = fresh();
  assert.throws(() => s.db.tx(() => { s.addTask({ title: 'ok' }); s.addTask({ title: '' }); }));
  assert.equal(s.all('SELECT * FROM tasks').length, 0);
});
test('backup is readable and limited to 14; export leaves out calendar links', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-'));
  const s = openStore(path.join(dir, 'a.db'), { now: () => new Date('2027-01-05T09:00:00') });
  s.addTask({ title: 'Keep me' });
  for (let i = 1; i < 20; i++) { fs.mkdirSync(path.join(dir, 'b'), { recursive: true }); fs.writeFileSync(path.join(dir, 'b', `daylevel-2026-11-${String(i).padStart(2, '0')}.db`), ''); }
  const f = s.backup(path.join(dir, 'b'));
  assert.equal(fs.readdirSync(path.join(dir, 'b')).length, 14);
  assert.equal(openStore(f).day(TUE).inbox[0].title, 'Keep me');
  s.run(`INSERT INTO calendars (name,url,color) VALUES ('x','https://secret.example/abc','#000')`);
  assert.ok(!JSON.stringify(s.exportAll()).includes('secret'));
  fs.rmSync(dir, { recursive: true });
});

test('closing a week does not add a focus that is already on that Monday', () => {
  const s = openStore(':memory:', { now: () => new Date('2027-01-10T18:00:00') });
  s.addTask({ title: 'Write chapter one', date: '2027-01-11', kind: 'one' });
  s.saveWeek('2027-01-04', { nextFocus: 'write chapter one' }); s.finishReview('2027-01-04');
  assert.equal(s.all("SELECT id FROM tasks WHERE date='2027-01-11'").length, 1);
});
