import { h } from './dom.js';
import { S, setup, refresh, readHash, listen, api, go } from './core.js';
import { icon, button } from './ui.js';
import { today, loadToday } from './views/today.js';
import { goals, loadGoals } from './views/goals.js';
import { sunday, loadSunday } from './views/sunday.js';
import { year, loadYear } from './views/year.js';
import { suggestions, loadSuggestions } from './views/suggestions.js';
import { settings, loadSettings } from './views/settings.js';
import { welcome } from './views/welcome.js';
import { talkPanel, openTalk } from './voice.js';

const PAGES = [['today', 'Today', today], ['goals', 'Goals', goals], ['year', 'Year', year], ['sunday', 'Sunday', sunday], ['suggestions', 'Suggestions', suggestions], ['settings', 'Settings', settings]];

function page() {
  const stopped = () => [h('h1', {}, 'Daylevel isn\'t running'), h('p', {}, 'Start it again, then try once more.'), button('Try again', refresh, 'primary')];
  if (!S.settings) return h('main', { id: 'main', class: 'stopped' }, S.offline && stopped());
  if (!S.settings.setup && !S.suggestions.length) return [welcome(), talkPanel(), S.dialog?.()];
  const view = PAGES.find(p => p[0] === S.route)[2];
  return [
    h('nav', { class: 'rail', 'aria-label': 'Main' },
      h('span', { class: 'brand', 'aria-hidden': 'true' }, h('img', { src: '/icon.svg', alt: '', width: 34, height: 34 })),
      PAGES.map(([id, name]) => h('a', { key: id, href: `#${id}`, class: S.route === id ? 'on' : '', 'aria-current': S.route === id ? 'page' : null, onclick: e => { e.preventDefault(); go(id, S.today); } },
        icon(id, 22), h('span', {}, name), id === 'suggestions' && S.suggestions.length > 0 && h('b', { class: 'count', 'aria-label': `${S.suggestions.length} waiting` }, S.suggestions.length))),
      h('button', { type: 'button', class: 'talk-btn', onclick: openTalk }, icon('talk', 22), h('span', {}, 'Talk'))),
    h('main', { id: 'main', tabindex: -1, key: S.route, class: `page ${S.route}` },
      S.offline && Object.keys(S.data).length > 0 && h('section', { class: 'strip-card', key: 'offline', role: 'alert' }, h('div', {}, h('strong', {}, 'Daylevel has stopped running'), h('span', {}, 'Start it again. What you typed is kept on this page until then.')), button('Try again', refresh, 'small')),
      S.offline && !Object.keys(S.data).length ? h('div', { class: 'stopped', key: 'stopped' }, stopped()) : view()),
    talkPanel(), S.ui.focus?.(), S.dialog?.(),
  ];
}
setup(document.getElementById('app'), page, { today: loadToday, goals: loadGoals, year: loadYear, sunday: loadSunday, suggestions: loadSuggestions, settings: loadSettings });
api('GET', '/api/state').then(s => { S.today = s.today; readHash(); return refresh(); }, () => refresh());
listen();
