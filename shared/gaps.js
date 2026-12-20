/** First free start (minutes) for something `minutes` long, on a 15-minute grid, or null. */
export function findGap(items, minutes, from, to) {
  const busy = items.filter(i => i.start != null && i.end > i.start).sort((a, b) => a.start - b.start);
  let at = Math.ceil(from / 15) * 15;
  for (const b of busy) { if (b.start >= at + minutes) break; if (b.end > at) at = Math.ceil(b.end / 15) * 15; }
  return at + minutes <= to ? at : null;
}
/** Side-by-side columns for things that overlap: adds `col` and `cols`. */
export function columns(items) {
  const list = [...items].sort((a, b) => a.start - b.start || b.end - a.end), out = [];
  let group = [], end = -1;
  const close = () => { const cols = Math.max(0, ...group.map(g => g.col + 1)); group.forEach(g => out.push({ ...g, cols })); group = []; };
  for (const i of list) {
    if (i.start >= end) { close(); end = -1; }
    const taken = new Set(group.filter(g => g.end > i.start).map(g => g.col));
    let col = 0; while (taken.has(col)) col++;
    group.push({ ...i, col }); end = Math.max(end, i.end);
  }
  close(); return out;
}
