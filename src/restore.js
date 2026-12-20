import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const listBackups = home => { try { return fs.readdirSync(path.join(home, 'backups')).map(f => /^daylevel-(\d{4}-\d\d-\d\d)\.db$/.exec(f)?.[1]).filter(Boolean).sort().reverse(); } catch { return []; } };

/** Put a backup in place of the current plan. The current one is kept beside it; returns where. */
export function restore(home, day) {
  const from = path.join(home, 'backups', `daylevel-${day}.db`), file = path.join(home, 'daylevel.db');
  if (!listBackups(home).includes(day)) throw new Error(`There is no backup for ${day}.`);
  const check = new DatabaseSync(from, { readOnly: true });
  try { if (check.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error(`The backup for ${day} is damaged. Try another day.`); } finally { check.close(); }
  let kept = null;
  if (fs.existsSync(file)) {
    // Leaving write-ahead mode folds in recent changes, and only works when nothing else has the plan open.
    try { const db = new DatabaseSync(file); try { db.exec('PRAGMA busy_timeout=1500'); db.prepare('PRAGMA journal_mode=DELETE').get(); } finally { db.close(); } }
    catch (e) { if (/locked|busy/i.test(e.message)) throw new Error('Something still has your plan open, most likely an AI app. Close it and try again.'); /* damaged: still worth keeping aside */ }
    kept = path.join(home, `before-restore-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.db`);
    for (const x of ['', '-wal', '-shm']) if (fs.existsSync(file + x)) fs.renameSync(file + x, kept + x);
  }
  fs.copyFileSync(from, file); fs.chmodSync(file, 0o600);
  return kept;
}
