import { h } from '../dom.js';
import { S, api, act, toast, copy, render, refresh } from '../core.js';
import { icon, button, iconButton, field, input, select } from '../ui.js';
import { clock } from '/shared/dates.js';
import { editHabits } from './today.js';
import { voiceSettings, loadVoice } from '../voice.js';

export async function loadSettings() { const [calendars, habits, connect, startup] = await Promise.all([api('GET', '/api/calendars'), api('GET', '/api/habits'), api('GET', '/api/connect'), api('GET', '/api/autostart'), loadVoice()]); return { calendars, habits, connect, startup }; }
const save = d => act('PATCH', '/api/settings', d);
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const q = s => (/^[\w@%+=:,./-]+$/.test(s) ? s : `"${s.replace(/(["\\$`])/g, '\\$1')}"`);

const HOW = {
  google: ['Google', ['Open Google Calendar on a computer and go to Settings.', 'Under "Settings for my calendars", choose the calendar.', 'Scroll to "Integrate calendar" and copy "Secret address in iCal format".']],
  apple: ['Apple', ['In the Calendar app, hover over an iCloud calendar and click the broadcast symbol next to it.', 'Turn on "Public Calendar" and copy the link. Anyone with the link can read that calendar, so keep it to yourself.', 'Prefer not to? Use File, Export, then "Choose a file" here. That copy won\'t update by itself.']],
  outlook: ['Outlook', ['In Outlook on the web, open Settings, then Calendar, then "Shared calendars".', 'Under "Publish a calendar", choose "Can view all details" and publish.', 'Copy the ICS link.']],
};
function calendars() {
  const { calendars: list } = S.data, how = S.ui.how || 'google';
  const add = async d => { S.ui.adding = true; render(); const r = await act('POST', '/api/calendars', d); S.ui.adding = false; render(); if (r) toast('Calendar added.'); return r; };
  return h('section', { class: 'set', id: 'calendars' }, h('h2', {}, 'Calendars'), h('p', { class: 'lead' }, 'Your events show on the day so you can plan around them. Daylevel only reads them. It never changes your calendar.'),
    h('ul', { class: 'plain' }, list.map(c => h('li', { key: c.id, class: 'cal' }, h('i', { class: 'dot', style: { background: c.color } }), h('div', {}, h('strong', {}, c.name), h('span', { class: c.error ? 'bad' : '' }, c.error ? `${c.error} Showing what was read ${ago(c.synced)}.` : c.host ? `${c.host}, updated ${ago(c.synced)}` : 'From a file')), button(c.hidden ? 'Show' : 'Hide', () => act('PATCH', `/api/calendars/${c.id}`, { hidden: !c.hidden }), 'small'), iconButton('x', `Remove ${c.name}`, () => { if (confirm(`Remove "${c.name}" from Daylevel? Your real calendar isn't touched.`)) act('DELETE', `/api/calendars/${c.id}`); })))),
    list.some(c => c.host) && button('Update now', async () => { if (await act('POST', '/api/calendars/sync', {})) toast('Checked for changes.'); }, 'small'),
    h('form', { class: 'panel', onsubmit: async e => { e.preventDefault(); const f = e.target; if (await add({ name: f.elements.name.value, url: f.elements.url.value })) f.reset(); } }, h('h3', {}, 'Add a calendar'),
      h('div', { class: 'tabs', role: 'group', 'aria-label': 'Which calendar?' }, Object.entries(HOW).map(([k, [n]]) => h('button', { type: 'button', class: how === k ? 'on' : '', 'aria-pressed': how === k ? 'true' : 'false', onclick: () => { S.ui.how = k; render(); } }, n))), h('ol', { class: 'steps plain-steps' }, HOW[how][1].map(t => h('li', {}, t))),
      h('div', { class: 'cols' }, field('Name', input({ name: 'name', placeholder: 'Work', maxlength: 60 })), field('Private link', input({ name: 'url', type: 'password', placeholder: 'https://…', required: true, spellcheck: 'false' }), 'Treat it like a password. It stays on this computer and is never shown to an AI.')),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', disabled: !!S.ui.adding }, S.ui.adding ? 'Reading…' : 'Add'), h('label', { class: 'btn ghost file' }, 'Choose a file instead', h('input', { type: 'file', accept: '.ics,text/calendar', onchange: async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 15e6) toast('That file is too big (over 15 MB).'); else await add({ name: f.name.replace(/\.ics$/i, ''), raw: await f.text() }); e.target.value = ''; } })))),
    h('p', {}, h('a', { class: 'btn small', href: '/api/blocks.ics', download: true }, 'Export my planned blocks'), h('span', { class: 'hint' }, ' Opens in any calendar app. It\'s a copy from that moment.')));
}
function ai() {
  const c = S.data.connect, cmd = `${q(c.command)} ${q(c.script)} mcp`, tab = S.ui.ai || 'claude';
  const T = {
    claude: ['Claude Code', `claude mcp add --scope user daylevel -- ${cmd}`, 'Run this once in a terminal, then start a new Claude Code session. If you installed the plugin, this is already done. Then type /daylevel:start to set up your plan with it.'],
    codex: ['Codex', `codex mcp add daylevel -- ${cmd}`, 'Run this once in a terminal. It also covers the Codex app on this computer. Then say "set up my Daylevel planner".'],
    other: ['Another app', JSON.stringify({ mcpServers: { daylevel: { command: c.command, args: [c.script, 'mcp'] } } }, null, 2), 'For any app that can run a local MCP server, including the Claude desktop app and Grok\'s coding app. Add this to its MCP settings.'],
    chat: ['ChatGPT or Grok chat', null, 'These run on the internet, so they can\'t reach a planner on your computer. Use "Ask your AI" and choose the chat option: copy a request, paste the answer back. To set up your whole plan this way, choose "Set up my planner" there.'],
  }[tab];
  return h('section', { class: 'set', id: 'ai' }, h('h2', {}, 'Your AI'), h('p', { class: 'lead' }, 'It can read your plan and suggest changes. Nothing changes until you accept. It can\'t see your calendar links. Anything it reads is handled by that AI company under your settings with them.'),
    h('div', { class: 'panel' }, h('div', { class: 'tabs', role: 'group', 'aria-label': 'Which AI app?' }, [['claude', 'Claude'], ['codex', 'Codex'], ['other', 'Another app'], ['chat', 'ChatGPT or Grok chat']].map(([k, n]) => h('button', { type: 'button', class: tab === k ? 'on' : '', 'aria-pressed': tab === k ? 'true' : 'false', onclick: () => { S.ui.ai = k; render(); } }, n))), h('p', {}, T[2]), T[1] && [h('pre', {}, T[1]), button('Copy', () => copy(T[1]), 'primary small')]));
}
function opening() {
  const s = S.data.startup; if (!s?.supported) return null;
  const turn = async on => { if (await act('PUT', '/api/autostart', { on })) toast(on ? 'On. It starts by itself from your next login.' : 'Off. It stays open for now.'); };
  return h('section', { class: 'set', id: 'opening' }, h('h2', {}, 'Opening Daylevel'),
    h('p', { class: 'lead' }, s.on ? 'Daylevel starts by itself, in the background, when you log in to this computer.' : 'After your computer restarts, Daylevel stays closed until you start it. Turn this on and it starts by itself, in the background, when you log in.'),
    s.blocked && !s.on ? h('p', {}, `To use this, first move the Daylevel folder out of ${s.blocked} and into your home folder, then start it from there. A Mac won't let programs in ${s.blocked} start by themselves. If you connected an AI app, connect it again after the move.`) : button(s.on ? 'Turn off' : 'Start when I log in', () => turn(!s.on), s.on ? '' : 'primary'),
    h('p', { class: 'hint' }, `Bookmark ${location.origin} to get back here.`));
}
export function settings() {
  if (!S.data.calendars) return null; const s = S.settings;
  const hours = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, clock((a + i) * 60)]);
  return [h('header', { class: 'top' }, h('h1', {}, 'Settings')), h('div', { class: 'sets' },
    h('section', { class: 'set' }, h('h2', {}, 'You and your day'), h('div', { class: 'cols' }, field('Name', input({ value: s.name, maxlength: 40, onchange: e => save({ name: e.target.value }) })), field('Day starts', select(s.dayStart, hours(0, 12), { onchange: e => save({ dayStart: +e.target.value }) })), field('Day ends', select(s.dayEnd, hours(13, 24), { onchange: e => save({ dayEnd: +e.target.value }) }))),
      h('h3', {}, 'Areas of life'), h('div', { class: 'areas' }, s.areas.map((a, i) => h('span', { key: i }, input({ value: a, 'aria-label': `Area ${i + 1}`, maxlength: 60, onchange: async e => { const v = [...s.areas]; v[i] = e.target.value; if (!(await save({ areas: v }))) { e.target.value = a; } } }), s.areas.length > 3 && iconButton('x', `Remove ${a}`, () => save({ areas: s.areas.filter((_, j) => j !== i) })))), s.areas.length < 8 && button('Add an area', () => save({ areas: [...s.areas, ['New area', 'Another area', 'One more area', 'Area 4', 'Area 5'].find(n => !s.areas.includes(n))] }), 'small')),
      h('h3', {}, 'Habits'), button('Edit habits', () => editHabits(), '')),
    opening(), calendars(), ai(), voiceSettings(),
    h('section', { class: 'set' }, h('h2', {}, 'Your data'), h('p', { class: 'lead' }, 'Everything is in one file on this computer, with a backup from each of the last 14 days it ran.'), h('a', { class: 'btn', href: '/api/export.json', download: true }, 'Download everything'), h('p', { class: 'hint' }, 'The download leaves out your calendar links.')))];
}
