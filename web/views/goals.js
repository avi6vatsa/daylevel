import { h } from '../dom.js';
import { S, api, act, render, refresh, toast, dialog, closeDialog } from '../core.js';
import { icon, button, iconButton, field, input, select, sheet, area } from '../ui.js';
import { drag } from '../drag.js';
import { addDays, fmt, goalWeek, monday } from '/shared/dates.js';
import { askAi } from './suggestions.js';

export const loadGoals = async () => ({ goals: await api('GET', '/api/goals') });
const patch = (g, d) => act('PATCH', `/api/goals/${g.id}`, d);
const day = d => fmt(d, { day: 'numeric', month: 'short' });

// ---- collecting
function collect(ideas, hasMain) {
  return h('section', { class: 'collect' }, h('form', { class: 'add big', onsubmit: async e => { e.preventDefault(); const f = e.target.elements, title = f.title.value.trim(); if (!title) return; const a = f.area.value; f.title.value = ''; if (!(await act('POST', '/api/goals', { title, area: a }))) f.title.value = title; } },
    icon('plus'), input({ name: 'title', placeholder: hasMain ? 'Something you want, for later' : 'Something you want. Big is fine.', 'aria-label': 'Something you want', maxlength: 200 }), select(null, S.settings.areas.map(a => [a, a]), { name: 'area', init: S.ui.area || S.settings.areas[0], 'aria-label': 'Area of life', onchange: e => { S.ui.area = e.target.value; } }), h('button', { class: 'btn' }, 'Add')),
  ideas.length > 0 && h('ul', { class: 'ideas' }, ideas.map(g => h('li', { key: g.id }, h('span', { class: 'area-tag' }, g.area), h('strong', {}, g.title), g.look_again && h('small', {}, g.look_again <= S.today ? 'Time to look again' : `Look again ${day(g.look_again)}`),
    iconButton('x', `Remove ${g.title}`, async () => { if (await patch(g, { status: 'dropped' })) toast('Removed.', () => patch(g, { status: g.status })); })))));
}

// ---- head to head
function startMatch(ideas) {
  S.ui.match = { round: ideas.map(g => g.id), next: [], at: 0, all: ideas.map(g => g.id) }; render();
}
function match(goals) {
  const m = S.ui.match, by = id => goals.find(g => g.id === id);
  const quit = () => { S.ui.match = null; render(); };
  if (m.winner) {
    const g = by(m.winner), whose = async w => {
      if (w === 'mine') { S.ui.match = null; if (await act('POST', `/api/goals/${g.id}/choose`, { ids: m.all })) { toast('Chosen. The others are parked, not gone.'); editGoal(S.data.goals.find(x => x.id === g.id)); } } else { m.should = w; render(); }
    };
    return h('section', { class: 'match' }, h('p', { class: 'kicker' }, 'The last one standing'), h('h1', {}, g.title), h('p', { class: 'lead' }, 'Whose goal is this?'), h('div', { class: 'row center' }, button('Mine', () => whose('mine'), 'primary big'), button('It feels like a should', () => whose('should'), 'big'), button("Someone else's", () => whose('else'), 'big')),
      m.should && h('form', { class: 'rewrite', onsubmit: async e => { e.preventDefault(); const t = e.target.elements.t.value.trim(); if (t && await act('PATCH', `/api/goals/${g.id}`, { title: t })) whose('mine'); } }, h('p', {}, m.should === 'else' ? "Then it'll be hard to keep going with. Is there a part of it you want for yourself?" : 'Say it again as something you want. If you can\'t, pick a different one.'), input({ name: 't', init: g.title, 'aria-label': 'Goal in your own words', maxlength: 200 }), h('div', { class: 'row center' }, h('button', { class: 'btn primary' }, 'That\'s what I want'), button('Choose again', () => startMatch(m.all.map(by).filter(x => x && x.id !== g.id)), 'ghost', { disabled: m.all.length < 3 }))),
      button('Leave it for now', quit, 'ghost'));
  }
  const [a, b] = [by(m.round[m.at]), by(m.round[m.at + 1])];
  const win = g => {
    m.next.push(g.id); m.at += 2;
    if (m.at === m.round.length - 1) { m.next.push(m.round[m.at]); m.at++; } // odd one out goes through
    if (m.at >= m.round.length) { if (m.next.length === 1) m.winner = m.next[0]; else Object.assign(m, { round: m.next, next: [], at: 0 }); }
    render();
  };
  const left = m.round.length - m.at + m.next.length;
  return h('section', { class: 'match', key: 'match' }, h('p', { class: 'kicker' }, `${left} still in`), h('h1', {}, "Which would you be sorrier never to have done?"),
    h('div', { class: 'versus' }, [a, b].map((g, i) => [i === 1 && h('span', { class: 'or', key: 'or' }, 'or'), h('button', { type: 'button', key: `${g.id}`, class: 'contender', onclick: () => win(g) }, h('span', { class: 'area-tag' }, g.area), h('strong', {}, g.title))])), button('Stop, I\'ll come back to this', quit, 'ghost'));
}

// ---- the goal
const PARTS = [['finish', 'Finish line', 'What could you show someone as proof?'], ['routine', 'What you do, and when', 'Days, time, place, and what it comes right after'], ['floor', 'Floor', 'What you can do in your worst week'], ['target', 'Target', 'A normal week'], ['stretch', 'Stretch', 'A great week'], ['first_step', 'First two minutes', 'So small you could do it empty']];
function editGoal(g) {
  const save = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); if (!d.start) delete d.start; else d.start = monday(d.start); if (await patch(g, d)) { closeDialog(); if (!S.data.goals.find(x => x.id === g.id).steps.length) workBack(S.data.goals.find(x => x.id === g.id)); } };
  dialog(() => sheet('Make it clear', h('form', { onsubmit: save, key: 'goalform' }, field('Goal', input({ name: 'title', init: g.title, required: true, maxlength: 200 })),
    h('div', { class: 'cols' }, field('Area', select(null, [...new Set([...S.settings.areas, g.area].filter(Boolean))].map(a => [a, a]), { name: 'area', init: g.area || S.settings.areas[0] })), field('Week 1 starts', input({ type: 'date', name: 'start', init: g.start || '' }), 'Moves to the Monday of that week')),
    field('Why it matters to you', area({ name: 'why', init: g.why, maxlength: 600 })), h('div', { class: 'grid2' }, PARTS.map(([k, l, p]) => field(l, area({ name: k, init: g[k], placeholder: p, maxlength: 300, rows: 2, 'data-first': k === 'finish' })))),
    h('footer', {}, h('span', { class: 'gap' }), h('button', { class: 'btn primary' }, 'Save'))), { wide: true }));
}
function workBack(g) {
  const marks = [[13, "You're done. What did you just do?"], [10, 'Three weeks before that, what has to be finished?'], [7, 'Halfway. What already works?'], [4, 'After a month, what can you show?'], [2, 'What has to be sorted out early?'], [1, 'What could you do this week, even tired?']];
  const save = async e => { e.preventDefault(); const f = new FormData(e.target); let n = 0; for (const [w] of marks) { const title = String(f.get(`w${w}`)).trim(); if (title) { try { await api('POST', `/api/goals/${g.id}/steps`, { week: w, title }); n++; } catch (x) { toast(x.message); } } } closeDialog(); await refresh(); if (n) toast(`${n} ${n === 1 ? 'step' : 'steps'} on the map.`); };
  dialog(() => sheet('Work back from the finish', h('form', { onsubmit: save, key: 'wb', class: 'workback' }, h('p', { class: 'hint' }, 'Start at the end and walk back to today. Leave blank what you don\'t know yet.'), marks.map(([w, q]) => h('label', { class: 'field' }, h('span', { class: 'label' }, h('b', {}, `Week ${w}`), q), input({ name: `w${w}`, init: w === 13 && !g.steps.length ? g.finish.slice(0, 200) : '', maxlength: 200, 'data-first': w === 13 }))), h('footer', {}, button('Skip', closeDialog, 'ghost'), h('span', { class: 'gap' }), h('button', { class: 'btn primary' }, 'Put them on the map')))));
}
function editStep(s) {
  dialog(() => sheet('Change this step', h('form', { key: `s${s.id}`, onsubmit: async e => { e.preventDefault(); const f = new FormData(e.target); if (await act('PATCH', `/api/steps/${s.id}`, { title: f.get('title'), week: +f.get('week') })) closeDialog(); } }, field('Step', input({ name: 'title', init: s.title, required: true, maxlength: 200, 'data-first': true })), field('Week', select(null, Array.from({ length: 13 }, (_, i) => [i + 1, `Week ${i + 1}`]), { name: 'week', init: s.week })),
    h('footer', {}, button('Delete', async () => { closeDialog(); if (await act('DELETE', `/api/steps/${s.id}`)) toast('Deleted.', () => act('POST', `/api/goals/${s.goal_id}/steps`, { title: s.title, week: s.week, done: !!s.done })); }, 'danger'), h('span', { class: 'gap' }), h('button', { class: 'btn primary' }, 'Save')))));
}
const weekAt = (x, y) => +document.elementFromPoint(x, y)?.closest('[data-week]')?.dataset.week || null;
const markWeek = w => document.querySelectorAll('[data-week]').forEach(e => e.classList.toggle('target', +e.dataset.week === w));
function dragStep(e, s) { drag(e, { label: s.title, over: (x, y) => markWeek(weekAt(x, y)), end: () => markWeek(null), drop: (x, y) => { const w = weekAt(x, y); if (w && w !== s.week) act('PATCH', `/api/steps/${s.id}`, { week: w }); } }); }
const nextMonday = () => (monday(S.today) === S.today ? S.today : addDays(monday(S.today), 7));
function map(g) {
  const start = g.start || nextMonday(), now = goalWeek(start, S.today);
  return h('section', { class: 'map' }, h('header', {}, h('h2', {}, '13 weeks'), button('Work back from the finish', () => workBack(g), 'small'), button([icon('suggestions', 16), 'Ask your AI for steps'], () => askAi('goal', S.today, g.id), 'small')),
    h('ol', { class: 'weeks' }, Array.from({ length: 13 }, (_, i) => i + 1).map(w => {
      const st = g.steps.filter(s => s.week === w), from = addDays(start, (w - 1) * 7), all = st.length && st.every(s => s.done);
      return h('li', { key: w, 'data-week': w, class: `wk ${w === now ? 'now' : w < now ? 'past' : ''} ${all ? 'all' : ''}` }, h('header', {}, h('b', {}, w), h('span', {}, w === now ? 'This week' : day(from))),
        h('ul', {}, st.map(s => h('li', { key: s.id, class: `step ${s.done ? 'done' : ''}`, onpointerdown: e => e.pointerType !== 'touch' && dragStep(e, s) }, h('button', { type: 'button', role: 'checkbox', 'aria-checked': s.done ? 'true' : 'false', 'aria-label': `${s.title}: done`, class: 'tick', onclick: () => act('PATCH', `/api/steps/${s.id}`, { done: !s.done }) }, icon('check', 14)), h('button', { type: 'button', class: 'name', 'data-drag': true, onclick: () => editStep(s) }, s.title)))),
        h('form', { class: 'mini', onsubmit: async e => { e.preventDefault(); const i = e.target.elements.t, title = i.value.trim(); if (!title) return; i.value = ''; if (!(await act('POST', `/api/goals/${g.id}/steps`, { title, week: w }))) i.value = title; } }, input({ name: 't', placeholder: 'Add a step', 'aria-label': `Add a step to week ${w}`, maxlength: 200 })));
    })));
}
function main(g) {
  const w = goalWeek(g.start, S.today), done = g.steps.filter(s => s.done).length;
  const when = w === 0 ? `Starts Monday ${day(g.start)}` : w > 13 ? 'The 13 weeks are over' : `Week ${w} of 13`;
  return [h('section', { class: 'goal-hero' }, h('div', {}, h('p', { class: 'kicker' }, icon('goals', 18), [g.area, when].filter(Boolean).join(', ')), h('h1', {}, g.title), g.why && h('p', { class: 'why' }, g.why),
    h('div', { class: 'row' }, button('Change', () => editGoal(g), ''), button('I did it', async () => { if (await patch(g, { status: 'done' })) toast('You finished it. Take a minute with that.', () => patch(g, { status: 'active' })); }, ''), button('Park it', async () => { if (await patch(g, { status: 'parked', look_again: addDays(S.today, 91) })) toast('Parked.', () => patch(g, { status: 'active' })); }, 'ghost'))),
    h('div', { class: 'ring', role: 'img', 'aria-label': `${done} of ${g.steps.length} steps done` }, h('div', { class: 'tank' }, h('div', { class: 'liquid', style: { transform: `translateY(${100 - (g.steps.length ? (done / g.steps.length) * 92 : 0)}%)` } }, h('svg', { viewBox: '0 0 240 400', preserveAspectRatio: 'none' }, h('path', { d: 'M0 8 Q 15 0 30 8 T 60 8 T 90 8 T 120 8 T 150 8 T 180 8 T 210 8 T 240 8 V 400 H 0 Z', class: 'w1' })))), h('p', {}, h('b', {}, `${done} of ${g.steps.length}`), ' steps done'))),
  h('dl', { class: 'sizes' }, PARTS.map(([k, l, p]) => h('div', { key: k }, h('dt', {}, l), h('dd', { class: g[k] ? '' : 'empty-val' }, g[k] || h('button', { type: 'button', class: 'linkish', onclick: () => editGoal(g) }, p))))), map(g)];
}

// ---- moving between the list and one goal: #goals and #goals/<id>, so the browser's Back works too
const shownId = () => +((globalThis.location?.hash || '').split('/')[1] || 0) || null;
export const openGoal = id => { history.pushState(null, '', id ? `#goals/${id}` : '#goals'); window.scrollTo(0, 0); render(); };
const back = () => h('nav', { class: 'crumb' }, button([icon('left', 18), 'All goals'], () => openGoal(null), 'ghost small'));
const STATUS = { active: 'Main goal', idea: 'Not planned yet', parked: 'Paused', done: 'Finished', dropped: 'Removed' };

/** Planned goals run next to the main one: their steps reach the to-dos too. */
const planned = g => g.status === 'idea' && !!g.start && g.steps.length > 0;
const weekOf = g => { const w = goalWeek(g.start, S.today); return w === 0 ? `starts ${day(g.start)}` : w > 13 ? 'the 13 weeks are over' : `week ${w} of 13`; };
const stateOf = g => (planned(g) ? `Alongside, ${weekOf(g)}` : STATUS[g.status]);

/** A goal that isn't the main one: the same full plan, and a way to make it the main one. */
function other(g) {
  const makeMain = async () => { if (await act('POST', `/api/goals/${g.id}/choose`, { ids: [] })) { toast('This is your main goal now. The old one is still here.'); const n = S.data.goals.find(x => x.id === g.id); if (!n.finish) editGoal(n); } };
  return [h('section', { class: 'goal-hero quiet' }, h('div', {}, h('p', { class: 'kicker' }, icon('goals', 18), [g.area, stateOf(g)].filter(Boolean).join(', ')), h('h1', {}, g.title), g.why && h('p', { class: 'why' }, g.why),
    h('p', { class: 'hint' }, planned(g) ? "This week's steps from here show up in your to-dos." : g.status === 'parked' ? 'Paused: its steps stay off your to-dos until you bring it back.' : g.status === 'idea' ? 'Add steps to the 13 weeks and they start showing up in your to-dos.' : ''),
    h('div', { class: 'row' }, g.status === 'done' ? button('Bring back', () => patch(g, { status: 'idea' }), '') : [!planned(g) && g.status === 'idea' && button('Plan it', () => editGoal(g), 'primary'), g.status === 'parked' && button('Bring it back', () => patch(g, { status: 'idea', look_again: null }), 'primary'), (g.steps.length > 0 || g.status === 'parked') && button('Change', () => editGoal(g), ''), button('Make it my main goal', makeMain, '')],
      planned(g) && button('I did it', async () => { if (await patch(g, { status: 'done' })) toast('You finished it. Take a minute with that.', () => patch(g, { status: 'idea' })); }, ''),
      planned(g) && button('Pause it', async () => { if (await patch(g, { status: 'parked' })) toast('Paused. Its steps are off your to-dos.', () => patch(g, { status: 'idea' })); }, 'ghost'),
      g.status !== 'done' && button('Remove', async () => { if (await patch(g, { status: 'dropped' })) { openGoal(null); toast('Removed.', () => patch(g, { status: g.status })); } }, 'ghost')))),
  h('dl', { class: 'sizes' }, PARTS.map(([k, l, p]) => h('div', { key: k }, h('dt', {}, l), h('dd', { class: g[k] ? '' : 'empty-val' }, g[k] || h('button', { type: 'button', class: 'linkish', onclick: () => editGoal(g) }, p))))),
  g.status !== 'done' && map(g)];
}

function card(g) {
  const w = goalWeek(g.start, S.today), done = g.steps.filter(s => s.done).length;
  return h('button', { type: 'button', class: 'goal-card', onclick: () => openGoal(g.id) },
    h('span', { class: 'kicker' }, icon('goals', 16), ['Main goal', g.area, w >= 1 && w <= 13 && `week ${w} of 13`].filter(Boolean).join(', ')),
    h('strong', {}, g.title), g.finish && h('span', { class: 'finish' }, g.finish), h('span', { class: 'steps-done' }, `${done} of ${g.steps.length} steps done`, icon('right', 16)));
}
function alongside(list) {
  return h('ul', { class: 'side-goals' }, list.map(g => { const done = g.steps.filter(s => s.done).length; return h('li', { key: g.id }, h('button', { type: 'button', class: 'open', onclick: () => openGoal(g.id) },
    h('span', { class: 'kicker' }, [g.area, weekOf(g)].filter(Boolean).join(', ')), h('strong', {}, g.title), g.finish && h('span', { class: 'finish' }, g.finish), h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${(done / g.steps.length) * 100}%` } })), h('small', {}, `${done} of ${g.steps.length} steps done`))); }));
}
function byArea(list) {
  const areas = [...new Set([...S.settings.areas, ...list.map(x => x.area || 'Other')])];
  return areas.map(a => [a, list.filter(x => (x.area || 'Other') === a)]).filter(([, l]) => l.length).map(([a, l]) => h('div', { key: a, class: 'area-group' }, h('h3', {}, a),
    h('ul', { class: 'ideas' }, l.map(g => h('li', { key: g.id }, h('button', { type: 'button', class: 'open', onclick: () => openGoal(g.id) }, h('strong', {}, g.title), h('small', {}, g.look_again ? (g.look_again <= S.today ? 'Time to look again' : `Look again ${day(g.look_again)}`) : stateOf(g))),
      iconButton('x', `Remove ${g.title}`, async () => { if (await patch(g, { status: 'dropped' })) toast('Removed.', () => patch(g, { status: g.status })); }))))));
}

export function goals() {
  const all = S.data.goals; if (!all) return null;
  if (S.ui.match) return match(all);
  const id = shownId(), shown = id && all.find(x => x.id === id);
  if (id && shown) return [back(), shown.status === 'active' ? main(shown) : other(shown)];
  const g = all.find(x => x.status === 'active'), side = all.filter(planned), ideas = all.filter(x => ['idea', 'parked'].includes(x.status)), rest = ideas.filter(x => !planned(x)), done = all.filter(x => x.status === 'done');
  const choose = ideas.length > 1 && button(g ? 'Choose a new main goal' : `Choose one of ${ideas.length}`, () => startMatch([...ideas, ...(g ? [g] : [])]), g ? 'small' : 'primary big');
  return [h('header', { class: 'top' }, h('div', {}, h('h1', {}, g ? 'Your goals' : 'What do you want?'), h('p', { class: 'lead' }, g ? 'One main goal gets your best hours. Every goal you plan sends its steps to your to-dos.' : 'Get it all out first. Then pairs go head to head until one is left.'))),
    g && card(g),
    side.length > 0 && h('section', { class: 'park', key: 'side' }, h('header', {}, h('h2', {}, 'Running alongside'), h('p', {}, "Planned, and feeding your to-dos.")), alongside(side)),
    h('section', { class: 'park', key: 'rest' }, h('header', {}, h('h2', {}, g ? 'Still to plan' : 'Everything you want'), h('p', {}, g ? 'Open one, work back from the finish, and its steps join your to-dos.' : 'Off your mind, not off the list. Open one to shape it.'), g && rest.length > 0 && button([icon('suggestions', 16), 'Ask your AI to plan them'], () => askAi('goals', S.today), 'small'), g && choose), collect([], !!g), byArea(rest),
      !g && h('div', { class: 'row' }, choose, ideas.length === 1 && button('Make this my goal', async () => { if (await act('POST', `/api/goals/${ideas[0].id}/choose`, { ids: [] })) editGoal(S.data.goals.find(x => x.id === ideas[0].id)); }, 'primary big'))),
    done.length > 0 && h('section', { class: 'park' }, h('h2', {}, 'Finished'), h('ul', { class: 'ideas won' }, done.map(x => h('li', { key: x.id }, h('button', { type: 'button', class: 'open', onclick: () => openGoal(x.id) }, icon('check'), h('strong', {}, x.title))))))];
}
