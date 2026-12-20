import { h } from './dom.js';
import { S, setup, refresh, readHash, listen, api, go } from './core.js';
import { icon, button } from './ui.js';
import { today, loadToday } from './views/today.js';
import { goals, loadGoals } from './views/goals.js';
import { sunday, loadSunday } from './views/sunday.js';
import { suggestions, loadSuggestions } from './views/suggestions.js';
import { settings, loadSettings } from './views/settings.js';
import { welcome } from './views/welcome.js';

const PAGES = [['today', 'Today', today], ['goals', 'Goals', goals], ['sunday', 'Sunday', sunday], ['suggestions', 'Suggestions', suggestions], ['settings', 'Settings', settings]];

function page() {
  if (S.offline) return h('main', { id: 'main', class: 'stopped' }, h('h1', {}, 'Daylevel isn\'t running'), h('p', {}, 'Start it again, then try once more.'), button('Try again', refresh, 'primary'));
  if (!S.settings) return h('main', { id: 'main' });
  if (!S.settings.setup) return [welcome(), S.dialog?.()];
  const view = PAGES.find(p => p[0] === S.route)[2];
  return [
    h('nav', { class: 'rail', 'aria-label': 'Main' },
      h('span', { class: 'brand', 'aria-hidden': 'true' }, h('img', { src: '/icon.svg', alt: '', width: 34, height: 34 })),
      PAGES.map(([id, name]) => h('a', { key: id, href: `#${id}`, class: S.route === id ? 'on' : '', 'aria-current': S.route === id ? 'page' : null, onclick: e => { e.preventDefault(); go(id, S.today); } },
        icon(id, 22), h('span', {}, name), id === 'suggestions' && S.suggestions.length > 0 && h('b', { class: 'count', 'aria-label': `${S.suggestions.length} waiting` }, S.suggestions.length)))),
    h('main', { id: 'main', key: S.route, class: `page ${S.route}` }, view()),
    S.ui.focus?.(), S.dialog?.(),
  ];
}
setup(document.getElementById('app'), page, { today: loadToday, goals: loadGoals, sunday: loadSunday, suggestions: loadSuggestions, settings: loadSettings });
api('GET', '/api/state').then(s => { S.today = s.today; readHash(); return refresh(); }, () => refresh());
listen();
