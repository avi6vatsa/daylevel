import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { autostart, nodePath } from '../src/autostart.js';

function box(t, over = {}) {
  const user = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-auto-')); t.after(() => fs.rmSync(user, { recursive: true, force: true }));
  return { user, make: more => autostart({ platform: 'darwin', user, env: {}, node: '/opt/tools & more/bin/node', script: path.join(user, 'My "Apps" & co', 'bin', 'daylevel.js'), ...over, ...more }) };
}

test('on a Mac it writes a startup item, reads it back, and takes it away', t => {
  const { user, make } = box(t), a = make(), file = path.join(user, 'Library', 'LaunchAgents', 'com.daylevel.planner.plist');
  assert.deepEqual(a.status(), { supported: true, on: false });
  assert.deepEqual(a.set(true), { supported: true, on: true }); assert.equal(a.status().on, true);
  const x = fs.readFileSync(file, 'utf8');
  assert.match(x, /<string>\/opt\/tools &amp; more\/bin\/node<\/string>/); assert.match(x, /--no-open/); assert.match(x, /RunAtLoad/);
  assert.match(x, /<key>PATH<\/key><string>\/opt\/tools &amp; more\/bin:/, 'Node is still found by its own link after an update');
  if (process.platform === 'darwin') {
    execFileSync('plutil', ['-lint', file]);
    const read = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', file], { encoding: 'utf8' }));
    assert.deepEqual(read.ProgramArguments, ['/opt/tools & more/bin/node', path.join(user, 'My "Apps" & co', 'bin', 'daylevel.js'), '--no-open']);
    assert.deepEqual(read.KeepAlive, { SuccessfulExit: false }, 'comes back after a crash, but "daylevel stop" still stops it');
  }
  a.set(false); assert.equal(fs.existsSync(file), false); assert.equal(a.set(false).on, false, 'off twice is fine');
});

test('a startup item left by a folder that has moved counts as off, and turning it on repairs it', t => {
  const { user, make } = box(t); make().set(true);
  const moved = make({ script: path.join(user, 'new', 'bin', 'daylevel.js') });
  assert.equal(moved.status().on, false); assert.equal(moved.set(true).on, true); assert.equal(make().status().on, false);
});

test('a Mac folder that background programs cannot read is refused with what to do', t => {
  const { user, make } = box(t);
  for (const d of ['Downloads', 'Documents', 'Desktop']) {
    const a = make({ script: path.join(user, d, 'daylevel', 'bin', 'daylevel.js') });
    assert.equal(a.status().blocked, d); assert.throws(() => a.set(true), new RegExp(`${d}.*Move`));
  }
  assert.equal(make({ script: path.join(user, 'Documents2', 'bin', 'daylevel.js') }).status().blocked, undefined);
  assert.equal(fs.existsSync(path.join(user, 'Library')), false);
});

test('on Windows it writes a file in the Startup folder', t => {
  const { user, make } = box(t), appdata = path.join(user, 'AppData', 'Roaming');
  const a = make({ platform: 'win32', env: { APPDATA: appdata }, node: 'C:\\Program Files\\nodejs\\node.exe', script: 'C:\\100% mine\\daylevel\\bin\\daylevel.js' });
  assert.equal(a.set(true).on, true);
  const x = fs.readFileSync(path.join(appdata, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Daylevel.cmd'), 'utf8');
  assert.match(x, /start "Daylevel" \/min "C:\\Program Files\\nodejs\\node\.exe" "C:\\100%% mine\\daylevel\\bin\\daylevel\.js" --no-open\r\n/);
  assert.equal(a.set(false).on, false);
});

test('not offered for a demo or test plan, or on other systems', t => {
  const { make } = box(t);
  for (const a of [make({ env: { DAYLEVEL_HOME: '/tmp/x' } }), make({ platform: 'linux' })]) { assert.deepEqual(a.status(), { supported: false, on: false }); assert.throws(() => a.set(true), /isn't available/); }
});

test('finds the Node link on the PATH', () => assert.equal(fs.realpathSync(nodePath()), fs.realpathSync(process.execPath)));
