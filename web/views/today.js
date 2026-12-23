import { h } from '../dom.js';
import { S, api, act, go, refresh, render, toast, dialog, closeDialog, keep, typed } from '../core.js';
import { icon, button, iconButton, field, input, select, sheet, tiny, area, firstName, FILL } from '../ui.js';
import { drag, hold } from '../drag.js';
import { LEVELS, LEVEL_INFO, KIND_INFO, KINDS, PRIORITIES, PRIORITY_INFO, habitText } from '/shared/levels.js';
import { addDays, monday, weekDays, fmt, clock, length, nowMinutes } from '/shared/dates.js';
import { findGap, columns } from '/shared/gaps.js';
import { openGoal } from './goals.js';
import { suggestionStrip, setupCard, askAi } from './suggestions.js';

const PX = 1.05; // pixels per minute
export async function loadToday() {
  const [day, week] = await Promise.all([api('GET', `/api/day/${S.date}`), api('GET', `/api/week/${monday(S.date)}`)]);
  return { day, week };
}
const patchTask = (t, d) => act('PATCH', `/api/tasks/${t.id}`, d);
async function finish(t, done) {
  const r = await patchTask(t, { done });
  if (r && done) toast(t.kind === 'one' ? 'That was the one that mattered. Done.' : 'Done.', () => patchTask(t, { done: false }));
}
async function moveTo(t, d) {
  const r = await patchTask(t, { date: d }); if (!r) return;
  // Only one "one thing" a day: say so if this took another task's place, and put both back on undo.
  toast(`${d === addDays(S.today, 1) ? 'Moved to tomorrow.' : `Moved to ${fmt(d)}.`}${r.demoted?.length ? ' It is now the one thing there.' : ''}`, async () => {
    await patchTask(t, { date: t.date, start: t.start }); for (const id of r.demoted || []) await act('PATCH', `/api/tasks/${id}`, { kind: 'one' });
  });
}
const busy = (day, skip) => [...day.events.filter(e => !e.allDay), ...day.keep.filter(t => t.start != null && t.id !== skip).map(t => ({ start: t.start, end: t.start + t.showMinutes }))];
export function placeFor(t) {
  const { day } = S.data, { dayStart, dayEnd } = S.settings;
  const from = Math.max(dayStart * 60, S.date === S.today ? nowMinutes() : 0);
  return findGap(busy(day, t.id), t.showMinutes ?? t.minutes, from, dayEnd * 60);
}
async function findTime(t) {
  const at = placeFor(t);
  if (at === null) return toast(`No gap of ${length(t.showMinutes)} left ${S.date === S.today ? 'today' : 'that day'}. Make it shorter, or move it to another day.`);
  const was = t.start;
  if (await patchTask(t, { start: at })) toast(`${t.showTitle} is at ${clock(at)}.`, () => patchTask(t, { start: was }));
}

// ---- the tank
const WAVE = 'M0 8 Q 15 0 30 8 T 60 8 T 90 8 T 120 8 T 150 8 T 180 8 T 210 8 T 240 8 V 400 H 0 Z';
function tank(day) {
  const at = day.level, info = at && LEVEL_INFO[at];
  const pick = level => act('PATCH', `/api/day/${S.date}`, { level });
  return h('section', { class: 'tank-card', 'aria-label': 'How much you have today' },
    h('div', { class: 'tank', 'aria-hidden': 'true', onclick: e => { const b = e.currentTarget.getBoundingClientRect(); pick(LEVELS[Math.max(0, Math.min(3, Math.floor(((e.clientY - b.top) / b.height) * 4)))]); } },
      h('div', { class: 'liquid', style: { transform: `translateY(${at ? 100 - FILL[at] : 106}%)` } }, h('svg', { viewBox: '0 0 240 400', preserveAspectRatio: 'none' }, h('path', { d: WAVE, class: 'w2' }), h('path', { d: WAVE, class: 'w1' }))),
      h('span', { class: 'shine' })),
    h('fieldset', { class: 'levels' }, h('legend', {}, at ? info.name : 'How much is in the tank?'),
      h('p', { class: 'tank-line' }, at ? info.line : 'Choose what you really have. The day changes to fit.'),
      LEVELS.map(l => h('label', { key: l, class: `${l} ${at === l ? 'on' : ''}`, title: LEVEL_INFO[l].rule }, h('input', { type: 'radio', name: 'level', value: l, checked: at === l, onchange: () => pick(l) }), h('i'), LEVEL_INFO[l].name))));
}

// ---- steps from the goals: each becomes a real task when it's ticked, given a time or moved
const asTask = s => ({ step_id: s.id, goal_id: s.goal_id, title: s.title, showTitle: s.title, minutes: 30, showMinutes: 30, start: null, date: S.date, kind: 'todo', priority: 'should', small: '', tiny: '' });
const take = (t, d) => act('POST', '/api/tasks', { title: t.title, date: S.date, kind: 'todo', minutes: t.minutes, step_id: t.step_id, goal_id: t.goal_id, ...d });
async function tickStep(t) {
  const r = await take(t, { done: true });
  if (r) toast('Done. It is ticked on your goal too.', async () => { await act('PATCH', `/api/tasks/${r.id}`, { done: false }); await act('DELETE', `/api/tasks/${r.id}`); });
}
function timeStep(t) {
  const at = placeFor(t); if (at === null) return toast('No gap of 30 min left. Move it to another day.');
  return take(t, { start: at }).then(r => r && toast(`${t.title} is at ${clock(at)}.`, () => act('DELETE', `/api/tasks/${r.id}`)));
}
const goalLink = s => h('button', { type: 'button', class: 'linkish from-goal', title: s.goal, onclick: e => { e.stopPropagation(); go('goals'); openGoal(s.goal_id); } }, icon('goals', 13), s.goal);
function stepLine(s) {
  const t = asTask(s);
  return h('li', { key: `s${s.id}`, class: `task from ${s.main ? 'main' : ''}`, onpointerdown: e => e.pointerType !== 'touch' && dragTask(e, t) },
    h('button', { type: 'button', role: 'checkbox', 'aria-checked': 'false', 'aria-label': `${s.title}: done`, class: 'tick', onclick: () => tickStep(t) }, icon('check', 18)),
    h('div', { class: 'what' }, h('button', { type: 'button', class: 'name', 'data-drag': true, onclick: () => editTask(t) }, s.title), h('span', { class: 'meta' }, goalLink(s), s.late && h('em', {}, 'from an earlier week'))),
    iconButton('clock', `Find a time for ${s.title}`, () => timeStep(t)), iconButton('more', `Change ${s.title}`, () => editTask(t)),
    h('span', { class: 'grip', 'aria-hidden': 'true', onpointerdown: e => { if (e.pointerType === 'touch') dragTask(e, t); } }, icon('grip', 18)));
}
function later(day) {
  const { more, starts } = day.steps;
  if (starts) return h('p', { class: 'hint' }, `Steps from your goals start showing here on ${fmt(starts)}.`);
  return more.length > 0 && h('details', { class: 'more-steps', key: 'more-steps' }, h('summary', {}, `${more.length} more from your goals this week`), h('ul', {}, more.map(s => h('li', { key: s.id }, h('span', {}, s.title, h('small', {}, goalLink(s))), button(S.date === S.today ? 'Do it today' : 'Do it this day', () => take(asTask(s), {}), 'small')))));
}

// ---- tasks
function dragTask(e, t) {
  const put = d => (t.step_id && !t.id ? take(t, d) : patchTask(t, d));
  drag(e, {
    label: t.showTitle, over: (x, y) => { markDay(x, y); preview(x, y, t); },
    drop: async (x, y) => {
      const d = dayAt(x, y);
      if (d && d !== S.date) return t.id ? moveTo(t, d) : put({ date: d }).then(r => r && toast(`Moved to ${fmt(d)}.`, () => act('DELETE', `/api/tasks/${r.id}`)));
      const at = minuteAt(x, y, t); if (at !== null) put({ start: at, date: S.date });
    }, end: clearMarks,
  });
}
const dayAt = (x, y) => document.elementFromPoint(x, y)?.closest('[data-day]')?.dataset.day;
function minuteAt(x, y, t, grab = 0) {
  const g = document.querySelector('.hours'), box = document.querySelector('.timeline')?.getBoundingClientRect(); if (!g || x < box.left || x > box.right || y < box.top || y > box.bottom) return null;
  const { from, to } = span(S.data.day); const m = from + (y - g.getBoundingClientRect().top) / PX - grab;
  return Math.max(0, Math.min(Math.max(from, to - 15), Math.round(m / 15) * 15, 1440 - (t.showMinutes ?? t.minutes)));
}
function preview(x, y, t, grab) {
  const el = document.querySelector('.drop'), at = minuteAt(x, y, t, grab); if (!el) return;
  el.hidden = at === null; if (at === null) return;
  el.style.top = `${(at - span(S.data.day).from) * PX}px`; el.style.height = `${Math.max(22, (t.showMinutes ?? t.minutes) * PX)}px`; el.textContent = clock(at);
}
function markDay(x, y) { const d = dayAt(x, y); document.querySelectorAll('[data-day]').forEach(e => e.classList.toggle('target', e.dataset.day === d && d !== S.date)); }
function clearMarks() { document.querySelectorAll('.target').forEach(e => e.classList.remove('target')); const d = document.querySelector('.drop'); if (d) d.hidden = true; }

const tick = t => h('button', { type: 'button', role: 'checkbox', 'aria-checked': t.done ? 'true' : 'false', 'aria-label': `${t.showTitle || t.title}: done`, class: 'tick', onclick: () => finish(t, !t.done) }, icon('check', 18));
function row(t) {
  return h('li', { key: t.id, class: `task ${t.done ? 'done' : ''}`, onpointerdown: e => e.pointerType !== 'touch' && dragTask(e, t) },
    tick(t), h('div', { class: 'what', onclick: () => editTask(t) }, h('button', { type: 'button', class: 'name', 'data-drag': true }, t.showTitle),
      h('span', { class: 'meta' }, t.showTitle !== t.title && h('em', {}, 'smaller size'), t.priority === 'must' && h('em', { class: 'must' }, 'has to happen'), t.start != null ? clock(t.start) : length(t.showMinutes), t.step_id && t.goal && goalLink(t))),
    !t.done && t.start == null && iconButton('clock', `Find a time for ${t.showTitle}`, () => findTime(t)), iconButton('more', `Change ${t.showTitle}`, () => editTask(t)),
    h('span', { class: 'grip', 'aria-hidden': 'true', onpointerdown: e => { if (e.pointerType === 'touch') dragTask(e, t); } }, icon('grip', 18)));
}
function quickAdd(kind, place) {
  return h('form', { class: 'add', key: `add-${kind}`, onsubmit: async e => { e.preventDefault(); const i = e.target.elements.title, title = i.value.trim(); if (!title) return; i.value = ''; if (!(await act('POST', '/api/tasks', { title, date: S.date, kind, minutes: kind === 'one' ? 60 : 30 }))) i.value = title; } },
    icon('plus', 18), input({ name: 'title', placeholder: place, 'aria-label': place, maxlength: 200 }), h('button', { class: 'btn small' }, 'Add'));
}
function oneThing(day) {
  const t = day.keep.find(x => x.kind === 'one'), next = day.goal?.nextStep;
  if (!t) return h('section', { class: 'one blank' }, h('p', { class: 'kicker' }, icon('one', 18), 'Your one thing'),
    h('h2', {}, 'If only one thing gets done, which one?'),
    next && h('button', { type: 'button', class: 'next-step', onclick: () => act('POST', '/api/tasks', { title: next.title, date: S.date, kind: 'one', minutes: 60, step_id: next.id, goal_id: day.goal.id, small: day.goal.floor.slice(0, 200), tiny: day.goal.first_step.slice(0, 200) }) }, h('span', {}, `Next step for "${day.goal.title}"`), h('strong', {}, next.title), icon('plus')),
    quickAdd('one', next ? 'Or type something else' : 'Type it here'));
  return h('section', { class: `one ${t.done ? 'done' : ''}`, onpointerdown: e => dragTask(e, t) }, h('p', { class: 'kicker' }, icon('one', 18), t.done ? 'Your one thing is done' : 'Your one thing'),
    h('h2', {}, t.showTitle),
    h('p', { class: 'one-meta' }, [t.start != null && clock(t.start), length(t.showMinutes), t.showTitle !== t.title && `small size of "${t.title}"`].filter(Boolean).join(', ')),
    !t.done && t.tiny && t.showTitle !== t.tiny && h('p', { class: 'start-with' }, 'Start with: ', h('strong', {}, t.tiny)),
    h('div', { class: 'row' }, t.done ? button('Not done after all', () => finish(t, false), 'ghost') : [button([icon('play', 18), 'Start'], () => focusOn(t), 'solid'), button([icon('check', 18), 'Done'], () => finish(t, true), 'ghost'), t.start == null && button('Find a time', () => findTime(t), 'ghost')],
      iconButton('more', 'Change your one thing', () => editTask(t))));
}
function lists(day) {
  const of = k => day.keep.filter(t => t.kind === k);
  const group = (k, name, place) => h('section', { class: `group ${k}` }, h('h3', {}, icon(k, 19), name), h('ul', {}, of(k).map(row)), quickAdd(k, place));
  return h('div', { class: 'lists', key: 'lists' }, h('div', { class: 'pair' }, group('health', 'Your health', 'Something good for your body'), group('person', 'Someone', 'A person to give time to')), h('section', { class: 'group todo' }, h('h3', {}, icon('todo', 19), 'To-dos'), h('ul', {}, of('todo').map(row), day.steps.today.map(stepLine)), later(day), quickAdd('todo', 'Anything else')));
}
function tray(day) {
  if (!day.aside.length) return null;
  const open = S.ui.tray ?? true;
  return h('section', { class: 'tray', key: 'tray' }, h('header', {}, h('h3', {}, `Set aside for a ${LEVEL_INFO[day.level].name.toLowerCase()} day`), h('p', {}, 'Nothing is lost. These come back if your level goes up.')),
    open && h('ul', {}, day.aside.map(t => h('li', { key: t.id }, h('span', {}, t.title), button('Keep today', () => patchTask(t, { forced: true }), 'small'), button('Tomorrow', async () => { const d = addDays(S.date, 1); moveTo(t, d); }, 'small')))),
    day.aside.length > 1 && button('Move them all to tomorrow', async () => { for (const t of day.aside) await api('PATCH', `/api/tasks/${t.id}`, { date: addDays(S.date, 1) }).catch(e => toast(e.message)); refresh(); }, 'small ghost'));
}
function loose(day) {
  const recent = addDays(S.today, -14), old = day.leftover.filter(t => t.date < recent).length, left = S.ui.older ? day.leftover : day.leftover.filter(t => t.date >= recent);
  const items = [...left.map(t => ({ ...t, from: fmt(t.date, { weekday: 'short', day: 'numeric', month: 'short' }) })), ...day.inbox];
  if (!items.length && !old) return null;
  return h('details', { class: 'loose', key: 'loose' }, h('summary', {}, `${day.leftover.length + day.inbox.length} waiting for a day`), h('ul', {}, items.map(t => h('li', { key: t.id },
    h('span', {}, t.title, t.from && h('small', {}, `from ${t.from}`)), button('Do it today', () => patchTask(t, { date: S.date }), 'small'),
    iconButton('x', `Let go of ${t.title}`, async () => { if (await act('DELETE', `/api/tasks/${t.id}`)) toast('Let go.', () => act('POST', '/api/tasks', restore(t))); })))),
    old > 0 && !S.ui.older && button(`Show ${old} from more than two weeks ago`, () => { S.ui.older = true; render(); }, 'small ghost'));
}
const restore = t => ({ title: t.title, small: t.small, tiny: t.tiny, date: t.date, start: t.start, minutes: t.minutes, kind: t.kind, priority: t.priority, goal_id: t.goal_id, step_id: t.step_id, done: !!t.done });

export function editTask(t) {
  const isNew = !t.id;
  const times = [['', 'No time yet'], ...Array.from({ length: 96 }, (_, i) => [i * 15, clock(i * 15)])];
  if (t.start != null && t.start % 15) times.push([t.start, clock(t.start)]);
  const save = async e => {
    e.preventDefault(); const f = new FormData(e.target), v = k => String(f.get(k) ?? '');
    const d = { title: v('title'), date: v('date') || null, start: v('start') === '' ? null : +v('start'), minutes: +v('minutes'), kind: v('kind'), priority: v('priority'), small: v('small'), tiny: v('tiny'), ...(isNew && t.step_id ? { step_id: t.step_id, goal_id: t.goal_id } : {}) };
    if (await act(isNew ? 'POST' : 'PATCH', isNew ? '/api/tasks' : `/api/tasks/${t.id}`, d)) closeDialog();
  };
  const mins = [5, 10, 15, 20, 25, 30, 45, 60, 75, 90, 120, 150, 180, 240]; if (!mins.includes(t.minutes)) mins.push(t.minutes);
  dialog(() => sheet(isNew && !t.step_id ? 'New task' : 'Change this', h('form', { onsubmit: save },
    field('What', input({ name: 'title', init: t.title, required: true, maxlength: 200, 'data-first': true })),
    h('div', { class: 'cols' }, field('Day', input({ type: 'date', name: 'date', init: t.date || '' })), field('Time', select(null, times, { name: 'start', init: t.start ?? '' })), field('Length', select(null, mins.sort((a, b) => a - b).map(m => [m, length(m)]), { name: 'minutes', init: t.minutes }))),
    h('div', { class: 'cols' }, field('Kind', select(null, KINDS.map(k => [k, KIND_INFO[k].name]), { name: 'kind', init: t.kind })), field('How firm', select(null, PRIORITIES.map(p => [p, PRIORITY_INFO[p]]), { name: 'priority', init: t.priority }))),
    field('Smaller size', input({ name: 'small', init: t.small, maxlength: 200, placeholder: 'What still counts on a rough day?' })),
    field('First two minutes', input({ name: 'tiny', init: t.tiny, maxlength: 200, placeholder: 'What could you do even when empty?' })),
    h('footer', {}, !isNew && button('Delete', async () => { closeDialog(); if (await act('DELETE', `/api/tasks/${t.id}`)) toast('Deleted.', () => act('POST', '/api/tasks', restore(t))); }, 'danger'), h('span', { class: 'gap' }), h('button', { class: 'btn primary' }, 'Save')))));
}

// ---- timeline
function span(day) {
  const items = busy(day), { dayStart, dayEnd } = S.settings;
  return { from: Math.floor(Math.min(dayStart * 60, ...items.map(i => i.start)) / 60) * 60, to: Math.ceil(Math.max(dayEnd * 60, ...items.map(i => i.end)) / 60) * 60 };
}
function blockDrag(e, t) {
  const grab = (e.clientY - e.currentTarget.getBoundingClientRect().top) / PX;
  drag(e, { label: t.showTitle, over: (x, y) => { markDay(x, y); preview(x, y, t, grab); }, end: clearMarks, drop: (x, y) => {
    const d = dayAt(x, y); if (d && d !== S.date) return moveTo(t, d);
    const at = minuteAt(x, y, t, grab);
    if (at === null) { patchTask(t, { start: null }).then(r => r && toast('Taken off the day\'s times.', () => patchTask(t, { start: t.start }))); } else if (at !== t.start) patchTask(t, { start: at });
  } });
}
function stretch(e, t) {
  e.stopPropagation(); e.preventDefault();
  const grip = e.currentTarget, el = grip.parentNode, y0 = e.clientY; let m = t.showMinutes; grip.setPointerCapture?.(e.pointerId);
  const move = v => { m = Math.max(15, Math.min(1440 - t.start, Math.round((t.showMinutes + (v.clientY - y0) / PX) / 15) * 15)); el.style.height = `${m * PX - 3}px`; };
  const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up); if (m !== t.showMinutes) patchTask(t, { minutes: m }); };
  grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
}
function nudge(e, t) {
  const step = { ArrowUp: -15, ArrowDown: 15 }[e.key]; if (!step) return; e.preventDefault();
  if (e.shiftKey) { if (t.showTitle === t.title) patchTask(t, { minutes: Math.max(15, t.minutes + step) }); } else patchTask(t, { start: Math.max(0, Math.min(1440 - t.showMinutes, t.start + step)) });
}
function timeline(day) {
  const { from, to } = span(day), now = nowMinutes(), isToday = S.date === S.today;
  const items = columns([...day.events.filter(e => !e.allDay).map((e, i) => ({ ...e, key: `e${i}${e.start}` })), ...day.keep.filter(t => t.start != null).map(t => ({ task: t, key: `t${t.id}`, start: t.start, end: t.start + t.showMinutes }))]);
  const pos = i => ({ top: `${(i.start - from) * PX}px`, height: `${Math.max(22, (i.end - i.start) * PX - 3)}px`, left: `calc(52px + (100% - 60px) * ${i.col / i.cols})`, width: `calc((100% - 60px) / ${i.cols} - 4px)` });
  const free = findGap(busy(day), 60, Math.max(from, isToday ? now : 0), S.settings.dayEnd * 60);
  return h('aside', { class: 'timeline', 'aria-label': 'The day by the hour' },
    h('header', {}, h('h3', {}, 'The day'), h('p', {}, free === null ? 'No free hour left' : `Next free hour: ${clock(free)}`)),
    day.events.some(e => e.allDay) && h('ul', { class: 'allday' }, day.events.filter(e => e.allDay).map(e => h('li', { style: { '--c': e.color } }, e.title))),
    h('div', { class: 'scroll', key: `scroll-${S.date}`, ref: el => { el.scrollTop = Math.max(0, ((isToday ? now - 90 : Math.min(...items.map(i => i.start), S.settings.dayStart * 60 + 60) - 45) - from) * PX); } },
      h('div', { class: 'hours', style: { height: `${(to - from) * PX + 12}px` }, ondblclick: e => { if (!e.target.closest('.block,.event')) editTask({ title: '', date: S.date, start: minuteAt(e.clientX, e.clientY, { minutes: 30 }), minutes: 30, kind: 'todo', priority: 'should', small: '', tiny: '' }); } },
        Array.from({ length: (to - from) / 60 + 1 }, (_, i) => h('div', { key: `h${from + i * 60}`, class: 'hour', style: { top: `${i * 60 * PX}px` } }, h('span', {}, clock(from + i * 60)))),
        items.map(i => i.task
          ? h('div', { key: i.key, class: `block ${i.task.kind} ${i.task.done ? 'done' : ''} ${i.end - i.start < 40 ? 'short' : ''}`, style: pos(i), tabindex: 0, role: 'button', 'aria-label': `${i.task.showTitle}, ${clock(i.start)} to ${clock(i.end)}. Enter to change, arrow keys to move.`, onclick: () => editTask(i.task), onkeydown: e => (e.key === 'Enter' ? editTask(i.task) : nudge(e, i.task)), onpointerdown: e => e.pointerType !== 'touch' && blockDrag(e, i.task) },
              h('strong', {}, i.task.showTitle), h('span', {}, `${clock(i.start)} to ${clock(i.end)}`), i.task.showTitle === i.task.title && h('i', { class: 'resizer', onpointerdown: e => stretch(e, i.task), onclick: e => e.stopPropagation() }))
          : h('div', { key: i.key, class: `event ${i.end - i.start < 40 ? 'short' : ''}`, style: { ...pos(i), '--c': i.color }, title: [i.title, i.location, i.calendar].filter(Boolean).join('\n') }, h('strong', {}, i.title), h('span', {}, `${clock(i.start)} to ${clock(i.end)}`))),
        isToday && now >= from && now <= to && h('div', { class: 'nowline', key: 'now', style: { top: `${(now - from) * PX}px` } }, h('span', {}, clock(now))),
        h('div', { class: 'drop', key: 'drop', hidden: true, ref: el => { el.hidden = true; } }))),
    h('p', { class: 'hint pad' }, 'Drag anything onto the day. Double-click an empty spot to add.'));
}

// ---- habits
const PART = { morning: 'Morning', day: 'Any time', evening: 'Evening' };
function habits(day) {
  const set = (x, done) => act('PUT', `/api/habits/${x.id}/${S.date}`, { done });
  return h('section', { class: 'habits', key: 'habits' }, h('header', {}, h('h3', {}, 'Habits'), h('p', {}, 'Press and hold to finish one.'), button('Edit habits', () => editHabits(), 'small ghost')),
    !day.habits.length ? h('p', { class: 'quiet' }, 'No habits yet. Start with one that you could do on your worst day.')
      : h('div', { class: 'pebbles' }, day.habits.map(x => h('button', {
        key: x.id, type: 'button', class: `pebble ${x.done ? 'done' : ''}`, 'aria-pressed': x.done ? 'true' : 'false', 'aria-label': `${x.name}: ${habitText(x, day.level)}. ${x.done ? 'Done. Press to undo.' : 'Press and hold, or press Enter, to finish.'}`,
        onpointerdown: e => { if (!x.done) { e.currentTarget._held = false; const el = e.currentTarget; hold(e, { done: () => { el._held = true; set(x, true); } }); } },
        onclick: e => { if (x.done && !e.currentTarget._held) set(x, false); else if (!x.done && e.detail === 0) set(x, true); e.currentTarget._held = false; }, oncontextmenu: e => e.preventDefault(),
      }, h('span', { class: 'part' }, PART[x.part]), h('strong', {}, x.name), h('span', { class: 'ver' }, habitText(x, day.level)), h('span', { class: 'last7', 'aria-hidden': 'true' }, x.last7.map(l => h('i', { class: l || '' }))), h('span', { class: 'ok', 'aria-hidden': 'true' }, icon('check', 22))))));
}
export function editHabits(which = null) {
  const list = S.data.day?.habits || S.data.habits || [];
  const cur = which === 'new' ? { name: '', part: 'morning', full: '', steady: '', rough: '', empty: '' } : list.find(x => x.id === which);
  if (!cur) return dialog(() => sheet('Your habits', h('div', {}, h('ul', { class: 'plain' }, (S.data.day?.habits || S.data.habits || []).map(x => h('li', { key: x.id }, h('button', { type: 'button', class: 'pick', onclick: () => editHabits(x.id) }, h('strong', {}, x.name), h('span', {}, x.full || 'No versions yet'))))), button([icon('plus', 18), 'Add a habit'], () => editHabits('new'), 'primary'))));
  const save = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); if (await act(which === 'new' ? 'POST' : 'PATCH', which === 'new' ? '/api/habits' : `/api/habits/${which}`, d)) editHabits(); };
  const ph = { full: 'Everything, when you have it', steady: 'The normal version', rough: 'Short, but it counts', empty: 'Almost nothing' };
  dialog(() => sheet(which === 'new' ? 'New habit' : cur.name, h('form', { onsubmit: save, key: `h${which}` },
    h('div', { class: 'cols' }, field('Habit', input({ name: 'name', init: cur.name, required: true, maxlength: 80, 'data-first': true })), field('When', select(null, Object.entries(PART), { name: 'part', init: cur.part }))),
    h('p', { class: 'hint' }, 'Give it a version for each kind of day. Any version counts. Leave one empty to use the bigger one.'),
    LEVELS.map(l => h('label', { class: `field lv ${l}` }, h('span', { class: 'label' }, tiny(l), LEVEL_INFO[l].name), input({ name: l, init: cur[l], maxlength: 160, placeholder: ph[l] }))),
    h('footer', {}, which !== 'new' && button('Stop this habit', async () => { if (await act('PATCH', `/api/habits/${which}`, { archived: true })) { editHabits(); toast('Stopped. Its history is kept.', () => act('PATCH', `/api/habits/${which}`, { archived: false })); } }, 'danger'), h('span', { class: 'gap' }), button('Back', () => editHabits(), 'ghost'), h('button', { class: 'btn primary' }, 'Save')))));
}

// ---- evening
function evening(day) {
  const url = `/api/day/${day.date}`, save = k => e => { if (e.target.value.trim() !== day[k]) keep(url, k, e.target.value); };
  return h('section', { class: 'evening', key: `evening-${day.date}` }, h('header', {}, h('h3', {}, 'Close the day'), h('p', {}, 'A few words each. It feeds your Sunday review.')),
    h('div', { class: 'cols' }, [['hardest', 'Hardest part'], ['best', 'Best part'], ['forward', 'Looking forward to']].map(([k, l]) => field(l, area({ value: typed(url, k, day[k]), onchange: save(k), maxlength: 1000 })))));
}

// ---- focus
function focusOn(t) {
  let left = t.showMinutes * 60, last = Date.now(), on = true, timer;
  const total = left, stop = () => { clearInterval(timer); S.ui.focus = null; render(); };
  const beat = () => { const n = Date.now(); if (on) left = Math.max(0, left - (n - last) / 1000); last = n; if (left === 0 && on) { on = false; } render(); };
  S.ui.focus = () => {
    const s = Math.ceil(left), time = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    return h('dialog', { class: 'focus', key: 'focus', 'aria-label': 'Working on one thing', ref: el => { if (!el.open) el.showModal(); }, oncancel: e => { e.preventDefault(); stop(); } },
      h('div', { class: 'focus-fill', style: { transform: `translateY(${(left / total) * 100}%)` } }), h('div', { class: 'focus-in' }, h('p', {}, left ? (on ? 'Just this' : 'Paused') : 'Time\'s up'), h('h2', {}, t.showTitle), h('div', { class: 'time', role: 'timer' }, time),
        h('div', { class: 'row' }, button([icon('check', 18), 'Done'], () => { stop(); finish(t, true); }, 'solid'), left ? button(on ? 'Pause' : 'Carry on', () => { on = !on; last = Date.now(); render(); }, 'ghost') : button('10 more minutes', () => { left = 600; on = true; last = Date.now(); render(); }, 'ghost'), button('Stop', stop, 'ghost')),
        t.tiny && left > total * 0.9 && h('p', { class: 'start-with' }, 'Start with: ', h('strong', {}, t.tiny))));
  };
  timer = setInterval(beat, 1000); render();
}

export function today() {
  const { day, week } = S.data; if (!day) return null;
  const hour = new Date().getHours(), isToday = S.date === S.today, hi = `${hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening'}${firstName() ? `, ${firstName()}` : ''}`;
  return [
    h('header', { class: 'top' }, h('div', {}, h('p', { class: 'hi' }, isToday ? hi : h('button', { type: 'button', class: 'linkish', onclick: () => go('today', S.today) }, 'Back to today')), h('h1', {}, fmt(S.date))),
      h('div', { class: 'top-right' }, h('div', { class: 'strip', role: 'group', 'aria-label': 'This week' }, iconButton('left', 'Week before', () => go('today', addDays(S.date, -7))),
        weekDays(monday(S.date)).map(d => { const w = week.days.find(x => x.date === d); return h('button', { key: d, type: 'button', 'data-day': d, class: `${d === S.date ? 'on' : ''} ${d === S.today ? 'is-today' : ''}`, 'aria-current': d === S.date ? 'date' : null, 'aria-label': `${fmt(d)}${w.level ? `, ${LEVEL_INFO[w.level].name}` : ''}`, onclick: () => go('today', d) }, h('span', {}, fmt(d, { weekday: 'short' })), h('b', {}, +d.slice(8)), tiny(w.level)); }), iconButton('right', 'Week after', () => go('today', addDays(S.date, 7)))),
        button([icon('suggestions', 18), 'Ask your AI'], () => askAi('day', S.date), 'ai'))),
    suggestionStrip(), setupCard(),
    h('div', { class: 'board' }, h('div', { class: 'left' }, h('div', { class: 'hero', key: 'hero' }, tank(day), oneThing(day)), lists(day), tray(day), loose(day), habits(day), evening(day)), timeline(day)),
  ];
}
