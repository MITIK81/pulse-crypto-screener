// What firsatBul (gunun-firsati.ts) earned walked forward candle by candle over 24 coins (18.12.2026), costs off, per timeframe and
// direction: trades, % that earned, average in multiples of the stop. ok = shown on the strip.
import type { GfTf } from './gunun-firsati';
interface Olcum { n: number; hit: number; r: number; ok: boolean }
export const GF_OLCUM: Record<GfTf, { al: Olcum; sat: Olcum }> = {
  '1h': { al: { n: 359, hit: 31, r: -0.19, ok: false }, sat: { n: 2476, hit: 46, r: 0.27, ok: true } },
  '4h': { al: { n: 1140, hit: 36, r: 0.02, ok: false }, sat: { n: 2266, hit: 41, r: 0.17, ok: true } },
  '1d': { al: { n: 471, hit: 41, r: 0.21, ok: true }, sat: { n: 519, hit: 42, r: 0.18, ok: true } },
};
