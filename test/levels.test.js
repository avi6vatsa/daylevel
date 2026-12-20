import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeDay, habitText } from '../shared/levels.js';
import { monday, goalWeek, isDate, addDays, clock } from '../shared/dates.js';

const t = (id, kind, priority, x = {}) => ({ id, title: 'T' + id, small: '', tiny: '', minutes: 60, done: 0, forced: 0, kind, priority, ...x });
const day = [
  t(1, 'one', 'should', { small: 'one page', tiny: 'open the file' }),
  t(2, 'health', 'should', { small: 'short walk' }), t(3, 'person', 'could'),
  t(4, 'todo', 'must'), t(5, 'todo', 'should'), t(6, 'todo', 'could'),
];
const ids = l => l.map(x => x.id);

test('each level keeps the right tasks', () => {
  assert.deepEqual(ids(shapeDay(day, 'full').keep), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(ids(shapeDay(day, 'steady').keep), [1, 2, 4, 5]);
  assert.deepEqual(ids(shapeDay(day, 'rough').keep), [1, 2, 3, 4]);
  assert.deepEqual(ids(shapeDay(day, 'empty').keep), [1, 4]);
});
test('nothing is lost at any level, and Full brings it all back', () => {
  for (const l of ['full', 'steady', 'rough', 'empty']) {
    const s = shapeDay(day, l);
    assert.deepEqual([...ids(s.keep), ...ids(s.aside)].sort(), [1, 2, 3, 4, 5, 6]);
  }
  shapeDay(day, 'empty');
  assert.equal(shapeDay(day, 'full').keep[0].showTitle, 'T1');
});
test('sizes shrink, and a task without a small size stays whole', () => {
  const r = shapeDay(day, 'rough').keep, e = shapeDay(day, 'empty').keep;
  assert.deepEqual([r[0].showTitle, r[0].showMinutes], ['one page', 25]);
  assert.deepEqual([e[0].showTitle, e[0].showMinutes], ['open the file', 5]);
  assert.deepEqual([e[1].showTitle, e[1].showMinutes], ['T4', 60]);
});
test('done and brought-back tasks stay visible', () => {
  const s = shapeDay([t(1, 'todo', 'could', { done: 1 }), t(2, 'todo', 'could', { forced: 1 }), t(3, 'todo', 'could')], 'empty');
  assert.deepEqual(ids(s.keep), [1, 2]);
});
test('a level nobody chose yet shows everything', () => assert.equal(shapeDay(day, null).keep.length, 6));
test('habits fall back to the next bigger version', () => {
  assert.equal(habitText({ name: 'Run', full: '5 km', steady: '', rough: '', empty: 'Shoes on' }, 'rough'), '5 km');
  assert.equal(habitText({ name: 'Run', full: '', steady: '', rough: '', empty: '' }, 'empty'), 'Run');
});
test('dates', () => {
  assert.equal(monday('2026-12-20'), '2026-12-14');
  assert.equal(monday('2026-12-21'), '2026-12-21');
  assert.equal(goalWeek('2027-01-04', '2027-01-03'), 0);
  assert.equal(goalWeek('2027-01-04', '2027-01-10'), 1);
  assert.equal(goalWeek('2027-01-04', '2027-04-04'), 13);
  assert.equal(goalWeek('2027-01-04', '2027-04-05'), 14);
  assert.equal(isDate('2027-02-29'), false);
  assert.equal(addDays('2027-03-27', 2), '2027-03-29');
  assert.equal(clock(0), '12 am'); assert.equal(clock(810), '1:30 pm');
});
