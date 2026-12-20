import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { APP, VERSION, ROOT, planId } from './config.js';
import { Problem } from './store.js';
import { calendarTools } from './calendars.js';
import { exportIcs } from './ics.js';
import { suggest, accept, reject, pending, recent } from './suggestions.js';
import { chatPrompt, readAnswer } from './prompts.js';
import { setupProgress } from './guide.js';
import { voiceTools } from './voice.js';
import { home } from './config.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };
const SAFE = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin', 'cache-control': 'no-store',
};

/** The way in to Node that survives an update: the link on the PATH, if it leads to the Node running now. */
function nodePath() {
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    const f = path.join(d, process.platform === 'win32' ? 'node.exe' : 'node');
    try { if (path.isAbsolute(f) && fs.realpathSync(f) === fs.realpathSync(process.execPath)) return f; } catch { /* not there */ }
  }
  return process.execPath;
}

export function createServer(store, { fetcher, watchEvery = 700, backupDir, voiceFile = path.join(home(), 'voice.json'), voiceFetch } = {}) {
  const cal = calendarTools(store, { fetcher });
  const voice = voiceTools({ file: voiceFile, store, ...(voiceFetch ? { fetch: voiceFetch } : {}) });
  const viewers = new Set();
  const id = p => Number(p);
  const withEvents = d => ({ ...store.day(d), events: cal.dayEvents(d) });

  const routes = [
    ['GET', /^\/api\/health$/, () => ({ app: APP, version: VERSION, plan: planId() })],
    ['GET', /^\/api\/voice$/, () => voice.status()],
    ['PUT', /^\/api\/voice$/, b => voice.save(b)],
    ['DELETE', /^\/api\/voice$/, () => voice.remove()],
    ['POST', /^\/api\/voice\/call$/, b => voice.startCall(b)],
    ['POST', /^\/api\/voice\/tool$/, b => voice.runTool(b.call, b.name, b.args)],
    ['POST', /^\/api\/voice\/end$/, b => voice.endCall(b.call)],
    ['POST', /^\/api\/voice\/alive$/, b => voice.alive(b.call)],
    ['GET', /^\/api\/state$/, () => ({ today: store.today(), settings: store.settings(), suggestions: pending(store), setup: setupProgress(store), version: VERSION })],
    ['GET', /^\/api\/day\/([\d-]+)$/, (_, d) => withEvents(d)],
    ['PATCH', /^\/api\/day\/([\d-]+)$/, (b, d) => store.setDay(d, b)],
    ['POST', /^\/api\/tasks$/, b => store.addTask(b)],
    ['PATCH', /^\/api\/tasks\/(\d+)$/, (b, i) => store.updateTask(id(i), b)],
    ['DELETE', /^\/api\/tasks\/(\d+)$/, (_, i) => store.deleteTask(id(i))],
    ['GET', /^\/api\/goals$/, () => store.goals()],
    ['POST', /^\/api\/goals$/, b => store.addGoal(b)],
    ['POST', /^\/api\/goals\/(\d+)\/choose$/, (b, i) => store.chooseGoal(id(i), Array.isArray(b.ids) ? b.ids : [])],
    ['PATCH', /^\/api\/goals\/(\d+)$/, (b, i) => store.updateGoal(id(i), b)],
    ['DELETE', /^\/api\/goals\/(\d+)$/, (_, i) => store.deleteGoal(id(i))],
    ['POST', /^\/api\/goals\/(\d+)\/steps$/, (b, i) => store.addStep(id(i), b)],
    ['PATCH', /^\/api\/steps\/(\d+)$/, (b, i) => store.updateStep(id(i), b)],
    ['DELETE', /^\/api\/steps\/(\d+)$/, (_, i) => store.deleteStep(id(i))],
    ['GET', /^\/api\/habits$/, () => store.habits(store.today())],
    ['POST', /^\/api\/habits$/, b => store.addHabit(b)],
    ['PATCH', /^\/api\/habits\/(\d+)$/, (b, i) => store.updateHabit(id(i), b)],
    ['PUT', /^\/api\/habits\/(\d+)\/([\d-]+)$/, (b, i, d) => store.toggleHabit(id(i), d, !!b.done)],
    ['GET', /^\/api\/week\/([\d-]+)$/, (_, m) => store.week(m)],
    ['PATCH', /^\/api\/week\/([\d-]+)$/, (b, m) => store.saveWeek(m, b)],
    ['POST', /^\/api\/week\/([\d-]+)\/finish$/, (_, m) => store.finishReview(m)],
    ['GET', /^\/api\/year\/(\d{4})$/, (_, y) => store.year(+y)],
    ['PATCH', /^\/api\/year\/(\d{4})\/([a-z0-9]+)$/, (b, y, p) => store.saveYearPage(+y, p, b)],
    ['POST', /^\/api\/year\/(\d{4})\/map\/ideas$/, (b, y) => store.ideasFromMap(+y, b.area)],
    ['GET', /^\/api\/measures$/, () => store.measures()],
    ['POST', /^\/api\/measures$/, b => store.addMeasure(b)],
    ['DELETE', /^\/api\/measures\/(\d+)$/, (_, i) => store.archiveMeasure(id(i))],
    ['PUT', /^\/api\/measures\/(\d+)\/([\d-]+)$/, (b, i, m) => store.setReading(id(i), m, b.value)],
    ['PATCH', /^\/api\/settings$/, b => store.saveSettings(b)],
    ['GET', /^\/api\/calendars$/, () => cal.list()],
    ['POST', /^\/api\/calendars$/, b => cal.add(b)],
    ['POST', /^\/api\/calendars\/sync$/, () => cal.sync()],
    ['PATCH', /^\/api\/calendars\/(\d+)$/, (b, i) => cal.update(id(i), b)],
    ['DELETE', /^\/api\/calendars\/(\d+)$/, (_, i) => cal.remove(id(i))],
    ['GET', /^\/api\/suggestions$/, () => ({ pending: pending(store), recent: recent(store) })],
    ['POST', /^\/api\/suggestions\/paste$/, b => suggest(store, { source: 'Pasted answer', ...readAnswer(b.text) })],
    ['POST', /^\/api\/suggestions\/(\d+)\/accept$/, (b, i) => accept(store, id(i), b.pick ?? null)],
    ['POST', /^\/api\/suggestions\/(\d+)\/reject$/, (_, i) => reject(store, id(i))],
    ['GET', /^\/api\/prompt\/(day|goal|review|year|connected-day|connected-goal|connected-review|connected-year|setup|connected-setup)\/([\d-]+)$/, (_, kind, d) => ({ text: chatPrompt(store, cal, kind, d) })],
    ['GET', /^\/api\/connect$/, () => ({ command: nodePath(), script: path.join(ROOT, 'bin', 'daylevel.js') })],
  ];
  const files = {
    '/api/blocks.ics': () => ['text/calendar; charset=utf-8', 'daylevel-blocks.ics', exportIcs(store.blocks())],
    '/api/export.json': () => ['application/json; charset=utf-8', `daylevel-${store.today()}.json`, JSON.stringify(store.exportAll(), null, 2)],
  };

  const send = (res, status, body) => { res.writeHead(status, { ...SAFE, 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };

  function ownPage(req) {
    // Other websites can point at 127.0.0.1. Only answer pages this server served.
    const port = req.socket.localPort, ok = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!ok.includes(req.headers.host)) return false;
    const o = req.headers.origin;
    if (o && o !== `http://${req.headers.host}`) return false;
    return !['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']) || (req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate' && !req.url.startsWith('/api/'));
  }
  async function body(req) {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new Problem('Send JSON.', 415);
    const parts = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > 16 * 1024 * 1024) throw new Problem('That is too big.', 413); parts.push(c); }
    let v; try { v = JSON.parse(Buffer.concat(parts).toString() || '{}'); } catch { throw new Problem("That isn't valid JSON."); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Problem('Expected a set of fields.');
    return v;
  }
  function serveFile(res, url) {
    const name = url === '/' ? '/index.html' : url;
    const base = name.startsWith('/shared/') ? ROOT : path.join(ROOT, 'web');
    const f = path.normalize(path.join(base, name));
    if (!f.startsWith(path.join(base, name.startsWith('/shared/') ? 'shared' : '') + (name.startsWith('/shared/') ? path.sep : '')) || !TYPES[path.extname(f)]) return send(res, 404, { error: 'Not found.' });
    fs.readFile(f, (e, data) => {
      if (e) return send(res, 404, { error: 'Not found.' });
      res.writeHead(200, { ...SAFE, 'content-type': TYPES[path.extname(f)] }); res.end(data);
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (!ownPage(req)) return send(res, 403, { error: 'This planner only answers its own page.' });
      const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (req.method === 'GET' && url === '/api/live') {
        res.writeHead(200, { ...SAFE, 'content-type': 'text/event-stream' }); res.write('retry: 1500\n\n');
        viewers.add(res); req.on('close', () => viewers.delete(res)); return;
      }
      if (req.method === 'GET' && Object.hasOwn(files, url)) {
        const [type, name, data] = files[url]();
        res.writeHead(200, { ...SAFE, 'content-type': type, 'content-disposition': `attachment; filename="${name}"` }); return res.end(data);
      }
      if (!url.startsWith('/api/')) return req.method === 'GET' ? serveFile(res, url) : send(res, 405, { error: 'Not allowed.' });
      for (const [m, re, run] of routes) {
        const hit = req.method === m && re.exec(url);
        if (!hit) continue;
        const b = m === 'GET' || m === 'DELETE' ? {} : await body(req);
        const out = await run(b, ...hit.slice(1));
        if (m !== 'GET') tell();
        return send(res, 200, out);
      }
      send(res, 404, { error: 'Not found.' });
    } catch (e) {
      if (e instanceof Problem) return send(res, e.status, { error: e.message });
      if (e instanceof URIError || e.code === 'ERR_INVALID_URL') return send(res, 400, { error: 'Bad address.' });
      console.error(e); send(res, 500, { error: 'Something went wrong inside Daylevel. Your plan is safe. Try again.' });
    }
  });

  const tell = () => { for (const v of viewers) v.write('data: changed\n\n'); };
  // data_version moves when another program, such as an AI app's connection, writes to the file.
  const version = () => store.db.prepare('PRAGMA data_version').get().data_version;
  let seen = version();
  const watch = setInterval(() => { try { const v = version(); if (v !== seen) { seen = v; tell(); } } catch { /* busy; next time */ } }, watchEvery);
  const refresh = setInterval(() => cal.sync(14 * 6e4).then(tell, () => {}), 15 * 6e4);
  const backups = backupDir && setInterval(() => { try { store.backup(backupDir); } catch (e) { console.error(`Could not make today's backup: ${e.message}`); } }, 20 * 6e4);
  watch.unref(); refresh.unref(); if (backups) backups.unref();
  server.on('close', () => { clearInterval(watch); clearInterval(refresh); if (backups) clearInterval(backups); for (const v of viewers) v.end(); });
  server.calendars = cal;
  return server;
}
