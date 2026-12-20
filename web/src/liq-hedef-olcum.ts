// Written by the measurement of 18.12.2026 (24 coins, a reading every 24 candles, next 48 candles). Not edited by hand.
// with / against: clusters on the trend's side and on the other one, by distance class (<2, 2-4, 4-7, 7-12, 12+ ATR): % touched.
// first: the nearest cluster of the trend's side was reached before the one opposite; fair: what the two distances alone give.
// back: after that touch the price came back to where it had started within 48 candles.

export interface Dokunus { n: number; pct: number }
export interface LiqOlcum { with: Dokunus[]; against: Dokunus[]; first: Dokunus & { fair: number }; back: Dokunus }
export const LIQ_OLCUM: Record<string, LiqOlcum> = {
  '5m': { with: [{ n: 267, pct: 75 }, { n: 973, pct: 46 }, { n: 2085, pct: 25 }, { n: 2640, pct: 9 }, { n: 1124, pct: 2 }], against: [{ n: 43, pct: 67 }, { n: 254, pct: 49 }, { n: 1349, pct: 21 }, { n: 3491, pct: 6 }, { n: 1952, pct: 1 }], first: { n: 1166, pct: 66, fair: 61 }, back: { n: 779, pct: 48 } },
  '15m': { with: [{ n: 387, pct: 72 }, { n: 1284, pct: 48 }, { n: 2626, pct: 26 }, { n: 2371, pct: 9 }, { n: 589, pct: 2 }], against: [{ n: 88, pct: 72 }, { n: 555, pct: 52 }, { n: 2193, pct: 23 }, { n: 3379, pct: 9 }, { n: 1042, pct: 1 }], first: { n: 1466, pct: 63, fair: 59 }, back: { n: 942, pct: 60 } },
  '30m': { with: [{ n: 208, pct: 86 }, { n: 539, pct: 48 }, { n: 1035, pct: 27 }, { n: 828, pct: 8 }, { n: 249, pct: 2 }], against: [{ n: 84, pct: 74 }, { n: 327, pct: 52 }, { n: 937, pct: 21 }, { n: 1121, pct: 7 }, { n: 390, pct: 1 }], first: { n: 634, pct: 60, fair: 56 }, back: { n: 395, pct: 69 } },
  '1h': { with: [{ n: 621, pct: 74 }, { n: 1539, pct: 47 }, { n: 2637, pct: 27 }, { n: 1829, pct: 12 }, { n: 397, pct: 4 }], against: [{ n: 246, pct: 82 }, { n: 759, pct: 48 }, { n: 2267, pct: 23 }, { n: 2873, pct: 8 }, { n: 878, pct: 1 }], first: { n: 1615, pct: 60, fair: 58 }, back: { n: 1036, pct: 55 } },
  '2h': { with: [{ n: 389, pct: 80 }, { n: 707, pct: 57 }, { n: 952, pct: 32 }, { n: 473, pct: 14 }, { n: 44, pct: 5 }], against: [{ n: 165, pct: 70 }, { n: 356, pct: 38 }, { n: 927, pct: 19 }, { n: 959, pct: 6 }, { n: 158, pct: 0 }], first: { n: 689, pct: 67, fair: 59 }, back: { n: 514, pct: 63 } },
  '4h': { with: [{ n: 1301, pct: 78 }, { n: 2518, pct: 52 }, { n: 2541, pct: 29 }, { n: 839, pct: 18 }, { n: 28, pct: 14 }], against: [{ n: 716, pct: 71 }, { n: 1632, pct: 39 }, { n: 2884, pct: 18 }, { n: 1865, pct: 8 }, { n: 130, pct: 4 }], first: { n: 2061, pct: 63, fair: 57 }, back: { n: 1445, pct: 62 } },
  '1d': { with: [{ n: 1503, pct: 74 }, { n: 868, pct: 50 }, { n: 152, pct: 47 }, { n: 6, pct: 33 }, { n: 0, pct: 0 }], against: [{ n: 1436, pct: 80 }, { n: 890, pct: 57 }, { n: 186, pct: 40 }, { n: 17, pct: 0 }, { n: 0, pct: 0 }], first: { n: 791, pct: 51, fair: 51 }, back: { n: 650, pct: 81 } },
};
