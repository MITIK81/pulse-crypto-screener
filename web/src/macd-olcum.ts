// Written by the measurement of 18.12.2026 (24 coins, rules fixed beforehand). Not edited by hand.
// hit: % of crossings after which the price stood that way 12 candles later; base: the same share for any candle.

export interface MOlcum { n: number; hit: number; base: number }
export const MACD_OLCUM: Record<string, { upDeep: MOlcum; up: MOlcum; downDeep: MOlcum; down: MOlcum }> = {
  '15m': { upDeep: { n: 1994, hit: 46, base: 47 }, up: { n: 804, hit: 46, base: 47 }, downDeep: { n: 1549, hit: 55, base: 52 }, down: { n: 1237, hit: 55, base: 52 } },
  '30m': { upDeep: { n: 1008, hit: 42, base: 46 }, up: { n: 361, hit: 43, base: 46 }, downDeep: { n: 712, hit: 56, base: 54 }, down: { n: 672, hit: 52, base: 54 } },
  '1h': { upDeep: { n: 1900, hit: 50, base: 48 }, up: { n: 885, hit: 42, base: 48 }, downDeep: { n: 1621, hit: 51, base: 52 }, down: { n: 1157, hit: 43, base: 52 } },
  '2h': { upDeep: { n: 916, hit: 46, base: 47 }, up: { n: 326, hit: 38, base: 47 }, downDeep: { n: 690, hit: 64, base: 53 }, down: { n: 554, hit: 52, base: 53 } },
  '4h': { upDeep: { n: 2096, hit: 48, base: 45 }, up: { n: 703, hit: 44, base: 45 }, downDeep: { n: 1434, hit: 59, base: 55 }, down: { n: 1359, hit: 52, base: 55 } },
  '1d': { upDeep: { n: 796, hit: 46, base: 45 }, up: { n: 341, hit: 46, base: 45 }, downDeep: { n: 643, hit: 54, base: 55 }, down: { n: 511, hit: 53, base: 55 } },
};
