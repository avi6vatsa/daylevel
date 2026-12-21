// What the year planner holds, page by page. The store checks against this and the browser draws from it.
import { addDays } from './dates.js';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const KINDS = ['text', 'money', 'score', 'done', 'state'];
export const START = ['lastyear', 'threeyears', 'map', 'oneline'];
/** The rest of the year planner, in the order to fill it in after the core plan: only this quarter and this month. */
export function yearSteps(today, y) {
  const [ty, tm] = today.split('-').map(Number), m = ty < y ? 1 : ty > y ? 12 : tm, q = Math.ceil(m / 3);
  return { month: m, ids: ['starting', 'befeel', 'oldnext', 'standards', 'oneline', `q${q}`, `m${String(m).padStart(2, '0')}`, 'cost', 'money', 'health', 'people', 'trips', 'play', 'bingo'] };
}
export const sections = y => [['start', 'Start here'], ['back', String(y - 1)], ['who', 'Who'], ['goals', 'Goals'], ['life', 'Life'], ['quarters', 'Quarters'], ['review', 'Review']];
const p2 = n => String(n).padStart(2, '0');

const f = (k, label, hint, kind = 'text') => ({ k, label, hint, kind });
const money = (k, label, hint) => f(k, label, hint, 'money');
const scores = areas => ({ title: 'Score each area', scores: true, fields: areas.map(a => f(`score:${a}`, a, undefined, 'score')) });
const g = (fields, title, more) => ({ title, fields, ...more });

/** In December you're planning the year ahead. */
export const shownYear = d => +d.slice(0, 4) + (d.slice(5, 7) === '12' ? 1 : 0);
/** The Sunday review on the last Sunday of a month also looks back at that month and plans the next. */
export function checkinFor(mon) {
  const sun = addDays(mon, 6), next = addDays(sun, 7);
  if (sun.slice(0, 7) === next.slice(0, 7)) return null;
  return { back: { year: +sun.slice(0, 4), page: `r${sun.slice(5, 7)}` }, plan: { year: +next.slice(0, 4), page: `m${next.slice(5, 7)}` } };
}

export function monthPlan(m) {
  return { id: `m${p2(m)}`, section: 'quarters', title: `${MONTHS[m - 1]}: the plan`, groups: [g([f('doneWhen', 'This month is done when'), f('steps', 'Three steps'), f('health', 'Health'), f('people', 'People'), f('money', 'Money'), f('stop', 'Stop or hand over'), f('fun', 'Something fun')])] };
}
export function monthBack(m) {
  return { id: `r${p2(m)}`, section: 'quarters', title: `${MONTHS[m - 1]}: look back`, groups: [g([f('worked', 'What worked'), f('didnt', "What didn't"), f('moment', 'A moment to remember'), f('handled', 'Something I handled well'), f('helped', 'Who I helped, who helped me'), f('energy', 'What gave me energy'), f('drained', 'What drained me'), f('learned', 'What I learned')]), g([f('goal', 'The goal is', undefined, 'state'), f('next', 'Because, and so next month I will')])] };
}

export function pages(y, areas) {
  const last = y - 1;
  const list = [
    { id: 'months', section: 'back', title: `${last}, month by month`, lead: 'One highlight each. Your photos and calendar remember more than you do.', groups: [g(MONTHS.map((m, i) => f(`mo${i + 1}`, m)), null, { three: true })] },
    { id: 'lastyear', section: 'back', title: `${last} on a page`, groups: [g([f('worked', 'What worked', 'The few things behind most of the results.'), f('didnt', "What didn't", 'The effort that led nowhere.'), f('hardest', 'Hardest thing I did', 'Proof of what you can carry.'), f('proudest', "What I'm proudest of", 'It shows what you value most.'), f('learned', 'What I learned about myself', 'Patterns a plan has to work with.'), f('showed', 'Who showed up for me', 'The people worth investing in.'), f('repeat', `If ${last} repeated itself exactly, how would I feel?`, 'Anything short of great means something has to change.'), f('leaving', "What I'm leaving behind", 'Naming it makes room for what comes next.')])] },
    { id: 'starting', section: 'back', title: "Where I'm starting", lead: "Score each area from 1 to 10. You'll score again each quarter.", groups: [scores(areas), g([f('high', "Highest area. What's holding it up?"), f('low', 'Lowest area. What would move it one point?'), f('lift', 'The area that would lift the others')])] },
    { id: 'threeyears', section: 'who', title: 'Three years on', lead: `Write it as if it's already December ${y + 2}.`, groups: [g([f('live', 'I live in', 'The city and the kind of home. Where you live shapes every day.'), f('travelled', 'I have travelled to', 'Where you go shows what you value: rest, adventure, people.'), f('own', 'I own', 'The home, business or assets that give you freedom.'), f('studied', 'I have studied', 'The skills the future you needed to learn.'), f('met', 'I have met', 'People only the future you would be in a room with.'), f('tried', 'I have tried', 'The experiments that took some nerve.'), f('stopped', 'I stopped', 'What you dropped to make room. Often the key box.'), f('started', 'I started', 'The habits and projects that got you there.'), f('described', 'People describe me as', 'Who you became, in other people\'s words.'), f('achievement', 'My biggest achievement is', 'The one result that made the three years worth it.')])] },
    { id: 'befeel', section: 'who', title: 'Be, feel, do, have', lead: 'Who you are being comes first. The rest follows from it.', groups: [g([f('be', 'Who I want to be'), f('feel', 'How I want to feel'), f('do', "What I'll do"), f('have', "What I'll have")])] },
    { id: 'oldnext', section: 'who', title: 'Old me, next me', lead: 'Fill in the old side first, then write what takes its place.', groups: [g([f('oldHabits', 'Habits'), f('oldBeliefs', 'Beliefs'), f('oldComforts', 'Comforts')], 'Old me'), g([f('newHabits', "Habits I'm starting"), f('newBeliefs', 'What I believe instead'), f('discomfort', "Discomfort I'll lean into")], 'Next me')] },
    { id: 'standards', section: 'who', title: `Standards for ${y}`, groups: [g([f('standards', 'Standards', 'What I expect of myself, whoever is watching.'), f('discipline', 'Discipline', "What I do even when I don't feel like it."), f('mindset', 'Mindset', 'How I talk to myself when it goes wrong.'), f('respect', 'Self-respect', 'What I no longer accept.'), f('growth', 'Growth', 'How I keep learning.'), f('life', 'Life', 'How I protect rest, people and fun.'), f('identity', 'Identity', 'I am someone who...')])] },
    { id: 'map', section: 'goals', title: 'Goal map', lead: 'What you want in each area by December, one per line. The more exact it is, the easier it is to start.', groups: [g(areas.map(a => f(`area:${a}`, a)), null, { map: true })] },
    { id: 'oneline', section: 'goals', title: 'The year in one line', groups: [g([f('word', `One word for ${y}`), f('feel', 'How I want it to feel'), f('headline', 'The headline someone writes about my year'), f('matters', 'What matters most')]), g([f('start', 'Start'), f('stop', 'Stop'), f('handover', 'Hand over'), f('teach', 'Who can teach me'), f('honest', 'Who keeps me honest'), f('help', "Who I'll help")]), g([f('byDec', 'By December'), f('byJun', 'By June'), f('byMar', 'By the end of March'), f('byJan', 'By the end of January'), f('today', 'Today')], 'Work back to today')] },
    { id: 'cost', section: 'life', title: 'What my life costs', lead: 'Price the life you want this year, in US dollars. The total is your money goal.', view: 'cost', groups: [g([money('home', 'Home'), money('food', 'Food'), money('move', 'Getting around'), money('health', 'Health'), money('learn', 'Learning'), money('trips', 'Trips'), money('fun', 'Fun'), money('give', 'Giving'), money('save', 'Saving and investing'), money('other', 'Everything else')], null, { cost: true }), g([money('earn', 'What I earn now, per year'), f('gap', 'The gap, and one way to close it')])] },
    { id: 'money', section: 'life', title: 'Money by month', lead: "Net worth is assets minus debts. Leave a month empty if you didn't check.", view: 'money', groups: [g(MONTHS.flatMap((_, i) => ['in', 'spent', 'saved', 'assets', 'debts'].map(c => money(`${i + 1}_${c}`, `${MONTHS[i]} ${c}`))), null, { table: true }), g([f('rules', "Rules I'm setting for my money"), f('cut', 'To cut, raise or renegotiate')])] },
    { id: 'health', section: 'life', title: 'Health', groups: [g([f('body', 'Body', 'What I want it to be able to do.'), f('mind', 'Mind', 'Sleep, calm, focus.'), f('heart', 'Heart', 'Love, friendship, joy.'), f('spirit', 'Spirit', 'Study, practice, service.')]), g([f('meals', "Meals I'll always eat"), f('movement', 'Movement I enjoy'), f('checkups', 'Check-ups to book'), f('energy', 'Gives me energy'), f('drains', 'Drains me'), f('swaps', 'This swaps for that')])] },
    { id: 'people', section: 'life', title: 'People', view: 'people', groups: [g(Array.from({ length: 12 }, (_, i) => [f(`p${i}name`, `Person ${i + 1}`), f(`p${i}how`, `Person ${i + 1}: how I'll show up`), f(`p${i}when`, `Person ${i + 1}: how often, or when`)]).flat(), null, { rows: 12 }), g([f('meet', "People I'd like to meet"), f('dates', "Dates I mustn't miss"), f('ask', "Help I've been meaning to ask for")])] },
    { id: 'trips', section: 'life', title: 'Trips', groups: [...[['solo', 'Solo'], ['group', 'With friends or family'], ['couple', 'As a couple']].map(([k, t]) => g([f(`${k}Where`, 'Where'), f(`${k}When`, 'When'), money(`${k}Budget`, 'Budget'), f(`${k}Who`, 'Who with'), f(`${k}Book`, 'Book by'), f(`${k}Great`, 'What would make it great')], t)), g([f('longList', 'Places on the long list')])] },
    { id: 'play', section: 'life', title: 'Play and rest', groups: [g([f('make', 'A hobby that makes something'), f('move', 'A hobby that moves me'), f('social', 'A hobby with other people'), f('pays', 'A hobby that could pay'), f('tryOnce', 'To try once', "What you've tried and how it felt."), f('free', 'Free things that fill me up'), f('rest', "Rest I'm booking now", 'Days off, evenings, a full week.')])] },
    { id: 'bingo', section: 'life', title: `${y} bingo`, lead: "Twenty-four small adventures. Tick each one when it's done.", view: 'bingo', groups: [g(Array.from({ length: 24 }, (_, i) => [f(`b${i}`, `Square ${i + 1}`), f(`b${i}done`, `Square ${i + 1} done`, undefined, 'done')]).flat(), null, { bingo: true }), g([f('prize', 'My prize for a full card')])] },
  ];
  for (let q = 1; q <= 4; q++) {
    const ms = [q * 3 - 2, q * 3 - 1, q * 3];
    list.push({ id: `q${q}`, section: 'quarters', quarter: q, title: `Quarter ${q}`, lead: `${MONTHS[ms[0] - 1]} to ${MONTHS[ms[2] - 1]}`, groups: [g([f('goal', 'The one goal'), f('done', 'Done looks like'), f('no', "What I'm saying no to")]), g(ms.map(m => f(`ms${m}`, `${MONTHS[m - 1]} milestone`)), 'Milestones'), scores(areas), g([f('changed', 'What changed since the last time I scored this')])] });
    for (const m of ms) list.push({ ...monthPlan(m), quarter: q }, { ...monthBack(m), quarter: q });
  }
  list.push({ id: 'review', section: 'review', title: 'The year in review', groups: [scores(areas), g([f('said', "What I said I'd do, and did"), f('unplanned', 'What I did that I never planned'), f('hardest', 'The hardest part'), f('best', 'The best part'), f('became', 'Who I became'), f('carry', `What goes with me into ${y + 1}`)])] });
  return list;
}
export const fieldsOf = page => page.groups.flatMap(x => x.fields);
const has = v => v !== undefined && v !== null && v !== '' && v !== false;
/** A page counts as started once half its boxes have something in them. People and bingo count only their names. */
export function progress(page, data = {}) {
  const fs = fieldsOf(page).filter(x => x.kind !== 'done' && !/^p\d+(how|when)$/.test(x.k));
  const n = fs.filter(x => has(data[x.k])).length;
  return { filled: n, total: fs.length, done: n * 2 >= fs.length && n > 0 };
}
