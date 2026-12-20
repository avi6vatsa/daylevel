#!/usr/bin/env node
const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 13)) { console.error(`Daylevel needs Node 22.13 or newer. You have ${process.versions.node}.\nGet the current version from https://nodejs.org and try again.`); process.exit(1); }
// Node marks its built-in database as experimental in some versions. Keep that notice out of the way.
const warn = process.emitWarning; process.emitWarning = (w, ...a) => { if (!String(w).includes('SQLite')) warn.call(process, w, ...a); };
const { main } = await import('../src/cli.js');
await main(process.argv.slice(2));
