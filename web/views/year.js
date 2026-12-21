import { h } from '../dom.js';
import { S, api, act, keep, typed, render, refresh, toast } from '../core.js';
import { icon, button, iconButton, field, input, area, line } from '../ui.js';
import { pages, sections, START, yearSteps, shownYear, progress, MONTHS } from '/shared/year.js';
import { readNumber } from '/shared/numbers.js';
import { askAi } from './suggestions.js';

export async function loadYear() { S.ui.year ||= shownYear(S.today); return { year: await api('GET', `/api/year/${S.ui.year}`) }; }

const url = (y, id) => `/api/year/${y}/${id}`;
const usd = n => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const STATES = [['done', 'Done'], ['moving', 'Moving'], ['stuck', 'Stuck']];

const text = (u, x, saved, one) => (one ? input : area)({ value: typed(u, x.k, saved || ''), maxlength: 2000, 'aria-label': one ? x.label : undefined, placeholder: one ? x.label : undefined, onchange: e => { if (e.target.value.trim() !== (saved || '')) keep(u, x.k, e.target.value); } });
function cash(u, x, saved) {
  return h('span', { class: 'money' }, h('i', { 'aria-hidden': 'true' }, '$'), input({ value: saved ?? '', inputmode: 'decimal', placeholder: '0', 'aria-label': x.label, onchange: e => {
    const t = e.target.value.trim(), n = readNumber(t.replace(/^\$/, ''));
    if (t === '') act('PATCH', u, { [x.k]: null }); else if (n !== null) act('PATCH', u, { [x.k]: n }); else { toast('Type an amount in dollars, or leave it empty.'); e.target.value = saved ?? ''; }
  } }));
}
function box(u, data, x) {
  const saved = data[x.k];
  if (x.kind === 'money') return field(x.label, cash(u, x, saved), x.hint);
  if (x.kind === 'state') return h('fieldset', { class: 'state', key: x.k }, h('legend', {}, x.label), STATES.map(([v, t]) => h('button', { type: 'button', class: `btn ${saved === v ? 'primary' : ''}`, 'aria-pressed': saved === v ? 'true' : 'false', onclick: () => act('PATCH', u, { [x.k]: saved === v ? null : v }) }, t)));
  return field(x.label, text(u, x, saved), x.hint);
}
const scores = (u, data, gr) => h('div', { class: 'sliders' }, gr.fields.map((x, i) => { const v = data[x.k]; return h('label', { key: x.k }, h('span', {}, x.label), h('input', { type: 'range', min: 0, max: 10, value: v ?? 0, style: { '--i': i, '--v': v ?? 0 }, oninput: e => e.target.style.setProperty('--v', e.target.value), onchange: e => act('PATCH', u, { [x.k]: +e.target.value || null }) }), h('output', {}, v ?? '–')); }));

function map(y, u, data, gr) {
  const send = async (e, x) => {
    const words = e.currentTarget.closest('.mapbox').querySelector('textarea').value;
    try { await api('PATCH', u, { [x.k]: words }); const r = await api('POST', `/api/year/${y}/map/ideas`, { area: x.label }); toast(r.added ? `Added ${r.added} to your goal ideas.` : r.lines ? 'Those are already in Goals.' : 'Write something first, one goal per line.'); await refresh(); }
    catch (err) { toast(err.message); }
  };
  return h('div', { class: 'ygrid' }, gr.fields.map(x => h('div', { class: 'mapbox', key: x.k }, box(u, data, x), button([icon('goals', 16), 'Add to Goals'], e => send(e, x), 'small ghost'))));
}
function cost(u, data, gr) {
  const total = gr.fields.reduce((a, x) => a + (data[x.k] || 0), 0);
  return [h('div', { class: 'ygrid four' }, gr.fields.map(x => box(u, data, x))), h('p', { class: 'ytotal' }, `The life you want costs ${usd(total)} a year.`, data.earn != null && total > 0 ? (data.earn >= total ? ' You already earn enough for it.' : ` That's ${usd(total - data.earn)} more than you earn now.`) : '')];
}
function table(u, data) {
  const cols = [['in', 'Income'], ['spent', 'Spent'], ['saved', 'Saved or invested'], ['assets', 'Assets'], ['debts', 'Debts']];
  const nw = i => (data[`${i}_assets`] == null && data[`${i}_debts`] == null ? null : (data[`${i}_assets`] || 0) - (data[`${i}_debts`] || 0));
  const short = MONTHS.map(m => m.slice(0, 3)), pts = short.map((m, i) => ({ monday: m, value: nw(i + 1) })).filter(p => p.value !== null);
  return [h('div', { class: 'scroll-x' }, h('table', { class: 'ytable' }, h('thead', {}, h('tr', {}, h('th', {}, 'US dollars'), cols.map(([, t]) => h('th', { key: t }, t)), h('th', {}, 'Net worth'))),
    h('tbody', {}, MONTHS.map((m, i) => h('tr', { key: m }, h('th', {}, short[i]), cols.map(([c, t]) => h('td', { key: c }, cash(u, { k: `${i + 1}_${c}`, label: `${m}, ${t.toLowerCase()}` }, data[`${i + 1}_${c}`]))), h('td', { class: 'nw' }, nw(i + 1) === null ? '' : usd(nw(i + 1)))))))),
    h('h3', {}, 'Net worth'), line(pts, short, '', 'Net worth in US dollars', m => m)];
}
function people(u, data, gr) {
  const used = Array.from({ length: 12 }, (_, i) => ['name', 'how', 'when'].some(c => data[`p${i}${c}`])), rows = Math.min(12, Math.max(3, used.lastIndexOf(true) + 2));
  const fs = gr.fields;
  return h('div', { class: 'prows' }, h('div', { class: 'prow head', 'aria-hidden': 'true' }, h('b', {}, 'Person'), h('b', {}, "How I'll show up for them"), h('b', {}, 'How often, or when')),
    Array.from({ length: rows }, (_, i) => h('div', { class: 'prow', key: i }, fs.slice(i * 3, i * 3 + 3).map(x => text(u, x, data[x.k], true)))));
}
function bingo(u, data) {
  const done = Array.from({ length: 24 }, (_, i) => data[`b${i}done`]).filter(Boolean).length;
  return [h('p', { class: 'ytotal' }, `${done} of 24 done.`), h('div', { class: 'bingo-grid' }, Array.from({ length: 25 }, (_, c) => {
    if (c === 12) return h('div', { class: 'sq free', key: 'free' }, 'Free');
    const i = c < 12 ? c : c - 1, on = !!data[`b${i}done`], k = `b${i}`;
    return h('div', { class: `sq ${on ? 'on' : ''}`, key: k }, area({ value: typed(u, k, data[k] || ''), rows: 2, maxlength: 200, placeholder: 'Something small', 'aria-label': `Square ${i + 1}`, onchange: e => { if (e.target.value.trim() !== (data[k] || '')) keep(u, k, e.target.value); } }),
      iconButton('check', on ? `Square ${i + 1}: not done yet` : `Square ${i + 1}: done`, () => act('PATCH', u, { [`b${i}done`]: !on }), { class: on ? 'on' : '', 'aria-pressed': on ? 'true' : 'false' }));
  }))];
}

/** One page of the year planner. The Sunday review draws month pages with this too. */
export function drawPage(y, p, data = {}) {
  const u = url(y, p.id);
  const group = gr => gr.scores ? scores(u, data, gr) : gr.map ? map(y, u, data, gr) : gr.cost ? cost(u, data, gr) : gr.table ? table(u, data) : gr.rows ? people(u, data, gr) : gr.bingo ? bingo(u, data)
    : h('div', { class: `ygrid ${gr.three ? 'three' : ''}` }, gr.fields.map(x => box(u, data, x)));
  return h('section', { class: `ypage ${p.view ? `v-${p.view}` : ''}`, id: `y-${p.id}`, key: `${y}-${p.id}` },
    h('header', {}, h('h2', {}, p.title), p.lead && h('p', { class: 'hint' }, p.lead)),
    p.groups.map((gr, i) => h('div', { class: 'ygroup', key: i }, gr.title && h('h3', {}, gr.title), group(gr))));
}

export function year() {
  const Y = S.data.year; if (!Y) return null;
  const y = Y.year, list = pages(y, S.settings.areas), data = id => Y.pages[id] || {}, sec = S.ui.ysec || 'start';
  const starts = START.map(id => list.find(p => p.id === id)), ready = starts.filter(p => progress(p, data(p.id)).done).length;
  const shift = n => { S.ui.year = y + n; refresh(); };
  const rest = yearSteps(S.today, y).ids.filter(id => !START.includes(id)).map(id => list.find(p => p.id === id)).filter(Boolean);
  const step = (p, n) => { const pr = progress(p, data(p.id)); return h('li', { key: p.id, class: pr.done ? 'done' : '' }, h('i', {}, pr.done ? icon('check', 18) : n), h('div', {}, h('b', {}, p.title), h('small', {}, `${pr.filled} of ${pr.total} filled in`)), button(pr.done ? 'Look again' : 'Start', () => open(p.section, p.id), pr.done ? 'small ghost' : 'small primary')); };
  const open = (s, id) => { document.activeElement?.blur(); S.ui.ysec = s; if (/^[qmr]\d/.test(id || '')) S.ui.yq = Math.ceil((id[0] === 'q' ? +id.slice(1) * 3 : +id.slice(1)) / 3); render(); setTimeout(() => (id ? document.getElementById(`y-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : window.scrollTo({ top: 0 })), 30); };
  const thisQ = +S.today.slice(0, 4) === y ? Math.ceil(+S.today.slice(5, 7) / 3) : 1, q = S.ui.yq || thisQ;
  const body = sec === 'start'
    ? h('section', { class: 'ypage start', key: 'start' }, h('h2', {}, `Set up ${y}`), h('p', {}, 'Look back once. Decide who you want to be. Then check in every month. Short on time? These four make a working plan.'),
      h('ol', { class: 'ystart' }, starts.map((p, i) => step(p, i + 1))),
      h('h3', { class: 'ystart-more' }, 'Then the rest of the year'), h('p', {}, 'Where you start, who you are becoming, this quarter and this month, money, health, people, trips, play and a bingo card. One page at a time; your AI can go through them with you.'),
      h('ol', { class: 'ystart' }, rest.map((p, i) => step(p, starts.length + i + 1))),
      h('p', { class: 'hint' }, 'After that, each quarter gets one goal. On the last Sunday of each month, your review adds a short look back and a plan for the month ahead.'))
    : sec === 'quarters'
      ? [h('div', { class: 'seg yq', role: 'group', 'aria-label': 'Quarter', key: 'yq' }, [1, 2, 3, 4].map(n => h('button', { type: 'button', key: n, class: n === q ? 'on' : '', 'aria-pressed': n === q ? 'true' : 'false', onclick: () => { S.ui.yq = n; render(); } }, `Q${n}`))),
        ...list.filter(p => p.id === `q${q}`).map(p => drawPage(y, p, data(p.id))),
        ...[1, 2, 3].map(k => { const m = q * 3 - 3 + k, mm = String(m).padStart(2, '0'); return h('div', { class: 'ymonth', key: `m${m}` }, ['m', 'r'].map(c => drawPage(y, list.find(p => p.id === `${c}${mm}`), data(`${c}${mm}`)))); })]
      : list.filter(p => p.section === sec).map(p => drawPage(y, p, data(p.id)));
  return [h('header', { class: 'top' }, h('div', {}, h('p', { class: 'hi' }, 'Year planner', h('span', { class: 'dots', role: 'img', 'aria-label': `${ready} of 4 start pages done` }, starts.map(p => h('i', { key: p.id, class: progress(p, data(p.id)).done ? 'on' : '' })))),
    h('h1', { class: 'range' }, iconButton('left', 'Year before', () => shift(-1)), String(y), iconButton('right', 'Year after', () => shift(1)))), button([icon('suggestions', 18), 'Ask your AI'], () => askAi('year', `${y}-01-01`), 'ai')),
    h('div', { class: 'seg ytabs', role: 'group', 'aria-label': 'Parts of the year' }, sections(y).map(([id, t]) => h('button', { type: 'button', key: id, class: id === sec ? 'on' : '', 'aria-pressed': id === sec ? 'true' : 'false', onclick: () => open(id) }, t))),
    h('div', { class: 'ybody', key: `${y}-${sec}` }, body)];
}
