const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const cjs = require('./zone_regime');

test('backend zone_regime.js matches frontend zoneRegime.mjs across bars and news windows', async () => {
  const esm = await import(pathToFileURL(path.join(__dirname, '../frontend/src/zoneRegime.mjs')).href);
  const bars = [
    [1, 100, 104, 98, 103], [2, 103, 107, 101, 106], [3, 106, 110, 104, 105],
    [4, 105, 106, 100, 101], [5, 101, 102, 97, 98], [6, 98, 99, 95, 97],
    [7, 97, 104, 96, 103], [8, 103, 112, 102, 111], [9, 111, 118, 110, 115],
    [10, 115, 116, 108, 109], [11, 109, 110, 105, 106], [12, 106, 107, 102, 105],
    ...Array.from({ length: 22 }, (_, i) => [13 + i, 105 + i, 112 + i, 104 + i, 110 + i]),
  ];
  assert.deepEqual(cjs.analyzeClosedBars(bars), esm.analyzeClosedBars(bars));
  for (const ts of [Date.UTC(2026, 10, 6, 13, 30), Date.UTC(2026, 10, 10, 13, 0), Date.UTC(2026, 10, 11, 18, 30), Date.UTC(2026, 10, 11, 9, 0)]) {
    assert.deepEqual(cjs.newsWindowStatus(ts), esm.newsWindowStatus(ts));
  }
});
