// The guided setup: what's done so far, and the mentor's script for whichever AI is helping.
import { readFileSync } from 'node:fs';
import { pages, progress, shownYear } from '../shared/year.js';
import { monday } from '../shared/dates.js';

export const SCRIPT = readFileSync(new URL('./mentor.md', import.meta.url), 'utf8');
const ASK = ['lastyear', 'threeyears', 'map'];
const p2 = n => String(n).padStart(2, '0');
/** The rest of the year planner, in the order the mentor goes through it once setup is done. Only this quarter and this month. */
function restOfYear(today, y) {
  const [ty, tm] = today.split('-').map(Number), m = ty < y ? 1 : tm, q = Math.ceil(m / 3);
  return { month: m, ids: ['starting', 'befeel', 'oldnext', 'standards', 'oneline', `q${q}`, `m${p2(m)}`, 'cost', 'money', 'health', 'people', 'trips', 'play', 'bingo'] };
}
const boxes = (x, month) => x.groups.flatMap(g => g.fields
  .filter(f => ['text', 'money', 'score'].includes(f.kind) && (x.id !== 'money' || f.kind === 'text' || f.k.startsWith(`${month}_`)))
  .map(f => ({ key: f.k, label: g.title ? `${g.title}: ${f.label}` : f.label, hint: f.hint || undefined, kind: f.kind === 'text' ? undefined : f.kind === 'money' ? 'number, US dollars' : 'score, 1 to 10' })));

/** Each part of the setup, and whether it's done. The first one not done is where to carry on. */
export function setupProgress(store) {
  const s = store.settings(), y = shownYear(store.today()), Y = store.year(y).pages, ps = pages(y, s.areas);
  const page = id => progress(ps.find(p => p.id === id), Y[id] || {}).done, g = store.activeGoal(), steps = g ? store.goals().find(x => x.id === g.id).steps.length : 0;
  const soon = store.one('SELECT count(*) n FROM tasks WHERE date >= ?', monday(store.today())).n;
  const parts = [
    ['about', 'About you', !!(s.setup && s.name)],
    ['areas', 'Areas of life and numbers', store.measures().length > 0],
    ['lastyear', `${y - 1} on a page`, page('lastyear')],
    ['threeyears', 'Three years on', page('threeyears')],
    ['map', 'Goal map', page('map')],
    ['goal', 'One main goal, shaped', !!g],
    ['weeks', 'The 13 weeks', steps >= 3],
    ['habits', 'Habits at four levels', store.habits(store.today()).length > 0],
    ['week', 'The first week', soon > 0],
  ].map(([id, title, done]) => ({ id, title, done }));
  return { year: y, parts, next: parts.find(p => !p.done)?.id ?? null, done: parts.filter(p => p.done).length, of: parts.length };
}

/** Everything an AI needs to run the setup interview. */
export function gettingStarted(store) {
  const s = store.settings(), p = setupProgress(store), y = p.year, ps = pages(y, s.areas), Y = store.year(y).pages, rest = restOfYear(store.today(), y);
  const planner = rest.ids.map(id => ps.find(x => x.id === id)).filter(Boolean).map(x => ({ page: x.id, title: x.title, done: progress(x, Y[x.id] || {}).done }));
  return {
    today: store.today(), name: s.name || null, areas: s.areas, day: { starts: s.dayStart, ends: s.dayEnd }, numbers: store.measures().map(m => m.name),
    progress: p, main_goal: store.activeGoal()?.title ?? null, habits: store.habits(store.today()).map(h => h.name),
    year_pages_to_fill: ps.filter(x => [...ASK, ...rest.ids].includes(x.id)).map(x => ({ page: x.id, title: x.title, lead: x.lead || undefined, boxes: boxes(x, rest.month), already: Y[x.id] || {} })),
    year_planner: { note: 'After the setup parts, fill these in, in this order, one page at a time.', pages: planner, next: planner.find(x => !x.done)?.page ?? null },
    script: SCRIPT,
  };
}
