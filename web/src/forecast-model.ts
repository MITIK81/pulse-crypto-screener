// Written by the measurement of 18.12.2026 (24 coins, oldest 65 % fitted, newest 35 % judged). Not edited by hand.
// w: weight of each vote in forecast-votes.ts order; lo/hi: band of 80 % of the 6-candle moves and mid: their median size,
// in candle ranges (ATR 14); hit: % of right directions of the analysts' majority, modelHit: of the model, on the newest
// 35 %; cover: % of moves that stayed in the band there; n: cases judged.

export interface ForecastModel { w: number[]; lo: number; hi: number; mid: number; hit: number; modelHit: number; cover: number; n: number }

export const MODEL: Partial<Record<string, ForecastModel>> = {
  '5m': { w: [0.0055, -0.0159, -0.0125, -0.0002, -0.0085, -0.0198, 0.0014, 0.001, -0.0219, -0.0061, -0.0038, -0.0131, -0.0122, -0.0003, -0.0088], lo: -1.94, hi: 1.89, mid: 0.97, hit: 51.7, modelHit: 48.3, cover: 79, n: 4273 },
  '15m': { w: [-0.0009, -0.001, -0.0008, 0.0008, -0.0007, -0.002, -0.0003, 0.0, -0.0021, -0.0012, -0.0007, -0.0015, -0.0013, -0.0012, -0.001], lo: -1.92, hi: 1.94, mid: 0.94, hit: 48.6, modelHit: 50.4, cover: 81, n: 4336 },
  '30m': { w: [-0.0155, 0.0301, 0.0099, -0.0286, -0.0614, 0.0198, 0.0023, 0.0407, 0.0022, -0.0093, -0.0304, -0.0258, -0.0201, -0.0461, -0.0309], lo: -2.06, hi: 1.82, mid: 0.93, hit: 48.1, modelHit: 50.6, cover: 81, n: 3041 },
  '1h': { w: [0.0004, -0.0002, -0.0014, 0.0003, 0.0002, -0.0002, 0.0002, 0.0, -0.0002, -0.0006, -0.0007, -0.0005, -0.0006, 0.0007, -0.0007], lo: -1.9, hi: 1.88, mid: 0.89, hit: 48.4, modelHit: 52.0, cover: 78, n: 4345 },
  '2h': { w: [0.0458, 0.0144, -0.0124, -0.0214, 0.0539, -0.0323, 0.0141, 0.0099, -0.0141, -0.011, -0.0251, 0.0053, -0.0072, 0.0474, 0.0067], lo: -2.13, hi: 1.75, mid: 0.91, hit: 47.1, modelHit: 53.5, cover: 83, n: 3065 },
  '4h': { w: [0.0011, -0.0004, -0.0002, 0.0002, 0.0002, -0.0018, 0.0, 0.0003, -0.0012, -0.0014, -0.0014, -0.001, -0.0009, 0.001, -0.0005], lo: -1.93, hi: 1.75, mid: 0.86, hit: 45.5, modelHit: 55.4, cover: 79, n: 4360 },
  '1d': { w: [0.0012, -0.0073, -0.005, -0.003, -0.0064, -0.0029, -0.0001, -0.0004, -0.0002, -0.0037, -0.0101, -0.0022, -0.0024, 0.0004, -0.0003], lo: -1.73, hi: 2.06, mid: 0.9, hit: 54.6, modelHit: 47.5, cover: 81, n: 4144 },
};
