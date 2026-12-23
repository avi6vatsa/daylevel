// Made-up data for the demo. Nobody's real plan.
import { addDays, monday } from '../shared/dates.js';
import { shownYear } from '../shared/year.js';

export function fill(s) {
  const t = s.today(), mon = monday(t), start = addDays(mon, -14);
  s.saveSettings({ name: 'Sam', setup: true });
  const g = s.addGoal({ title: 'Run 10 km without stopping', area: 'Health', finish: 'A 10 km run on the map, no walking', why: 'I want the energy back that I had at 25.', routine: 'Tuesday, Thursday and Saturday at 7 am, after a glass of water', floor: 'Shoes on and once around the block', target: 'Three runs a week', stretch: 'Three runs and a stretching session', first_step: 'Put my running shoes on' });
  s.updateGoal(g.id, { status: 'active', start });
  [[1, 'Buy shoes that fit', 1], [1, 'Run and walk for 15 minutes, twice', 1], [2, 'Three run-walks of 20 minutes', 1], [3, 'Run 2 km without stopping', 0], [3, 'Find a flat 5 km route', 0], [4, 'Ask Priya to join on Saturdays', 0], [5, 'Run 4 km without stopping', 0], [7, 'Run 5 km, any speed', 0], [9, 'Add one longer, slower run', 0], [10, 'Run 8 km', 0], [12, 'An easy week, short runs only', 0], [13, 'Run the 10 km', 0]]
    .forEach(([week, title, done]) => { const x = s.addStep(g.id, { week, title }); if (done) s.updateStep(x.id, { done: true }); });
  for (const [title, area, status] of [['Redo the home office', 'Home', 'parked'], ['Learn to cook five proper dinners', 'Joy', 'parked'], ['See my brother every month', 'Family', 'idea']]) s.addGoal({ title, area, status, look_again: status === 'parked' ? addDays(start, 91) : null });
  const next = s.goals().find(x => x.id === g.id).steps.find(x => !x.done);
  const side = s.addGoal({ title: 'Save three months of rent', area: 'Money', status: 'idea', start, finish: 'The savings account shows three months of rent', why: 'So a bad month is only a bad month.', routine: 'Every payday, before anything else', floor: 'Move 20 across', target: 'Move 200 across', stretch: 'Move 300 across', first_step: 'Open the banking app' });
  [[1, 'Open a separate savings account', 1], [2, 'Set up a payday transfer', 1], [3, 'Cancel two subscriptions', 0], [3, 'Compare phone plans', 0], [5, 'Sell the old bike', 0], [8, 'One month of rent saved', 0], [13, 'Three months of rent saved', 0]].forEach(([week, title, done]) => { const x = s.addStep(side.id, { week, title }); if (done) s.updateStep(x.id, { done: true }); });
  const add = (o, d = t) => s.addTask({ date: d, ...o });
  add({ title: 'Run 2 km without stopping', small: 'Once around the block', tiny: 'Put my running shoes on', kind: 'one', minutes: 45, goal_id: g.id, step_id: next.id });
  add({ title: 'Cook something green', small: 'Add a bag of spinach to whatever it is', kind: 'health', minutes: 40, start: 1110 });
  add({ title: 'Call my brother back', small: 'Send him a voice note', kind: 'person', minutes: 30 });
  add({ title: 'Send the invoice', priority: 'must', minutes: 15 });
  add({ title: 'Finish the slides for Thursday', small: 'Write the three headings', minutes: 90, start: 600 });
  add({ title: 'Sort the kitchen drawer', priority: 'could', minutes: 30 });
  add({ title: 'Research a new backpack', priority: 'could', minutes: 30 });
  add({ title: 'Book the dentist', minutes: 10 }, addDays(t, -1));
  s.addTask({ title: 'Return the library books' }); s.addTask({ title: 'Look up train times for March' });
  const H = [
    ['Move', 'morning', 'Run or 30 minutes of weights', '20-minute walk', 'Walk around the block', 'Stretch in bed'],
    ['Breakfast', 'morning', 'Eggs and fruit', 'Yoghurt and fruit', 'Banana', 'Glass of water'],
    ['Read', 'evening', '20 pages', '10 pages', 'Two pages', 'One paragraph'],
    ['Phone away', 'evening', 'Off at 9', 'Off at 10', 'In another room', 'Face down'],
  ].map(([name, part, full, steady, rough, empty]) => s.addHabit({ name, part, full, steady, rough, empty }));
  const past = ['steady', 'full', 'rough', 'steady', 'empty', 'full', 'steady', 'full', 'rough', 'steady', 'full', 'steady', 'full', 'steady'];
  past.forEach((level, i) => {
    const d = addDays(t, i - 14); s.setDay(d, { level });
    H.forEach((h, j) => { if ((i + j) % 4) s.toggleHabit(h.id, d, true); });
    const a = add({ title: 'Run and walk', kind: 'one' }, d); if (i % 3) s.updateTask(a.id, { done: true });
    for (let k = 0; k < 3; k++) { const x = add({ title: ['Reply to messages', 'Tidy the desk', 'Groceries'][k] }, d); s.updateTask(x.id, { done: true }); }
  });
  const m = [['Runs', '', [1, 2, 2, 3, 2, 3]], ['Hours slept a night', 'h', [6.1, 6.4, 6.2, 6.9, 7, 7.2]]];
  for (const [name, unit, v] of m) { const { id } = s.addMeasure({ name, unit }); v.forEach((x, i) => s.setReading(id, addDays(mon, (i - 6) * 7), x)); }
  const base = [5, 6, 4, 6, 7, 5, 4, 6];
  for (let w = 4; w >= 1; w--) s.saveWeek(addDays(mon, -7 * w), { scores: Object.fromEntries(s.settings().areas.map((a, i) => [a, Math.min(10, base[i] + ((w + i) % 3))])), worked: 'Running before work.', win: 'Two runs in the rain.' });
  const y = shownYear(t), [health, , family, , , money, , joy] = s.settings().areas;
  s.saveYearPage(y, 'lastyear', { worked: 'Walking to work. Cooking on Sundays.', didnt: 'Trying to change everything in January.', proudest: 'Finishing the evening course.', leaving: 'Saying yes to every invitation.' });
  s.saveYearPage(y, 'threeyears', { live: 'A flat with a balcony and morning light', travelled: 'Japan, and around Portugal by train', described: 'Calm, reliable, fun to be around' });
  s.saveYearPage(y, 'map', { [`area:${health}`]: 'Run 10 km without stopping\nIn bed by 11 on weeknights', [`area:${money}`]: 'Three months of rent saved', [`area:${family}`]: 'See my brother every month', [`area:${joy}`]: 'Cook five proper dinners' });
  s.saveYearPage(y, 'oneline', { word: 'Steady', feel: 'Calm and strong', today: 'Put my running shoes by the door' });
  s.saveYearPage(y, 'cost', { home: 14400, food: 6000, move: 1800, health: 900, trips: 2500, fun: 1500, save: 4800, earn: 36000 });
  s.saveYearPage(y, 'bingo', { b0: 'Swim in the sea', b1: 'Learn three songs on the guitar', b2: 'Visit a new city by train', b5: 'Host dinner for six', b9: 'Watch the sunrise from a hill' });
  s.saveYearPage(y, 'q1', { goal: 'Run 10 km without stopping', done: '10 km on the map, no walking' });
  const p2 = n => String(n).padStart(2, '0'), day = t.replaceAll('-', '');
  const ev = (a, b, name) => `BEGIN:VEVENT\r\nUID:${name}\r\nDTSTART:${day}T${a}00\r\nDTEND:${day}T${b}00\r\nRRULE:FREQ=DAILY\r\nSUMMARY:${name}\r\nEND:VEVENT\r\n`;
  const raw = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${ev('0900', '0930', 'Team check-in')}${ev('1300', '1400', 'Lunch with Jo')}${ev('1530', '1615', 'Dentist')}END:VCALENDAR\r\n`;
  s.run('INSERT INTO calendars (name,url,color,raw,synced) VALUES (?,?,?,?,?)', 'Sample calendar', null, '#7A6FF0', raw, Date.now());
}
