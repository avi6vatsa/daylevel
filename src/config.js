import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = 'Daylevel';
export const VERSION = '0.1.0';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const home = () => process.env.DAYLEVEL_HOME || path.join(os.homedir(), '.daylevel');
/** Tells one plan from another, so a demo or a second plan on the same port isn't mistaken for this one. */
export const planId = () => { let h = path.resolve(home()); try { h = fs.realpathSync(h); } catch { /* not made yet */ } return crypto.createHash('sha256').update(h).digest('hex').slice(0, 16); };
export const dbFile = () => path.join(home(), 'daylevel.db');
export const PORT = Number(process.env.DAYLEVEL_PORT) || 4747;
