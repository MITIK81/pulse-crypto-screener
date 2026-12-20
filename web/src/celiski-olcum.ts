// Written by the measurement of 18.12.2026 (24 coins, a reading every 3 candles, rules fixed beforehand). Not edited by hand.
// back: % of cases in which the price stood against its earlier move 12 candles later; base: the same after any such move.

export const CELISKI_OLCUM: Record<string, { base: number; obv: { n: number; back: number }; hacim: { n: number; back: number } }> = {
  '15m': { base: 52, obv: { n: 1258, back: 53 }, hacim: { n: 3162, back: 53 } }, // n 14954
  '1h': { base: 49, obv: { n: 1069, back: 52 }, hacim: { n: 2540, back: 47 } }, // n 14387
  '4h': { base: 54, obv: { n: 1151, back: 56 }, hacim: { n: 2645, back: 51 } }, // n 14719
  '1d': { base: 49, obv: { n: 618, back: 48 }, hacim: { n: 1276, back: 46 } }, // n 6647
};
