// Draws every screen with real data, without a browser, so a broken one can't slip through.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { openStore } from '../src/store.js';
import { calendarTools } from '../src/calendars.js';
import { fill } from '../src/sample.js';
import { suggest, accept, pending, recent } from '../src/suggestions.js';
import { addDays, monday } from '../shared/dates.js';

const root = new URL('../', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export const resolve = (s, c, next) => next(s.startsWith('/shared/') ? ${JSON.stringify(root)} + s.slice(1) : s, c);`));
const { S } = await import('../web/core.js');
const V = {}; for (const n of ['today', 'goals', 'sunday', 'suggestions', 'settings', 'welcome']) Object.assign(V, await import(`../web/views/${n}.js`));

const text = v => (Array.isArray(v) ? v.map(text).join(' ') : !v ? '' : v.text !== undefined ? v.text : text(v.kids));
const find = (v, f) => (Array.isArray(v) ? v.flatMap(x => find(x, f)) : !v || v.text !== undefined ? [] : [...(f(v) ? [v] : []), ...find(v.kids, f)]);
function setup(full = true) {
  const store = openStore(':memory:', { now: () => new Date('2027-01-06T09:00:00') }); if (full) fill(store);
  const cal = calendarTools(store), d = store.today();
  Object.assign(S, { today: d, date: d, settings: store.settings(), suggestions: [], ui: {}, dialog: null });
  return { store, cal, d };
}

test('Today at every level, full and brand new', () => {
  for (const full of [true, false]) {
    const { store, cal, d } = setup(full);
    for (const level of [null, 'full', 'steady', 'rough', 'empty']) {
      store.setDay(d, { level }); S.data = { day: { ...store.day(d), events: cal.dayEvents(d) }, week: store.week(monday(d)) };
      assert.match(text(V.today()), /6 January/);
    }
  }
});
test('Goals, with and without one', () => {
  const { store } = setup(); S.data = { goals: store.goals() };
  assert.match(text(V.goals()), /Run 10 km/); setup(false); S.data = { goals: [] }; assert.match(text(V.goals()), /What do you want/);
});
test('all five Sunday steps', () => {
  for (const full of [true, false]) {
    const { store, d } = setup(full); S.data = { week: store.week(addDays(monday(d), -7)) };
    for (let i = 0; i < 5; i++) { S.ui.step = i; assert.ok(text(V.sunday()).length > 50); }
  }
});
test('Suggestions show every kind of change, and only what differs', () => {
  const { store, d } = setup(); const day = store.day(d), g = store.activeGoal(), t = [...day.keep, ...day.aside][0];
  const changes = [{ type: 'add_task', title: 'New', date: d, start: 540 }, { type: 'update_task', id: t.id, title: t.title, minutes: t.minutes + 15 }, { type: 'remove_task', id: t.id }, { type: 'add_idea', title: 'Idea' }, { type: 'update_goal', id: g.id, floor: 'Walk' }, { type: 'add_step', goal_id: g.id, week: 6, title: 'Step' }, { type: 'update_week', monday: monday(d), worked: 'x' }, { type: 'add_habit', name: 'Floss', full: 'All' }];
  suggest(store, { source: 'AI', summary: 'Everything', changes });
  S.data = { pending: pending(store), recent: [] }; const out = V.suggestions();
  assert.equal(find(out, v => v.props.type === 'checkbox').length, 8);
  const second = text(find(out, v => v.props.class === 'change ')[1]); assert.match(second, /Length/); assert.doesNotMatch(second, /Name:/);
  accept(store, pending(store)[0].id); S.data = { pending: [], recent: recent(store) }; assert.match(text(V.suggestions()), /Earlier/);
});
test('Settings and first run', () => {
  const { store, cal } = setup(); S.data = { calendars: cal.list(), habits: store.habits(store.today()), connect: { command: '/usr/local/bin/node', script: '/a b/bin/daylevel.js' } };
  for (const ai of ['claude', 'codex', 'other', 'chat']) { S.ui.ai = ai; V.settings(); }
  S.ui.ai = 'claude'; assert.match(text(V.settings()), /"\/a b\/bin\/daylevel\.js" mcp/); assert.match(text(V.welcome()), /Open today/);
});
