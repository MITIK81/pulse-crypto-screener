// Sinyal karnesi: how the alarm sources did on past candles. For each source the signals are
// found bar by bar on closed candles only (no look-ahead), then followed forward:
//   one rule for all (except Pulse Setups, which has its own stop/target and R):
//   entry = close of the signal bar, risk R = 1.5 × ATR(14), stop 1R against, target 2R for,
//   at most 48 bars; whichever comes first (stop first if both on the same bar); if neither,
//   the result is the move in R at the 48th bar. The round-trip cost (fees + slippage, RULE.costPct
//   of the entry price) is taken off every result, in R; Pulse Setups already takes off its own.

import { EWR, TGF, atr, elliottRadar, setupsStrategy, trendPowerFilter, type Bar, type Flow } from './indicators';
import { wave3Start } from './wave3';

export type Source = 'tgf' | 'w3' | 'setup' | 'ewr';
export const SOURCE_NAME: Record<Source, string> = { tgf: 'Trend Gücü AL/SAT', w3: '3. Dalga teyit', setup: 'Pulse Setup', ewr: 'EW 2./4. dalga sonu' };
// cost: Binance USDT-M taker fee 0.05% in and 0.05% out, plus 0.02% slippage each way = 0.14%
export const RULE = { atrMult: 1.5, target: 2, maxBars: 48, window: 300, step: 2, costPct: 0.0014 };

export interface Outcome { source: Source; dir: 1 | -1; i: number; r: number; result: 'win' | 'loss' | 'time' | 'open' }

/** Follow one signal forward with the common rule. */
export function follow(bars: Bar[], i: number, dir: 1 | -1, risk: number): Pick<Outcome, 'r' | 'result'> {
  const entry = bars[i].close;
  const cost = (entry * RULE.costPct) / risk;
  const stop = entry - dir * risk;
  const target = entry + dir * risk * RULE.target;
  const last = Math.min(bars.length - 1, i + RULE.maxBars);
  for (let k = i + 1; k <= last; k++) {
    const b = bars[k];
    const hitStop = dir > 0 ? b.low <= stop : b.high >= stop;
    const hitTarget = dir > 0 ? b.high >= target : b.low <= target;
    if (hitStop) return { r: -1 - cost, result: 'loss' };
    if (hitTarget) return { r: RULE.target - cost, result: 'win' };
  }
  const r = ((bars[last].close - entry) * dir) / risk - cost;
  return { r, result: i + RULE.maxBars <= bars.length - 1 ? 'time' : 'open' };
}

/** Every signal of every source in the last `span` bars, with its outcome. */
export function scoreSignals(bars: Bar[], flow: Flow | null, span: number, tgfCfg = TGF, sources: Source[] = ['tgf', 'w3', 'setup', 'ewr']): Outcome[] {
  const n = bars.length;
  const from = Math.max(RULE.window, n - span);
  const range = atr(bars, 14);
  const out: Outcome[] = [];
  const add = (source: Source, i: number, dir: 1 | -1) => {
    const a = range[i];
    if (!a) return;
    out.push({ source, dir, i, ...follow(bars, i, dir, a * RULE.atrMult) });
  };
  if (sources.includes('tgf')) {
    for (const f of trendPowerFilter(bars, tgfCfg).trendFlips) if (f.i >= from) add('tgf', f.i, f.dir);
  }
  if (sources.includes('setup') && flow) {
    const s = setupsStrategy(bars, flow);
    for (const t of [...s.trades, ...(s.open ? [s.open] : [])]) {
      if (t.entryIndex < from) continue;
      out.push({ source: 'setup', dir: t.dir > 0 ? 1 : -1, i: t.entryIndex, r: t.r, result: t.open ? 'open' : t.r > 0 ? 'win' : 'loss' });
    }
  }
  if (sources.includes('w3') || sources.includes('ewr')) {
    const seenW3 = new Set<string>();
    // a 'new wave' is a new pivot further right than any counted before; a relabel of the same
    // pivots (the radar recounts every bar) is not a signal
    let lastPivot = -1;
    let started = false;
    for (let i = from; i < n; i += RULE.step) {
      const win = bars.slice(i - RULE.window + 1, i + 1);
      if (sources.includes('w3')) {
        const h = wave3Start(win);
        if (h && h.stage === 'Teyit') {
          const key = `${h.w1End}|${h.invalidation}`;
          if (!seenW3.has(key)) { seenW3.add(key); add('w3', i, h.dir); }
        }
      }
      if (sources.includes('ewr')) {
        const r = elliottRadar(win, EWR);
        const p = r.points.at(-1);
        // every pivot is a 'new wave' (one every ~15 bars), too many to mean anything; the count is
        // scored where it gives an entry: a new pivot that ends wave 2 (1-2 count, wave 3 next) or
        // wave 4 (W1-W4 count, wave 5 next), traded in the count's direction
        // and only when that wave end is the newest pivot, just confirmed (pivLen bars ago)
        const freshEnd = p && win.length - 1 - p.i <= EWR.pivLen + RULE.step && p.i === r.pivots.at(-1)?.i;
        if ((r.type === 'AMB' || r.type === 'DEV4') && !r.broken && p && freshEnd && r.score >= EWR.minScore) {
          const t = win[p.i]?.time ?? 0;
          if (t > lastPivot) {
            if (started) add('ewr', i, r.dir >= 0 ? 1 : -1);
            lastPivot = t;
          }
          started = true;
        }
      }
    }
  }
  return out;
}

export interface Card { source: Source; count: number; closed: number; wins: number; winRate: number | null; avgR: number | null; totalR: number }

export function summarize(all: Outcome[]): Card[] {
  return (Object.keys(SOURCE_NAME) as Source[]).map((source) => {
    const list = all.filter((o) => o.source === source);
    const closed = list.filter((o) => o.result !== 'open');
    const wins = closed.filter((o) => o.r > 0).length;
    const totalR = closed.reduce((s, o) => s + o.r, 0);
    return { source, count: list.length, closed: closed.length, wins, winRate: closed.length ? wins / closed.length : null, avgR: closed.length ? totalR / closed.length : null, totalR };
  });
}

/**
 * Auto-mute: a source's alarm stays quiet on a timeframe where the last Karne found it losing
 * after costs (at least MUTE_MIN closed signals and average below 0 R). Timeframes the Karne does
 * not measure (5m, 30m, 2h, 1d) are never muted. Switch: pulse.sc.autoMute (default on).
 */
export const MUTE_MIN = 10;
export function isMuted(source: Source, tf: string): boolean {
  try {
    if (localStorage.getItem('pulse.sc.autoMute') === 'false') return false;
    const raw = localStorage.getItem('pulse.sc.last');
    if (!raw) return false;
    const last = JSON.parse(raw) as { byTf?: Record<string, Card[]> };
    const card = last.byTf?.[tf]?.find((c) => c.source === source);
    return !!card && card.closed >= MUTE_MIN && card.avgR !== null && card.avgR < 0;
  } catch {
    return false;
  }
}
