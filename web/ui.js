import { h } from './dom.js';
import { S, closeDialog } from './core.js';

const P = {
  one: 'M12 2.800c3.600 4.300 6 7.400 6 10.600a6 6 0 1 1-12 0c0-3.200 2.400-6.300 6-10.600z',
  health: 'M12 20s-7.500-4.600-7.500-10A4.200 4.200 0 0 1 12 7.400 4.200 4.200 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z',
  person: 'M9 11a3.300 3.300 0 1 0 0-6.600A3.300 3.300 0 0 0 9 11zM3 19.500c.4-3.600 2.800-5.500 6-5.500s5.600 1.900 6 5.500M16 5a3 3 0 0 1 0 5.800M17.500 14.300c2 .6 3.200 2.300 3.500 5.200',
  todo: 'M5.500 4.500h13a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1z',
  today: 'M8 3.500h8a4.500 4.500 0 0 1 4.500 4.500v8a4.500 4.500 0 0 1-4.500 4.500H8A4.500 4.500 0 0 1 3.500 16V8A4.500 4.500 0 0 1 8 3.500zM3.800 13c2.700-1.800 5.500-1.800 8.200 0s5.500 1.800 8.200 0',
  goals: 'M5 21V4M5 5c4.500-2.500 8 2.500 14 0v9c-6 2.500-9.500-2.500-14 0',
  sunday: 'M20 12a8 8 0 1 1-2.600-5.900M20 3.500V8h-4.500',
  talk: 'M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21',
  micoff: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M4 4l16 16',
  suggestions: 'M12 3.500l1.900 5.100 5.100 1.900-5.100 1.900L12 17.500l-1.900-5.100L5 10.500l5.100-1.900zM18.500 16l.8 2.200 2.200.8-2.200.8-.8 2.200-.8-2.200-2.200-.8 2.200-.8z',
  year: 'M8 3.500v3M16 3.500v3M4.500 9.500h15M6.500 5h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8.500 13.500h.01M12 13.500h.01M15.500 13.500h.01M8.500 16.500h.01M12 16.500h.01',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400zM9 19.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400z',
  check: 'M5 12.500l4.500 4.500L19 7.500', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', left: 'M14.500 5l-7 7 7 7', right: 'M9.500 5l7 7-7 7',
  more: 'M5.500 12h.01M12 12h.01M18.500 12h.01', grip: 'M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2', play: 'M8 5.500v13l10.500-6.500z', back: 'M9 7L4.500 11.500 9 16M5 11.500h9.500a5 5 0 0 1 0 10H12',
};
export const icon = (n, size = 20) => h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': ['more', 'grip'].includes(n) ? 3 : 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'icon' }, h('path', { d: P[n] }));
export const button = (label, onclick, cls = '', props = {}) => h('button', { type: 'button', class: `btn ${cls}`, onclick, ...props }, label);
export const iconButton = (name, label, onclick, props = {}) => h('button', { type: 'button', 'aria-label': label, title: label, onclick, ...props, class: `icon-btn ${props.class || ''}` }, icon(name));
export const field = (label, control, hint) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), control, hint && h('span', { class: 'hint' }, hint));
export const input = p => h('input', { type: 'text', autocomplete: 'off', ...p });
export const select = (value, options, p = {}) => h('select', { ...p, [p.init === undefined ? 'value' : 'init']: p.init ?? value }, options.map(([v, t]) => h('option', { value: v }, t)));
/** Grows with what's typed. */
export const area = p => h('textarea', { rows: 2, ...p, oninput: e => { grow(e.target); p.oninput?.(e); }, ref: el => { grow(el); p.ref?.(el); } });
const grow = el => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; };

export function sheet(title, body, { wide } = {}) {
  return h('dialog', {
    key: 'dialog', class: `sheet ${wide ? 'wide' : ''}`, 'aria-label': title, ref: el => { if (!el.open) { el.showModal(); el.querySelector('[data-first]')?.focus(); } },
    oncancel: e => { e.preventDefault(); closeDialog(); }, onmousedown: e => { e.currentTarget._out = e.target === e.currentTarget; }, onclick: e => { if (e.target === e.currentTarget && e.currentTarget._out) closeDialog(); },
  }, h('div', { class: 'sheet-in' }, h('header', {}, h('h2', {}, title), iconButton('x', 'Close', closeDialog)), body));
}
export const FILL = { full: 92, steady: 66, rough: 38, empty: 12, none: 0 };
export const tiny = (level, label) => h('span', { class: `tiny-tank ${level || 'none'}`, role: label ? 'img' : null, 'aria-label': label || null, 'aria-hidden': label ? null : 'true' }, h('i', { style: { height: `${FILL[level || 'none']}%` } }));

/** One line over time. Gaps stay gaps. */
export function line(readings, weeks, unit = '', label = '', tip = w => `Week of ${w}`) {
  const W = 300, H = 84, pad = 10, pts = weeks.map((w, i) => ({ i, w, v: readings.find(r => r.monday === w)?.value ?? null })), have = pts.filter(p => p.v !== null);
  if (!have.length) return h('p', { class: 'quiet' }, 'Nothing logged yet. The line starts with your first number.');
  const lo = Math.min(...have.map(p => p.v)), hi = Math.max(...have.map(p => p.v)), span = hi - lo || 1;
  const x = i => pad + (i * (W - 2 * pad)) / Math.max(1, weeks.length - 1), y = v => (hi === lo ? H / 2 : H - pad - ((v - lo) / span) * (H - 2 * pad));
  let d = '', pen = false; for (const p of pts) { if (p.v === null) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`; pen = true; }
  const last = have.at(-1);
  return h('svg', { class: 'line', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${label}: ${have.map(p => p.v + unit).join(', ')}` },
    h('path', { d, fill: 'none' }), have.map(p => h('circle', { cx: x(p.i), cy: y(p.v), r: p === last ? 4.5 : 2.600, class: p === last ? 'last' : '' }, h('title', {}, `${tip(p.w)}: ${p.v}${unit ? ' ' + unit : ''}`))));
}
export const firstName = () => S.settings?.name || '';
