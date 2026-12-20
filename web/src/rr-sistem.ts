// "R:R Trading System Framework" (18.12, the Pine code the user pasted), ported: ten simple entries, five long above SMA200 and five
// short below it, each with the same exit: stop in % of price, four targets in multiples of it and a trailing stop that starts to
// count once it is past the entry. Entry is the open of the next candle. Two things differ from the Pine code on purpose: a candle
// that touches both the trailing stop and the first stop closes the trade once (there it was counted twice), and the average is the
// true expectancy, win % × average win − loss % × average loss (there the loss was added), with costs taken off.

import { bollinger, macd, sma, supertrend, type Bar } from './indicators';
import { load } from './storage';

export const RR_COST = 0.0014;
export interface RrKind { id: string; name: string; dir: 1 | -1; color: string; stop: number }
export const RR_KINDS: RrKind[] = [
  { id: 'L0', name: 'Stokastik', dir: 1, color: '#00e5ff', stop: 2 }, { id: 'L1', name: 'MA 9/18 kesişimi', dir: 1, color: '#ffa300', stop: 2.5 }, { id: 'L2', name: 'MACD', dir: 1, color: '#14ff00', stop: 2 },
  { id: 'L3', name: 'Bollinger', dir: 1, color: '#e757ff', stop: 2 }, { id: 'L4', name: 'Supertrend', dir: 1, color: '#fdff5f', stop: 2 },
  { id: 'S5', name: 'Stokastik', dir: -1, color: '#4d94ff', stop: 2 }, { id: 'S6', name: 'MA 9/18 kesişimi', dir: -1, color: '#c9ff00', stop: 2 }, { id: 'S7', name: 'MACD', dir: -1, color: '#c05cff', stop: 2 },
  { id: 'S8', name: 'Bollinger', dir: -1, color: '#00ffa9', stop: 2 }, { id: 'S9', name: 'Supertrend', dir: -1, color: '#ff7a2e', stop: 2 },
];
export const RR_TPS = [1, 2, 3, 4];
export interface RrOpts { stops: Record<string, number>; tps: number[] }
export const rrOpts = (): RrOpts => ({ stops: load('rr.stops', {}), tps: load('rr.tps', RR_TPS) });

export type RrEnd = 'açık' | 'FAIL' | 'STOP' | 'TSL';
export interface RrTrade { i: number; exitAt: number | null; entry: number; stop: number; tps: number[]; /** candle each target was reached on */ hits: Array<number | null>; trail: number; path: Array<{ i: number; p: number }>; exit: number | null; end: RrEnd; /** in multiples of the stop, costs off */ r: number | null; best: number; worst: number }
export interface RrResult { kind: RrKind; trades: RrTrade[]; open: RrTrade | null; /** the last candle gave an entry: it opens with the next one */ fresh: boolean; arrows: Array<{ i: number; dir: 1 | -1 }>; n: number; win: number; avg: number; fail: number; tp: number[]; tsl: number; age: number }

/** Both directions of every trigger: entries of one side are the warning arrows of the other. */
function triggers(bars: Bar[]): Array<{ up: boolean[]; down: boolean[] }> {
  const c = bars.map((b) => b.close), n = bars.length;
  const raw = bars.map((_, i) => { if (i < 13) return null; const w = bars.slice(i - 13, i + 1), h = Math.max(...w.map((b) => b.high)), l = Math.min(...w.map((b) => b.low)); return h > l ? ((c[i] - l) / (h - l)) * 100 : 50; });
  const avg = (a: Array<number | null>, len: number) => a.map((_, i) => { const w = a.slice(i - len + 1, i + 1); return i >= len - 1 && w.every((v) => v !== null) ? w.reduce<number>((x, y) => x + y!, 0) / len : null; });
  const k = avg(raw, 3), d = avg(k, 3), fast = sma(c, 9), slow = sma(c, 18), hist = macd(c).hist, bb = bollinger(c), st = supertrend(bars).dir;
  const cross = (a: Array<number | null>, b: Array<number | null>, dir: 1 | -1, ok: (i: number) => boolean = () => true) => Array.from({ length: n }, (_, i) => i > 0 && a[i] != null && b[i] != null && a[i - 1] != null && b[i - 1] != null && (a[i]! - b[i]!) * dir > 0 && (a[i - 1]! - b[i - 1]!) * dir <= 0 && ok(i));
  const zero = c.map(() => 0), turn = (dir: 1 | -1) => st.map((v, i) => i > 10 && v === dir && st[i - 1] === -dir);
  return [
    { up: cross(k, d, 1, (i) => k[i]! < 20), down: cross(k, d, -1, (i) => k[i]! > 80) },
    { up: cross(fast, slow, 1), down: cross(fast, slow, -1) },
    { up: cross(hist, zero, 1), down: cross(hist, zero, -1) },
    { up: cross(c, bb.lower, 1), down: cross(c, bb.upper, -1) },
    { up: turn(1), down: turn(-1) },
  ];
}

export function rrSistem(bars: Bar[], o: RrOpts = { stops: {}, tps: RR_TPS }): RrResult[] {
  if (bars.length < 202) return [];
  const all = triggers(bars), base = sma(bars.map((b) => b.close), 200);
  return RR_KINDS.map((kind, at) => {
    const { dir } = kind, pct = (o.stops[kind.id] ?? kind.stop) / 100, t = all[at % 5], go = dir > 0 ? t.up : t.down;
    const trades: RrTrade[] = [], arrows: RrResult['arrows'] = [];
    let open: RrTrade | null = null, wait = false;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i], side = base[i] !== null && (b.close - base[i]!) * dir > 0, fire = go[i] && side && !open;
      if (wait && !open) open = { i, exitAt: null, entry: b.open, stop: b.open * (1 - dir * pct), tps: o.tps.map((m) => b.open * (1 + dir * pct * m)), hits: o.tps.map(() => null), trail: b.open * (1 - dir * pct), path: [], exit: null, end: 'açık', r: null, best: b.open, worst: b.open };
      wait = fire;
      if (!open) continue;
      const q: RrTrade = open, far = dir > 0 ? b.high : b.low, near = dir > 0 ? b.low : b.high;
      const next = b.open * (1 - dir * pct);
      if ((next - q.trail) * dir > 0) q.trail = next;
      q.path.push({ i, p: q.trail });
      if ((far - q.best) * dir > 0) q.best = far;
      if ((near - q.worst) * dir < 0) q.worst = near;
      q.tps.forEach((p, k) => { if (q.hits[k] === null && (far - p) * dir > 0) q.hits[k] = i; });
      if (t.up[i]) arrows.push({ i, dir: 1 });
      if (t.down[i]) arrows.push({ i, dir: -1 });
      const trailed = (q.trail - q.entry) * dir > 0 && (near - q.trail) * dir < 0, stopped = (near - q.stop) * dir < 0;
      if (!trailed && !stopped) continue;
      q.exit = trailed ? q.trail : q.stop;
      q.end = trailed ? 'TSL' : q.hits[0] !== null ? 'STOP' : 'FAIL';
      q.exitAt = i;
      q.r = (((q.exit - q.entry) * dir) / q.entry - RR_COST) / pct;
      trades.push(q);
      open = null;
    }
    const n = trades.length, share = (f: (x: RrTrade) => boolean) => (n ? (trades.filter(f).length / n) * 100 : 0);
    return {
      kind, trades, open, fresh: wait, arrows, n, win: share((x) => x.r! > 0), avg: n ? trades.reduce((s, x) => s + x.r!, 0) / n : 0, fail: share((x) => x.end === 'FAIL'),
      tp: o.tps.map((_, k) => share((x) => x.hits[k] !== null)), tsl: share((x) => x.end === 'TSL'), age: n ? trades.reduce((s, x) => s + x.exitAt! - x.i, 0) / n : 0,
    };
  });
}

/** The two kinds drawn on the chart, as "Backtesting A / B" of the Pine code; at first one kind in both directions, so a falling market shows something too. */
export const rrPair = (): string[] => load<string[]>('rr.pair', ['L1', 'S6']);
