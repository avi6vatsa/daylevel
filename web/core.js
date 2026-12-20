import { mount } from './dom.js';
import { today } from '/shared/dates.js';

export const S = { route: 'today', date: today(), today: today(), settings: null, suggestions: [], data: {}, ui: {}, dialog: null, offline: false };
const drafts = new Map();
let view = () => null, paint = null, loaders = {}, hold = false, waiting = false;

export function setup(root, v, l) { paint = mount(root); view = v; loaders = l; }
export function render() { if (hold) { waiting = true; return; } document.body.dataset.level = S.route === 'today' ? S.data.day?.level || 'none' : 'none'; paint(view()); }
/** Keep the page still while something is being dragged. */
export function pause(on) { hold = on; if (!on && waiting) { waiting = false; render(); } }

export async function api(method, url, body) {
  let r;
  try { r = await fetch(url, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { S.offline = true; throw Object.assign(new Error('Daylevel has stopped running. Start it again, then carry on here.'), { offline: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'That did not work. Try again.');
  return j;
}
/** What to show in a text box: anything typed but not saved yet wins over the saved text. */
export const typed = (url, field, saved) => drafts.get(`${url} ${field}`)?.value ?? saved;
/** Save a text box. The words are kept, and sent again, until they're really saved. */
export async function keep(url, field, value) { drafts.set(`${url} ${field}`, { url, field, value }); if (await flush()) await refresh(); else render(); }
async function flush() {
  for (const [k, d] of [...drafts]) {
    if (d.bad) continue;
    try { await api('PATCH', d.url, { [d.field]: d.value }); if (drafts.get(k) === d) drafts.delete(k); }
    catch (e) { toast(e.offline ? "Not saved yet: Daylevel has stopped. Your words are kept here." : e.message); if (e.offline) return false; d.bad = true; }
  }
  return true;
}
/** Let go of the box being typed in, so it saves to the page it belongs to. */
const leaveBox = () => { const a = document.activeElement; if (a && a !== document.body) a.blur(); };
const typing = () => { const a = document.activeElement; return a?.matches?.('textarea, input:not([type=radio], [type=checkbox], [type=range])') && !!a.closest('main'); };
let turn = 0;
export async function refresh() {
  const mine = ++turn, route = S.route;
  try {
    const [st, data] = await Promise.all([api('GET', '/api/state'), loaders[route]?.() ?? {}]);
    if (mine !== turn || route !== S.route) return;
    // A new day starts once you stop typing in the old one.
    const late = S.date === S.today && st.today !== S.today && route === 'today';
    if (late && !typing()) { S.date = st.today; S.today = st.today; return refresh(); }
    Object.assign(S, { settings: st.settings, suggestions: st.suggestions, setup: st.setup, today: late ? S.today : st.today, data, offline: false });
    const unsaved = drafts.size;
    if (unsaved && await flush() && drafts.size < unsaved) return refresh();
  } catch (e) { if (mine !== turn) return; if (!e.offline) toast(e.message); }
  render();
}
/** Make a change, then show the result. Returns undefined if it failed (the person has been told why). */
export async function act(method, url, body) {
  try { const r = await api(method, url, body); await refresh(); return r ?? true; } catch (e) { toast(e.message); await refresh(); return undefined; }
}
export function go(route, date) {
  leaveBox();
  S.route = route; S.data = {}; S.ui = {}; S.dialog = null; if (date) S.date = date;
  const hash = route === 'today' ? (S.date === S.today ? '#today' : `#today/${S.date}`) : `#${route}`;
  if (location.hash !== hash) history.pushState(null, '', hash);
  window.scrollTo(0, 0); return refresh();
}
export function readHash() {
  const [r, d] = location.hash.slice(1).split('/');
  if (r && !['today', 'goals', 'year', 'sunday', 'suggestions', 'settings'].includes(r)) return false; // such as the skip link
  leaveBox(); S.route = r || 'today';
  S.date = r === 'today' && /^\d{4}-\d\d-\d\d$/.test(d || '') ? d : S.today; S.data = {}; S.ui = {}; return true;
}
export function listen() {
  let t; const soon = () => { clearTimeout(t); t = setTimeout(refresh, 120); };
  // Only the tab being looked at stays connected: browsers allow few connections to one place.
  let es = null;
  const connect = () => { if (es || document.hidden) return; es = new EventSource('/api/live'); es.onmessage = soon; es.onopen = soon; es.onerror = () => { if (es?.readyState === 2) { es.close(); es = null; setTimeout(connect, 1500); } soon(); }; };
  connect();
  window.addEventListener('popstate', () => { if (readHash()) refresh(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { es?.close(); es = null; } else connect(); });
  window.addEventListener('beforeunload', e => { leaveBox(); if (drafts.size) e.preventDefault(); });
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
