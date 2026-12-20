// Written by the measurement of 18.12.2026 (24 coins, all candles at hand, rules fixed beforehand). Not edited by hand.
// hit: % that stood the pointed way 12 candles later; base: the same share for any candle; net: mean move in % after 0.14 % cost.

export interface Olcum { n: number; hit: number; base: number; net: number }
export const UCLU_OLCUM: Record<string, Record<'up2' | 'up3' | 'down2' | 'down3', Olcum>> = {
  '5m': { up2: { n: 1000, hit: 45, base: 49, net: -0.21 }, up3: { n: 289, hit: 58, base: 49, net: 0.05 }, down2: { n: 1152, hit: 51, base: 50, net: -0.14 }, down3: { n: 205, hit: 52, base: 50, net: -0.18 } },
  '15m': { up2: { n: 1117, hit: 45, base: 47, net: -0.29 }, up3: { n: 385, hit: 52, base: 47, net: 0.19 }, down2: { n: 1064, hit: 57, base: 53, net: 0.03 }, down3: { n: 215, hit: 50, base: 53, net: -0.11 } },
  '30m': { up2: { n: 571, hit: 43, base: 45, net: -0.5 }, up3: { n: 219, hit: 58, base: 45, net: 0.39 }, down2: { n: 477, hit: 55, base: 54, net: 0.13 }, down3: { n: 92, hit: 60, base: 54, net: 0.12 } },
  '1h': { up2: { n: 1106, hit: 48, base: 47, net: 0.02 }, up3: { n: 389, hit: 52, base: 47, net: 0.13 }, down2: { n: 1053, hit: 51, base: 52, net: -0.39 }, down3: { n: 268, hit: 51, base: 52, net: -0.66 } },
  '2h': { up2: { n: 509, hit: 45, base: 47, net: -0.29 }, up3: { n: 199, hit: 45, base: 47, net: -0.33 }, down2: { n: 491, hit: 63, base: 53, net: 0.71 }, down3: { n: 118, hit: 64, base: 53, net: 0.2 } },
  '4h': { up2: { n: 1154, hit: 46, base: 45, net: -0.29 }, up3: { n: 370, hit: 58, base: 45, net: 0.89 }, down2: { n: 1038, hit: 56, base: 55, net: 0.21 }, down3: { n: 215, hit: 59, base: 55, net: -0.06 } },
  '1d': { up2: { n: 478, hit: 47, base: 46, net: 0.16 }, up3: { n: 94, hit: 55, base: 46, net: 1.12 }, down2: { n: 410, hit: 57, base: 54, net: -1.63 }, down3: { n: 141, hit: 55, base: 54, net: -2.85 } },
};
