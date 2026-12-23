import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { suggest, accept } from '../src/suggestions.js';

const MON = '2027-01-04', TUE = '2027-01-05', SUN = '2027-01-10';
const fresh = (at = MON) => openStore(':memory:', { now: () => new Date(`${at}T09:00:00`) });
const goal = (s, title, status, steps, start = MON) => { const g = s.addGoal({ title, status: 'idea', start }); steps.forEach(([week, t]) => s.addStep(g.id, { week, title: t })); return status === 'idea' ? g : s.updateGoal(g.id, { status }); };
const names = x => x.map(t => t.title);
const busyOne = s => s.addTask({ title: 'Mine', date: MON, kind: 'one' }); // so no step is held back for the one thing

test("this week's steps from every planned goal become to-dos, main goal first, three a day until they are done", () => {
  const s = fresh(); busyOne(s);
  goal(s, 'Side', 'idea', [[1, 's1'], [1, 's2'], [2, 's-later']]); goal(s, 'Main', 'active', [[1, 'm1'], [1, 'm2']]); goal(s, 'Paused', 'parked', [[1, 'p1']]); goal(s, 'Next month', 'idea', [[1, 'n1']], '2027-02-01');
  const days = [0, 1, 2, 3, 4].map(i => names(s.day(`2027-01-0${4 + i}`).steps.today));
  assert.deepEqual(days, [['m1', 's1', 'm2'], ['s2'], [], [], []]);
  assert.deepEqual(names(s.day(MON).steps.more), ['s2']);
  assert.equal(s.day(MON).steps.today[0].goal, 'Main'); assert.equal(s.day(MON).steps.today[0].main, true);
  assert.deepEqual(names(s.day('2027-01-11').steps.today), ['s-later']);
});
test('doing one does not pull another onto the same day, and what is missed comes back', () => {
  const s = fresh(); busyOne(s); s.addTask({ title: 'Mine', date: TUE, kind: 'one' }); goal(s, 'Main', 'active', [[1, 'a'], [1, 'b'], [1, 'c'], [1, 'd'], [1, 'e']]);
  const a = s.day(MON).steps.today[0], t = s.addTask({ title: a.title, date: MON, step_id: a.id, goal_id: a.goal_id, done: true });
  assert.equal(s.get('steps', a.id).done, 1); assert.deepEqual(names(s.day(MON).steps.today), ['b', 'c']); assert.deepEqual(names(s.day(TUE).steps.today), ['d', 'e']);
  s.updateTask(t.id, { done: false }); s.deleteTask(t.id); assert.deepEqual(names(s.day(MON).steps.today), ['a', 'b', 'c']);
  const late = fresh('2027-01-12'); busyOne(late); late.addTask({ title: 'x', date: '2027-01-12', kind: 'one' }); goal(late, 'Main', 'active', [[1, 'old'], [2, 'new']]);
  assert.deepEqual(late.day('2027-01-12').steps.today.map(t => [t.title, t.late]), [['old', true], ['new', false]]);
});
test('a step already on a day is not listed twice, and a busy week still fits', () => {
  const s = fresh(SUN); s.addTask({ title: 'x', date: SUN, kind: 'one' }); const g = goal(s, 'Main', 'active', [[1, 'a'], [1, 'b'], [1, 'c']]), st = s.goals().find(x => x.id === g.id).steps;
  s.addTask({ title: 'a', date: SUN, step_id: st[0].id });
  assert.deepEqual(names(s.day(SUN).steps.today), ['b', 'c'], 'last day of the week: everything left');
  assert.deepEqual(s.day('2027-01-09').steps, { today: [], more: [] }, 'nothing is planned into the past');
});
test('the day gets lighter with the level', () => {
  const s = fresh(SUN); s.addTask({ title: 'x', date: SUN, kind: 'one' }); goal(s, 'Main', 'active', [[1, 'a'], [1, 'b']]);
  s.setDay(SUN, { level: 'rough' }); assert.deepEqual([names(s.day(SUN).steps.today), names(s.day(SUN).steps.more)], [['a'], ['b']]);
  const a = s.day(SUN).steps.today[0]; const t = s.addTask({ title: 'a', date: SUN, step_id: a.id, done: true }); assert.deepEqual(names(s.day(SUN).steps.today), [], 'one on a rough day is enough');
  s.updateTask(t.id, { done: false }); s.deleteTask(t.id);
  s.setDay(SUN, { level: 'empty' }); assert.deepEqual([names(s.day(SUN).steps.today), names(s.day(SUN).steps.more)], [[], ['a', 'b']]);
});
test('the step offered as the one thing is not also a to-do, and taking it leaves the to-dos alone', () => {
  const s = fresh(); const m = goal(s, 'Main', 'active', [[1, 'a'], [1, 'b']]);
  assert.equal(s.day(MON).goal.nextStep.title, 'a'); assert.deepEqual(names([...s.day(MON).steps.today, ...s.day(MON).steps.more]), ['b']);
  s.addTask({ title: 'a', date: MON, kind: 'one', step_id: s.goals()[0].steps[0].id, goal_id: m.id }); assert.deepEqual(names(s.day(MON).steps.today), ['b']);
});
test('a new main goal leaves the planned one running alongside; one with no plan is parked', () => {
  const s = fresh(), a = goal(s, 'A', 'active', [[1, 'a1']]), b = goal(s, 'B', 'idea', [[1, 'b1']]), c = s.addGoal({ title: 'C' });
  s.chooseGoal(b.id, [a.id, b.id, c.id]);
  assert.deepEqual(s.goals().map(g => g.status), ['idea', 'active', 'parked']);
});
test('the Sunday review shows every goal and links the one thing to its step', () => {
  const s = fresh(SUN); goal(s, 'Main', 'active', [[1, 'm1'], [2, 'm2']]); goal(s, 'Side', 'idea', [[1, 's1'], [2, 's2']]);
  const w = s.week(MON); assert.deepEqual(w.others.map(o => [o.title, names(o.steps), names(o.nextSteps)]), [['Side', ['s1'], ['s1', 's2']]]);
  s.saveWeek(MON, { nextFocus: 'm2' }); s.finishReview(MON);
  const d = s.day('2027-01-11'); assert.ok(d.keep.find(t => t.kind === 'one').step_id); assert.ok(!names([...d.steps.today, ...d.steps.more]).includes('m2'));
});
test('an AI can plan a goal alongside the main one', () => {
  const s = fresh(); const m = goal(s, 'Main', 'active', [[1, 'm1']]);
  accept(s, suggest(s, { source: 'AI', summary: 'x', changes: [{ type: 'add_goal', main: false, title: 'Side', steps: [{ week: 1, title: 's1' }] }] }).id);
  const side = s.goals().find(g => g.title === 'Side'); assert.equal(side.status, 'idea'); assert.equal(side.start, MON); assert.equal(s.get('goals', m.id).status, 'active');
  const card = suggest(s, { source: 'AI', summary: 'y', changes: [{ type: 'update_goal', id: side.id, status: 'active' }] });
  assert.match(JSON.stringify(s.one('SELECT changes FROM suggestions WHERE id=?', card.id)), /Main.*carries on alongside/);
});
test('planning a goal starts it on a Monday, brings a paused one back, and says when its steps begin', () => {
  const s = fresh(TUE), g = s.addGoal({ title: 'G', status: 'parked' });
  s.addStep(g.id, { week: 1, title: 'x' });
  assert.deepEqual([s.get('goals', g.id).status, s.get('goals', g.id).start], ['idea', '2027-01-11']);
  assert.deepEqual(s.day(TUE).steps, { starts: '2027-01-11', today: [], more: [] });
  s.updateGoal(g.id, { status: 'parked' }); s.addStep(g.id, { week: 2, title: 'y' });
  assert.equal(s.get('goals', g.id).status, 'parked', 'pausing a planned goal holds');
});
test('one card can shape a goal and give it steps', () => {
  const s = fresh(), g = s.addGoal({ title: 'G' });
  accept(s, suggest(s, { source: 'AI', summary: 'x', changes: [{ type: 'add_step', goal_id: g.id, week: 1, title: 'a' }, { type: 'update_goal', id: g.id, finish: 'F', start: '2027-02-01' }, { type: 'add_step', goal_id: g.id, week: 2, title: 'b' }] }).id);
  const r = s.goals()[0]; assert.deepEqual([r.finish, r.start, r.steps.length], ['F', '2027-02-01', 2]);
});
test('a very full week shows more than three a day so it all fits', () => {
  const s = fresh(SUN); s.addTask({ title: 'x', date: SUN, kind: 'one' }); goal(s, 'Main', 'active', [1, 2, 3, 4, 5].map(i => [1, `t${i}`]));
  assert.equal(s.day(SUN).steps.today.length, 5);
});
