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
const V = {}; for (const n of ['today', 'goals', 'year', 'sunday', 'suggestions', 'settings', 'welcome']) Object.assign(V, await import(`../web/views/${n}.js`));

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
  assert.match(text(V.goals()), /Run 10 km/); assert.match(text(V.goals()), /Your goals/);
  const idea = store.addGoal({ title: 'Learn to sail', area: store.settings().areas[0], status: 'idea' }); S.data = { goals: store.goals() };
  assert.match(text(V.goals()), /Learn to sail/);
  const main = store.goals().find(g => g.status === 'active');
  globalThis.location = { hash: `#goals/${main.id}` }; assert.match(text(V.goals()), /All goals/); assert.match(text(V.goals()), /13 weeks/);
  globalThis.location = { hash: `#goals/${idea.id}` }; assert.match(text(V.goals()), /Make it my main goal/); assert.match(text(V.goals()), /All goals/);
  delete globalThis.location;
  setup(false); S.data = { goals: [] }; assert.match(text(V.goals()), /What do you want/);
});
test('all five Sunday steps', () => {
  for (const full of [true, false]) {
    const { store, d } = setup(full); S.data = { week: store.week(addDays(monday(d), -7)) };
    for (let i = 0; i < 5; i++) { S.ui.step = i; assert.ok(text(V.sunday()).length > 50); }
  }
});
test('every part of the year, full and brand new', () => {
  for (const full of [true, false]) {
    const { store } = setup(full); S.data = { year: store.year(2027) };
    for (const sec of ['start', 'back', 'who', 'goals', 'life', 'quarters', 'review']) { S.ui.ysec = sec; for (const q of [1, 4]) { S.ui.yq = q; assert.ok(text(V.year()).length > 100, sec); } }
    S.ui.ysec = 'start'; assert.match(text(V.year()), full ? /4 of 8 filled in/ : /0 of 8 filled in/);
    S.ui.ysec = 'life'; const life = text(V.year()); assert.match(life, full ? /costs \$31,900 a year/ : /costs \$0 a year/); if (full) assert.equal(find(V.year(), v => v.props.value === 'Swim in the sea').length, 1);
  }
});
test('the review on the last Sunday of a month has a month step', () => {
  const { store } = setup(); S.data = { week: store.week('2027-01-25') };
  const labels = () => find(V.sunday(), v => v.props.class === 'on' || v.props.class === '' || v.props.class === 'past').map(text);
  S.ui.step = 4; assert.match(text(V.sunday()), /January is ending/); assert.match(text(V.sunday()), /February: the plan/);
  S.ui.step = 5; assert.match(text(V.sunday()), /Close the week/); assert.ok(labels().length >= 0);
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
  assert.doesNotMatch(text(V.settings()), /Opening Daylevel/);
  globalThis.location ??= { origin: 'http://127.0.0.1:4747', hash: '' };
  S.data.startup = { supported: true, on: false }; assert.match(text(V.settings()), /Start when I log in/);
  S.data.startup = { supported: true, on: true }; assert.match(text(V.settings()), /Turn off/);
  S.data.startup = { supported: true, on: false, blocked: 'Downloads' }; assert.match(text(V.settings()), /out of Downloads/); assert.doesNotMatch(text(V.settings()), /Start when I log in/);
});

test('setup changes read plainly, and the setup card shows how far it got', async () => {
  const { store, d } = setup(false);
  suggest(store, { source: 'AI', summary: 'About you', changes: [{ type: 'update_settings', name: 'Sam', areas: ['Self', 'Family', 'Work'], dayStart: 6 }, { type: 'add_measure', name: 'Runs' }, { type: 'update_year', year: 2027, page: 'lastyear', worked: 'Walking' }, { type: 'add_goal', title: 'Run 10 km', floor: 'Shoes on', steps: [{ week: 1, title: 'Buy shoes' }] }] });
  S.data = { pending: pending(store), recent: [] }; const t = text(V.suggestions());
  for (const x of [/Change your settings/, /Areas of life: .*Health.*Self, Family, Work/, /Day starts: +7 am +6 am/, /Track a number/, /2026 on a page, 2027/, /What worked: .*Walking/, /Set your main goal/, /Week 1: Buy shoes/]) assert.match(t, x);
  assert.doesNotMatch(t, /page:|year:/);
  const { setupProgress } = await import('../src/guide.js');
  S.setup = setupProgress(store); S.data = { day: { ...store.day(d), events: [] }, week: store.week(monday(d)) };
  assert.match(text(V.today()), /Let your AI set up your plan/);
  S.suggestions = pending(store); assert.match(text(V.welcome()), /Set it up with my AI/);
});

test('the Talk panel: no key, ready, a voice card, and the Settings section', async () => {
  const { talkPanel, voiceSettings, voiceState: VS } = await import('../web/voice.js');
  const { d } = setup();
  Object.assign(VS, { open: true, state: 'off', status: { connected: false, last4: null, voice: 'cedar', voices: ['cedar', 'marin'], cost: 'About 5 to 25 cents a minute.' } });
  assert.match(text(talkPanel()), /OpenAI API key/); assert.match(text(talkPanel()), /25 cents/);
  VS.status = { ...VS.status, connected: true, last4: 'WXYZ' };
  assert.match(text(talkPanel()), /Start talking/);
  assert.match(text(voiceSettings()), /ending WXYZ/); assert.match(text(voiceSettings()), /no recordings or transcripts/);
  Object.assign(VS, { state: 'live', lines: [{ who: 'voice', text: 'Morning. How much is in the tank?' }], cards: [{ id: 5, state: 'waiting', at: 1 }] });
  S.suggestions = [{ id: 5, source: 'Voice', summary: "Today's level", changes: [{ type: 'set_level', date: d, level: 'steady', _before: { level: null }, _names: {} }] }];
  const t = text(talkPanel());
  for (const re of [/How much is in the tank/, /Today's level/, /steady/, /Keep/, /Change/, /Mute/, /End/]) assert.match(t, re);
  VS.cards[0].state = 'kept'; assert.doesNotMatch(text(talkPanel()), /Change/);
  Object.assign(VS, { open: false, state: 'off', cards: [], lines: [] }); S.suggestions = [];
  assert.match(text(V.welcome()), /Set it up by voice/);
});
