// Ichimoku (17.12): Kinko Hyo with trade plans, filters measured one by one. No lookahead:
// - cloud that price is compared with at bar i = Senkou A/B computed at bar i − disp (drawn disp bars ahead);
// - "future cloud" = Senkou A/B computed at bar i (unshifted);
// - Chikou check = close[i] vs close[i − disp] and vs the cloud at bar i − disp (never close[i + disp]).
// Agents (17.12): strategy critic, price action, ICT, Dow + web/GitHub research (freqtrade/technical ichimoku()).
import type { Bar } from './indicators';

export interface IchiOpts { conv: number; base: number; spanB: number; disp: number }
export const ICHI_CLASSIC: IchiOpts = { conv: 9, base: 26, spanB: 52, disp: 26 };
export const ICHI_CRYPTO: IchiOpts = { conv: 20, base: 60, spanB: 120, disp: 30 };

type L = (number | null)[];
const mid = (bars: Bar[], i: number, len: number) => {
  if (i < len - 1) return null;
  let h = -Infinity, l = Infinity;
  for (let j = i - len + 1; j <= i; j++) { h = Math.max(h, bars[j].high); l = Math.min(l, bars[j].low); }
  return (h + l) / 2;
};
export function atr14(bars: Bar[]): L {
  const out: L = []; let v: number | null = null, s = 0;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i], pc = i ? bars[i - 1].close : b.close, tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
    if (i < 14) { s += tr; if (i === 13) v = s / 14; out.push(v); continue; }
    v = (v! * 13 + tr) / 14; out.push(v);
  }
  return out;
}

export interface Ichi { tenkan: L; kijun: L; spanA: L; spanB: L; /** cloud at bar i (shifted) */ cloudTop: L; cloudBot: L; /** −1 below, 0 inside, 1 above */ side: number[] }
export function ichimoku(bars: Bar[], o: IchiOpts = ICHI_CLASSIC): Ichi {
  const N = bars.length, tenkan: L = [], kijun: L = [], spanA: L = [], spanB: L = [], cloudTop: L = [], cloudBot: L = [], side: number[] = [];
  for (let i = 0; i < N; i++) {
    const t = mid(bars, i, o.conv), k = mid(bars, i, o.base);
    tenkan.push(t); kijun.push(k);
    spanA.push(t === null || k === null ? null : (t + k) / 2); spanB.push(mid(bars, i, o.spanB));
  }
  for (let i = 0; i < N; i++) {
    const j = i - o.disp, a = j >= 0 ? spanA[j] : null, b = j >= 0 ? spanB[j] : null;
    const top = a === null || b === null ? null : Math.max(a, b), bot = a === null || b === null ? null : Math.min(a, b);
    cloudTop.push(top); cloudBot.push(bot);
    side.push(top === null ? 0 : bars[i].close > top! ? 1 : bars[i].close < bot! ? -1 : 0);
  }
  return { tenkan, kijun, spanA, spanB, cloudTop, cloudBot, side };
}

export interface Pivot { i: number; price: number; hi: boolean }
/** swing pivots (3/3), known only 3 bars later: `at` = i + 3 */
export function pivots(bars: Bar[], k = 3): Pivot[] {
  const out: Pivot[] = [];
  for (let i = k; i < bars.length - k; i++) {
    let hi = true, lo = true;
    for (let j = i - k; j <= i + k; j++) { if (j === i) continue; if (bars[j].high >= bars[i].high) hi = false; if (bars[j].low <= bars[i].low) lo = false; }
    if (hi) out.push({ i, price: bars[i].high, hi: true });
    if (lo) out.push({ i, price: bars[i].low, hi: false });
  }
  return out;
}

/** higher-timeframe cloud side per bar, from the last HTF candle that closed before this bar opened */
export function htfSide(bars: Bar[], sec: number, o: IchiOpts = ICHI_CLASSIC): number[] {
  const agg: Bar[] = [], idx: number[] = [];
  for (const b of bars) {
    const t = Math.floor((b.time as number) / sec) * sec, last = agg.at(-1);
    if (last && last.time === t) { last.high = Math.max(last.high, b.high); last.low = Math.min(last.low, b.low); last.close = b.close; last.volume += b.volume; }
    else agg.push({ time: t, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume });
    idx.push(agg.length - 1);
  }
  const s = ichimoku(agg, o).side;
  return idx.map((k) => (k > 0 ? s[k - 1] : 0));
}

/** TD Sequential setup count: +n = n closes in a row above close 4 bars earlier, −n below */
export function tdSetup(bars: Bar[]): number[] {
  const out: number[] = []; let c = 0;
  for (let i = 0; i < bars.length; i++) {
    if (i < 4) { out.push(0); continue; }
    const up = bars[i].close > bars[i - 4].close, dn = bars[i].close < bars[i - 4].close;
    c = up ? (c > 0 ? c + 1 : 1) : dn ? (c < 0 ? c - 1 : -1) : 0;
    out.push(c);
  }
  return out;
}

export interface IchiFilters { entry: 'tk' | 'kumo'; chikou: boolean; htf: number | null; regime: boolean; liq: boolean; tdExit: boolean }
export const ICHI_BASE: IchiFilters = { entry: 'tk', chikou: false, htf: null, regime: false, liq: false, tdExit: false };
export type IchiExit = 'Kijun kırıldı' | 'stop' | 'TD 9' | 'açık';
export interface IchiTrade {
  i: number; dir: 1 | -1; entry: number; stop: number; targets: number[]; liqTarget: number | null;
  exitAt: number | null; exit: number | null; why: IchiExit; r: number | null;
  /** how many of the quality checks passed (chikou, future cloud, htf, regime, liquidity) */ score: number; checks: string[];
}

const HTF_OF: Record<number, number> = { 900: 3600, 3600: 14400, 14400: 86400, 86400: 604800 };
/** measured defaults (17.12, Gate 40 coins × 3000 candles): 1d Kumo breakout +0.46R (all 3 periods +), 4h TK + regime +0.16R,
 *  1h TK + higher-TF cloud +0.18R; liquidity filter and TD9 exit did not help, 20/60/120 mixed. */
export function ichiDefaults(bars: Bar[]): IchiFilters {
  const s = bars.length > 1 ? (bars[1].time as number) - (bars[0].time as number) : 3600;
  if (s >= 86400) return { ...ICHI_BASE, entry: 'kumo' };
  if (s >= 14400) return { ...ICHI_BASE, regime: true };
  return { ...ICHI_BASE, htf: htfFor(bars) };
}
export const htfFor = (bars: Bar[]) => { const s = bars.length > 1 ? (bars[1].time as number) - (bars[0].time as number) : 3600; return HTF_OF[s] ?? s * 4; };

export function ichiTrades(bars: Bar[], f: IchiFilters = ICHI_BASE, o: IchiOpts = ICHI_CLASSIC): IchiTrade[] {
  const N = bars.length, ic = ichimoku(bars, o), a = atr14(bars), td = f.tdExit ? tdSetup(bars) : [];
  const hs = htfSide(bars, f.htf ?? htfFor(bars), o), pv = pivots(bars);
  const c = bars.map((b) => b.close), out: IchiTrade[] = [];
  let open: IchiTrade | null = null;
  for (let i = o.spanB + o.disp + 2; i < N; i++) {
    const A = a[i]!, k = ic.kijun[i], t = ic.tenkan[i], k1 = ic.kijun[i - 1], t1 = ic.tenkan[i - 1];
    if (k === null || t === null || k1 === null || t1 === null || !A) continue;
    // manage the open trade first (exits on this bar's close / range)
    if (open && open.exitAt === null) {
      const d = open.dir;
      if (d === 1 ? bars[i].low <= open.stop : bars[i].high >= open.stop) { open.exitAt = i; open.exit = open.stop; open.why = 'stop'; }
      else if ((c[i] - k) * d < 0) { open.exitAt = i; open.exit = c[i]; open.why = 'Kijun kırıldı'; }
      else if (f.tdExit && td[i] === 9 * d) { open.exitAt = i; open.exit = c[i]; open.why = 'TD 9'; }
      if (open.exitAt !== null) open.r = ((open.exit! - open.entry) * d - open.entry * 0.0014) / Math.abs(open.entry - open.stop);
      continue;
    }
    // entry trigger
    let dir = 0;
    if (f.entry === 'tk') {
      if (t > k && t1 <= k1 && ic.side[i] === 1) dir = 1;
      else if (t < k && t1 >= k1 && ic.side[i] === -1) dir = -1;
    } else {
      if (ic.side[i] === 1 && ic.side[i - 1] !== 1 && t > k) dir = 1;
      else if (ic.side[i] === -1 && ic.side[i - 1] !== -1 && t < k) dir = -1;
    }
    if (!dir) continue;
    // quality checks
    const checks: string[] = [];
    const j = i - o.disp;
    const chikouOk = j >= 0 && (c[i] - c[j]) * dir > 0 && ic.cloudTop[j] !== null && (dir === 1 ? c[i] > ic.cloudTop[j]! : c[i] < ic.cloudBot[j]!);
    if (chikouOk) checks.push('Chikou serbest');
    const futOk = ic.spanA[i] !== null && ic.spanB[i] !== null && (ic.spanA[i]! - ic.spanB[i]!) * dir > 0;
    if (futOk) checks.push('gelecek bulut aynı renk');
    const htfOk = hs[i] === dir;
    if (htfOk) checks.push('üst zaman dilimi bulut aynı yönde');
    // regime (Dow agent): flat when ≥2 of: inside cloud, Kijun moved < 0.5 ATR in 26 bars, 40-bar range < 4 ATR, thin cloud < 0.3 ATR
    let flat = 0;
    if (ic.side[i] === 0) flat++;
    if (i >= 26 && ic.kijun[i - 26] !== null && Math.abs(k - ic.kijun[i - 26]!) < 0.5 * A) flat++;
    let hh = -Infinity, ll = Infinity; for (let q = i - 39; q <= i; q++) { hh = Math.max(hh, bars[q].high); ll = Math.min(ll, bars[q].low); }
    if (hh - ll < 4 * A) flat++;
    if (ic.cloudTop[i] !== null && ic.cloudTop[i]! - ic.cloudBot[i]! < 0.3 * A) flat++;
    const trendOk = flat < 2;
    if (trendOk) checks.push('trendli rejim');
    // stop: Kijun ∓ 0.25 ATR, at least 1 ATR, skip beyond 3 ATR
    let stop = k - dir * 0.25 * A;
    if ((c[i] - stop) * dir < A) stop = c[i] - dir * A;
    const risk = Math.abs(c[i] - stop);
    if (risk > 3 * A) continue;
    // liquidity: nearest confirmed swing (or equal highs/lows) in the trade direction beyond the entry
    let liqTarget: number | null = null;
    for (const p of pv) {
      if (p.i + 3 > i || p.hi !== (dir === 1) || i - p.i > 300) continue;
      if ((p.price - c[i]) * dir <= 0) continue;
      if (liqTarget === null || Math.abs(p.price - c[i]) < Math.abs(liqTarget - c[i])) liqTarget = p.price;
    }
    const liqOk = liqTarget === null || Math.abs(liqTarget - c[i]) >= 1.5 * risk;
    if (liqOk) checks.push(liqTarget === null ? 'önde likidite engeli yok' : 'likidite hedefi ≥1,5R');
    if (f.chikou && !chikouOk) continue;
    if (f.htf !== null && !htfOk) continue;
    if (f.regime && !trendOk) continue;
    if (f.liq && !liqOk) continue;
    open = { i, dir: dir as 1 | -1, entry: c[i], stop, targets: [c[i] + dir * 1.5 * risk, c[i] + dir * 2.5 * risk], liqTarget, exitAt: null, exit: null, why: 'açık', r: null, score: checks.length, checks };
    out.push(open);
  }
  return out;
}

/** simple benchmark (strategy critic): close crosses EMA200, exit on the opposite cross or a 2-ATR stop */
export function emaBreakTrades(bars: Bar[]): { i: number; r: number | null }[] {
  const c = bars.map((b) => b.close), a = atr14(bars), out: { i: number; r: number | null }[] = [];
  let e: number | null = null; const E: number[] = [];
  for (const x of c) { e = e === null ? x : e + (2 / 201) * (x - e); E.push(e); }
  let o: { i: number; dir: number; entry: number; stop: number; r: number | null } | null = null;
  for (let i = 201; i < c.length; i++) {
    if (o && o.r === null) {
      const hit = o.dir === 1 ? bars[i].low <= o.stop : bars[i].high >= o.stop;
      const flip = (c[i] - E[i]) * o.dir < 0;
      if (hit || flip) { const x = hit ? o.stop : c[i]; o.r = ((x - o.entry) * o.dir - o.entry * 0.0014) / Math.abs(o.entry - o.stop); }
      continue;
    }
    const d = c[i] > E[i] && c[i - 1] <= E[i - 1] ? 1 : c[i] < E[i] && c[i - 1] >= E[i - 1] ? -1 : 0;
    if (!d || !a[i]) continue;
    o = { i, dir: d, entry: c[i], stop: c[i] - d * 2 * a[i]!, r: null };
    out.push(o);
  }
  return out;
}
