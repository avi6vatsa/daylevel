import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// Each entry moves the database up one version. Only ever add to the end.
const MIGRATIONS = [`
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, area TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'idea', finish TEXT NOT NULL DEFAULT '', why TEXT NOT NULL DEFAULT '',
  routine TEXT NOT NULL DEFAULT '', floor TEXT NOT NULL DEFAULT '', target TEXT NOT NULL DEFAULT '',
  stretch TEXT NOT NULL DEFAULT '', first_step TEXT NOT NULL DEFAULT '', start TEXT, look_again TEXT,
  rev INTEGER NOT NULL DEFAULT 1);
CREATE TABLE steps (
  id INTEGER PRIMARY KEY AUTOINCREMENT, goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  week INTEGER NOT NULL, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 1);
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, small TEXT NOT NULL DEFAULT '', tiny TEXT NOT NULL DEFAULT '',
  date TEXT, start INTEGER, minutes INTEGER NOT NULL DEFAULT 30, kind TEXT NOT NULL DEFAULT 'todo',
  priority TEXT NOT NULL DEFAULT 'should', done INTEGER NOT NULL DEFAULT 0, forced INTEGER NOT NULL DEFAULT 0,
  goal_id INTEGER REFERENCES goals(id) ON DELETE SET NULL, step_id INTEGER REFERENCES steps(id) ON DELETE SET NULL,
  origin TEXT, rev INTEGER NOT NULL DEFAULT 1);
CREATE INDEX tasks_date ON tasks(date);
CREATE UNIQUE INDEX tasks_origin ON tasks(origin) WHERE origin IS NOT NULL;
CREATE TABLE days (
  date TEXT PRIMARY KEY, level TEXT, hardest TEXT NOT NULL DEFAULT '', best TEXT NOT NULL DEFAULT '', forward TEXT NOT NULL DEFAULT '');
CREATE TABLE habits (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, part TEXT NOT NULL DEFAULT 'day',
  full TEXT NOT NULL DEFAULT '', steady TEXT NOT NULL DEFAULT '', rough TEXT NOT NULL DEFAULT '', empty TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 1);
CREATE TABLE habit_log (
  habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE, date TEXT NOT NULL, level TEXT NOT NULL,
  PRIMARY KEY (habit_id, date));
CREATE TABLE weeks (monday TEXT PRIMARY KEY, data TEXT NOT NULL DEFAULT '{}', finished INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 1);
CREATE TABLE measures (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE readings (measure_id INTEGER NOT NULL REFERENCES measures(id) ON DELETE CASCADE, monday TEXT NOT NULL, value REAL NOT NULL, PRIMARY KEY (measure_id, monday));
CREATE TABLE calendars (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, url TEXT, color TEXT NOT NULL, raw TEXT NOT NULL DEFAULT '',
  synced INTEGER, error TEXT NOT NULL DEFAULT '', hidden INTEGER NOT NULL DEFAULT 0);
CREATE TABLE suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created INTEGER NOT NULL, source TEXT NOT NULL, summary TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '', changes TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', resolved INTEGER);
`, `
CREATE TABLE year_pages (year INTEGER NOT NULL, page TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', rev INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (year, page));
`];

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=4000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
  if (file !== ':memory:') fs.chmodSync(file, 0o600);
  const version = () => db.prepare('PRAGMA user_version').get().user_version;
  if (version() > MIGRATIONS.length) throw new Error('This planner file was made by a newer version of Daylevel. Update the app to open it.');
  if (version() < MIGRATIONS.length) {
    db.exec('BEGIN IMMEDIATE');
    try {
      for (let v = version(); v < MIGRATIONS.length; v++) { db.exec(MIGRATIONS[v]); db.exec(`PRAGMA user_version=${v + 1}`); }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  let depth = 0;
  /** Run fn as one all-or-nothing change. Can be nested. */
  db.tx = fn => {
    const name = `s${depth}`;
    db.exec(depth ? `SAVEPOINT ${name}` : 'BEGIN IMMEDIATE'); depth++;
    try { const r = fn(); depth--; db.exec(depth ? `RELEASE ${name}` : 'COMMIT'); return r; }
    catch (e) { depth--; db.exec(depth ? `ROLLBACK TO ${name}; RELEASE ${name}` : 'ROLLBACK'); throw e; }
  };
  return db;
}
