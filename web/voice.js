// The Talk panel: a live voice call with OpenAI, set up through this computer so the key never reaches the page.
// What the voice changes arrives as cards. Nothing is saved until the person keeps one.
import { h } from './dom.js';
import { S, api, render, go, toast, refresh } from './core.js';
import { icon, button, iconButton, field, input, select } from './ui.js';
import { change } from './views/suggestions.js';

let heardAt = 0;
const V = { open: false, state: 'off', status: null, lines: [], cards: [], muted: false, error: '', typed: '' };
export const voiceState = V;
let pc = null, dc = null, mic = null, call = null, out = null, ctx = null, meter = 0, quiet = null, cap = null, ping = null, partial = '', attempt = 0, busy = false, again = false;
const SCREENS = ['today', 'goals', 'year', 'sunday', 'suggestions', 'settings'];
const SILENT_MS = 4 * 60 * 1000;
// Where the tour can point. Each name matches a part listed in the voice's instructions.
const PARTS = { tank: '.tank-card', one: 'section.one', day: '.timeline', habits: 'section.habits', health: '.lists .pair', main: '.goal-hero, .map, .match', ideas: '.park, .collect', tabs: '.ytabs', start: '.ypage.start, .ytabs', steps: '.review', list: '.suggestion, .nothing', ai: '#ai', calendars: '#calendars', voice: '#voice' };

export async function loadVoice() { try { V.status = await api('GET', '/api/voice'); } catch { /* shown when it matters */ } return V.status; }
export async function openTalk() { V.open = true; V.error = ''; render(); if (!V.status) { await loadVoice(); render(); } }
const say = (who, text) => { V.lines.push({ who, text }); V.lines = V.lines.slice(-8); render(); requestAnimationFrame(() => { const el = document.querySelector('.captions'); if (el) el.scrollTop = el.scrollHeight; }); };
const send = m => { if (dc?.readyState === 'open') dc.send(JSON.stringify(m)); };
/** Ask for an answer, or, while the voice is still talking, as soon as it stops. */
const answer = () => { if (busy) again = true; else { busy = true; send({ type: 'response.create' }); } };
const tell = text => { send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } }); answer(); };
const nudge = () => { clearTimeout(quiet); quiet = setTimeout(() => end('The call ended after a few quiet minutes.'), SILENT_MS); };

export async function start() {
  if (V.state === 'starting' || V.state === 'live') return;
  const mine = ++attempt, gone = () => mine !== attempt || V.state !== 'starting';
  V.state = 'starting'; V.error = ''; V.lines = []; V.cards = []; busy = again = false; render();
  let m;
  try { m = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { return gone() || fail('Daylevel needs your microphone for voice. Allow it in the browser, then try again.'); }
  if (gone()) return m.getTracks().forEach(t => t.stop()); // they closed the panel while the browser was asking
  mic = m;
  try {
    pc = new RTCPeerConnection();
    out = new Audio(); out.autoplay = true;
    pc.ontrack = e => { out.srcObject = e.streams[0]; level(e.streams[0]); };
    mic.getTracks().forEach(t => pc.addTrack(t, mic));
    dc = pc.createDataChannel('oai-events');
    dc.onmessage = e => { try { heard(JSON.parse(e.data)); } catch { /* not for us */ } };
    dc.onopen = () => { if (mine !== attempt) return; V.state = 'live'; render(); answer(); nudge(); ping = setInterval(() => call && api('POST', '/api/voice/alive', { call }).catch(() => end('The call ended.')), 60000); };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc?.connectionState) && V.state === 'live') end('The call dropped. Start again when you\'re ready.'); };
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
    let r;
    try { r = await api('POST', '/api/voice/call', { sdp: offer.sdp, screen: S.settings && (S.settings.setup || S.suggestions.length) ? S.route : 'welcome' }); }
    catch (e) { return gone() || fail(e.message); }
    if (gone()) { fetch('/api/voice/end', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ call: r.call }), keepalive: true }).catch(() => {}); return; }
    call = r.call; cap = setTimeout(() => end('Calls stop after 30 minutes. Start a new one to carry on.'), r.cap - 5000);
    await pc.setRemoteDescription({ type: 'answer', sdp: r.sdp });
  } catch { if (!gone()) fail('Voice could not start in this browser. Try again.'); }
}
function fail(msg) { hangUp(); V.state = 'off'; V.error = msg; render(); return true; }
function hangUp() {
  attempt++; clearTimeout(quiet); clearTimeout(cap); clearInterval(ping); cancelAnimationFrame(meter); ctx?.close().catch(() => {});
  try { dc?.close(); } catch { /* gone */ } try { pc?.close(); } catch { /* gone */ }
  mic?.getTracks().forEach(t => t.stop()); if (out) out.srcObject = null;
  if (call) fetch('/api/voice/end', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ call }), keepalive: true }).then(() => refresh()).catch(() => {});
  pc = dc = mic = call = out = ctx = null; V.muted = false; V.talking = ''; partial = ''; busy = again = false;
}
export function end(note) {
  if (V.state === 'off') return; hangUp(); V.state = 'off';
  const open = V.cards.filter(c => c.state === 'waiting' && S.suggestions.some(s => s.id === c.id)).length;
  if (note || open) toast([note, open && `${open} ${open === 1 ? 'card was' : 'cards were'} not kept, so nothing changed there.`].filter(Boolean).join(' '));
  V.cards = []; render();
}
globalThis.window?.addEventListener('pagehide', () => { if (call) hangUp(); });

/** Move the orb with the voice's loudness. */
function level(stream) {
  try {
    ctx = new AudioContext(); const an = ctx.createAnalyser(), buf = new Uint8Array(32); an.fftSize = 64;
    ctx.createMediaStreamSource(stream).connect(an);
    const tick = () => { an.getByteFrequencyData(buf); const v = buf.reduce((a, b) => a + b, 0) / (buf.length * 255); document.querySelector('.orb')?.style.setProperty('--lvl', v.toFixed(3)); meter = requestAnimationFrame(tick); };
    tick();
  } catch { /* the orb just stays still */ }
}

function heard(m) {
  const t = m.type;
  if (t === 'input_audio_buffer.speech_started') { V.state = 'live'; V.talking = 'you'; nudge(); render(); }
  else if (t === 'output_audio_buffer.started') { V.talking = 'voice'; render(); }
  else if (t === 'output_audio_buffer.stopped') { V.talking = ''; render(); }
  else if (t === 'conversation.item.input_audio_transcription.completed' && m.transcript?.trim()) { heardAt = Date.now(); say('you', m.transcript.trim()); }
  else if (t === 'response.output_audio_transcript.delta' || t === 'response.audio_transcript.delta') { partial += m.delta || ''; }
  else if (t === 'response.output_audio_transcript.done' || t === 'response.audio_transcript.done') { const s = (m.transcript || partial).trim(); partial = ''; if (s) say('voice', s); }
  else if (t === 'response.created') busy = true;
  else if (t === 'response.done') { busy = false; if (V.error) { V.error = ''; render(); } if (!tools(m.response?.output || []) && again) { again = false; answer(); } }
  else if (t === 'error' && m.error?.code !== 'conversation_already_has_active_response') { V.error = 'The voice hit a problem. If it stops answering, end the call and start again.'; render(); }
}
function tools(items) {
  const calls = items.filter(i => i.type === 'function_call'); if (!calls.length) return false;
  runTools(calls); return true;
}
async function runTools(calls) {
  let bye = false;
  for (const c of calls) {
    let args = {}; try { args = JSON.parse(c.arguments || '{}'); } catch { /* empty */ }
    let result;
    try { result = await run(c.name, args); } catch (e) { result = { error: e.message }; }
    if (c.name === 'end_call') bye = true;
    send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: c.call_id, output: JSON.stringify(result) } });
  }
  if (bye) return setTimeout(() => end(), 1500);
  again = false; answer();
}
async function run(name, args) {
  if (name === 'show_screen') { if (!SCREENS.includes(args.screen)) return { error: `Use one of: ${SCREENS.join(', ')}.` }; await go(args.screen, S.today); return { showing: args.screen }; }
  if (name === 'point_at') return { pointed: point(args.part) };
  if (name === 'end_call') return { ending: true };
  // The voice can keep a card only after the person has said something since it appeared.
  if (name === 'keep_change' && !(heardAt > (V.cards.find(c => c.id === Number(args.id))?.at ?? Infinity))) return { error: 'They haven\'t answered since this card appeared. Ask them if they want to keep it.' };
  const r = await api('POST', '/api/voice/tool', { call, name, args });
  if (name === 'suggest_changes' && Number.isInteger(r.id)) { V.cards.push({ id: r.id, state: 'waiting', at: Date.now() }); await refresh(); }
  if (name === 'keep_change') mark(args.id, 'kept');
  if (name === 'drop_change') mark(args.id, 'dropped');
  return r;
}
const mark = (id, state) => { const c = V.cards.find(x => x.id === Number(id)); if (c) c.state = state; refresh(); };
function point(part) {
  const el = PARTS[part] && document.querySelector(`main ${PARTS[part]}`);
  if (!el) return false;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.remove('pointed'); void el.offsetWidth; el.classList.add('pointed');
  setTimeout(() => el.classList.remove('pointed'), 4500);
  return true;
}
async function keepCard(id) {
  // A tap is the person's own yes, so it goes through the planner's normal accept.
  try { await api('POST', `/api/suggestions/${id}/accept`, {}); heardAt = Date.now(); mark(id, 'kept'); tell(`(I tapped Keep on card ${id}.)`); }
  catch (e) { toast(e.message); }
}
async function changeCard(id) {
  try { await api('POST', '/api/voice/tool', { call, name: 'drop_change', args: { id } }); mark(id, 'dropped'); tell(`(I tapped Change on card ${id}. It's taken back. Ask me what should be different, then suggest a new one.)`); }
  catch (e) { toast(e.message); }
}
function mute() { V.muted = !V.muted; mic?.getAudioTracks().forEach(t => { t.enabled = !V.muted; }); render(); }
function typedIn(e) { e.preventDefault(); const v = V.typed.trim(); if (!v) return; heardAt = Date.now(); V.typed = ''; e.target.reset(); say('you', v); tell(v); nudge(); }

// Settings, Voice: the key, the voice, a test call.
export function voiceSettings() {
  const st = V.status; if (!st) return null;
  const save = async d => { try { V.status = await api('PUT', '/api/voice', d); toast('Saved.'); render(); return true; } catch (e) { toast(e.message); return false; } };
  return h('section', { class: 'set', id: 'voice' }, h('h2', {}, 'Voice'),
    h('p', { class: 'lead' }, 'Talk to your planner. It gives a tour, reads you your day, and fills in setup and the Sunday review as you talk. Every change shows as a card, and nothing is saved until you keep it.'),
    st.connected
      ? h('div', { class: 'panel' }, h('p', {}, h('strong', {}, 'Connected. '), `Your OpenAI key ending ${st.last4} is saved on this computer.`),
        h('div', { class: 'cols' }, field('Voice', select(st.voice, st.voices.map(v => [v, v[0].toUpperCase() + v.slice(1)]), { onchange: e => save({ voice: e.target.value }) }))),
        h('div', { class: 'row' }, button([icon('talk', 18), 'Test it'], () => { openTalk(); start(); }, 'primary small'), button('Remove key', async () => { try { V.status = await api('DELETE', '/api/voice'); end(); render(); toast('Key removed.'); } catch (e) { toast(e.message); } }, 'ghost small')))
      : keyForm(save),
    h('p', { class: 'hint' }, st.cost, ' Your voice, and the parts of your plan it reads, go to OpenAI under your account with them. Daylevel keeps no recordings or transcripts. Your key stays in a file on this computer, never in your plan or its download.'));
}
function keyForm(save) {
  return h('form', { class: 'panel key', onsubmit: async e => { e.preventDefault(); const k = e.target.elements.key.value.trim(); if (await save({ key: k })) e.target.reset(); } },
    field('OpenAI API key', input({ name: 'key', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'sk-...', 'data-first': true }), 'Make one at platform.openai.com, under API keys. It needs access to the Realtime API.'),
    h('button', { class: 'btn primary small' }, 'Save key'));
}

// The panel itself.
export function talkPanel() {
  if (!V.open) return null;
  const st = V.status, live = V.state === 'live', close = () => { end(); V.open = false; render(); };
  const mine = V.cards.map(c => ({ c, s: S.suggestions.find(s => s.id === c.id) })).filter(x => x.c.state !== 'dropped' && (x.s || x.c.state === 'kept'));
  for (const { c, s } of mine) if (s) c.summary = s.summary;
  return h('aside', { class: `talk-panel ${V.state} ${V.talking || ''}`, 'aria-label': 'Talk to your planner', key: 'talk' },
    h('header', {}, h('h2', {}, 'Talk'), iconButton('x', 'Close the voice panel', close)),
    !st ? h('p', { class: 'hint' }, 'Loading...')
      : !st.connected ? [h('p', {}, 'Add your OpenAI API key to talk to your planner.'), keyForm(async d => { try { V.status = await api('PUT', '/api/voice', d); render(); return true; } catch (e) { toast(e.message); return false; } }), h('p', { class: 'hint' }, st.cost)]
      : [h('div', { class: 'orb-wrap' }, h('div', { class: 'orb', role: 'img', 'aria-label': live ? (V.talking === 'voice' ? 'Speaking' : 'Listening') : V.state === 'starting' ? 'Connecting' : 'Ready' }),
          h('p', { class: 'orb-say', 'aria-live': 'polite' }, V.state === 'starting' ? 'Connecting...' : live ? (V.muted ? 'Muted' : V.talking === 'voice' ? 'Speaking' : 'Listening') : 'Ready when you are')),
        V.error && h('p', { class: 'error', role: 'alert' }, V.error),
        V.state === 'starting' && button('Cancel', () => end(), 'small'),
        !live && V.state !== 'starting' && [button([icon('talk', 18), 'Start talking'], start, 'primary big'), h('p', { class: 'hint' }, 'Try: "Give me a tour", "Read me my day", "Let\'s do my Sunday review", or "Help me set up my plan".')],
        live && h('div', { class: 'captions', 'aria-live': 'polite' }, V.lines.map((l, i) => h('p', { key: i, class: l.who }, h('b', {}, l.who === 'you' ? 'You' : 'Daylevel'), l.text))),
        mine.length > 0 && h('div', { class: 'talk-cards' }, mine.map(({ c, s }) => h('article', { key: c.id, class: `talk-card ${c.state}` },
          h('p', { class: 'kicker' }, c.state === 'kept' ? 'Kept' : `Card ${c.id}`), h('h3', {}, s?.summary || c.summary || ''),
          s && h('ul', { class: 'changes' }, s.changes.map((x, i) => change(x, i, s, false))),
          c.state === 'waiting' && h('footer', {}, button('Keep', () => keepCard(c.id), 'primary small'), button('Change', () => changeCard(c.id), 'ghost small'))))),
        live && h('form', { class: 'talk-type', onsubmit: typedIn }, input({ 'aria-label': 'Type instead', placeholder: 'Or type here', oninput: e => { V.typed = e.target.value; } }), iconButton('right', 'Send', null, { type: 'submit' })),
        live && h('footer', { class: 'talk-controls' }, button([icon(V.muted ? 'micoff' : 'mic', 18), V.muted ? 'Unmute' : 'Mute'], mute, 'small'), button('End', () => end(), 'small danger'))]);
}
