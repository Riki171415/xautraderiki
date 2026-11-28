import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBar, calcAtrAdx, calcMarketStructure, newsWindowStatus, analyzeClosedBars } from './zoneRegime.mjs';

test('normalizeBar accepts both object and OHLCV array formats', () => {
  assert.deepEqual(normalizeBar([1000, 10, 15, 8, 12, 99]), { open: 10, high: 15, low: 8, close: 12 });
  assert.deepEqual(normalizeBar({ open: '10', high: '15', low: '8', close: '12' }), { open: 10, high: 15, low: 8, close: 12 });
  assert.equal(normalizeBar({ open: 10, high: NaN, low: 8, close: 12 }), null);
});

test('calcAtrAdx returns nulls when bars insufficient, then computes ATR/ADX on steady trend', () => {
  const short = Array.from({ length: 10 }, (_, i) => ({ open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i }));
  assert.equal(calcAtrAdx(short).atr, null);

  const mid = Array.from({ length: 20 }, (_, i) => ({ open: 100 + i, high: 103 + i, low: 99 + i, close: 102 + i }));
  const midRes = calcAtrAdx(mid);
  assert.ok(midRes.atr > 0);
  assert.equal(midRes.calmVol, true);
  assert.equal(midRes.adx, null);

  const trend = Array.from({ length: 35 }, (_, i) => ({ open: 100 + i * 2, high: 103 + i * 2, low: 99 + i * 2, close: 102 + i * 2 }));
  const res = calcAtrAdx(trend);
  assert.ok(res.atr > 0);
  assert.ok(res.adx > 20);
  assert.equal(res.adxTrend, true);
  assert.equal(res.calmVol, true);
});

test('calcMarketStructure detects UP trend BOS and DOWN trend BOS from confirmed 5-bar fractals', () => {
  // Build two higher swing highs (110, 118) and two higher swing lows (95, 102)
  const upBars = [
    { open: 100, high: 104, low: 98, close: 103 },
    { open: 103, high: 107, low: 101, close: 106 },
    { open: 106, high: 110, low: 104, close: 105 }, // swing high 110
    { open: 105, high: 106, low: 100, close: 101 },
    { open: 101, high: 102, low: 97, close: 98 },
    { open: 98, high: 99, low: 95, close: 97 },    // swing low 95
    { open: 97, high: 104, low: 96, close: 103 },
    { open: 103, high: 112, low: 102, close: 111 },
    { open: 111, high: 118, low: 110, close: 115 }, // swing high 118
    { open: 115, high: 116, low: 108, close: 109 },
    { open: 109, high: 110, low: 105, close: 106 },
    { open: 106, high: 107, low: 102, close: 105 }, // swing low 102
    { open: 105, high: 111, low: 104, close: 110 },
    { open: 110, high: 114, low: 109, close: 113 },
  ];
  const up = calcMarketStructure(upBars);
  assert.equal(up.structure, 'UP');
  assert.equal(up.bosUp, true);
  assert.equal(up.bosDown, false);
  assert.equal(up.lastSwingHigh, 118);
  assert.equal(up.lastSwingLow, 102);

  // Mirror downwards
  const downBars = upBars.map(b => ({ open: 300 - b.open, high: 300 - b.low, low: 300 - b.high, close: 300 - b.close }));
  const down = calcMarketStructure(downBars);
  assert.equal(down.structure, 'DOWN');
  assert.equal(down.bosDown, true);
  assert.equal(down.bosUp, false);
});

test('newsWindowStatus flags NFP, US macro release, FOMC, and normal hours', () => {
  // 2026-11-06 is the first Friday of Nov 2026
  const nfp = newsWindowStatus(Date.UTC(2026, 10, 6, 13, 30));
  assert.equal(nfp.isNfp, true);
  assert.equal(nfp.blocked, true);
  assert.equal(nfp.label, 'NFP (19.00–21.30 WIB)');

  // 2026-11-10 is a Tuesday (day=2), 13:00 UTC
  const macro = newsWindowStatus(Date.UTC(2026, 10, 10, 13, 0));
  assert.equal(macro.isNfp, false);
  assert.equal(macro.isUsMacro, true);
  assert.equal(macro.blocked, true);
  assert.equal(macro.label, 'Rilis AS (19.15–21.00 WIB)');

  // 2026-11-11 is a Wednesday, 18:30 UTC
  const fomc = newsWindowStatus(Date.UTC(2026, 10, 11, 18, 30));
  assert.equal(fomc.isFomcWindow, true);
  assert.equal(fomc.blocked, true);
  assert.equal(fomc.label, 'Jendela FOMC (00.45–02.30 WIB)');

  // 2026-11-11 Wednesday 09:00 UTC -> Normal
  const normal = newsWindowStatus(Date.UTC(2026, 10, 11, 9, 0));
  assert.equal(normal.blocked, false);
  assert.equal(normal.label, 'Normal');
});

test('analyzeClosedBars combines ATR/ADX and market structure', () => {
  const trend = Array.from({ length: 35 }, (_, i) => [i * 1000, 100 + i * 2, 103 + i * 2, 99 + i * 2, 102 + i * 2]);
  const res = analyzeClosedBars(trend);
  assert.ok(res.atr > 0);
  assert.equal(res.adxTrend, true);
  assert.equal(res.structure, 'NEUTRAL'); // monotonic linear rise has no 5-bar swing high/low
});
