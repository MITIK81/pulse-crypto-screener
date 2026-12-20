// Fırsat puanı (16.12, user's request): one series is scored on four things that point the same way:
// a Fibonacci pullback (autoFib), MACD, RSI and BTC's trend on the same timeframe. With it comes a
// trade plan: entry at the last close, stop just past the swing start, targets at the swing end
// and the 1.272 / 1.618 extensions. Pulse places no orders: this is a list to look at.

import { autoFib } from './fib';
import { atr, macd, rsi, type Bar } from './indicators';

export interface Opportunity {
  dir: 1 | -1;
  /** 0–100 */
  score: number;
  /** how deep the pullback is, 0 = at the swing end, 1 = back at its start */
  depth: number;
  reasons: string[];
  entry: number;
  stop: number;
  targets: [number, number, number];
  /** reward to the first target over the risk to the stop */
  rr: number;
}

export const OPP = { minScore: 50, strong: 75, minRr: 1 };

const MAX = 30 + 20 + 20 + 15 + 15;

/** btcDir: BTC's trend on the same timeframe (1, -1, or 0 when unknown). Closed candles only. */
export function opportunity(bars: Bar[], btcDir: 1 | -1 | 0 = 0): Opportunity | null {
  if (bars.length < 60) return null;
  const f = autoFib(bars);
  if (!f) return null;
  const last = bars.length - 1, close = bars[last].close;
  const dir = f.dir;
  const depth = (dir > 0 ? f.end - close : close - f.end) / Math.abs(f.end - f.start);
  // no pullback yet, or the swing is already undone
  if (!(depth >= 0.236) || depth >= 1) return null;
  const reasons: string[] = [];
  let pts = 0;
  if (depth >= 0.5 && depth <= 0.786) { pts += 30; reasons.push(depth >= 0.618 ? 'altın bölgede' : 'Fib 0.5–0.618'); }
  else if (depth >= 0.382) { pts += 15; reasons.push('Fib 0.382–0.5'); }
  else reasons.push('sığ geri çekilme');
  const m = macd(bars.map((b) => b.close));
  const ml = m.line[last] ?? 0, ms = m.signal[last] ?? 0, h0 = m.hist[last] ?? 0, h1 = m.hist[last - 1] ?? 0;
  if (dir > 0 ? ml > 0 && ml > ms : ml < 0 && ml < ms) { pts += 20; reasons.push('MACD uyumlu'); }
  if (dir > 0 ? h0 > h1 : h0 < h1) { pts += 20; reasons.push('histogram dönüyor'); }
  const r = rsi(bars.map((b) => b.close), 14);
  const r0 = r[last] ?? 50, r1 = r[last - 1] ?? 50;
  if (dir > 0 ? r0 >= 35 && r0 <= 60 && r0 > r1 : r0 >= 40 && r0 <= 65 && r0 < r1) { pts += 15; reasons.push(`RSI ${r0.toFixed(0)} ${dir > 0 ? 'yükseliyor' : 'düşüyor'}`); }
  if (btcDir === dir) { pts += 15; reasons.push('BTC aynı yönde'); }
  else if (btcDir === -dir) reasons.push('BTC ters yönde');
  const a = atr(bars, 14)[last] ?? 0;
  const stop = f.start - dir * a * 0.25;
  const targets: [number, number, number] = [f.end, ...f.levels.filter((l) => l.kind === 'extend' && (l.ratio === 1.272 || l.ratio === 1.618)).map((l) => l.price)] as [number, number, number];
  const risk = Math.abs(close - stop);
  const rr = risk > 0 ? Math.abs(targets[0] - close) / risk : 0;
  return { dir, score: Math.round((pts / MAX) * 100), depth: Math.round(depth * 1000) / 1000, reasons, entry: close, stop, targets, rr: Math.round(rr * 100) / 100 };
}

export interface Position {
  id: string;
  symbol: string;
  tf: string;
  dir: 1 | -1;
  entry: number;
  /** the stop now; it moves to the entry once TP1 is hit */
  stop: number;
  /** the stop it opened with, the 1R the R multiple is measured in */
  stop0: number;
  targets: number[];
  hit: boolean[];
  at: number;
  status: 'açık' | 'stop' | 'başa baş' | 'hedef';
  /** the price it ended at, and when */
  exit?: number;
  closedAt?: number;
  /** USDT it is sized at (capital × leverage when followed) */
  stake?: number;
  /** the price the day started from for this position: its entry on the day it opened, after that
   *  the first price seen each day. The daily goal counts only the move from here (16.12). */
  dayRef?: { day: string; price: number };
}

export type PositionEvent = { kind: 'tp'; n: number } | { kind: 'stop' };

/** Moves one position on a new price; returns what happened (for the alarm). */
export function step(p: Position, price: number): PositionEvent[] {
  if (p.status !== 'açık' || !(price > 0)) return [];
  const ev: PositionEvent[] = [];
  if ((price - p.stop) * p.dir <= 0) {
    p.status = p.stop === p.entry ? 'başa baş' : 'stop';
    p.exit = p.stop;
    p.closedAt = Date.now();
    return [{ kind: 'stop' }];
  }
  p.targets.forEach((t, n) => {
    if (!p.hit[n] && (price - t) * p.dir >= 0) {
      p.hit[n] = true;
      ev.push({ kind: 'tp', n: n + 1 });
      // after the first target the stop goes to the entry: the trade can no longer lose
      if (n === 0) p.stop = p.entry;
    }
  });
  if (p.hit.length && p.hit.every(Boolean)) { p.status = 'hedef'; p.exit = p.targets[p.targets.length - 1]; p.closedAt = Date.now(); }
  return ev;
}

export const pnl = (p: Position, price: number) => ({
  pct: ((price - p.entry) / p.entry) * 100 * p.dir,
  r: ((price - p.entry) * p.dir) / Math.abs(p.entry - p.stop0),
});

/** Pozisyon büyüklüğü (16.12): the USDT size at which hitting the stop loses riskPct of the capital,
 *  never above capital × leverage. A calculator on the user's own risk figure, not advice. */
export function positionSize(capital: number, leverage: number, riskPct: number, entry: number, stop: number) {
  const stopPct = (Math.abs(entry - stop) / entry) * 100;
  const max = capital * leverage;
  const size = stopPct > 0 ? Math.min(max, (capital * riskPct) / stopPct) : 0;
  return { size, stopPct, loss: (size * stopPct) / 100, capped: size >= max };
}
