// What a day looks like at each level. Pure: nothing here changes a saved task.
export const LEVELS = ['full', 'steady', 'rough', 'empty'];
export const LEVEL_INFO = {
  full: { name: 'Full', line: 'Plenty in the tank. Everything is on the table.', rule: 'Shows the whole plan.' },
  steady: { name: 'Steady', line: 'An ordinary day. Extras can wait.', rule: 'Sets aside anything marked "if there\'s room".' },
  rough: { name: 'Rough', line: 'Smaller sizes today. They still count.', rule: 'Keeps your one thing, health, a person and what must happen, in small sizes.' },
  empty: { name: 'Empty', line: 'Two minutes is enough. Then rest.', rule: 'Keeps the first two minutes of your one thing, and what must happen.' },
};
export const KINDS = ['one', 'health', 'person', 'todo'];
export const KIND_INFO = {
  one: { name: 'One thing' }, health: { name: 'Health' }, person: { name: 'Someone' }, todo: { name: 'To-do' },
};
export const PRIORITIES = ['must', 'should', 'could'];
export const PRIORITY_INFO = { must: 'Has to happen today', should: 'Should happen', could: "If there's room" };

function stays(t, level) {
  if (t.done || t.forced) return true;
  if (level === 'full') return true;
  if (level === 'steady') return t.priority !== 'could' || t.kind === 'one';
  if (t.priority === 'must' || t.kind === 'one') return true;
  if (level === 'rough') return t.kind === 'health' || t.kind === 'person';
  return false;
}

export function sizeFor(t, level) {
  if (level === 'rough' && t.small) return { showTitle: t.small, showMinutes: Math.min(t.minutes, 25) };
  if (level === 'empty' && t.tiny) return { showTitle: t.tiny, showMinutes: Math.min(t.minutes, 5) };
  if (level === 'empty' && t.small) return { showTitle: t.small, showMinutes: Math.min(t.minutes, 15) };
  return { showTitle: t.title, showMinutes: t.minutes };
}

export function shapeDay(tasks, level) {
  const at = LEVELS.includes(level) ? level : 'full';
  const keep = [], aside = [];
  for (const t of tasks) {
    if (stays(t, at)) keep.push({ ...t, ...sizeFor(t, at) });
    else aside.push({ ...t, showTitle: t.title, showMinutes: t.minutes });
  }
  return { keep, aside };
}

export function habitText(habit, level) {
  const order = { full: ['full'], steady: ['steady', 'full'], rough: ['rough', 'steady', 'full'], empty: ['empty', 'rough', 'steady', 'full'] };
  for (const k of order[level] || order.full) if (habit[k]) return habit[k];
  return habit.name;
}
