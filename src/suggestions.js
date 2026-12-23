import { Problem } from './store.js';
import { pages } from '../shared/year.js';
import { fromZone, isDate } from '../shared/dates.js';

// What an AI may ask for. Each one becomes real only when the person accepts it.
export const CHANGES = {
  add_task: { what: 'Add a task', run: (s, { ...d }) => s.addTask(d) },
  update_task: { what: 'Change a task', table: 'tasks', run: (s, { id, ...d }) => s.updateTask(id, d) },
  remove_task: { what: 'Remove a task', table: 'tasks', run: (s, { id }) => s.deleteTask(id) },
  add_idea: { what: 'Add a goal idea', run: (s, d) => s.addGoal({ title: d.title, area: d.area, why: d.why, status: 'idea' }) },
  update_goal: { what: 'Change a goal', table: 'goals', run: (s, { id, ...d }) => s.updateGoal(id, d) },
  add_step: { what: 'Add a step', run: (s, { goal_id, ...d }) => s.addStep(goal_id, d) },
  update_step: { what: 'Change a step', table: 'steps', run: (s, { id, ...d }) => s.updateStep(id, d) },
  remove_step: { what: 'Remove a step', table: 'steps', run: (s, { id }) => s.deleteStep(id) },
  add_habit: { what: 'Add a habit', run: (s, d) => s.addHabit(d) },
  update_week: { what: 'Fill in a Sunday review', run: (s, { monday, ...d }) => s.saveWeek(monday, d) },
  add_goal: { what: 'Set your main goal', run: (s, { steps = [], main = true, status: _s, ...d }) => s.db.tx(() => {
    if (!Array.isArray(steps) || steps.length > 39) throw new Problem('"steps" must be a list of up to 39 steps.');
    const g = s.addGoal({ ...d, status: 'idea' });
    for (const st of steps) s.addStep(g.id, st && typeof st === 'object' ? st : {});
    return main ? s.updateGoal(g.id, { status: 'active' }) : s.get('goals', g.id);
  }) },
  add_measure: { what: 'Track a number', run: (s, { name, unit }) => {
    if (s.measures().some(m => m.name.toLowerCase() === String(name ?? '').trim().toLowerCase())) throw new Problem(`"${name}" is already being tracked.`);
    return s.addMeasure({ name, unit });
  } },
  update_settings: { what: 'Change your settings', run: (s, d) => {
    for (const k of Object.keys(d)) if (!SETTINGS.includes(k)) throw new Problem(`Your AI can change ${SETTINGS.join(', ')} in settings, not "${k}".`);
    return s.saveSettings({ ...d, ...(d.name ? { setup: true } : {}) });
  } },
  update_year: { what: 'Fill in the year planner', run: (s, { year, page, ...d }) => s.saveYearPage(year, page, d) },
  set_level: { what: "Set the day's level", run: (s, { date, level, ...rest }) => { if (Object.keys(rest).length) throw new Problem('set_level takes only date and level.'); return s.setDay(date, { level }); } },
  log_number: { what: 'Log a number for the week', run: (s, { measure_id, monday, value }) => s.setReading(measure_id, monday, value) },
  close_week: { what: 'Close the week', run: (s, { monday }) => { if (!s.one('SELECT 1 FROM weeks WHERE monday=?', String(monday))) throw new Problem('There is no review for that week yet. Fill it in first.'); return s.finishReview(monday); } },
};
const SETTINGS = ['name', 'areas', 'dayStart', 'dayEnd'];
class Undo extends Error {}

function apply(store, c) {
  const kind = Object.hasOwn(CHANGES, c?.type) && CHANGES[c.type];
  if (!kind) throw new Problem(`There is no change called "${c?.type}". Use one of: ${Object.keys(CHANGES).join(', ')}.`);
  const { type, ...fields } = c;
  return kind.run(store, fields);
}
const rows = store => ({
  tasks: new Map(store.all('SELECT id,title,kind,rev FROM tasks').map(r => [r.id, r])), steps: new Map(store.all('SELECT id,title,done,rev FROM steps').map(r => [r.id, r])),
  goals: new Map(store.all('SELECT id,title,status,rev FROM goals').map(r => [r.id, r])),
});
/** Apply one change and list, in words, everything else it touched. */
function applyWatched(store, c) {
  const a = rows(store); apply(store, c); const b = rows(store), also = [], own = CHANGES[c.type].table;
  // Closing a week makes next week's tasks: name each one on the card.
  if (c.type === 'close_week') for (const [id, t] of b.tasks) if (!a.tasks.has(id)) also.push(`Adds the task "${t.title}"`);
  for (const t of ['tasks', 'steps', 'goals']) for (const [id, was] of a[t]) {
    if (t === own && id === c.id) continue;
    const now = b[t].get(id);
    if (!now) also.push(`Deletes "${was.title}"`);
    else if (now.rev !== was.rev) also.push(t === 'tasks' ? `"${was.title}" becomes an ordinary to-do` : t === 'steps' ? `${now.done ? 'Ticks' : 'Unticks'} the step "${was.title}"` : now.status === 'parked' ? `Parks your goal "${was.title}"` : now.status !== was.status ? `"${was.title}" carries on alongside it` : `Changes your goal "${was.title}"`);
  }
  return also;
}
/** Names for the ids a change mentions, so a person can read it. */
function names(store, c) {
  if (c.type === 'log_number') { const m = store.one('SELECT name FROM measures WHERE id=?', c.measure_id); return { measure: m?.name }; }
  if (c.type === 'update_year') { const p = pages(c.year, store.settings().areas).find(x => x.id === c.page); return { page: p.title, labels: Object.fromEntries(p.groups.flatMap(g => g.fields.map(f => [f.k, g.title ? `${g.title}: ${f.label}` : f.label]))) }; }
  if (CHANGES[c.type].table === undefined && !c.goal_id && !c.step_id) return {};
  const step = c.step_id ? store.get('steps', c.step_id) : CHANGES[c.type].table === 'steps' ? store.get('steps', c.id) : null, goal = c.goal_id || (CHANGES[c.type].table === 'steps' ? step.goal_id : null);
  return { goal: goal ? store.get('goals', goal).title : undefined, step: c.step_id ? step.title : undefined };
}
function target(store, c) {
  if (c.type === 'update_week') return store.one('SELECT * FROM weeks WHERE monday=?', String(c.monday)) || { rev: 0 };
  if (c.type === 'set_level') { const l = store.one('SELECT level FROM days WHERE date=?', String(c.date))?.level ?? null; return { level: l, rev: JSON.stringify(l) }; }
  if (c.type === 'log_number') { const v = store.one('SELECT value FROM readings WHERE measure_id=? AND monday=?', c.measure_id, String(c.monday))?.value ?? null; return { value: v, rev: JSON.stringify(v) }; }
  if (c.type === 'close_week') return store.one('SELECT rev, finished FROM weeks WHERE monday=?', String(c.monday)) || null;
  if (c.type === 'update_settings') { const s = store.settings(), mine = Object.fromEntries(SETTINGS.map(k => [k, s[k]])); return { ...mine, rev: JSON.stringify(mine) }; }
  if (c.type === 'update_year') {
    if (!Number.isInteger(c.year)) throw new Problem('"year" must be a year like 2027.');
    if (!pages(c.year, store.settings().areas).some(x => x.id === c.page)) throw new Problem(`The year planner has no page called "${c.page}". Use a page id from get_started.`);
    return { ...store.yearPage(c.year, String(c.page)), rev: store.one('SELECT rev FROM year_pages WHERE year=? AND page=?', c.year, String(c.page))?.rev || 0 };
  }
  return CHANGES[c.type].table ? store.get(CHANGES[c.type].table, c.id) : null;
}
const short = (v, n, k) => { if (typeof v !== 'string' || !v.trim()) throw new Problem(`"${k}" can't be empty.`); return v.trim().slice(0, n); };

/** A time given in another time zone becomes the person's own time before anything else sees it. */
function zoned(store, c) {
  if (!c || typeof c !== 'object' || c.tz == null) return c;
  if (c.type !== 'add_task' && c.type !== 'update_task') throw new Problem('"tz" only works on add_task and update_task.');
  try { new Intl.DateTimeFormat('en-US', { timeZone: String(c.tz) }); } catch { throw new Problem(`"${c.tz}" isn't a time zone. Use a name like America/New_York.`); }
  const date = c.date ?? (c.type === 'update_task' ? store.get('tasks', c.id)?.date : null);
  if (!isDate(date) || !Number.isInteger(c.start) || c.start < 0 || c.start > 1435) throw new Problem('With "tz", give a date and a start time.');
  const { tz, ...rest } = c;
  return { ...rest, ...fromZone(date, c.start, String(tz)) };
}
/** What a change touches, so two waiting suggestions that change the same thing can be spotted. */
function touches(c) {
  if (!c || typeof c !== 'object') return null;
  if (c.type === 'update_year') return `year ${c.year} ${c.page}`;
  if (c.type === 'update_week' || c.type === 'close_week') return `week ${c.monday}`;
  if (c.type === 'update_settings') return 'settings';
  if (c.type === 'set_level') return `day ${c.date}`;
  if (c.type === 'log_number') return `number ${c.measure_id} ${c.monday}`;
  return CHANGES[c.type]?.table && c.id != null ? `${CHANGES[c.type].table} ${c.id}` : null;
}

export function suggest(store, { source, summary, reason = '', changes, replaces = [] }) {
  if (!Array.isArray(changes) || !changes.length) throw new Problem('A suggestion needs at least one change.');
  if (changes.length > 60) throw new Problem('Keep a suggestion to 60 changes or fewer, so it can be read before accepting.');
  const old = [...new Set([replaces].flat().filter(x => x != null))];
  for (const id of old) {
    const s = Number.isInteger(id) ? store.one('SELECT status FROM suggestions WHERE id=?', id) : null;
    if (!s) throw new Problem(`There is no suggestion ${id} to replace.`);
    if (s.status !== 'pending') throw new Problem(`Suggestion ${id} was already ${s.status}, so it can't be replaced. Read the planner again and suggest only what's still needed.`);
  }
  if (store.one(`SELECT count(*) n FROM suggestions WHERE status='pending'`).n - old.length >= 20) throw new Problem('There are already 20 suggestions waiting. Ask the person to go through those first.');
  changes = changes.map((c, i) => { try { return zoned(store, c); } catch (e) { if (e instanceof Problem) throw new Problem(`Change ${i + 1}: ${e.message}`); throw e; } });
  const saved = [];
  // Try every change for real, then undo it all. Anything that can't work is caught now, not when the person taps Accept.
  try {
    store.db.tx(() => {
      changes.forEach((c, i) => {
        if (!c || typeof c !== 'object' || Array.isArray(c)) throw new Problem(`Change ${i + 1} isn't a set of fields.`);
        try {
          if (!Object.hasOwn(CHANGES, c.type)) apply(store, c);
          const t = target(store, c);
          if (t && ((c.type === 'set_level' && t.level === c.level) || (c.type === 'log_number' && t.value === c.value))) throw new Problem("it wouldn't change anything.");
          if (t && c.type.startsWith('update_')) {
            const now = c.type === 'update_week' ? JSON.parse(t.data || '{}') : t;
            if (!Object.keys(c).some(k => !['type', 'id', 'monday', 'year', 'page'].includes(k) && JSON.stringify(c[k]) !== JSON.stringify(now[k]) && !(typeof c[k] === 'boolean' && +c[k] === now[k]))) throw new Problem("it wouldn't change anything.");
          }
          saved.push({ ...Object.fromEntries(Object.entries(c).filter(([k]) => !k.startsWith('_'))), _rev: t ? t.rev : null, _before: t, _names: names(store, c) });
        } catch (e) { if (e instanceof Problem) throw new Problem(`Change ${i + 1}: ${e.message}`); throw e; }
      });
      changes.forEach((c, i) => { try { saved[i]._also = applyWatched(store, c); } catch (e) { if (e instanceof Problem) throw new Problem(`Change ${i + 1}: ${e.message}`); throw e; } });
      throw new Undo();
    });
  } catch (e) { if (!(e instanceof Undo)) throw e; }
  const id = store.db.tx(() => {
    const r = store.run('INSERT INTO suggestions (created,source,summary,reason,changes) VALUES (?,?,?,?,?)',
      Date.now(), short(source, 40, 'source'), short(summary, 160, 'summary'), String(reason ?? '').slice(0, 1200), JSON.stringify(saved));
    for (const o of old) store.run(`UPDATE suggestions SET status='replaced', resolved=? WHERE id=? AND status='pending'`, Date.now(), o);
    return Number(r.lastInsertRowid);
  });
  const mine = new Set(changes.map(touches).filter(Boolean));
  const overlaps = pending(store).filter(p => p.id !== id && p.changes.some(c => mine.has(touches(c)))).map(p => p.id);
  return {
    id, status: 'waiting for the person to accept or reject', ...(old.length ? { replaced: old } : {}),
    ...(overlaps.length ? { overlaps, note: `Suggestion ${overlaps.join(' and ')} changes the same things. Once one is accepted, the other's changes there are skipped. If this is a newer version, send it again with replaces: [${overlaps.join(', ')}]; otherwise tell the person which to accept first.` } : {}),
  };
}

const read = r => ({ ...r, changes: JSON.parse(r.changes) });
export const pending = store => store.all(`SELECT * FROM suggestions WHERE status='pending' ORDER BY id DESC`).map(read);
export const recent = store => store.all(`SELECT * FROM suggestions WHERE status<>'pending' ORDER BY resolved DESC LIMIT 10`).map(read);

/** Accept all of it, or only the changes at `pick`. A change to something edited since is skipped, never forced. */
export function accept(store, id, pick = null) {
  return store.db.tx(() => {
    const s = store.one('SELECT * FROM suggestions WHERE id=?', id);
    if (!s) throw new Problem('That suggestion no longer exists.', 404);
    if (s.status !== 'pending') throw new Problem('That suggestion was already dealt with.', 409);
    const changes = JSON.parse(s.changes), touched = new Set();
    if (pick !== null && (!Array.isArray(pick) || pick.some(i => !Number.isInteger(i) || i < 0 || i >= changes.length))) throw new Problem("Those changes don't match the suggestion.");
    // Compare with how things are before any of this is applied, so one change can't make the next look out of date.
    const stale = changes.map(c => {
      if (c._rev === null) return false;
      try { return target(store, c).rev !== c._rev; } catch { return true; }
    });
    changes.forEach((c, i) => {
      if (pick && !pick.includes(i)) { c.result = 'left out'; return; }
      if (stale[i]) { c.result = 'skipped'; c.note = 'You changed this after it was suggested.'; return; }
      const { _rev, _before, _names, _also = [], result, note, ...plain } = c;
      try {
        store.db.tx(() => {
          const more = applyWatched(store, plain).filter(x => !_also.includes(x));
          if (more.length) throw new Problem(`Your plan has moved on. This would now also do something you weren't shown: ${more[0]}.`);
        });
        c.result = 'done'; touched.add(i); }
      catch (e) { if (!(e instanceof Problem)) throw e; c.result = 'skipped'; c.note = e.message; }
    });
    const status = touched.size === changes.length ? 'accepted' : touched.size ? 'partly accepted' : pick?.length === 0 ? 'rejected' : 'could not be applied';
    store.run('UPDATE suggestions SET status=?, resolved=?, changes=? WHERE id=?', status, Date.now(), JSON.stringify(changes), id);
    return { status, done: touched.size, skipped: changes.filter(c => c.result === 'skipped').map(c => c.note) };
  });
}
/** A voice card nobody kept: put away when the call ends, never accepted later. */
export function withdraw(store, id) {
  return store.run(`UPDATE suggestions SET status='withdrawn', resolved=? WHERE id=? AND status='pending'`, Date.now(), id).changes > 0;
}
export function reject(store, id) {
  const r = store.run(`UPDATE suggestions SET status='rejected', resolved=? WHERE id=? AND status='pending'`, Date.now(), id);
  if (!r.changes) throw new Problem('That suggestion was already dealt with.', 409);
  return { status: 'rejected' };
}
