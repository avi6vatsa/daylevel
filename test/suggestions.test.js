import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { suggest, accept, reject, pending } from '../src/suggestions.js';

const D = '2027-01-05';
const fresh = () => openStore(':memory:', { now: () => new Date(`${D}T09:00:00`) });
const give = (s, changes) => suggest(s, { source: 'Test AI', summary: 'Plan', changes }).id;
const count = s => s.all('SELECT * FROM tasks').length;

test('nothing changes until it is accepted', () => {
  const s = fresh(), id = give(s, [{ type: 'add_task', title: 'A', date: D }, { type: 'add_task', title: 'B', date: D }]);
  assert.equal(count(s), 0);
  assert.equal(pending(s)[0].changes.length, 2);
  assert.deepEqual(accept(s, id), { status: 'accepted', done: 2, skipped: [] });
  assert.equal(count(s), 2); assert.equal(pending(s).length, 0);
});
test('a change that cannot work is refused straight away and saves nothing', () => {
  const s = fresh();
  assert.throws(() => give(s, [{ type: 'add_task', title: 'ok' }, { type: 'update_task', id: 9, title: 'x' }]), /Change 2: That task no longer exists/);
  assert.throws(() => give(s, [{ type: 'drop_everything' }]), /no change called/);
  assert.throws(() => give(s, [{ type: 'constructor' }]), /no change called/);
  assert.throws(() => give(s, []), /at least one/);
  assert.throws(() => give(s, [null]), /isn't a set of fields/);
  assert.equal(count(s), 0); assert.equal(pending(s).length, 0);
});
test('a task edited since is left alone, and the rest still goes in', () => {
  const s = fresh(), t = s.addTask({ title: 'Mine', date: D });
  const id = give(s, [{ type: 'update_task', id: t.id, title: 'Theirs' }, { type: 'add_task', title: 'New', date: D }]);
  s.updateTask(t.id, { title: 'Mine, edited' });
  const r = accept(s, id);
  assert.equal(r.status, 'partly accepted'); assert.match(r.skipped[0], /You changed this/);
  assert.equal(s.get('tasks', t.id).title, 'Mine, edited'); assert.equal(count(s), 2);
});
test('a task deleted since is skipped', () => {
  const s = fresh(), t = s.addTask({ title: 'Mine' }), id = give(s, [{ type: 'update_task', id: t.id, minutes: 60 }]);
  s.deleteTask(t.id);
  assert.equal(accept(s, id).status, 'could not be applied');
});
test('accepting some, and only once', () => {
  const s = fresh(), id = give(s, ['A', 'B', 'C'].map(title => ({ type: 'add_task', title })));
  assert.throws(() => accept(s, id, [7]), /don't match/);
  assert.equal(accept(s, id, [1]).status, 'partly accepted');
  assert.deepEqual(s.all('SELECT title FROM tasks'), [{ title: 'B' }]);
  assert.throws(() => accept(s, id), /already dealt with/); assert.throws(() => reject(s, id), /already dealt with/);
});
test('two changes to the same task both go in', () => {
  const s = fresh(), t = s.addTask({ title: 'A', date: D });
  const id = give(s, [{ type: 'update_task', id: t.id, start: 540 }, { type: 'update_task', id: t.id, minutes: 90 }]);
  assert.equal(accept(s, id).done, 2);
  assert.deepEqual([s.get('tasks', t.id).start, s.get('tasks', t.id).minutes], [540, 90]);
});
test('a review written by the person after the suggestion wins', () => {
  const s = fresh(), id = give(s, [{ type: 'update_week', monday: '2027-01-04', worked: 'AI text' }]);
  s.saveWeek('2027-01-04', { worked: 'My text' });
  assert.equal(accept(s, id).done, 0); assert.equal(s.week('2027-01-04').worked, 'My text');
});

test('a newer version replaces a waiting suggestion, so the person only sees one', () => {
  const s = fresh(), a = give(s, [{ type: 'add_task', title: 'Old', date: D }]);
  const r = suggest(s, { source: 'Test AI', summary: 'Plan, fixed', changes: [{ type: 'add_task', title: 'New', date: D }], replaces: [a] });
  assert.deepEqual(r.replaced, [a]);
  assert.deepEqual(pending(s).map(p => p.id), [r.id]);
  assert.equal(s.one('SELECT status FROM suggestions WHERE id=?', a).status, 'replaced');
  assert.throws(() => accept(s, a), /already dealt with/);
});
test('only a waiting suggestion can be replaced, and a failed suggestion replaces nothing', () => {
  const s = fresh(), a = give(s, [{ type: 'add_task', title: 'A', date: D }]);
  accept(s, a);
  assert.throws(() => suggest(s, { source: 'T', summary: 'x', changes: [{ type: 'add_task', title: 'B', date: D }], replaces: [a] }), /already accepted, so it can't be replaced/);
  assert.throws(() => suggest(s, { source: 'T', summary: 'x', changes: [{ type: 'add_task', title: 'B', date: D }], replaces: [99] }), /no suggestion 99/);
  const b = give(s, [{ type: 'add_task', title: 'B', date: D }]);
  assert.throws(() => suggest(s, { source: 'T', summary: 'x', changes: [{ type: 'update_task', id: 999, title: 'C' }], replaces: [b] }), /no longer exists/);
  assert.equal(s.one('SELECT status FROM suggestions WHERE id=?', b).status, 'pending');
});
test('two waiting suggestions that change the same thing are flagged', () => {
  const s = fresh(), t = s.addTask({ title: 'Mine', date: D });
  const a = give(s, [{ type: 'update_task', id: t.id, title: 'One' }]);
  const r = suggest(s, { source: 'T', summary: 'x', changes: [{ type: 'update_task', id: t.id, title: 'Two' }] });
  assert.deepEqual(r.overlaps, [a]); assert.match(r.note, /replaces: \[/);
  const other = suggest(s, { source: 'T', summary: 'y', changes: [{ type: 'add_task', title: 'Fresh', date: D }] });
  assert.equal(other.overlaps, undefined);
});
test('a time in another time zone is saved in the person\u2019s own time', () => {
  const s = fresh(), at = new Date(Date.UTC(2027, 0, 7, 16, 0)); // 11 am in New York, in winter
  const id = give(s, [{ type: 'add_task', title: 'Live session', date: '2027-01-07', start: 660, minutes: 60, tz: 'America/New_York' }]);
  accept(s, id);
  const t = s.all('SELECT * FROM tasks')[0];
  assert.equal(t.start, at.getHours() * 60 + at.getMinutes());
  assert.equal(t.date, `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`);
  assert.throws(() => give(s, [{ type: 'add_task', title: 'x', date: D, start: 600, tz: 'Mars/Base' }]), /isn't a time zone/);
  assert.throws(() => give(s, [{ type: 'add_task', title: 'x', date: D, tz: 'Asia/Kolkata' }]), /give a date and a start time/);
  assert.throws(() => give(s, [{ type: 'add_habit', name: 'x', tz: 'Asia/Kolkata' }]), /only works on add_task/);
});
