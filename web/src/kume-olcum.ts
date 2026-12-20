// Measured 18.12.2026 on 24 coins: share of signals with the price on their side 12 candles later (base: the same share for any candle), and the
// average result in R with the stop and the target of kume-sinyal.ts over at most 48 candles, 0.14 % costs taken off.

export interface KOlcum { n: number; hit: number; base: number; r: number }
export const KUME_OLCUM: Record<string, { al: KOlcum; sat: KOlcum }> = {
  '5m': { al: { n: 304, hit: 55, base: 49, r: -0.65 }, sat: { n: 284, hit: 55, base: 49, r: -0.34 } },
  '15m': { al: { n: 529, hit: 44, base: 48, r: -0.35 }, sat: { n: 400, hit: 51, base: 52, r: -0.11 } },
  '30m': { al: { n: 309, hit: 61, base: 46, r: -0.17 }, sat: { n: 155, hit: 57, base: 53, r: 0.05 } },
  '1h': { al: { n: 949, hit: 57, base: 46, r: -0.21 }, sat: { n: 552, hit: 55, base: 54, r: 0.02 } },
  '2h': { al: { n: 617, hit: 58, base: 44, r: -0.42 }, sat: { n: 310, hit: 59, base: 56, r: 0.04 } },
  '4h': { al: { n: 1792, hit: 51, base: 44, r: -0.29 }, sat: { n: 1095, hit: 55, base: 56, r: 0.05 } },
  '1d': { al: { n: 1588, hit: 46, base: 46, r: -0.14 }, sat: { n: 1251, hit: 55, base: 54, r: 0 } },
};
