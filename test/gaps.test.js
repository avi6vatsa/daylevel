import test from 'node:test';
import assert from 'node:assert/strict';
import { findGap, columns } from '../shared/gaps.js';
const b = (start, end) => ({ start, end });
test('finds the first gap that fits', () => {
  assert.equal(findGap([b(540, 600), b(615, 700)], 30, 540, 1200), 705);
  assert.equal(findGap([b(540, 600), b(630, 700)], 30, 540, 1200), 600);
  assert.equal(findGap([], 60, 547, 1200), 555);
  assert.equal(findGap([b(540, 1200)], 15, 540, 1200), null);
  assert.equal(findGap([b(540, 900), b(560, 600)], 30, 540, 1200), 900);
});
test('overlapping things share the width, separate ones keep it all', () => {
  const r = columns([b(540, 600), b(570, 630), b(600, 660), b(700, 760)]);
  assert.deepEqual(r.map(x => [x.col, x.cols]), [[0, 2], [1, 2], [0, 2], [0, 1]]);
});
