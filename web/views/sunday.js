import { h } from '../dom.js';
import { S, api, act, go, refresh, render, toast, keep, typed } from '../core.js';
import { readNumber } from '/shared/numbers.js';
import { icon, button, iconButton, field, input, tiny, area, line } from '../ui.js';
import { LEVEL_INFO, LEVELS } from '/shared/levels.js';
import { addDays, monday, fmt, toDate } from '/shared/dates.js';
import { askAi } from './suggestions.js';
import { drawPage } from './year.js';
import { monthPlan, monthBack, MONTHS } from '/shared/year.js';

// Early in the week you're usually catching up on the one before.
const usual = t => { const m = monday(t), d = toDate(t).getDay(); return d >= 1 && d <= 3 ? addDays(m, -7) : m; };
export async function loadSunday() { S.ui.week ||= usual(S.today); return { week: await api('GET', `/api/week/${S.ui.week}`) }; }
const save = d => act('PATCH', `/api/week/${S.ui.week}`, d);
const url = w => `/api/week/${w.monday}`;
const saver = (w, k) => e => { if (e.target.value.trim() !== (w[k] || '')) keep(url(w), k, e.target.value); };
const val = (w, k) => typed(url(w), k, w[k] || '');
const d = x => fmt(x, { day: 'numeric', month: 'long' });

function happened(w) {
  const done = w.days.reduce((a, x) => a + x.done, 0), ones = w.days.filter(x => x.oneDone).length, hab = w.days.reduce((a, x) => a + x.habits, 0), seen = LEVELS.map(l => [l, w.days.filter(x => x.level === l).length]).filter(x => x[1]);
  return [h('h2', {}, 'The week as it happened'), h('ol', { class: 'seven' }, w.days.map(x => h('li', { key: x.date }, h('span', {}, fmt(x.date, { weekday: 'short' })), tiny(x.level, x.level ? LEVEL_INFO[x.level].name : 'Level not chosen'), h('b', {}, x.date > S.today ? '' : x.oneDone ? 'One thing done' : x.hasOne ? 'One thing missed' : 'No one thing'), h('small', {}, x.total ? `${x.done} of ${x.total} tasks` : 'No tasks')))),
    h('p', { class: 'sum' }, `You finished your one thing on ${ones} ${ones === 1 ? 'day' : 'days'}, ${done} ${done === 1 ? 'task' : 'tasks'} in all, and ${hab} habit${hab === 1 ? '' : 's'}.`, seen.length ? ` Your days: ${seen.map(([l, n]) => `${n} ${LEVEL_INFO[l].name.toLowerCase()}`).join(', ')}.` : ''),
    w.undone.length > 0 && h('div', { class: 'undone' }, h('h3', {}, `${w.undone.length} not done`), h('ul', {}, w.undone.map(t => h('li', { key: t.id }, h('span', {}, t.title), button('Next week', () => act('PATCH', `/api/tasks/${t.id}`, { date: addDays(w.monday, 7), ...(t.kind === 'one' ? { kind: 'todo' } : {}) }), 'small'), button('Someday', () => act('PATCH', `/api/tasks/${t.id}`, { date: null }), 'small'), button('Let go', async () => { if (await act('DELETE', `/api/tasks/${t.id}`)) toast('Let go.', () => act('POST', '/api/tasks', { title: t.title, date: t.date, kind: t.kind, priority: t.priority, minutes: t.minutes, small: t.small, tiny: t.tiny, goal_id: t.goal_id, step_id: t.step_id })); }, 'small ghost')))))];
}
function said(w) {
  const bests = w.days.filter(x => x.best);
  return [h('h2', {}, 'What does it tell you?'), bests.length > 0 && h('div', { class: 'bests' }, h('h3', {}, 'Your best parts'), h('ul', {}, bests.map(x => h('li', {}, h('span', {}, fmt(x.date, { weekday: 'short' })), x.best)))),
    w.goal && h('fieldset', { class: 'state' }, h('legend', {}, `"${w.goal.title}" this week`), [['done', 'Done'], ['moving', 'Moving'], ['stuck', 'Stuck']].map(([v, t]) => h('button', { type: 'button', class: `btn ${w.state === v ? 'primary' : ''}`, 'aria-pressed': w.state === v ? 'true' : 'false', onclick: () => save({ state: w.state === v ? null : v }) }, t)), w.state === 'stuck' && h('p', { class: 'hint' }, 'Stuck usually means the next step is too big or too vague. Make it something you could start in two minutes.')),
    w.others.some(o => o.steps.length) && h('div', { class: 'others' }, h('h3', {}, 'Your other goals'), h('ul', {}, w.others.filter(o => o.steps.length).map(o => h('li', { key: o.id }, h('span', {}, o.title), h('b', {}, `${o.steps.filter(s => s.done).length} of ${o.steps.length} done`))))),
    h('div', { class: 'cols' }, [['worked', 'What worked'], ['didnt', "What didn't"], ['win', 'One win, any size']].map(([k, l]) => field(l, area({ value: val(w, k), rows: 3, onchange: saver(w, k), maxlength: 2000 }))))];
}
function wheel(w) {
  const areas = S.settings.areas, n = areas.length, sc = w.scores || {}, last = w.scoreHistory.filter(x => x.monday < w.monday).at(-1)?.scores || {};
  const R = 150, C = 210, at = (r, a) => [C + r * Math.sin(a), C - r * Math.cos(a)].map(v => v.toFixed(1)), slice = (i, r) => { const a = (i * 2 * Math.PI) / n, b = ((i + 1) * 2 * Math.PI) / n; return `M${C} ${C}L${at(r, a)}A${r} ${r} 0 0 1 ${at(r, b)}Z`; };
  const set = (a, v) => save({ scores: { [a]: v } });
  const tap = e => { const b = e.currentTarget.getBoundingClientRect(), k = 420 / b.width, x = (e.clientX - b.left) * k - C, y = (e.clientY - b.top) * k - C, r = Math.hypot(x, y); if (r > R + 14) return; let a = Math.atan2(x, -y); if (a < 0) a += 2 * Math.PI; set(areas[Math.min(n - 1, Math.floor((a * n) / (2 * Math.PI)))], Math.max(1, Math.min(10, Math.ceil((r / R) * 10)))); };
  return [h('h2', {}, 'How full is each part of life?'), h('p', { class: 'hint' }, 'Tap the wheel or use the sliders. First number that comes to mind.'),
    h('div', { class: 'wheel-wrap' }, h('svg', { class: 'wheel', viewBox: '0 0 420 420', onclick: tap, 'aria-hidden': 'true' }, [2, 4, 6, 8, 10].map(k => h('circle', { cx: C, cy: C, r: (R * k) / 10, class: 'grid' })), areas.map((a, i) => h('path', { key: `s${a}`, d: slice(i, (R * (sc[a] || 0)) / 10), class: 'slice', style: { '--i': i } })), areas.map((a, i) => last[a] && h('path', { key: `l${a}`, d: (() => { const r = (R * last[a]) / 10; return `M${at(r, (i * 2 * Math.PI) / n)}A${r} ${r} 0 0 1 ${at(r, ((i + 1) * 2 * Math.PI) / n)}`; })(), class: 'last' })),
      areas.map((a, i) => { const m = ((i + 0.5) * 2 * Math.PI) / n, [x, y] = at(R + 16, m), s = Math.sin(m); return h('text', { key: `t${a}`, x, y, 'text-anchor': s > 0.2 ? 'start' : s < -0.2 ? 'end' : 'middle', 'dominant-baseline': 'middle' }, a.length > 12 ? `${a.slice(0, 11)}…` : a); })),
      h('div', { class: 'sliders' }, areas.map((a, i) => h('label', { key: a }, h('span', {}, a), h('input', { type: 'range', min: 0, max: 10, value: sc[a] ?? 0, style: { '--i': i, '--v': sc[a] ?? 0 }, oninput: e => e.target.style.setProperty('--v', e.target.value), onchange: e => set(a, +e.target.value) }), h('output', {}, sc[a] ?? '–'))), Object.keys(last).length > 0 && h('p', { class: 'hint' }, 'The dark line on the wheel is last time.')))];
}
function numbers(w) {
  const weeks = Array.from({ length: 13 }, (_, i) => addDays(w.monday, (i - 12) * 7));
  const set = (m, v) => act('PUT', `/api/measures/${m.id}/${w.monday}`, { value: v });
  return [h('h2', {}, 'Your numbers'), h('p', { class: 'hint' }, 'Up to four. An empty box means not logged, never zero.'),
    h('div', { class: 'measures' }, w.measures.map(m => { const v = m.readings.find(r => r.monday === w.monday)?.value; return h('div', { key: m.id, class: 'measure' }, h('header', {}, h('h3', {}, m.name), iconButton('x', `Stop tracking ${m.name}`, () => { if (confirm(`Stop tracking "${m.name}"? Its past numbers stay in your data.`)) act('DELETE', `/api/measures/${m.id}`); })), h('label', {}, input({ value: v ?? '', inputmode: 'decimal', placeholder: 'Not logged', 'aria-label': m.name, onchange: e => { const t = e.target.value.trim(), n = readNumber(t); if (t === '') set(m, null); else if (n !== null) set(m, n); else { toast('Type a number, or leave it empty.'); e.target.value = v ?? ''; } } }), m.unit), line(m.readings, weeks, m.unit, m.name)); }),
      w.measures.length < 4 && h('form', { class: 'measure new', key: 'new', onsubmit: async e => { e.preventDefault(); const f = e.target.elements; if (await act('POST', '/api/measures', { name: f.name.value, unit: f.unit.value })) e.target.reset(); } }, h('h3', {}, 'Track something'), input({ name: 'name', placeholder: 'Walks, pages, hours slept', 'aria-label': 'What to track', maxlength: 60 }), input({ name: 'unit', placeholder: 'Unit, if any', 'aria-label': 'Unit', maxlength: 12 }), h('button', { class: 'btn' }, 'Add')))];
}
const HOURS = [['hard', 'A hard hour', 'The thing you keep putting off', 'Tuesday 9 am'], ['recharge', 'A recharge hour', 'What fills you back up', 'Thursday 6 pm'], ['setup', 'A set-up hour', 'Make next week easier', 'Friday 4 pm'], ['owner', 'An owner hour', 'Step back and look at your life from above', 'Saturday 10 am']];
function next(w) {
  const st = w.goal?.nextSteps || [], plans = [w.goal && { id: w.goal.id, title: w.goal.title, nextSteps: st }, ...w.others].filter(o => o?.nextSteps.length), n = plans.reduce((a, o) => a + o.nextSteps.length, 0);
  return [h('h2', {}, `Next week, from ${d(addDays(w.monday, 7))}`), field('The one thing', input({ value: val(w, 'nextFocus'), maxlength: 200, placeholder: 'If only one thing moves, which one?', onchange: saver(w, 'nextFocus') })),
    st.length > 0 && h('div', { class: 'chips' }, h('span', {}, 'From your main goal:'), st.slice(0, 5).map(s => h('button', { key: s.id, type: 'button', class: `btn small ${w.nextFocus === s.title ? 'primary' : ''}`, onclick: () => save({ nextFocus: s.title }) }, s.title))),
    h('div', { class: 'cols' }, field('For your body', input({ value: val(w, 'health'), maxlength: 200, placeholder: 'A walk, a class, a proper dinner', onchange: saver(w, 'health') })), field('Someone to make time for', input({ value: val(w, 'person'), maxlength: 200, placeholder: 'Who, and doing what?', onchange: saver(w, 'person') }))),
    n > 0 && h('details', { class: 'others', key: 'goal-steps' }, h('summary', {}, `${n} goal ${n === 1 ? 'step' : 'steps'} will be in next week's to-dos`), h('p', { class: 'hint' }, "They come up a few a day, main goal first. Too many? Open Goals and drag some to a later week."), h('ul', {}, plans.map(o => o.nextSteps.map(s => h('li', { key: s.id }, h('span', {}, s.title), h('small', {}, o.title)))))),
    h('h3', {}, 'Four booked hours'), h('p', { class: 'hint' }, 'All optional. They go on the day, and you can drag them somewhere better.'), h('div', { class: 'grid2' }, HOURS.map(([k, l, p, t]) => field(`${l}, ${t}`, input({ value: val(w, k), maxlength: 200, placeholder: p, onchange: saver(w, k) }))))];
}

function month(w) {
  const { back, plan } = w.checkin, m = p => +p.page.slice(1);
  return [h('h2', {}, `${MONTHS[m(back) - 1]} is ending`), h('p', { class: 'hint' }, 'Look back at the month, then set up the next one. Both are kept in the Year tab too.'),
    h('div', { class: 'ymonth' }, drawPage(back.year, monthBack(m(back)), back.data), drawPage(plan.year, monthPlan(m(plan)), plan.data))];
}
const steps = w => [['Look', happened], ['Say', said], ['Score', wheel], ['Count', numbers], ...(w.checkin ? [['Month', month]] : []), ['Plan', next]];
export function sunday() {
  const w = S.data.week; if (!w) return null;
  const STEPS = steps(w), at = Math.min(S.ui.step ?? 0, STEPS.length - 1), to = n => { document.activeElement?.blur(); setTimeout(() => { S.ui.step = n; render(); window.scrollTo({ top: 0 }); document.querySelector('.review h2')?.focus(); }, 0); };
  const shift = n => { S.ui.week = addDays(S.ui.week, n * 7); S.ui.step = 0; refresh(); };
  const done = async () => { document.activeElement?.blur(); await new Promise(r => setTimeout(r, 60)); const r = await act('POST', `/api/week/${S.ui.week}/finish`, {}); if (r) { await go('today', r.next); toast("That's the week closed. Here's Monday."); } };
  return [h('header', { class: 'top' }, h('div', {}, h('p', { class: 'hi' }, w.finished ? 'Reviewed' : 'Sunday review'), h('h1', { class: 'range' }, iconButton('left', 'Week before', () => shift(-1)), `${d(w.monday)} to ${d(addDays(w.monday, 6))}`, iconButton('right', 'Week after', () => shift(1), { disabled: addDays(w.monday, 7) > S.today }))), button([icon('suggestions', 18), 'Ask your AI'], () => askAi('review', w.monday), 'ai')),
    h('ol', { class: 'stepper' }, STEPS.map(([t], i) => h('li', { key: t }, h('button', { type: 'button', class: i === at ? 'on' : i < at ? 'past' : '', 'aria-current': i === at ? 'step' : null, onclick: () => to(i) }, h('i', {}, i + 1), t)))),
    h('section', { class: `review s${at}`, key: `step${at}-${w.monday}` }, STEPS[at][1](w)),
    h('footer', { class: 'review-foot' }, at > 0 && button('Back', () => to(at - 1), 'ghost'), h('span', { class: 'gap' }), at < STEPS.length - 1 ? button('Next', () => to(at + 1), 'primary big') : button(w.finished ? 'Update next week' : 'Close the week', done, 'primary big'))];
}
