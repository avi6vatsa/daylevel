import fs from 'node:fs';
import path from 'node:path';
import { openDb } from './db.js';
import { LEVELS, KINDS, PRIORITIES, shapeDay } from '../shared/levels.js';
import { today, isDate, addDays, daysBetween, monday, weekDays, goalWeek } from '../shared/dates.js';
import { pages, fieldsOf, checkinFor } from '../shared/year.js';

/** A problem the person (or their AI) can fix. Shown to them as written. */
export class Problem extends Error { constructor(m, status = 400) { super(m); this.status = status; } }

const text = (max = 300) => (v, k) => {
  if (v == null) return '';
  if (typeof v !== 'string') throw new Problem(`"${k}" must be text.`);
  if (v.length > max) throw new Problem(`"${k}" is too long. Keep it under ${max} characters.`);
  return v.trim();
};
const needed = (max = 200) => (v, k) => { const s = text(max)(v, k); if (!s) throw new Problem(`"${k}" can't be empty.`); return s; };
const oneOf = list => (v, k) => { if (!list.includes(v)) throw new Problem(`"${k}" must be one of: ${list.join(', ')}.`); return v; };
const int = (lo, hi) => (v, k) => { if (!Number.isInteger(v) || v < lo || v > hi) throw new Problem(`"${k}" must be a whole number from ${lo} to ${hi}.`); return v; };
const maybe = f => (v, k) => (v === null || v === '' ? null : f(v, k));
const date = (v, k) => { if (!isDate(v)) throw new Problem(`"${k}" must be a real date like 2027-01-04.`); return v; };
const flag = (v, k) => { if (v !== true && v !== false && v !== 0 && v !== 1) throw new Problem(`"${k}" must be true or false.`); return v ? 1 : 0; };
const mondayOnly = (v, k) => { if (date(v, k) !== monday(v)) throw new Problem(`"${k}" must be a Monday.`); return v; };

const FIELDS = {
  tasks: {
    title: needed(), small: text(200), tiny: text(200), date: maybe(date), start: maybe(int(0, 1435)), minutes: int(5, 960),
    kind: oneOf(KINDS), priority: oneOf(PRIORITIES), done: flag, forced: flag, goal_id: maybe(int(1, 1e12)), step_id: maybe(int(1, 1e12)),
  },
  goals: {
    title: needed(), area: text(60), status: oneOf(['idea', 'parked', 'active', 'done', 'dropped']), finish: text(), why: text(600),
    routine: text(), floor: text(), target: text(), stretch: text(), first_step: text(), start: maybe(mondayOnly), look_again: maybe(date),
  },
  steps: { title: needed(), week: int(1, 13), done: flag },
  habits: { name: needed(80), part: oneOf(['morning', 'day', 'evening']), full: text(160), steady: text(160), rough: text(160), empty: text(160), archived: flag },
};
const LABEL = { tasks: 'task', goals: 'goal', steps: 'step', habits: 'habit' };
const DEFAULT_SETTINGS = {
  name: '', dayStart: 7, dayEnd: 22, setup: false,
  areas: ['Health', 'Mind', 'Family', 'Friends', 'Work', 'Money', 'Home', 'Joy'],
};
const WEEK_TEXT = ['worked', 'didnt', 'win', 'nextFocus', 'health', 'person', 'hard', 'recharge', 'setup', 'owner'];

export function openStore(file, { now = () => new Date() } = {}) {
  const db = openDb(file);
  const all = (q, ...a) => db.prepare(q).all(...a).map(r => ({ ...r }));
  const one = (q, ...a) => { const r = db.prepare(q).get(...a); return r && { ...r }; };
  const run = (q, ...a) => db.prepare(q).run(...a);
  const now_ = () => today(now());

  function clean(table, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Problem('Expected a set of fields.');
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      if (k === 'id') continue;
      const f = FIELDS[table][k];
      if (!f) throw new Problem(`A ${LABEL[table]} has no "${k}".`);
      if (v !== undefined) out[k] = f(v, k);
    }
    return out;
  }
  function get(table, id) {
    const r = Number.isInteger(id) && one(`SELECT * FROM ${table} WHERE id=?`, id);
    if (!r) throw new Problem(`That ${LABEL[table] || 'item'} no longer exists.`, 404);
    return r;
  }
  function insert(table, data) {
    const k = Object.keys(data);
    return get(table, Number(run(`INSERT INTO ${table} (${k.join(',')}) VALUES (${k.map(() => '?')})`, ...Object.values(data)).lastInsertRowid));
  }
  function change(table, id, data) {
    get(table, id);
    const k = Object.keys(data);
    if (k.length) run(`UPDATE ${table} SET ${k.map(x => x + '=?')}, rev=rev+1 WHERE id=?`, ...Object.values(data), id);
    return get(table, id);
  }
  const remove = (table, id) => { get(table, id); run(`DELETE FROM ${table} WHERE id=?`, id); return { ok: true }; };

  // ---- tasks
  function settleTask(t, data) {
    const demoted = t.date && t.kind === 'one' ? all(`SELECT id FROM tasks WHERE date=? AND kind='one' AND id<>?`, t.date, t.id).map(x => x.id) : [];
    for (const id of demoted) change('tasks', id, { kind: 'todo' });
    if (t.start != null && t.start + t.minutes > 1440) t = change('tasks', t.id, { start: 1440 - t.minutes });
    if (t.start != null && !t.date) t = change('tasks', t.id, { start: null });
    if ('done' in data && t.step_id) run('UPDATE steps SET done=?, rev=rev+1 WHERE id=? AND done<>?', t.done, t.step_id, t.done);
    return { ...t, demoted };
  }
  function checkLinks(d) {
    if (d.goal_id) get('goals', d.goal_id);
    if (d.step_id) get('steps', d.step_id);
  }
  const addTask = (input, origin = null) => db.tx(() => {
    const d = clean('tasks', input);
    if (!d.title) throw new Problem('"title" can\'t be empty.');
    checkLinks(d);
    return settleTask(insert('tasks', { ...d, origin }), d);
  });
  const updateTask = (id, input) => db.tx(() => {
    const d = clean('tasks', input); checkLinks(d);
    const before = get('tasks', id);
    if ('date' in d && d.date !== before.date) { d.forced = d.forced ?? 0; if (!('start' in d)) d.start = null; }
    return settleTask(change('tasks', id, d), d);
  });

  // ---- days
  const dayRow = d => one('SELECT * FROM days WHERE date=?', d) || { date: d, level: null, hardest: '', best: '', forward: '' };
  const setDay = (d, input) => db.tx(() => {
    date(d, 'date');
    const row = dayRow(d), out = { ...row };
    for (const [k, v] of Object.entries(input)) {
      if (k === 'level') out.level = maybe(oneOf(LEVELS))(v, k);
      else if (['hardest', 'best', 'forward'].includes(k)) out[k] = text(1000)(v, k);
      else throw new Problem(`A day has no "${k}".`);
    }
    run(`INSERT INTO days (date,level,hardest,best,forward) VALUES (?,?,?,?,?)
      ON CONFLICT(date) DO UPDATE SET level=excluded.level,hardest=excluded.hardest,best=excluded.best,forward=excluded.forward`,
      d, out.level, out.hardest, out.best, out.forward);
    if (out.level !== row.level) run('UPDATE tasks SET forced=0 WHERE date=? AND forced=1', d);
    return out;
  });

  function habits(d) {
    const from = addDays(d, -6);
    const log = all('SELECT * FROM habit_log WHERE date BETWEEN ? AND ?', from, d);
    return all(`SELECT * FROM habits WHERE archived=0 ORDER BY CASE part WHEN 'morning' THEN 0 WHEN 'day' THEN 1 ELSE 2 END, id`).map(h => ({
      ...h, done: log.some(l => l.habit_id === h.id && l.date === d),
      last7: Array.from({ length: 7 }, (_, i) => log.find(l => l.habit_id === h.id && l.date === addDays(from, i))?.level || null),
    }));
  }
  const toggleHabit = (id, d, on) => db.tx(() => {
    date(d, 'date'); get('habits', id);
    if (on) run('INSERT OR IGNORE INTO habit_log VALUES (?,?,?)', id, d, dayRow(d).level || 'full');
    else run('DELETE FROM habit_log WHERE habit_id=? AND date=?', id, d);
    return { ok: true };
  });

  function activeGoal() { return one(`SELECT * FROM goals WHERE status='active' ORDER BY id DESC LIMIT 1`) || null; }
  const steps = id => all('SELECT * FROM steps WHERE goal_id=? ORDER BY week, id', id);

  const planned = g => !!g.start && steps(g.id).length > 0;
  /** Goals whose steps are being worked on: the main one first, then any other with a start date and steps. Parked goals wait. */
  const running = () => all(`SELECT * FROM goals WHERE status IN ('active','idea') AND start IS NOT NULL ORDER BY status='active' DESC, id`).map(g => ({ ...g, steps: steps(g.id) })).filter(g => g.steps.length);

  /**
   * The goal steps for one day. Goals take turns, the main one first, at least three steps a day until
   * the week's are done, and more when that wouldn't fit them all in. Missed ones come round again. A step with an open task is already on a day.
   */
  function stepsFor(d, tasks, level) {
    const now = now_(), mon = monday(d), none = { today: [], more: [] };
    if (d < now) return none;
    const thisWeek = mon === monday(now), from = thisWeek ? now : mon, onDay = new Set(all('SELECT step_id FROM tasks WHERE step_id IS NOT NULL AND done=0').map(t => t.step_id));
    // The step offered as the one thing isn't also a to-do. It's worked out for the first day, so every day shares the same list.
    const offered = (x, ts) => ts.some(t => t.kind === 'one') ? null : nextStep(activeGoal(), x, ts)?.id, first = d === from ? tasks : all('SELECT * FROM tasks WHERE date=?', from), held = offered(from, first), now1 = offered(d, tasks);
    const queues = running().map(g => {
      const w = goalWeek(g.start, d); if (w < 1) return [];
      return g.steps.filter(s => !s.done && !onDay.has(s.id) && s.id !== held && (thisWeek ? s.week <= w : s.week === w)).map(s => ({ id: s.id, title: s.title, week: s.week, goal_id: g.id, goal: g.title, main: g.status === 'active', late: s.week < w }));
    });
    const list = []; for (let i = 0; queues.some(q => q.length > i); i++) for (const q of queues) if (q[i]) list.push(q[i]);
    // What was already taken on today counts towards today's share, so finishing one doesn't bring another.
    const taken = one(`SELECT count(*) n FROM tasks WHERE step_id IS NOT NULL AND kind<>'one' AND date=?`, from).n;
    const days = daysBetween(from, addDays(mon, 6)) + 1, each = Math.max(3, Math.ceil((list.length + taken) / days)), left = Math.max(0, each - taken), nth = daysBetween(from, d);
    const at = nth ? left + (nth - 1) * each : 0, mine = nth ? each : left;
    const most = level === 'empty' ? 0 : level === 'rough' ? Math.max(0, 1 - (nth ? 0 : taken)) : Infinity, mineToday = list.slice(at, at + mine).filter(s => s.id !== now1).slice(0, most);
    // Nothing yet because every plan starts later: say when.
    const starts = !list.length && running().filter(g => goalWeek(g.start, d) < 1).map(g => g.start).sort()[0];
    return { ...(starts ? { starts } : {}), today: mineToday, more: list.filter(s => s.id !== now1 && !mineToday.includes(s)) };
  }
  const nextStep = (g, d, tasks) => (g && steps(g.id).find(s => !s.done && s.week <= Math.max(1, g.start ? goalWeek(g.start, d) : 0) && !tasks.some(t => t.step_id === s.id))) || null;

  function day(d) {
    date(d, 'date');
    const row = dayRow(d);
    const tasks = all(`SELECT *, (SELECT title FROM goals WHERE id=tasks.goal_id) goal FROM tasks WHERE date=? ORDER BY CASE kind WHEN 'one' THEN 0 WHEN 'health' THEN 1 WHEN 'person' THEN 2 ELSE 3 END,
      CASE priority WHEN 'must' THEN 0 WHEN 'should' THEN 1 ELSE 2 END, id`, d);
    const g = activeGoal();
    const week = g?.start ? goalWeek(g.start, d) : 0;
    return {
      ...row, ...shapeDay(tasks, row.level), habits: habits(d),
      inbox: all('SELECT * FROM tasks WHERE date IS NULL AND done=0 ORDER BY id DESC'),
      leftover: d === now_() ? all('SELECT * FROM tasks WHERE date<? AND done=0 ORDER BY date DESC, id', d) : [],
      goal: g && { ...g, week, nextStep: nextStep(g, d, tasks) }, steps: stepsFor(d, tasks, row.level),
    };
  }

  // ---- goals
  const goals = () => all('SELECT * FROM goals ORDER BY id').map(g => ({ ...g, steps: steps(g.id) }));
  const addGoal = input => { const d = clean('goals', input); if (!d.title) throw new Problem('"title" can\'t be empty.'); return insert('goals', d); };
  const nextStart = () => { const t = now_(); return monday(t) === t ? t : addDays(monday(t), 7); };
  const updateGoal = (id, input) => db.tx(() => {
    const d = clean('goals', input), g = get('goals', id);
    if (d.status === 'active') {
      // One main goal at a time. The old one carries on alongside if it has a plan; otherwise it's parked, not lost.
      for (const old of all(`SELECT * FROM goals WHERE status='active' AND id<>?`, id)) change('goals', old.id, { status: planned(old) ? 'idea' : 'parked' });
      if (!g.start && !d.start) d.start = nextStart();
    }
    return change('goals', id, d);
  });
  const chooseGoal = (id, ids, lookAgain) => db.tx(() => {
    for (const other of ids) if (other !== id && !planned(get('goals', other))) updateGoal(other, { status: 'parked', look_again: lookAgain || addDays(now_(), 91) });
    return updateGoal(id, { status: 'active' });
  });
  /** The first step gives a goal its 13 weeks: it starts on a Monday and its steps begin to reach the to-dos. */
  const addStep = (goalId, input) => db.tx(() => {
    const g = get('goals', goalId), d = clean('steps', input); if (!d.title || !d.week) throw new Problem('A step needs a title and a week from 1 to 13.'); 
    if (!g.start) run('UPDATE goals SET start=? WHERE id=?', nextStart(), goalId);
    if (g.status === 'parked' && !steps(goalId).length) run(`UPDATE goals SET status='idea', look_again=NULL WHERE id=?`, goalId);
    return insert('steps', { ...d, goal_id: goalId });
  });

  // ---- habits
  const addHabit = input => { const d = clean('habits', input); if (!d.name) throw new Problem('"name" can\'t be empty.'); return insert('habits', d); };

  // ---- measures
  const measures = () => all('SELECT * FROM measures WHERE archived=0 ORDER BY id').map(m => ({ ...m, readings: all('SELECT monday, value FROM readings WHERE measure_id=? ORDER BY monday', m.id) }));
  const addMeasure = ({ name, unit }) => {
    if (measures().length >= 4) throw new Problem('Four numbers is the limit. More than that and the Sunday review stops happening.');
    const r = run('INSERT INTO measures (name,unit) VALUES (?,?)', needed(60)(name, 'name'), text(12)(unit, 'unit')); return { id: Number(r.lastInsertRowid) };
  };
  const archiveMeasure = id => { run('UPDATE measures SET archived=1 WHERE id=?', int(1, 1e12)(id, 'id')); return { ok: true }; };
  const setReading = (id, mon, value) => {
    mondayOnly(mon, 'monday');
    if (!one('SELECT id FROM measures WHERE id=?', int(1, 1e12)(id, 'id'))) throw new Problem('That number no longer exists.', 404);
    if (value === null || value === '') run('DELETE FROM readings WHERE measure_id=? AND monday=?', id, mon);
    else {
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Problem('Type a number, or leave it empty.');
      run('INSERT INTO readings VALUES (?,?,?) ON CONFLICT DO UPDATE SET value=excluded.value', id, mon, value);
    }
    return { ok: true };
  };

  // ---- weeks
  function weekRow(mon) {
    const r = one('SELECT * FROM weeks WHERE monday=?', mon);
    return { monday: mon, finished: !!r?.finished, rev: r?.rev || 0, ...JSON.parse(r?.data || '{}') };
  }
  function week(mon) {
    mondayOnly(mon, 'monday');
    const days = weekDays(mon).map(d => {
      const t = all('SELECT done, kind FROM tasks WHERE date=?', d);
      return {
        date: d, level: dayRow(d).level, total: t.length, done: t.filter(x => x.done).length,
        oneDone: t.some(x => x.kind === 'one' && x.done), hasOne: t.some(x => x.kind === 'one'),
        habits: one('SELECT count(*) n FROM habit_log WHERE date=?', d).n, best: dayRow(d).best,
      };
    });
    const g = activeGoal(), n = g?.start ? goalWeek(g.start, mon) : 0;
    const st = g ? steps(g.id) : [];
    const nextN = g?.start ? goalWeek(g.start, addDays(mon, 7)) : 0;
    const others = running().filter(x => x.status !== 'active').map(x => {
      const w = goalWeek(x.start, mon), nw = goalWeek(x.start, addDays(mon, 7));
      return { id: x.id, title: x.title, week: w, steps: x.steps.filter(s => s.week === w), nextWeek: nw, nextSteps: x.steps.filter(s => !s.done && s.week <= nw && nw >= 1 && nw <= 13) };
    });
    const c = checkinFor(mon), page = x => ({ ...x, data: yearPage(x.year, x.page) });
    return {
      ...weekRow(mon), days, measures: measures(), checkin: c && { back: page(c.back), plan: page(c.plan) },
      undone: all('SELECT * FROM tasks WHERE date BETWEEN ? AND ? AND done=0 ORDER BY date,id', mon, addDays(mon, 6)),
      goal: g && { ...g, week: n, steps: st.filter(s => s.week === n), nextWeek: nextN, nextSteps: st.filter(s => !s.done && s.week <= nextN && nextN <= 13) }, others,
      scoreHistory: all(`SELECT monday, data FROM weeks WHERE monday<=? ORDER BY monday DESC LIMIT 13`, mon).map(r => ({ monday: r.monday, scores: JSON.parse(r.data).scores || {} })).reverse(),
    };
  }
  const saveWeek = (mon, input) => db.tx(() => {
    mondayOnly(mon, 'monday');
    const { finished, rev, monday: _m, ...cur } = weekRow(mon);
    for (const [k, v] of Object.entries(input)) {
      if (WEEK_TEXT.includes(k)) cur[k] = text(2000)(v, k);
      else if (k === 'state') cur.state = maybe(oneOf(['done', 'moving', 'stuck']))(v, k);
      else if (k === 'scores') {
        if (!v || typeof v !== 'object') throw new Problem('"scores" must be a list of areas and numbers.');
        cur.scores = { ...cur.scores };
        for (const [a, n] of Object.entries(v)) { if (a.length > 60) throw new Problem('That area name is too long.'); cur.scores[a] = int(0, 10)(n, a); }
      } else throw new Problem(`A week has no "${k}".`);
    }
    run(`INSERT INTO weeks (monday,data) VALUES (?,?) ON CONFLICT(monday) DO UPDATE SET data=excluded.data, rev=rev+1`, mon, JSON.stringify(cur));
    return weekRow(mon);
  });
  /** Turn the plan for next week into tasks. Safe to run again: it updates what it made, and leaves finished tasks alone. */
  const finishReview = mon => db.tx(() => {
    const w = weekRow(mon), made = { ...w.made }, next = addDays(mon, 7), g = activeGoal();
    const step = g && steps(g.id).find(s => !s.done && s.title.toLowerCase() === (w.nextFocus || '').trim().toLowerCase() && !one('SELECT 1 FROM tasks WHERE step_id=? AND done=0', s.id));
    const plan = [
      ['focus', w.nextFocus, { date: next, kind: 'one', minutes: 60, goal_id: g?.id ?? null, step_id: step?.id ?? null, small: g?.floor || '', tiny: g?.first_step || '' }],
      ['health', w.health, { date: addDays(next, 1), kind: 'health', minutes: 45 }],
      ['person', w.person, { date: addDays(next, 2), kind: 'person', minutes: 45 }],
      ['hard', w.hard, { date: addDays(next, 1), start: 540, minutes: 60, priority: 'should' }],
      ['recharge', w.recharge, { date: addDays(next, 3), start: 1080, minutes: 60 }],
      ['setup', w.setup, { date: addDays(next, 4), start: 960, minutes: 60, priority: 'could' }],
      ['owner', w.owner, { date: addDays(next, 5), start: 600, minutes: 60 }],
    ];
    for (const [slot, title, extra] of plan) {
      const origin = `review:${mon}:${slot}`, had = one('SELECT * FROM tasks WHERE origin=?', origin);
      // Only touch a task that is still as the review left it. Renamed, finished or deleted ones belong to the person.
      const untouched = had && !had.done && had.title === made[slot];
      if (!title) { if (untouched) run('DELETE FROM tasks WHERE id=?', had.id); delete made[slot]; continue; }
      const t = title.slice(0, 200), again = made[slot] === t; made[slot] = t;
      if (had) { if (untouched && !again) updateTask(had.id, { title: t }); }
      else if (again) continue;
      else {
        const same = one('SELECT * FROM tasks WHERE date=? AND title=? COLLATE NOCASE', extra.date, t);
        if (!same) addTask({ title: t, ...extra }, origin); else if (slot === 'focus' && same.kind !== 'one') updateTask(same.id, { kind: 'one' });
      }
    }
    const { monday: _m, finished: _f, rev: _r, ...data } = w;
    run('INSERT INTO weeks (monday,finished,data) VALUES (?,1,?) ON CONFLICT(monday) DO UPDATE SET finished=1, data=excluded.data, rev=rev+1', mon, JSON.stringify({ ...data, made }));
    return { next };
  });

  // ---- settings
  const settings = () => ({ ...DEFAULT_SETTINGS, ...JSON.parse(one(`SELECT value FROM meta WHERE key='settings'`)?.value || '{}') });
  const saveSettings = input => db.tx(() => {
    const s = settings();
    for (const [k, v] of Object.entries(input)) {
      if (k === 'name') s.name = text(40)(v, k);
      else if (k === 'setup') s.setup = !!v;
      else if (k === 'dayStart') s.dayStart = int(0, 12)(v, k);
      else if (k === 'dayEnd') s.dayEnd = int(13, 24)(v, k);
      else if (k === 'areas') {
        if (!Array.isArray(v) || v.length < 3 || v.length > 8) throw new Problem('Use between three and eight areas.');
        const a = v.map(x => needed(60)(x, 'area'));
        if (new Set(a).size !== a.length) throw new Problem('Two areas have the same name.');
        if (a.length === s.areas.length) s.areas.forEach((was, i) => { if (a[i] !== was && !a.includes(was) && !s.areas.includes(a[i])) renameArea(was, a[i]); });
        s.areas = a;
      } else throw new Problem(`There is no "${k}" setting.`);
    }
    run(`INSERT INTO meta VALUES ('settings',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, JSON.stringify(s));
    return s;
  });
  /** A renamed area keeps its past scores, its goals and what the year planner says about it. */
  function renameArea(from, to) {
    run('UPDATE goals SET area=? WHERE area=?', to, from);
    for (const r of all('SELECT year, page, data FROM year_pages')) {
      const d = JSON.parse(r.data); let moved = false;
      for (const p of ['area:', 'score:']) if (d[p + from] !== undefined) { d[p + to] = d[p + from]; delete d[p + from]; moved = true; }
      if (moved) run('UPDATE year_pages SET data=?, rev=rev+1 WHERE year=? AND page=?', JSON.stringify(d), r.year, r.page);
    }
    for (const w of all('SELECT monday, data FROM weeks')) {
      const d = JSON.parse(w.data); if (d.scores?.[from] === undefined) continue;
      d.scores[to] = d.scores[from]; delete d.scores[from];
      run('UPDATE weeks SET data=? WHERE monday=?', JSON.stringify(d), w.monday);
    }
  }

  // ---- the year planner
  const KIND = {
    text: text(2000), state: maybe(oneOf(['done', 'moving', 'stuck'])), score: maybe(int(1, 10)), done: (v, k) => !!flag(v, k),
    money: (v, k) => { if (v === null || v === '') return null; if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) >= 1e12) throw new Problem(`"${k}" must be an amount in dollars, or empty.`); return Math.round(v * 100) / 100; },
  };
  const yearOk = y => int(2000, 2100)(y, 'year');
  const pageDef = (y, id) => { const p = pages(yearOk(y), settings().areas).find(x => x.id === id); if (!p) throw new Problem(`The year planner has no page called "${id}".`, 404); return p; };
  const yearPage = (y, id) => JSON.parse(one('SELECT data FROM year_pages WHERE year=? AND page=?', y, id)?.data || '{}');
  const year = y => ({ year: yearOk(y), pages: Object.fromEntries(all('SELECT page, data FROM year_pages WHERE year=?', y).map(r => [r.page, JSON.parse(r.data)])) });
  const saveYearPage = (y, id, input) => db.tx(() => {
    const kinds = Object.fromEntries(fieldsOf(pageDef(y, id)).map(x => [x.k, x.kind])), d = yearPage(y, id);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Problem('Expected a set of fields.');
    for (const [k, v] of Object.entries(input)) {
      if (!kinds[k]) throw new Problem(`That page has no box called "${k}".`);
      const out = KIND[kinds[k]](v, k);
      if (out === null || out === '' || out === false) delete d[k]; else d[k] = out;
    }
    run('INSERT INTO year_pages (year,page,data) VALUES (?,?,?) ON CONFLICT(year,page) DO UPDATE SET data=excluded.data, rev=rev+1', y, id, JSON.stringify(d));
    return d;
  });
  /** Each line in an area of the goal map becomes a goal idea, unless it's already there. */
  const ideasFromMap = (y, a) => db.tx(() => {
    pageDef(y, 'map');
    if (!settings().areas.includes(a)) throw new Problem(`There is no area called "${a}".`);
    const lines = (yearPage(y, 'map')[`area:${a}`] || '').split('\n').map(l => l.replace(/^\s*[-*•\d.)]+\s*/, '').trim().slice(0, 200)).filter(Boolean);
    let added = 0;
    for (const title of new Set(lines)) if (!one(`SELECT id FROM goals WHERE title=? COLLATE NOCASE AND status<>'dropped'`, title)) { addGoal({ title, area: a, status: 'idea' }); added++; }
    return { added, lines: lines.length };
  });

  /** One backup per day, the last 14 kept. */
  function backup(dir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const f = path.join(dir, `daylevel-${now_()}.db`);
    if (!fs.existsSync(f)) { db.prepare('VACUUM INTO ?').run(f); fs.chmodSync(f, 0o600); }
    const old = fs.readdirSync(dir).filter(x => /^daylevel-\d{4}-\d\d-\d\d\.db$/.test(x)).sort().slice(0, -14);
    for (const x of old) fs.unlinkSync(path.join(dir, x));
    return f;
  }
  /** Everything the person typed, without calendar links. */
  const exportAll = () => ({
    app: 'Daylevel', exported: now().toISOString(), settings: settings(),
    ...Object.fromEntries(['goals', 'steps', 'tasks', 'days', 'habits', 'habit_log', 'weeks', 'measures', 'readings', 'year_pages'].map(t => [t, all(`SELECT * FROM ${t}`)])),
  });

  return {
    db, all, one, run, get, now, today: now_, close: () => db.close(),
    day, setDay, addTask, updateTask, deleteTask: id => remove('tasks', id),
    goals, activeGoal, addGoal, updateGoal, chooseGoal, deleteGoal: id => remove('goals', id),
    addStep, updateStep: (id, d) => change('steps', id, clean('steps', d)), deleteStep: id => remove('steps', id),
    habits, addHabit, updateHabit: (id, d) => change('habits', id, clean('habits', d)), toggleHabit,
    measures, addMeasure, archiveMeasure, setReading, week, saveWeek, finishReview,
    settings, saveSettings, backup, exportAll, year, yearPage, saveYearPage, ideasFromMap,
    blocks: () => all('SELECT * FROM tasks WHERE date IS NOT NULL AND start IS NOT NULL ORDER BY date,start'),
  };
}
