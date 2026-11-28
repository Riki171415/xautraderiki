// Indikator kausal berbasis candle tertutup (tanpa data N/masa depan):
// 1. Rezim volatilitas & tren: ATR(14) + Wilder ADX(14)
// 2. Struktur pasar: Break of Structure (BOS) / swing 5-bar fractal tertutup
// 3. Jendela berita makro AS deterministik (NFP, rilis AS 19.15-21.00 WIB, FOMC)

export function normalizeBar(b) {
  if (!b) return null;
  const raw = Array.isArray(b) && b.length >= 5
    ? { open: Number(b[1]), high: Number(b[2]), low: Number(b[3]), close: Number(b[4]) }
    : { open: Number(b.open), high: Number(b.high), low: Number(b.low), close: Number(b.close) };
  if (![raw.open, raw.high, raw.low, raw.close].every(Number.isFinite)) return null;
  return raw;
}

export function calcAtrAdx(closedBars, period = 14) {
  const bars = (closedBars || []).map(normalizeBar).filter(Boolean);
  if (bars.length < period + 1) {
    return { atr: null, adx: null, plusDi: null, minusDi: null, rangeRatio: null, calmVol: null, adxTrend: null };
  }
  const trList = [], plusList = [], minusList = [];
  for (let i = 1; i < bars.length; i++) {
    const cur = bars[i], prev = bars[i - 1];
    const tr = Math.max(cur.high - cur.low, Math.abs(cur.high - prev.close), Math.abs(cur.low - prev.close));
    const upMove = cur.high - prev.high;
    const downMove = prev.low - cur.low;
    trList.push(tr);
    plusList.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusList.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }
  const recentTr = trList.slice(-period);
  const atr = recentTr.reduce((s, v) => s + v, 0) / recentTr.length;
  const last = bars[bars.length - 1];
  const rangeRatio = atr > 0 ? (last.high - last.low) / atr : null;
  const calmVol = rangeRatio !== null ? rangeRatio >= 0.5 && rangeRatio <= 1.8 : null;

  if (bars.length < 2 * period + 1) {
    return { atr, adx: null, plusDi: null, minusDi: null, rangeRatio, calmVol, adxTrend: null };
  }

  let smTR = 0, smPlus = 0, smMinus = 0;
  for (let k = 0; k < period; k++) {
    smTR += trList[k];
    smPlus += plusList[k];
    smMinus += minusList[k];
  }
  const calcDiDx = () => {
    const plusDi = smTR > 0 ? (100 * smPlus) / smTR : 0;
    const minusDi = smTR > 0 ? (100 * smMinus) / smTR : 0;
    const sum = plusDi + minusDi;
    const dx = sum > 0 ? (100 * Math.abs(plusDi - minusDi)) / sum : 0;
    return { plusDi, minusDi, dx };
  };
  let lastDi = calcDiDx();
  const dxList = [lastDi.dx];
  for (let k = period; k < trList.length; k++) {
    smTR = smTR - smTR / period + trList[k];
    smPlus = smPlus - smPlus / period + plusList[k];
    smMinus = smMinus - smMinus / period + minusList[k];
    lastDi = calcDiDx();
    dxList.push(lastDi.dx);
  }
  let adx = dxList.slice(0, period).reduce((s, v) => s + v, 0) / period;
  for (let k = period; k < dxList.length; k++) {
    adx = (adx * (period - 1) + dxList[k]) / period;
  }
  return {
    atr,
    adx,
    plusDi: lastDi.plusDi,
    minusDi: lastDi.minusDi,
    rangeRatio,
    calmVol,
    adxTrend: adx >= 20,
  };
}

export function calcMarketStructure(closedBars) {
  const bars = (closedBars || []).map(normalizeBar).filter(Boolean);
  if (bars.length < 5) {
    return { structure: 'NEUTRAL', bosUp: false, bosDown: false, lastSwingHigh: null, lastSwingLow: null };
  }
  const swingHighs = [], swingLows = [];
  for (let i = 2; i <= bars.length - 3; i++) {
    const c = bars[i];
    const neighbors = [bars[i - 2], bars[i - 1], bars[i + 1], bars[i + 2]];
    if (neighbors.every(n => c.high > n.high)) swingHighs.push(c.high);
    if (neighbors.every(n => c.low < n.low)) swingLows.push(c.low);
  }
  const sh1 = swingHighs[swingHighs.length - 2], sh2 = swingHighs[swingHighs.length - 1];
  const sl1 = swingLows[swingLows.length - 2], sl2 = swingLows[swingLows.length - 1];
  const closeB = bars[bars.length - 1].close;
  const hhhl = Number.isFinite(sh1) && Number.isFinite(sh2) && Number.isFinite(sl1) && Number.isFinite(sl2) && sh2 > sh1 && sl2 > sl1;
  const lhll = Number.isFinite(sh1) && Number.isFinite(sh2) && Number.isFinite(sl1) && Number.isFinite(sl2) && sh2 < sh1 && sl2 < sl1;
  const bosUp = Boolean(hhhl || (Number.isFinite(sh2) && closeB > sh2));
  const bosDown = Boolean(lhll || (Number.isFinite(sl2) && closeB < sl2));
  const structure = bosUp && !bosDown ? 'UP' : bosDown && !bosUp ? 'DOWN' : 'NEUTRAL';
  return {
    structure,
    bosUp,
    bosDown,
    lastSwingHigh: sh2 ?? null,
    lastSwingLow: sl2 ?? null,
  };
}

export function newsWindowStatus(timestampMs = Date.now()) {
  const d = new Date(timestampMs);
  if (!Number.isFinite(d.getTime())) {
    return { isNfp: false, isUsMacro: false, isFomcWindow: false, blocked: false, label: 'Normal' };
  }
  const day = d.getUTCDay();
  const date = d.getUTCDate();
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
  const isNfp = day === 5 && date <= 7 && mins >= 12 * 60 && mins <= 14 * 60 + 30;
  const isUsMacro = day >= 1 && day <= 5 && mins >= 12 * 60 + 15 && mins <= 14 * 60;
  const isFomcWindow = day >= 1 && day <= 5 && mins >= 17 * 60 + 45 && mins <= 19 * 60 + 30;
  const blocked = isNfp || isUsMacro || isFomcWindow;
  const label = isNfp
    ? 'NFP (19.00–21.30 WIB)'
    : isUsMacro
      ? 'Rilis AS (19.15–21.00 WIB)'
      : isFomcWindow
        ? 'Jendela FOMC (00.45–02.30 WIB)'
        : 'Normal';
  return { isNfp, isUsMacro, isFomcWindow, blocked, label };
}

export function analyzeClosedBars(closedBars) {
  return {
    ...calcAtrAdx(closedBars),
    ...calcMarketStructure(closedBars),
  };
}
