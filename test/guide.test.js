import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { suggest, accept, pending } from '../src/suggestions.js';

const fresh = () => openStore(':memory:', { now: () => new Date('2026-12-21T09:00:00') });
const one = (s, changes) => suggest(s, { source: 'AI', summary: 'Setup', changes });

test('settings: name and areas, with what they were before', () => {
  const s = fresh(), areas = ['Self', 'Family', 'Work'];
  const { id } = one(s, [{ type: 'update_settings', name: 'Sam', areas, dayStart: 6 }]);
  assert.deepEqual(pending(s)[0].changes[0]._before.areas, ['Health', 'Mind', 'Family', 'Friends', 'Work', 'Money', 'Home', 'Joy']);
  assert.equal(s.settings().name, '');
  accept(s, id); const st = s.settings();
  assert.deepEqual([st.name, st.areas, st.dayStart, st.setup], ['Sam', areas, 6, true]);
  assert.throws(() => one(s, [{ type: 'update_settings', name: 'Sam' }]), /wouldn't change anything/);
  assert.throws(() => one(s, [{ type: 'update_settings', setup: false }]), /not "setup"/);
});
test('settings changed by hand after the suggestion are not overwritten', () => {
  const s = fresh(), { id } = one(s, [{ type: 'update_settings', name: 'Sam' }]);
  s.saveSettings({ name: 'Alex' }); assert.equal(accept(s, id).done, 0); assert.equal(s.settings().name, 'Alex');
});
test('numbers: four at most, no repeats, refused before accepting', () => {
  const s = fresh();
  accept(s, one(s, ['Runs', 'Pages', 'Weight'].map(name => ({ type: 'add_measure', name }))).id);
  assert.throws(() => one(s, [{ type: 'add_measure', name: 'runs' }]), /already being tracked/);
  assert.throws(() => one(s, [{ type: 'add_measure', name: 'Sleep' }, { type: 'add_measure', name: 'Water' }]), /Change 2: Four numbers/);
});
test('a main goal arrives with its steps and parks the old one, saying so', () => {
  const s = fresh(), old = s.addGoal({ title: 'Old' }); s.updateGoal(old.id, { status: 'active' });
  const { id } = one(s, [{ type: 'add_goal', title: 'Run 10 km', area: 'Health', finish: '10 km, no walking', floor: 'Shoes on', first_step: 'Find the shoes', steps: [{ week: 1, title: 'Buy shoes' }, { week: 13, title: 'Run it' }] }]);
  assert.deepEqual(pending(s)[0].changes[0]._also, ['Parks your goal "Old"']);
  accept(s, id); const g = s.activeGoal();
  assert.equal(g.title, 'Run 10 km'); assert.deepEqual(s.goals().find(x => x.id === g.id).steps.map(x => x.week), [1, 13]);
  assert.equal(s.get('goals', old.id).status, 'parked');
  assert.throws(() => one(s, [{ type: 'add_goal', title: 'X', steps: [{ week: 20, title: 'Late' }] }]), /week/);
});
test('year pages: filled in, refused when wrong, skipped when edited meanwhile', () => {
  const s = fresh();
  const { id } = one(s, [{ type: 'update_year', year: 2027, page: 'lastyear', worked: 'Walking', didnt: 'Late nights' }]);
  accept(s, id); assert.deepEqual(s.yearPage(2027, 'lastyear'), { worked: 'Walking', didnt: 'Late nights' });
  assert.throws(() => one(s, [{ type: 'update_year', year: 2027, page: 'nope', a: 'b' }]), /no page/);
  assert.throws(() => one(s, [{ type: 'update_year', year: '2027', page: 'lastyear', worked: 'x' }]), /year like 2027/);
  assert.throws(() => one(s, [{ type: 'update_year', year: 2027, page: 'lastyear', worked: 'Walking' }]), /wouldn't change anything/);
  const later = one(s, [{ type: 'update_year', year: 2027, page: 'lastyear', worked: 'Walking more' }]);
  s.saveYearPage(2027, 'lastyear', { learned: 'Typed by hand' }); assert.equal(accept(s, later.id).done, 0);
});

import { setupProgress, gettingStarted } from '../src/guide.js';
import { chatPrompt } from '../src/prompts.js';

test('setup progress starts at the beginning and moves on as parts are accepted', () => {
  const s = fresh(); let p = setupProgress(s);
  assert.deepEqual([p.next, p.done, p.of, p.year], ['about', 0, 9, 2027]);
  accept(s, one(s, [{ type: 'update_settings', name: 'Sam' }, { type: 'add_measure', name: 'Runs' }]).id);
  assert.equal(setupProgress(s).next, 'lastyear');
  accept(s, one(s, [{ type: 'update_year', year: 2027, page: 'lastyear', worked: 'a', didnt: 'b', learned: 'c', proudest: 'd' }]).id);
  p = setupProgress(s); assert.equal(p.parts.find(x => x.id === 'lastyear').done, true, JSON.stringify(s.yearPage(2027, 'lastyear')));
  assert.equal(p.next, 'threeyears');
  accept(s, one(s, [{ type: 'add_goal', title: 'Run 10 km', steps: [1, 2, 3].map(week => ({ week, title: `Run week ${week}` })) }]).id);
  p = setupProgress(s); assert.deepEqual(['goal', 'weeks'].map(id => p.parts.find(x => x.id === id).done), [true, true]);
});
test('get_started hands over the script, where they are, and the real box names', () => {
  const s = fresh(), g = gettingStarted(s);
  assert.match(g.script, /One question at a time/);
  assert.equal(g.progress.next, 'about');
  const map = g.year_pages_to_fill.find(p => p.page === 'map');
  assert.ok(map.boxes.some(b => b.key === 'area:Health'));
  assert.ok(g.year_pages_to_fill.find(p => p.page === 'lastyear').boxes.length >= 4);
});
test('the copy-and-paste version carries the script and the setup changes', () => {
  const s = fresh(), t = chatPrompt(s, null, 'setup', '2026-12-21');
  assert.match(t, /planning mentor/); assert.match(t, /"type":"add_goal"/); assert.match(t, /"next": "about"/);
  assert.match(chatPrompt(s, null, 'connected-setup', '2026-12-21'), /get_started/);
});

test('the day level, a weekly number and closing the week arrive as changes too', () => {
  const s = fresh(), d = '2026-12-21';
  const lv = one(s, [{ type: 'set_level', date: d, level: 'rough' }]);
  assert.equal(pending(s)[0].changes[0]._before.level, null);
  accept(s, lv.id); assert.equal(s.day(d).level, 'rough');
  const again = one(s, [{ type: 'set_level', date: d, level: 'full' }]); s.setDay(d, { level: 'empty' });
  assert.equal(accept(s, again.id).done, 0); assert.equal(s.day(d).level, 'empty');
  assert.throws(() => one(s, [{ type: 'set_level', date: d, level: 'tired' }]), /level/);
  const m = s.addMeasure({ name: 'Runs' });
  accept(s, one(s, [{ type: 'log_number', measure_id: m.id, monday: d, value: 3 }]).id);
  assert.equal(s.measures()[0].readings[0].value, 3);
  assert.throws(() => one(s, [{ type: 'log_number', measure_id: 999, monday: d, value: 3 }]), /no longer exists/);
  assert.throws(() => one(s, [{ type: 'close_week', monday: d }]), /no review/);
  s.saveWeek(d, { nextFocus: 'Long run', health: 'Swim' });
  const close = one(s, [{ type: 'close_week', monday: d }]);
  assert.deepEqual(pending(s)[0].changes[0]._also, ['Adds the task "Long run"', 'Adds the task "Swim"']);
  assert.throws(() => one(s, [{ type: 'set_level', date: d, level: 'empty' }]), /wouldn't change anything/);
  accept(s, close.id);
  assert.deepEqual(s.all("SELECT title FROM tasks WHERE origin LIKE 'review:%' ORDER BY id").map(t => t.title), ['Long run', 'Swim']);
});

test('after the setup parts, the rest of the year planner is laid out page by page', async () => {
  const { gettingStarted } = await import('../src/guide.js');
  const s = fresh(), d = gettingStarted(s);
  assert.deepEqual(d.year_planner.pages.map(p => p.page), ['starting', 'befeel', 'oldnext', 'standards', 'oneline', 'q1', 'm01', 'cost', 'money', 'health', 'people', 'trips', 'play', 'bingo']);
  assert.equal(d.year_planner.next, 'starting');
  const money = d.year_pages_to_fill.find(p => p.page === 'money');
  assert.deepEqual(money.boxes.map(b => b.key), ['1_in', '1_spent', '1_saved', '1_assets', '1_debts', 'rules', 'cut']);
  assert.equal(d.year_pages_to_fill.find(p => p.page === 'cost').boxes[0].kind, 'number, US dollars');
  const id = one(s, [{ type: 'update_year', year: 2027, page: 'oneline', word: 'Speed', feel: 'Free', headline: 'He shipped it', matters: 'People', start: 'Posting', stop: 'Delaying', handover: 'Ops', teach: 'Mentors' }]).id;
  accept(s, id);
  assert.equal(gettingStarted(s).year_planner.pages.find(p => p.page === 'oneline').done, true);
});
