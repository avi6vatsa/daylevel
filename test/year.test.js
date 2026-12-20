import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { pages, checkinFor, shownYear, progress, START } from '../shared/year.js';

const fresh = () => openStore(':memory:', { now: () => new Date('2026-12-21T09:00:00') });

test('the year shown is the one about to start in December', () => {
  assert.equal(shownYear('2026-12-21'), 2027); assert.equal(shownYear('2027-03-02'), 2027);
});
test('every page has unique boxes, and the four start pages exist', () => {
  const p = pages(2027, ['A', 'B']); assert.equal(new Set(p.map(x => x.id)).size, p.length);
  for (const x of p) { const k = x.groups.flatMap(g => g.fields).map(f => f.k); assert.equal(new Set(k).size, k.length, x.id); }
  for (const id of START) assert.ok(p.find(x => x.id === id), id);
  assert.equal(p.filter(x => /^[mr]\d\d$/.test(x.id)).length, 24);
});
test('the month check-in falls on the last Sunday of a month, across the new year too', () => {
  assert.deepEqual(checkinFor('2027-01-25'), { back: { year: 2027, page: 'r01' }, plan: { year: 2027, page: 'm02' } });
  assert.deepEqual(checkinFor('2027-12-20'), { back: { year: 2027, page: 'r12' }, plan: { year: 2028, page: 'm01' } });
  assert.deepEqual(checkinFor('2026-12-21'), { back: { year: 2026, page: 'r12' }, plan: { year: 2027, page: 'm01' } });
  assert.equal(checkinFor('2027-01-18'), null);
  const s = fresh(); assert.equal(s.week('2026-12-21').checkin.plan.page, 'm01'); assert.equal(s.week('2026-12-14').checkin, null);
});
test('pages save what fits and refuse what does not', () => {
  const s = fresh();
  assert.deepEqual(s.saveYearPage(2027, 'lastyear', { worked: ' Morning runs ' }), { worked: 'Morning runs' });
  s.saveYearPage(2027, 'money', { '1_in': 4200.456, '1_debts': 0 }); assert.deepEqual(s.yearPage(2027, 'money'), { '1_in': 4200.46, '1_debts': 0 });
  s.saveYearPage(2027, 'money', { '1_in': '' }); assert.deepEqual(s.yearPage(2027, 'money'), { '1_debts': 0 });
  assert.throws(() => s.saveYearPage(2027, 'money', { '1_in': 'lots' }), /amount in dollars/);
  assert.throws(() => s.saveYearPage(2027, 'nope', { a: 'b' }), /no page/);
  assert.throws(() => s.saveYearPage(2027, 'lastyear', { nope: 'b' }), /no box/);
  assert.throws(() => s.saveYearPage(2027, 'starting', { 'score:Health': 11 }), /1 to 10/);
  assert.throws(() => s.saveYearPage(1500, 'lastyear', { worked: 'x' }), /2000 to 2100/);
  s.saveYearPage(2027, 'r01', { goal: 'moving' }); s.saveYearPage(2027, 'bingo', { b3: 'Swim in the sea', b3done: true });
  assert.deepEqual(s.year(2027).pages.bingo, { b3: 'Swim in the sea', b3done: true });
  s.saveYearPage(2027, 'bingo', { b3done: false }); assert.deepEqual(s.yearPage(2027, 'bingo'), { b3: 'Swim in the sea' });
});
test('renaming an area keeps its goal map and scores', () => {
  const s = fresh(), a = s.settings().areas;
  s.saveYearPage(2027, 'map', { [`area:${a[0]}`]: 'Run 10 km' }); s.saveYearPage(2027, 'q1', { [`score:${a[0]}`]: 6 });
  s.saveSettings({ areas: ['Body', ...a.slice(1)] });
  assert.deepEqual(s.yearPage(2027, 'map'), { 'area:Body': 'Run 10 km' }); assert.deepEqual(s.yearPage(2027, 'q1'), { 'score:Body': 6 });
});
test('goal map lines become ideas once', () => {
  const s = fresh(), a = s.settings().areas[0];
  s.saveYearPage(2027, 'map', { [`area:${a}`]: '- Run 10 km\n\n2. Sleep by 11\nRun 10 km' });
  assert.deepEqual(s.ideasFromMap(2027, a), { added: 2, lines: 3 });
  assert.equal(s.ideasFromMap(2027, a).added, 0);
  assert.deepEqual(s.goals().map(g => [g.title, g.area, g.status]), [['Run 10 km', a, 'idea'], ['Sleep by 11', a, 'idea']]);
  assert.throws(() => s.ideasFromMap(2027, 'Nowhere'), /no area/);
});
test('progress counts a page as started at half full', () => {
  const p = pages(2027, ['A', 'B']).find(x => x.id === 'befeel');
  assert.equal(progress(p, { be: 'x' }).done, false); assert.equal(progress(p, { be: 'x', feel: 'y' }).done, true);
  const ppl = pages(2027, ['A']).find(x => x.id === 'people'); assert.equal(progress(ppl, {}).total, 15);
});
