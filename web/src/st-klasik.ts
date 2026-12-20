// "Supertrend" of the Pine v4 code the user pasted (18.12): ATR 10 × 3 around hl2, the line of the side in charge, Buy / Sell where a
// candle closes beyond the line of the candle BEFORE it (the function in indicators.ts, used by R:R Sistem and the votes, compares with
// the same candle's line, so a few turns differ by a candle).

import { atr, sma, type Bar } from './indicators';
import { load } from './storage';

export interface StAyar { len: number; mult: number; /** Wilder's ATR; off = plain average of the true range */ rma: boolean; fill: boolean; labels: boolean }
export const ST_AYAR: StAyar = { len: 10, mult: 3, rma: true, fill: true, labels: true };
export const stAyar = (): StAyar => ({ ...ST_AYAR, ...load<Partial<StAyar>>('st.set', {}) });

export interface StSonuc { line: Array<number | null>; dir: Array<1 | -1>; flips: Array<{ i: number; dir: 1 | -1 }> }

export function stKlasik(bars: Bar[], o: Pick<StAyar, 'len' | 'mult' | 'rma'> = ST_AYAR): StSonuc {
  const tr = bars.map((b, i) => (i ? Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close)) : b.high - b.low));
  const range = o.rma ? atr(bars, o.len) : sma(tr, o.len);
  const line: StSonuc['line'] = bars.map(() => null), dir: StSonuc['dir'] = bars.map(() => 1), flips: StSonuc['flips'] = [];
  let up: number | null = null, dn: number | null = null;
  for (let i = 1; i < bars.length; i++) {
    dir[i] = dir[i - 1];
    const a = range[i];
    if (a === null) continue;
    const mid = (bars[i].high + bars[i].low) / 2, was = bars[i - 1].close, up1: number = up ?? mid - o.mult * a, dn1: number = dn ?? mid + o.mult * a, first = up === null;
    // a line only tightens, unless the candle before closed beyond it
    up = was > up1 ? Math.max(mid - o.mult * a, up1) : mid - o.mult * a;
    dn = was < dn1 ? Math.min(mid + o.mult * a, dn1) : mid + o.mult * a;
    if (dir[i] === -1 && bars[i].close > dn1) dir[i] = 1;
    else if (dir[i] === 1 && bars[i].close < up1) dir[i] = -1;
    if (dir[i] !== dir[i - 1] && !first) flips.push({ i, dir: dir[i] });
    line[i] = dir[i] === 1 ? up : dn;
  }
  return { line, dir, flips };
}

export const ST_COST = 0.0014;
/** Every turn as a trade: in at the next open, out at the open after the opposite turn; R = distance to the line at the entry. */
export function stTrades(bars: Bar[], s: StSonuc): Array<{ i: number; dir: 1 | -1; r: number; pct: number }> {
  return s.flips.slice(0, -1).flatMap((f, k) => {
    const a = bars[f.i + 1], b = bars[s.flips[k + 1].i + 1], l = s.line[f.i];
    if (!a || !b || l === null) return [];
    const pct = ((b.open - a.open) * f.dir) / a.open - ST_COST, risk = Math.max(Math.abs(a.open - l) / a.open, 0.002);
    return [{ i: f.i, dir: f.dir, r: pct / risk, pct: pct * 100 }];
  });
}
