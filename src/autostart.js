import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './config.js';
import { Problem } from './store.js';

/** The way in to Node that survives an update: the link on the PATH, if it leads to the Node running now. */
export function nodePath() {
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    const f = path.join(d, process.platform === 'win32' ? 'node.exe' : 'node');
    try { if (path.isAbsolute(f) && fs.realpathSync(f) === fs.realpathSync(process.execPath)) return f; } catch { /* not there */ }
  }
  return process.execPath;
}

const xml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plist = (node, script, log) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.daylevel.planner</string>
  <key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(script)}</string><string>--no-open</string></array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(path.dirname(node))}:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict></plist>
`;
const bat = s => s.replace(/%/g, '%%');
const cmd = (node, script) => `@echo off\r\nchcp 65001 >nul\r\nstart "Daylevel" /min "${bat(node)}" "${bat(script)}" --no-open\r\n`;

/**
 * Start Daylevel by itself when the person logs in. It only adds or removes one file that the
 * computer reads at the next login, so the planner running now is left alone either way.
 */
export function autostart({ platform = process.platform, user = os.homedir(), env = process.env, node = nodePath(), script = path.join(ROOT, 'bin', 'daylevel.js') } = {}) {
  const mac = platform === 'darwin';
  // DAYLEVEL_HOME means a demo or a throwaway plan, which shouldn't be what opens at login.
  const supported = !env.DAYLEVEL_HOME && (mac || (platform === 'win32' && !!env.APPDATA));
  const file = mac ? path.join(user, 'Library', 'LaunchAgents', 'com.daylevel.planner.plist') : path.join(env.APPDATA || user, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Daylevel.cmd');
  // Macs keep background programs out of these folders.
  const blocked = mac ? ['Downloads', 'Documents', 'Desktop'].find(d => script.startsWith(path.join(user, d) + path.sep)) : undefined;
  const status = () => {
    if (!supported) return { supported, on: false };
    let on = false; try { on = fs.readFileSync(file, 'utf8').includes(mac ? `<string>${xml(script)}</string>` : `"${bat(script)}"`); } catch { /* not there */ }
    return { supported, on, ...(blocked ? { blocked } : {}) };
  };
  return {
    status,
    set(on) {
      if (!supported) throw new Problem("Starting at login isn't available here.");
      if (!on) { fs.rmSync(file, { force: true }); return status(); }
      if (blocked) throw new Problem(`Daylevel is in your ${blocked} folder, where a Mac won't let programs start by themselves. Move the Daylevel folder to your home folder, start it from there, then turn this on.`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, mac ? plist(node, script, path.join(user, '.daylevel', 'startup.log')) : cmd(node, script));
      return status();
    },
  };
}
