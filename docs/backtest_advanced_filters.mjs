// Backtest v3: uji walk-forward 3 filter lanjutan di atas filter lolos uji sebelumnya:
// 1. Rezim market (ATR range ratio 0.5–1.8 = calmVol; ADX >= 20 = adxTrend; ADX < 20 = adxRange)
// 2. Struktur harga BOS / fractal 5-bar tertutup (bosMatch: structure === direction)
// 3. Jadwal berita makro AS deterministik (noNfp: bukan NFP; noNews: bukan NFP / rilis AS 19.15-21.00 WIB / FOMC)
// Jalankan: node docs/backtest_advanced_filters.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { analyzeClosedBars, newsWindowStatus } from '../frontend/src/zoneRegime.mjs';

const { calcRSMatrix } = createRequire(import.meta.url)('../backend/rule_engine.js');
const load = tf => JSON.parse(fs.readFileSync(new URL(`./zone-history-${tf}.json`, import.meta.url))).bars
  .map(b => ({ t: b.time * 1000, open: b.open, high: b.high, low: b.low, close: b.close }));

const SPREAD = 0.24;
const H1_REAL_FROM = Date.UTC(2017, 2, 1);
function aggregate(bars, ms) {
  const out = [];
  for (const b of bars) {
    const t = Math.floor(b.t / ms) * ms, last = out.at(-1);
    if (last && last.t === t) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
    } else out.push({ t, open: b.open, high: b.high, low: b.low, close: b.close });
  }
  return out;
}

const m1 = load('m1'), m5 = load('m5'), h1 = load('h1').filter(b => b.t >= Date.UTC(2017, 1, 27));
const BARS = { '15m': aggregate(m1, 900000), '30m': aggregate(m1, 1800000), '1h': load('h1'), '4h': load('h4'), '1d': load('d1'), '1w': load('w1'), '1M': load('mn1') };
const LABEL = { '15m': 'M15', '30m': 'M30', '1h': 'H1', '4h': 'H4', '1d': 'Daily', '1w': 'Week' };
const PLANS = [
  ['15m', m1, 10, ['1h', '4h'], 'conf+htf+session'],
  ['30m', m1, 20, ['4h', '1d'], 'tanpa filter'],
  ['1h', m5, 10, ['4h', '1d'], 'htf+session'],
  ['4h', m5, 40, ['1d', '1w'], 'htf+session'],
  ['1d', m5, 200, ['1w', '1M'], 'htf+session'],
  ['1w', h1, 70, ['1M'], 'htf'],
];

const LADDER = ['s4', 's3', 's2', 's1', 'pivot', 'r1', 'r2', 'r3', 'r4'];
const LEVELS = { BUY: ['pivot', 's1', 's2', 's3'], SELL: ['pivot', 'r1', 'r2', 'r3'] };
const sessionOf = t => {
  const h = new Date(t + 7 * 3600000).getUTCHours();
  return h >= 6 && h < 14 ? 'ASIA' : h >= 14 && h < 20 ? 'EROPA' : h >= 20 || h < 4 ? 'USA' : 'TRANSISI';
};
function lastAtOrBefore(bars, t) {
  let lo = 0, hi = bars.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (bars[m].t <= t) { out = m; lo = m + 1; } else hi = m - 1; }
  return out;
}
function lowerBound(bars, t) {
  let lo = 0, hi = bars.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (bars[m].t < t) lo = m + 1; else hi = m; }
  return lo;
}
function htfContext(tf, t) {
  const bars = BARS[tf], i = lastAtOrBefore(bars, t);
  if (i < 1) return null;
  const N = bars[i], B = bars[i - 1];
  const rs = calcRSMatrix(B, { open: N.open }, tf);
  if (!rs.available) return null;
  return { direction: N.open > B.open ? 'UP' : N.open < B.open ? 'DOWN' : 'NEUTRAL', levels: ['s3', 's2', 's1', 'pivot', 'r1', 'r2', 'r3'].map(k => rs[k]) };
}

function simulateNext(path, side, level, tp1, sl) {
  const buy = side === 'BUY';
  const hit = (b, p) => (buy ? b.low <= p : b.high >= p);
  const reach = (b, p) => (buy ? b.high >= p : b.low <= p);
  const i = path.findIndex(b => hit(b, level));
  if (i < 0) return null;
  const at = path[i].t;
  const risk = Math.abs(level - sl);
  if (hit(path[i], sl)) return { at, r: -1, risk };
  const R = p => (buy ? p - level : level - p) / risk;
  for (let j = i; j < path.length; j++) {
    const b = path[j];
    if (hit(b, sl)) return { at, r: R(sl), risk };
    if (reach(b, tp1)) return { at, r: R(tp1), risk };
  }
  return { at, r: R(path.at(-1).close), risk };
}

const stat = list => {
  const n = list.length;
  if (!n) return { n: 0, winRate: null, netR: null, totalR: 0, maxDD: 0 };
  const wins = list.filter(x => x.net > 0).length;
  const sum = list.reduce((s, x) => s + x.net, 0);
  let peak = 0, eq = 0, dd = 0;
  for (const x of [...list].sort((a, b) => a.t - b.t)) { eq += x.net; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq); }
  return { n, winRate: +(100 * wins / n).toFixed(1), netR: +(sum / n).toFixed(3), totalR: +sum.toFixed(1), maxDD: +dd.toFixed(1) };
};

const ADV_RULES = [
  ['base', () => true],
  ['calmVol', t => t.calmVol === true],
  ['adxTrend', t => t.adxTrend === true],
  ['adxRange', t => t.adxTrend === false],
  ['bos', t => t.bosMatch === true],
  ['noNfp', t => !t.news.isNfp],
  ['noNews', t => !t.news.blocked],
  ['calmVol+bos', t => t.calmVol === true && t.bosMatch === true],
  ['calmVol+noNews', t => t.calmVol === true && !t.news.blocked],
  ['bos+noNews', t => t.bosMatch === true && !t.news.blocked],
  ['calmVol+bos+noNews', t => t.calmVol === true && t.bosMatch === true && !t.news.blocked],
  ['adxTrend+bos+noNews', t => t.adxTrend === true && t.bosMatch === true && !t.news.blocked],
];

const report = {};
const summary = {};

for (const [tf, path, minPath, htfs, baseName] of PLANS) {
  const fullBars = BARS[tf];
  const bars = fullBars.filter(b => b.t >= Math.max(path[0].t, H1_REAL_FROM));
  const trades = [];
  for (let i = 1; i < bars.length - 1; i++) {
    const B = bars[i - 1], N = bars[i], from = lowerBound(path, N.t), to = lowerBound(path, bars[i + 1].t);
    if (to - from < minPath) continue;
    const rs = calcRSMatrix(B, { open: N.open }, tf);
    if (!rs.available) continue;
    const dir = N.open > B.open ? 'UP' : N.open < B.open ? 'DOWN' : 'NEUTRAL';
    if (dir === 'NEUTRAL') continue;
    const side = dir === 'UP' ? 'BUY' : 'SELL';
    const ctx = htfs.map(h => htfContext(h, N.t)).filter(Boolean);
    const htfOk = ctx.length === htfs.length && ctx.every(c => c.direction === dir);
    const fullIdx = lowerBound(fullBars, N.t);
    const regime = analyzeClosedBars(fullBars.slice(Math.max(0, fullIdx - 60), fullIdx));
    const bosMatch = regime.structure === dir;
    const segment = path.slice(from, to);

    for (const lvl of LEVELS[side]) {
      const k = LADDER.indexOf(lvl), dn = k - 1, up = k + 1;
      const level = rs[lvl], tp1 = side === 'BUY' ? rs[LADDER[up]] : rs[LADDER[dn]], tp2 = side === 'BUY' ? rs[LADDER[up + 1]] : rs[LADDER[dn - 1]], sl = side === 'BUY' ? rs[LADDER[dn]] : rs[LADDER[up]];
      if (![level, tp1, tp2, sl].every(Number.isFinite)) continue;
      if (side === 'BUY' ? !(sl < level && level < tp1 && tp1 < tp2) : !(sl > level && level > tp1 && tp1 > tp2)) continue;
      if (side === 'BUY' ? N.open <= level : N.open >= level) continue;
      const tol = 0.15 * Math.abs(level - sl);
      const confOk = ctx.some(c => c.levels.some(v => Math.abs(v - level) <= tol));
      const o = simulateNext(segment, side, level, tp1, sl);
      if (!o) continue;
      const ses = sessionOf(o.at);
      const sesOk = ses === 'EROPA' || ses === 'USA';
      const baseOk = baseName === 'conf+htf+session' ? (confOk && htfOk && sesOk)
        : baseName === 'htf+session' ? (htfOk && sesOk)
          : baseName === 'htf' ? htfOk : true;
      trades.push({
        t: N.t,
        net: o.r - SPREAD / o.risk,
        baseOk,
        calmVol: regime.calmVol,
        adxTrend: regime.adxTrend,
        bosMatch,
        news: newsWindowStatus(o.at),
      });
    }
  }

  const times = [...new Set(trades.map(x => x.t))].sort((a, b) => a - b);
  const cut = times[Math.floor(times.length * 0.6)];
  const evalSet = (list, fn) => {
    const pick = list.filter(fn);
    return { train: stat(pick.filter(x => x.t < cut)), test: stat(pick.filter(x => x.t >= cut)), all: stat(pick) };
  };

  const baseList = trades.filter(x => x.baseOk);
  const baseVariants = {};
  const rawVariants = {};
  for (const [name, fn] of ADV_RULES) {
    baseVariants[name === 'base' ? 'base' : `base+${name}`] = evalSet(baseList, fn);
    rawVariants[name === 'base' ? 'raw' : `raw+${name}`] = evalSet(trades, fn);
  }

  const baseStat = baseVariants.base;
  const marked = Object.entries(baseVariants).map(([name, s]) => {
    const passed = name !== 'base'
      && s.train.n > 0 && s.train.netR > 0
      && s.test.n >= 15 && s.test.netR > (baseStat.test.netR ?? -Infinity);
    return { name, ...s, passed };
  });
  const passing = marked.filter(x => x.passed).sort((a, b) => b.test.netR - a.test.netR);

  report[tf] = {
    label: LABEL[tf],
    baseRule: baseName,
    from: new Date(times[0]).toISOString().slice(0, 10),
    cut: new Date(cut).toISOString().slice(0, 10),
    to: new Date(times.at(-1)).toISOString().slice(0, 10),
    baseVariants: marked,
    rawVariants,
    passing: passing.map(x => x.name),
  };

  summary[tf] = {
    label: LABEL[tf],
    baseRule: baseName,
    from: report[tf].from,
    cut: report[tf].cut,
    to: report[tf].to,
    base: baseStat,
    variants: {
      calmVol: baseVariants['base+calmVol'],
      adxTrend: baseVariants['base+adxTrend'],
      bos: baseVariants['base+bos'],
      noNews: baseVariants['base+noNews'],
      calmVolBosNoNews: baseVariants['base+calmVol+bos+noNews'],
    },
    passing: passing.map(x => ({ name: x.name, train: x.train, test: x.test })),
    bestPassing: passing[0] ? { name: passing[0].name, train: passing[0].train, test: passing[0].test } : null,
  };
}

fs.writeFileSync(new URL('./zone-advanced-backtest.json', import.meta.url), JSON.stringify({
  generatedAt: new Date().toISOString(),
  source: 'MT5 Exness XAUUSDc',
  spread: SPREAD,
  passCriteria: 'train.netR > 0 && test.netR > base.test.netR && test.n >= 15',
  report,
}, null, 1));

fs.writeFileSync(new URL('../frontend/src/zoneAdvancedSummary.json', import.meta.url), JSON.stringify({
  generatedAt: new Date().toISOString(),
  source: 'MT5 Exness XAUUSDc',
  spread: SPREAD,
  passCriteria: 'train.netR > 0 && test.netR > base.test.netR && test.n >= 15',
  timeframes: summary,
}, null, 1));

for (const [tf, r] of Object.entries(report)) {
  const b = r.baseVariants[0];
  console.log(`== ${r.label} (${r.baseRule}) ${r.from}..${r.cut}..${r.to} | BASE tr(${b.train.n}, ${b.train.winRate}%, ${b.train.netR}R) te(${b.test.n}, ${b.test.winRate}%, ${b.test.netR}R)`);
  for (const v of r.baseVariants.slice(1)) {
    const tag = v.passed ? ' [LOLOS]' : '';
    console.log(`  ${v.name.padEnd(25)} tr(${String(v.train.n).padStart(4)}, ${String(v.train.winRate ?? '-').padStart(5)}%, ${String(v.train.netR ?? '-').padStart(6)}R) | te(${String(v.test.n).padStart(4)}, ${String(v.test.winRate ?? '-').padStart(5)}%, ${String(v.test.netR ?? '-').padStart(6)}R)${tag}`);
  }
}
