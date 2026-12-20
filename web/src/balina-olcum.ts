// Written by the measurement of 18.12.2026 (24 coins, rules fixed beforehand). Not edited by hand.
// hit: % of marks after which the price stood that way 12 candles later; base: the same share for any candle.

export interface BOlcum { n: number; hit: number; base: number }
export const BALINA_OLCUM: Record<string, { up: BOlcum; down: BOlcum }> = {
  '15m': { up: { n: 134, hit: 51, base: 50 }, down: { n: 194, hit: 43, base: 49 } }, // karsilanan 25 %24
  '30m': { up: { n: 52, hit: 37, base: 48 }, down: { n: 61, hit: 39, base: 52 } }, // karsilanan 3 %100
  '1h': { up: { n: 91, hit: 16, base: 43 }, down: { n: 235, hit: 42, base: 56 } }, // karsilanan 15 %67
  '2h': { up: { n: 34, hit: 18, base: 43 }, down: { n: 90, hit: 32, base: 57 } }, // karsilanan 2 %50
  '4h': { up: { n: 101, hit: 38, base: 44 }, down: { n: 133, hit: 44, base: 56 } }, // karsilanan 7 %57
};
