import { h } from '../dom.js';
import { S, api, act, go, toast, copy, dialog, closeDialog, render } from '../core.js';
import { icon, button, sheet, area } from '../ui.js';
import { KIND_INFO, PRIORITY_INFO, LEVEL_INFO } from '/shared/levels.js';
import { fmt, clock, length } from '/shared/dates.js';

export const loadSuggestions = () => api('GET', '/api/suggestions');
const VERB = { add_task: 'Add a task', update_task: 'Change a task', remove_task: 'Remove a task', add_idea: 'Add a goal idea', update_goal: 'Change a goal', add_step: 'Add a step', update_step: 'Change a step', remove_step: 'Remove a step', add_habit: 'Add a habit', update_week: 'Fill in your review', add_goal: 'Set your main goal', add_measure: 'Track a number', update_settings: 'Change your settings', update_year: 'Fill in your year planner', set_level: "Set the day's level", log_number: 'Log a number', close_week: 'Close the week' };
const NAME = { title: 'Name', small: 'Smaller size', tiny: 'First two minutes', date: 'Day', start: 'Time', minutes: 'Length', kind: 'Kind', priority: 'How firm', done: 'Done', week: 'Week', main: null, finish: 'Finish line', why: 'Why', routine: 'What and when', floor: 'Floor', target: 'Target', stretch: 'Stretch', first_step: 'First two minutes', area: 'Area', status: 'Status', name: 'Name', part: 'When', full: 'Full', steady: 'Steady', rough: 'Rough', empty: 'Empty', monday: 'Week of', worked: 'What worked', didnt: "What didn't", win: 'Win', nextFocus: 'Focus', health: 'Health', person: 'Someone', hard: 'Hard hour', recharge: 'Recharge hour', setup: 'Set-up hour', owner: 'Owner hour', state: 'How it went', scores: 'Scores', goal_id: 'Goal', step_id: 'Goal step', id: null, type: null, result: null, note: null, forced: 'Keep today', archived: 'Stopped', look_again: 'Look again', areas: 'Areas of life', dayStart: 'Day starts', dayEnd: 'Day ends', unit: 'Unit', steps: 'Steps', year: null, page: null, main: null, measure_id: null, value: 'This week', level: 'Level' };
function say(k, v, names) {
  if (k === 'goal_id' || k === 'step_id') return names?.[k === 'goal_id' ? 'goal' : 'step'] || 'none';
  if (v === null || v === '') return 'nothing';
  if (k === 'start' && Number.isInteger(v) && v < 1440) return clock(v); if (k === 'minutes') return length(v); if (k === 'kind') return KIND_INFO[v]?.name || String(v); if (k === 'priority') return PRIORITY_INFO[v] || String(v);
  if (['date', 'monday', 'look_again', 'start'].includes(k) && /^\d{4}-\d\d-\d\d$/.test(v)) return fmt(v, { weekday: 'short', day: 'numeric', month: 'short' });
  if (k === 'areas' && Array.isArray(v)) return v.join(', '); if ((k === 'dayStart' || k === 'dayEnd') && Number.isInteger(v)) return clock(v * 60);
  if (k === 'steps' && Array.isArray(v)) return v.map(s => `Week ${s.week}: ${s.title}`).join('; ');
  if (k === 'scores') return Object.entries(v).map(([a, n]) => `${a} ${n}`).join(', '); if (['done', 'forced', 'archived'].includes(k)) return v ? 'yes' : 'no'; return String(v);
}
export function change(c, i, s, live) {
  const picks = (S.ui.picks ||= {}), key = `${s.id}:${i}`, on = picks[key] ?? true, b = c._before, week = c.type === 'update_week';
  const old = k => (b ? (week ? JSON.parse(b.data || '{}')[k] : b[k]) : undefined);
  const rows = Object.entries(c).filter(([k, v]) => !k.startsWith('_') && NAME[k] !== null && !(k === 'title' && !b) && k !== 'monday' && !(c.type === 'set_level' && k === 'date') && !(b && JSON.stringify(old(k)) === JSON.stringify(v)));
  const body = [h('span', { class: 'verb' }, c.type === 'add_goal' && c.main === false ? 'Plan a goal alongside your main one' : VERB[c.type] || c.type, (week || c.type === 'log_number') && `, week of ${say('monday', c.monday)}`), h('strong', {}, c.type === 'update_year' ? `${c._names?.page || c.page}, ${c.year}` : c.type === 'update_settings' ? '' : c.type === 'log_number' ? c._names?.measure || '' : c.type === 'close_week' ? `Week of ${say('monday', c.monday)}` : c.type === 'set_level' ? say('date', c.date) : b?.title || c.title || c.name || ''),
    h('ul', {}, rows.map(([k, v]) => h('li', {}, `${c._names?.labels?.[k] || NAME[k] || k}: `, b && old(k) !== undefined && old(k) !== null && old(k) !== '' && [!k.endsWith('_id') && h('s', {}, say(k, old(k))), ' '], h('b', {}, say(k, v, c._names)))), c._names?.goal && !('goal_id' in c) && h('li', {}, 'Goal: ', h('b', {}, c._names.goal))),
    c._also?.length > 0 && h('p', { class: 'also' }, h('b', {}, 'Also: '), c._also.join('. '), '.')];
  if (!live) return h('li', { class: `change ${c.result || ''}` }, body, c.note && h('p', { class: 'hint' }, c.note), c.result && c.result !== 'done' && !c.note && h('p', { class: 'hint' }, 'Left out'));
  return h('li', { key }, h('label', { class: `change ${on ? '' : 'off'}` }, h('input', { type: 'checkbox', checked: on, onchange: e => { picks[key] = e.target.checked; render(); } }), h('span', { class: 'change-in' }, body)));
}
async function take(s) {
  const picks = S.ui.picks || {}, pick = s.changes.map((_, i) => i).filter(i => picks[`${s.id}:${i}`] ?? true);
  const r = await act('POST', `/api/suggestions/${s.id}/accept`, pick.length === s.changes.length ? {} : { pick });
  if (r) toast(r.skipped.length ? `${r.done} ${r.done === 1 ? 'change' : 'changes'} made. ${r.skipped.length} skipped: ${r.skipped[0]}` : `${r.done} ${r.done === 1 ? 'change' : 'changes'} made.`);
}
function card(s) {
  const n = s.changes.filter((_, i) => S.ui.picks?.[`${s.id}:${i}`] ?? true).length;
  return h('article', { class: 'suggestion', key: s.id }, h('header', {}, h('p', { class: 'kicker' }, icon('suggestions', 18), `${s.source} suggests`), h('h2', {}, s.summary), s.reason && h('p', {}, s.reason)),
    h('ul', { class: 'changes' }, s.changes.map((c, i) => change(c, i, s, true))),
    h('footer', {}, button(n === s.changes.length ? (n === 1 ? 'Accept' : `Accept all ${n}`) : `Accept ${n} of ${s.changes.length}`, () => take(s), 'primary', { disabled: n === 0 }), button('No thanks', () => act('POST', `/api/suggestions/${s.id}/reject`, {}).then(r => r && toast('Turned down. Nothing changed.')), 'ghost')));
}
/** Until the guided setup is finished, a card that says how far it got and picks it up again. */
export function setupCard() {
  const p = S.setup; if (!p?.next || S.ui.hideSetup) return null;
  const next = p.parts.find(x => x.id === p.next);
  return h('section', { class: 'strip-card setup-card', key: 'setup' }, icon('suggestions', 22), h('div', {}, h('strong', {}, p.done ? `Setup: ${p.done} of ${p.of} parts done` : 'Let your AI set up your plan with you'), h('span', {}, p.done ? `Next: ${next.title}. Your AI explains each part and asks the questions.` : 'It explains each part, asks you one question at a time, and fills in the planner as you go.')),
    button(p.done ? 'Carry on' : 'Start', () => askAi('setup', S.today), 'primary small'), button('Hide', () => { S.ui.hideSetup = true; render(); }, 'ghost small'));
}
export function suggestionStrip() {
  const s = S.suggestions[0]; if (!s) return null;
  return h('section', { class: 'strip-card', key: 'sugg' }, icon('suggestions', 22), h('div', {}, h('strong', {}, `${s.source}: ${s.summary}`), h('span', {}, `${s.changes.length} ${s.changes.length === 1 ? 'change' : 'changes'}. Nothing happens until you accept.`)), button('Look', () => go('suggestions'), 'primary small'));
}
export function suggestions() {
  const { pending = [], recent = [] } = S.data;
  return [h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Suggestions'), h('p', { class: 'lead' }, 'Your AI can suggest. Only you can change the plan.')), button([icon('suggestions', 18), 'Ask your AI'], () => askAi('day', S.today), 'ai')),
    pending.length ? pending.map(card) : h('section', { class: 'nothing' }, h('h2', {}, 'Nothing waiting'), h('p', {}, 'Ask your AI to plan a day, break your goal into steps, or go through your week. What it suggests shows up here.'), button('Connect Claude, Codex or another app', () => go('settings'), 'ghost')),
    recent.length > 0 && h('section', { class: 'recent' }, h('h3', {}, 'Earlier'), recent.map(s => h('details', { key: s.id }, h('summary', {}, h('span', {}, s.summary), h('em', {}, s.status === 'withdrawn' ? 'not kept' : s.status === 'replaced' ? 'replaced by a newer version' : s.status)), h('ul', { class: 'changes' }, s.changes.map((c, i) => change(c, i, s, false))))))];
}

const JOB = { setup: 'Set up my planner', day: 'Plan this day', goal: 'Break my goal into steps', goals: 'Plan my other goals', review: 'Help with my review', year: 'Help with my year' };
export function askAi(kind, date, goalId) {
  let how = 'connected', paste = '';
  const get = async k => { try { const r = await api('GET', `/api/prompt/${k}/${date}${goalId && k.endsWith('goal') ? `/${goalId}` : ''}`); await copy(r.text, 'Copied. Now paste it to your AI.'); } catch (e) { toast(e.message); } };
  const show = () => dialog(() => sheet('Ask your AI', h('div', { class: 'ask' },
    h('div', { class: 'seg', role: 'group', 'aria-label': 'What do you want help with?' }, Object.entries(JOB).map(([k, t]) => h('button', { type: 'button', class: k === kind ? 'on' : '', 'aria-pressed': k === kind ? 'true' : 'false', onclick: () => { kind = k; show(); } }, t))),
    h('div', { class: 'tabs', role: 'group', 'aria-label': 'Which AI?' }, [['connected', 'Claude, Codex or another connected app'], ['chat', 'ChatGPT, Grok or any chat']].map(([k, t]) => h('button', { type: 'button', class: k === how ? 'on' : '', 'aria-pressed': k === how ? 'true' : 'false', onclick: () => { how = k; show(); } }, t))),
    how === 'connected' ? h('div', { key: 'c' }, h('p', {}, 'Paste this into the app. It reads your plan itself and sends its ideas to Suggestions.'), button('Copy the request', () => get(`connected-${kind}`), 'primary'), button('Not connected yet?', () => { closeDialog(); go('settings'); }, 'ghost'))
      : h('div', { key: 'p' }, h('ol', { class: 'steps' }, h('li', {}, h('p', {}, 'Copy the request. It includes the part of your plan it needs, so the chat app will see it, including today\'s calendar events if you\'re planning a day.'), button('Copy request and plan', () => get(kind), 'primary')), h('li', {}, h('p', {}, 'Send it, then paste the whole answer here.'), area({ rows: 4, 'aria-label': 'Answer from the chat', oninput: e => { paste = e.target.value; } }), button('Turn it into a suggestion', async () => { if (await act('POST', '/api/suggestions/paste', { text: paste })) { closeDialog(); go('suggestions'); } })))))));
  show();
}
