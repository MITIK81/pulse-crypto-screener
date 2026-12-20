// SMC Toolkit (17.12): clean TypeScript port of the user's licensed QuantZee "SMC Toolkit Pro" (personal use only, never share).
// Pivots: a tie with a LATER bar keeps the earlier bar (equal neighbouring highs would otherwise hide the swing).
// No lookahead: a pivot of length n at bar k is known only at bar k + n. Fix vs. original: internal BOS/CHoCH lines are drawn
// at the internal level that broke (the Pine drew them at the swing level).
import type { Bar } from './indicators';
import { atr14, htfFor } from './ichimoku';

export interface SmcEvent { i: number; dir: 1 | -1; kind: 'BOS' | 'CHoCH'; level: number; from: number; internal: boolean }
export interface SmcZone { from: number; to: number | null; top: number; bottom: number; dir: 1 | -1; /** order blocks: the bar whose break created the block; it is not known before that */ born?: number }
export interface SmcPoint { i: number; price: number; tag: string }
export interface Smc {
  events: SmcEvent[]; obs: SmcZone[]; fvgs: SmcZone[]; points: SmcPoint[];
  eq: { a: number; b: number; pa: number; pb: number; high: boolean }[]; sweeps: { i: number; dir: 1 | -1 }[];
  swTrend: number[]; inTrend: number[]; lastHi: { i: number; p: number } | null; lastLo: { i: number; p: number } | null;
  htfHi: number | null; htfLo: number | null;
}
export const SMC = { swing: 25, internal: 5, eqLen: 3, eqTol: 0.1, obMax: 5, fvgMax: 8, htfLen: 10 };

const isPH = (b: Bar[], k: number, n: number) => { if (k < n || k + n >= b.length) return false; for (let j = k - n; j <= k + n; j++) if (j < k ? b[j].high >= b[k].high : j > k && b[j].high > b[k].high) return false; return true; };
const isPL = (b: Bar[], k: number, n: number) => { if (k < n || k + n >= b.length) return false; for (let j = k - n; j <= k + n; j++) if (j < k ? b[j].low <= b[k].low : j > k && b[j].low < b[k].low) return false; return true; };

export function smc(bars: Bar[], o = SMC): Smc {
  const N = bars.length, a = atr14(bars);
  const events: SmcEvent[] = [], obs: SmcZone[] = [], fvgs: SmcZone[] = [], points: SmcPoint[] = [], eq: Smc['eq'] = [], sweeps: Smc['sweeps'] = [];
  const swTrend: number[] = [], inTrend: number[] = [];
  const st = (n: number, internal: boolean) => ({ n, internal, hi: null as null | { i: number; p: number }, lo: null as null | { i: number; p: number }, hiLvl: null as null | { i: number; p: number }, loLvl: null as null | { i: number; p: number }, trend: 0, prevHi: null as number | null, prevLo: null as number | null });
  const S = st(o.swing, false), I = st(o.internal, true);
  let eqHi: { i: number; p: number } | null = null, eqLo: { i: number; p: number } | null = null, pHi = false, pLo = false;
  for (let i = 0; i < N; i++) {
    const b = bars[i];
    for (const s of [S, I]) {
      const k = i - s.n;
      if (k >= 0 && isPH(bars, k, s.n)) {
        const p = bars[k].high;
        if (!s.internal) points.push({ i: k, price: p, tag: s.prevHi === null ? 'H' : p > s.prevHi ? 'HH' : 'LH' });
        s.prevHi = p; s.hi = { i: k, p }; s.hiLvl = { i: k, p };
      }
      if (k >= 0 && isPL(bars, k, s.n)) {
        const p = bars[k].low;
        if (!s.internal) points.push({ i: k, price: p, tag: s.prevLo === null ? 'L' : p < s.prevLo ? 'LL' : 'HL' });
        s.prevLo = p; s.lo = { i: k, p }; s.loLvl = { i: k, p };
      }
      const pc = i > 0 ? bars[i - 1].close : b.close;
      if (s.hiLvl && b.close > s.hiLvl.p && pc <= s.hiLvl.p) {
        events.push({ i, dir: 1, kind: s.trend <= 0 ? 'CHoCH' : 'BOS', level: s.hiLvl.p, from: s.hiLvl.i, internal: s.internal });
        s.trend = 1; s.hiLvl = null;
        if (!s.internal) for (let j = i - 1; j >= Math.max(0, i - 2 * s.n); j--) if (bars[j].close < bars[j].open) { obs.push({ from: j, to: null, top: bars[j].high, bottom: bars[j].low, dir: 1, born: i }); break; }
      }
      if (s.loLvl && b.close < s.loLvl.p && pc >= s.loLvl.p) {
        events.push({ i, dir: -1, kind: s.trend >= 0 ? 'CHoCH' : 'BOS', level: s.loLvl.p, from: s.loLvl.i, internal: s.internal });
        s.trend = -1; s.loLvl = null;
        if (!s.internal) for (let j = i - 1; j >= Math.max(0, i - 2 * s.n); j--) if (bars[j].close > bars[j].open) { obs.push({ from: j, to: null, top: bars[j].high, bottom: bars[j].low, dir: -1, born: i }); break; }
      }
    }
    swTrend.push(S.trend); inTrend.push(I.trend);
    for (const z of obs) if (z.to === null && z.from < i - 1 && (z.dir === 1 ? b.low < z.bottom : b.high > z.top)) z.to = i;
    if (i >= 2) {
      const b2 = bars[i - 2], b1 = bars[i - 1];
      if (b.low > b2.high && b1.close > b1.open) fvgs.push({ from: i - 2, to: null, top: b.low, bottom: b2.high, dir: 1 });
      if (b.high < b2.low && b1.close < b1.open) fvgs.push({ from: i - 2, to: null, top: b2.low, bottom: b.high, dir: -1 });
    }
    for (const z of fvgs) if (z.to === null && z.from < i - 2 && (z.dir === 1 ? b.low <= (z.top + z.bottom) / 2 : b.high >= (z.top + z.bottom) / 2)) z.to = i;
    const k = i - o.eqLen, at = a[i] ?? 0;
    if (k >= 0 && isPH(bars, k, o.eqLen)) { const p = bars[k].high; if (eqHi && Math.abs(p - eqHi.p) <= o.eqTol * at) eq.push({ a: eqHi.i, b: k, pa: eqHi.p, pb: p, high: true }); eqHi = { i: k, p }; }
    if (k >= 0 && isPL(bars, k, o.eqLen)) { const p = bars[k].low; if (eqLo && Math.abs(p - eqLo.p) <= o.eqTol * at) eq.push({ a: eqLo.i, b: k, pa: eqLo.p, pb: p, high: false }); eqLo = { i: k, p }; }
    const ph = !!S.hi && b.high > S.hi.p && b.close < S.hi.p, pl = !!S.lo && b.low < S.lo.p && b.close > S.lo.p;
    if (ph && !pHi) sweeps.push({ i, dir: -1 });
    if (pl && !pLo) sweeps.push({ i, dir: 1 });
    pHi = ph; pLo = pl;
  }
  // higher timeframe swing levels from completed HTF candles only
  let htfHi: number | null = null, htfLo: number | null = null;
  if (N > 2) {
    const sec = htfFor(bars), H: Bar[] = [];
    for (const x of bars) { const t = Math.floor((x.time as number) / sec) * sec, l = H.at(-1); if (l && (l.time as number) === t) { l.high = Math.max(l.high, x.high); l.low = Math.min(l.low, x.low); l.close = x.close; } else H.push({ ...x, time: t as Bar['time'] }); }
    H.pop();
    for (let k = 0; k < H.length; k++) { if (isPH(H, k, o.htfLen)) htfHi = H[k].high; if (isPL(H, k, o.htfLen)) htfLo = H[k].low; }
  }
  return { events, obs, fvgs, points, eq, sweeps, swTrend, inTrend, lastHi: S.hi, lastLo: S.lo, htfHi, htfLo };
}

export interface SmcTrade { i: number; dir: 1 | -1; entry: number; stop: number; target: number; exitAt: number | null; r: number | null; why: string; setup: string }
export type SmcRule = 'choch' | 'ote' | 'ob' | 'sweep' | 'hhhl';
const COST = 0.0014;
function run(bars: Bar[], i: number, dir: 1 | -1, stop: number, target: number, setup: string, sw: number[]): SmcTrade | null {
  const entry = bars[i].close, risk = (entry - stop) * dir;
  if (!(risk > 0) || (target - entry) * dir <= 0) return null;
  for (let j = i + 1; j < bars.length; j++) {
    const b = bars[j];
    const done = (px: number, why: string) => ({ i, dir, entry, stop, target, exitAt: j, r: ((px - entry) * dir - COST * entry) / risk, why, setup });
    if (dir === 1 ? b.low <= stop : b.high >= stop) return done(stop, 'stop');
    if (dir === 1 ? b.high >= target : b.low <= target) return done(target, 'hedef');
    if (sw[j] === -dir) return done(b.close, 'yapı döndü');
    if (j - i >= 100) return done(b.close, 'süre');
  }
  return { i, dir, entry, stop, target, exitAt: null, r: null, why: 'açık', setup };
}
/** Entry rules (none in the original indicator; built for measurement 17.12). All entries at a closed candle. */
export function smcTrades(bars: Bar[], rule: SmcRule, s = smc(bars), pl = 5): SmcTrade[] {
  const a = atr14(bars), out: SmcTrade[] = [];
  let busyUntil = -1;
  const push = (t: SmcTrade | null) => { if (t) { out.push(t); busyUntil = t.exitAt ?? bars.length; } };
  if (rule === 'choch' || rule === 'ote') {
    for (const e of s.events) {
      if (e.internal || e.i <= busyUntil || a[e.i] == null) continue;
      const d = e.dir, at = a[e.i]!;
      // protected extreme of the leg that broke structure
      let ext = bars[e.i][d === 1 ? 'low' : 'high'];
      for (let j = e.from; j <= e.i; j++) ext = d === 1 ? Math.min(ext, bars[j].low) : Math.max(ext, bars[j].high);
      const top = d === 1 ? Math.max(...bars.slice(e.from, e.i + 1).map((b) => b.high)) : ext, bot = d === 1 ? ext : Math.min(...bars.slice(e.from, e.i + 1).map((b) => b.low));
      if (rule === 'choch') { const st = ext - d * 0.25 * at; push(run(bars, e.i, d, st, bars[e.i].close + d * 2 * Math.abs(bars[e.i].close - st), 'CHoCH/BOS', s.swTrend)); continue; }
      // OTE: wait ≤ 50 bars for a candle into the 0.62–0.79 retrace that closes back in trend direction
      const lo = d === 1 ? top - 0.79 * (top - bot) : bot + 0.62 * (top - bot), hi = d === 1 ? top - 0.62 * (top - bot) : bot + 0.79 * (top - bot);
      for (let j = e.i + 1; j < Math.min(bars.length, e.i + 50); j++) {
        const b = bars[j];
        if (s.swTrend[j] !== d || (d === 1 ? b.low < bot : b.high > top)) break;
        if (b.low <= hi && b.high >= lo && (d === 1 ? b.close > b.open : b.close < b.open)) {
          const st = (d === 1 ? bot : top) - d * 0.25 * (a[j] ?? at), tgt = d === 1 ? top : bot;
          if ((tgt - b.close) * d >= 1.5 * (b.close - st) * d) push(run(bars, j, d, st, tgt, 'OTE', s.swTrend));
          break;
        }
      }
    }
  }
  if (rule === 'ob') {
    // bar by bar, and a block only counts after the break that created it (18.12: entries before the break looked ahead)
    const used = new Set<SmcZone>();
    for (let j = 0; j < bars.length; j++) {
      for (const z of s.obs) {
        if (used.has(z) || j <= (z.born ?? z.from + 1) || j >= z.from + 150 || (z.to !== null && j > z.to)) continue;
        const b = bars[j], touch = z.dir === 1 ? b.low <= z.top && b.close > z.top : b.high >= z.bottom && b.close < z.bottom;
        if (!touch || j <= busyUntil || s.swTrend[j] !== z.dir || a[j] == null) continue;
        const st = (z.dir === 1 ? z.bottom : z.top) - z.dir * 0.25 * a[j]!;
        push(run(bars, j, z.dir, st, b.close + z.dir * 2.5 * Math.abs(b.close - st), 'OB', s.swTrend));
        used.add(z);
        break;
      }
    }
  }
  if (rule === 'sweep') {
    for (const w of s.sweeps) {
      if (w.i <= busyUntil || s.swTrend[w.i] !== w.dir || a[w.i] == null) continue;
      const b = bars[w.i], st = (w.dir === 1 ? b.low : b.high) - w.dir * 0.25 * a[w.i]!;
      push(run(bars, w.i, w.dir, st, b.close + w.dir * 2 * Math.abs(b.close - st), 'Sweep', s.swTrend));
    }
  }
  if (rule === 'hhhl') {
    // Dow structure (user idea 17.12): pivots of length pl, confirmed pl bars later. Uptrend = last two highs rising AND last two lows rising.
    // Long when a new higher low is confirmed in an uptrend (short: new lower high in a downtrend). Stop beyond that pivot ∓0.25 ATR,
    // target 2R; exit also when a close breaks the last opposite pivot (structure broken).
    const H: { i: number; p: number }[] = [], Lw: { i: number; p: number }[] = [];
    let open: SmcTrade | null = null;
    const N = bars.length;
    for (let i = pl; i < N; i++) {
      const k = i - pl, b = bars[i];
      if (open && open.exitAt === null) {
        const d = open.dir, risk = (open.entry - open.stop) * d;
        const fin = (px: number, why: string) => { open!.exitAt = i; open!.r = ((px - open!.entry) * d - COST * open!.entry) / risk; open!.why = why; };
        if (d === 1 ? b.low <= open.stop : b.high >= open.stop) fin(open.stop, 'stop');
        else if (d === 1 ? b.high >= open.target : b.low <= open.target) fin(open.target, 'hedef');
        else if (i - open.i >= 100) fin(b.close, 'süre');
      }
      let newLow = false, newHigh = false;
      if (isPH(bars, k, pl)) { H.push({ i: k, p: bars[k].high }); newHigh = true; }
      if (isPL(bars, k, pl)) { Lw.push({ i: k, p: bars[k].low }); newLow = true; }
      if (H.length < 2 || Lw.length < 2 || a[i] == null) continue;
      const [h1, h2] = H.slice(-2), [l1, l2] = Lw.slice(-2);
      const up = h2.p > h1.p && l2.p > l1.p, dn = h2.p < h1.p && l2.p < l1.p;
      if (open && open.exitAt === null) {
        const d = open.dir;
        if ((d === 1 && b.close < l2.p && !newLow) || (d === -1 && b.close > h2.p && !newHigh)) { const risk = (open.entry - open.stop) * d; open.exitAt = i; open.r = ((b.close - open.entry) * d - COST * open.entry) / risk; open.why = 'yapı bozuldu'; }
        continue;
      }
      let dir: 0 | 1 | -1 = 0;
      if (newLow && up) dir = 1; else if (newHigh && dn) dir = -1;
      if (!dir) continue;
      const piv = dir === 1 ? l2.p : h2.p, st = piv - dir * 0.25 * a[i]!, entry = b.close, risk = (entry - st) * dir;
      if (!(risk > 0) || risk > 3 * a[i]!) continue;
      open = { i, dir, entry, stop: st, target: entry + dir * 2 * risk, exitAt: null, r: null, why: 'açık', setup: dir === 1 ? 'HL (yükselen dip)' : 'LH (alçalan tepe)' };
      out.push(open);
    }
  }
  return out.sort((x, y) => x.i - y.i);
}
