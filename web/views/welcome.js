import { h } from '../dom.js';
import { S, api, act, go, toast } from '../core.js';
import { field, input, button } from '../ui.js';
import { askAi } from './suggestions.js';
import { openTalk } from '../voice.js';

export function welcome() {
  const start = async e => {
    e.preventDefault(); const f = new FormData(e.target), v = k => String(f.get(k)).trim();
    try {
      if (v('one')) await api('POST', '/api/tasks', { title: v('one'), date: S.today, kind: 'one', minutes: 60 });
      if (v('habit')) await api('POST', '/api/habits', { name: v('habit') });
      if (v('goal')) await api('POST', '/api/goals', { title: v('goal') });
    } catch (x) { return toast(x.message); }
    if (await act('PATCH', '/api/settings', { name: v('name'), setup: true })) go('today', S.today);
  };
  return h('main', { id: 'main', class: 'welcome', key: 'welcome' }, h('div', { class: 'tank', 'aria-hidden': 'true' }, h('div', { class: 'liquid' }, h('svg', { viewBox: '0 0 240 400', preserveAspectRatio: 'none' }, h('path', { d: 'M0 8 Q 15 0 30 8 T 60 8 T 90 8 T 120 8 T 150 8 T 180 8 T 210 8 T 240 8 V 400 H 0 Z', class: 'w1' })))),
    h('form', { onsubmit: start }, h('h1', {}, 'Plan for the day you\'re actually having.'), h('p', { class: 'lead' }, 'Each morning you say how much is in the tank. The plan shrinks or grows to match. Fill in what you like and leave the rest.'),
      field('What should I call you?', input({ name: 'name', maxlength: 40, 'data-first': true })), field('One thing that would make today a good day', input({ name: 'one', maxlength: 200 })), field('A habit you want to keep', input({ name: 'habit', maxlength: 80 })), field('Something you want in the next few months', input({ name: 'goal', maxlength: 200 })),
      h('button', { class: 'btn primary big' }, 'Open today'),
      h('div', { class: 'guided' }, h('p', {}, h('strong', {}, 'New to planning like this? '), 'Your own AI app (Claude, Codex or ChatGPT) can walk you through it: it explains each part, asks the questions, and fills in your plan as you answer.'), h('div', { class: 'row' }, button('Set it up with my AI', () => askAi('setup', S.today), 'ghost'), button('Set it up by voice', openTalk, 'ghost')))));
}
