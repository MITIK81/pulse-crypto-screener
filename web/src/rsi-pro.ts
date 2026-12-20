// "RSI Pro" (18.12, user's request: a better looking RSI with trend lines, breaks and divergences, shown on the price as well).
// The lines: falling ones through the last two lower RSI peaks (red), rising ones through the last two higher troughs (green); a pivot
// is known 5 candles late and nothing is redrawn after that. A break is the RSI crossing its line, with the same rule as RSI Trend.
// The price chart shows the same two candles joined there: that is a picture of the RSI's line, not a line the price has to respect.

import { divergences, rsi, type Bar } from './indicators';
import { RT } from './rsitrend';

export interface ProLine {
  i1: number; v1: number; i2: number; v2: number; slope: number;
  /** true: through peaks (red); false: through troughs (green) */
  top: boolean;
  /** last candle it is drawn to; broken there or replaced, still running when neither */
  end: number; broken: boolean; live: boolean;
}
export interface ProBreak { i: number; dir: 1 | -1; line: ProLine }
export interface ProDiv { from: number; to: number; fromPrice: number; toPrice: number; fromRsi: number; toRsi: number; bull: boolean }
export interface RsiPro { rsi: Array<number | null>; lines: ProLine[]; breaks: ProBreak[]; divs: ProDiv[] }

export const lineAt = (l: Pick<ProLine, 'i1' | 'v1' | 'slope'>, i: number) => l.v1 + l.slope * (i - l.i1);

export function rsiPro(bars: Bar[]): RsiPro {
  const r = rsi(bars.map((b) => b.close), RT.len), P = RT.piv, lines: ProLine[] = [], breaks: ProBreak[] = [];
  const last = { top: -1, low: -1 }, live: { top: ProLine | null; low: ProLine | null } = { top: null, low: null };
  for (let i = 0; i < bars.length; i++) {
    const k = i - P, v = r[i], before = r[i - 1], mid = r[k];
    if (k >= P && mid !== null && mid !== undefined) {
      const around = r.slice(k - P, k + P + 1).filter((x, j): x is number => j !== P && x !== null);
      for (const top of [true, false]) {
        if (!around.every((x) => (top ? x < mid : x > mid))) continue;
        const side = top ? 'top' : 'low', i1 = last[side], v1 = i1 < 0 ? null : r[i1]!;
        last[side] = k;
        if (v1 === null || (top ? mid >= v1 : mid <= v1)) continue;
        const old = live[side];
        if (old) { old.end = k; old.live = false; }
        live[side] = { i1, v1, i2: k, v2: mid, slope: (mid - v1) / (k - i1), top, end: i, broken: false, live: true };
        lines.push(live[side]!);
      }
    }
    if (v === null || before === null || before === undefined) continue;
    const crossed = (l: ProLine | null): l is ProLine => !!l && i > l.i2 + P && (l.top ? before <= lineAt(l, i - 1) && v > lineAt(l, i) && v >= RT.bull : before >= lineAt(l, i - 1) && v < lineAt(l, i) && v <= RT.bear);
    const hit = crossed(live.top) ? live.top : crossed(live.low) ? live.low : null;
    if (!hit) continue;
    Object.assign(hit, { end: i, broken: true, live: false });
    breaks.push({ i, dir: hit.top ? 1 : -1, line: hit });
    live[hit.top ? 'top' : 'low'] = null;
  }
  for (const l of lines) if (l.live) l.end = bars.length - 1;
  const divs = divergences(bars).map((d) => ({ from: d.from, to: d.to, fromPrice: d.fromPrice, toPrice: d.toPrice, fromRsi: r[d.from]!, toRsi: r[d.to]!, bull: d.bull }));
  return { rsi: r, lines, breaks, divs };
}

/** What the pill at the right says about the last reading. */
export function rsiWord(v: number): { text: string; color: string } {
  return v >= 70 ? { text: 'aşırı alım', color: '#ff5c80' } : v <= 30 ? { text: 'aşırı satım', color: '#2bff9e' } : v >= 50 ? { text: 'alıcılar önde', color: '#2bff9e' } : { text: 'satıcılar önde', color: '#ff5c80' };
}
