import { mount } from './dom.js';
import { today } from '/shared/dates.js';

export const S = { route: 'today', date: today(), today: today(), settings: null, suggestions: [], data: {}, ui: {}, dialog: null };
let view = () => null, paint = null, loaders = {}, hold = false, waiting = false;

export function setup(root, v, l) { paint = mount(root); view = v; loaders = l; }
export function render() { if (hold) { waiting = true; return; } document.body.dataset.level = S.route === 'today' ? S.data.day?.level || 'none' : 'none'; paint(view()); }
/** Keep the page still while something is being dragged. */
export function pause(on) { hold = on; if (!on && waiting) { waiting = false; render(); } }

export async function api(method, url, body) {
  let r;
  try { r = await fetch(url, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error('Daylevel has stopped running. Start it again, then carry on here.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'That did not work. Try again.');
  return j;
}
let turn = 0;
export async function refresh() {
  const mine = ++turn, route = S.route;
  try {
    const [st, data] = await Promise.all([api('GET', '/api/state'), loaders[route]?.() ?? {}]);
    if (mine !== turn || route !== S.route) return;
    if (S.date === S.today && st.today !== S.today && route === 'today') { S.date = st.today; S.today = st.today; return refresh(); }
    Object.assign(S, { settings: st.settings, suggestions: st.suggestions, today: st.today, data, offline: false });
  } catch (e) { if (mine !== turn) return; if (!S.settings) S.offline = true; toast(e.message); }
  render();
}
/** Make a change, then show the result. Returns undefined if it failed (the person has been told why). */
export async function act(method, url, body) {
  try { const r = await api(method, url, body); await refresh(); return r ?? true; } catch (e) { toast(e.message); await refresh(); return undefined; }
}
export function go(route, date) {
  S.route = route; S.data = {}; S.ui = {}; S.dialog = null; if (date) S.date = date;
  const hash = route === 'today' ? (S.date === S.today ? '#today' : `#today/${S.date}`) : `#${route}`;
  if (location.hash !== hash) history.pushState(null, '', hash);
  window.scrollTo(0, 0); return refresh();
}
export function readHash() {
  const [r, d] = location.hash.slice(1).split('/');
  S.route = ['today', 'goals', 'sunday', 'suggestions', 'settings'].includes(r) ? r : 'today';
  S.date = r === 'today' && /^\d{4}-\d\d-\d\d$/.test(d || '') ? d : S.today; S.data = {}; S.ui = {};
}
export function listen() {
  let t; const soon = () => { clearTimeout(t); t = setTimeout(refresh, 120); };
  const es = new EventSource('/api/live'); es.onmessage = soon;
  let lost = false; es.onerror = () => { lost = true; }; es.onopen = () => { if (lost) { lost = false; soon(); } };
  window.addEventListener('popstate', () => { readHash(); refresh(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(); });
  setInterval(render, 60000);
}

let gone;
export function toast(text, undo) {
  const box = document.getElementById('toast'); clearTimeout(gone); box.textContent = '';
  const s = document.createElement('span'); s.textContent = text; box.append(s);
  if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { box.className = ''; undo(); }; box.append(b); }
  box.hidePopover?.(); box.showPopover?.(); // back on top, even over an open dialog
  box.className = 'show'; gone = setTimeout(() => { box.className = ''; }, undo ? 7000 : 5000);
}
export async function copy(text, done = 'Copied.') {
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch { const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); toast(ok ? done : "Couldn't copy. Select the text and copy it yourself."); }
}
export function dialog(build) { S.dialog = build; render(); }
export const closeDialog = () => { S.dialog = null; render(); };
