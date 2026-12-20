import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = 'Daylevel';
export const VERSION = '0.1.0';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const home = () => process.env.DAYLEVEL_HOME || path.join(os.homedir(), '.daylevel');
export const dbFile = () => path.join(home(), 'daylevel.db');
export const PORT = Number(process.env.DAYLEVEL_PORT) || 4747;
