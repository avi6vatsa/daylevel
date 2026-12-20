import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { APP, PORT, ROOT, home, dbFile } from './config.js';
import { openStore } from './store.js';

const HELP = `${APP}: a planner that fits the day to the energy you have.

  daylevel            start the planner and open it in your browser
  daylevel demo       try it with made-up data, kept apart from your own
  daylevel mcp        the connection AI apps use (they start this themselves)
  daylevel where      show where your plan is saved

  --no-open           don't open the browser`;

export function openBrowser(url) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}
const runFile = () => path.join(home(), 'running.json');

/** Is a planner already running on this data folder? Returns its address or null. */
export async function findRunning() {
  let info; try { info = JSON.parse(fs.readFileSync(runFile(), 'utf8')); } catch { return null; }
  return new Promise(ok => {
    const r = http.get({ host: '127.0.0.1', port: info.port, path: '/api/health', timeout: 1500 }, res => {
      let d = ''; res.on('data', c => (d += c)); res.on('end', () => { try { ok(JSON.parse(d).app === APP ? `http://127.0.0.1:${info.port}` : null); } catch { ok(null); } });
    });
    r.on('error', () => ok(null)); r.on('timeout', () => { r.destroy(); ok(null); });
  });
}
/** Start the planner in the background if it isn't running, and wait until it answers. */
export async function ensureRunning() {
  const had = await findRunning(); if (had) return had;
  spawn(process.execPath, [path.join(ROOT, 'bin', 'daylevel.js'), '--no-open'], { detached: true, stdio: 'ignore', env: process.env }).unref();
  for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 150)); const u = await findRunning(); if (u) return u; }
  throw new Error('The planner did not start. Run "node bin/daylevel.js" to see why.');
}

async function start(open) {
  const had = await findRunning();
  if (had) { console.log(`${APP} is already running at ${had}`); if (open) openBrowser(had); return; }
  const { createServer } = await import('./server.js');
  const store = openStore(dbFile());
  try { store.backup(path.join(home(), 'backups')); } catch (e) { console.error(`Could not make today's backup: ${e.message}`); }
  const server = createServer(store);
  const listen = port => new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => { server.removeListener('error', no); ok(server.address().port); }); });
  let port;
  for (let p = PORT; p < PORT + 10 && !port; p++) { try { port = await listen(p); } catch (e) { if (e.code !== 'EADDRINUSE') throw e; } }
  port ||= await listen(0);
  fs.writeFileSync(runFile(), JSON.stringify({ port, pid: process.pid }), { mode: 0o600 });
  const url = `http://127.0.0.1:${port}`;
  console.log(`\n  ${APP} is running at ${url}\n  Your plan is saved in ${home()}\n  Keep this window open while you use it. Press Ctrl+C to stop.\n`);
  if (open) openBrowser(url);
  server.calendars.sync(14 * 6e4).catch(() => {});
  const stop = () => {
    try { if (JSON.parse(fs.readFileSync(runFile(), 'utf8')).pid === process.pid) fs.unlinkSync(runFile()); } catch { /* already gone */ }
    server.close(); server.closeAllConnections(); store.close(); process.exit(0);
  };
  process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('SIGHUP', stop);
}

export async function main(args) {
  const cmd = args.find(a => !a.startsWith('-')), open = !args.includes('--no-open');
  if (args.includes('--help') || args.includes('-h') || cmd === 'help') return console.log(HELP);
  if (cmd === 'where') return console.log(home());
  if (cmd === 'mcp') return (await import('./mcp.js')).serve();
  if (cmd === 'demo') {
    process.env.DAYLEVEL_HOME = path.join(os.tmpdir(), `daylevel-demo-${os.userInfo().username}`);
    if (!(await findRunning())) { fs.rmSync(home(), { recursive: true, force: true }); const s = openStore(dbFile()); (await import('./sample.js')).fill(s); s.close(); }
    console.log('Demo plan: made-up data. Your own plan is not touched.');
    return start(open);
  }
  if (cmd) { console.error(`Unknown command "${cmd}".\n\n${HELP}`); process.exit(1); }
  return start(open);
}
