// Written by the measurement of 18.12.2026 (24 coins; oldest 65 % fitted, newest 35 % judged). Not edited by hand.
// lo/mid/hi: 10 %, 50 % and 90 % of the 26-candle moves in candle ranges (ATR 14); hit: % that went the way Ichimoku pointed;
// cover: % that stayed between lo and hi; n: cases judged. Key: ichiYon.

export const UFUK: Record<string, Record<-1 | 0 | 1, { lo: number; mid: number; hi: number; hit: number; cover: number; n: number }>> = {
  '5m': { [-1]: { lo: -3.61, mid: 0.18, hi: 3.97, hit: 55, cover: 73, n: 626 }, [0]: { lo: -4.36, mid: -0.31, hi: 3.9, hit: 48, cover: 73, n: 588 }, [1]: { lo: -4.4, mid: -0.48, hi: 4.11, hit: 58, cover: 80, n: 647 } },
  '15m': { [-1]: { lo: -4.96, mid: 0.04, hi: 4.42, hit: 53, cover: 89, n: 666 }, [0]: { lo: -5.44, mid: -0.61, hi: 3.66, hit: 49, cover: 86, n: 681 }, [1]: { lo: -3.9, mid: -0.19, hi: 3.76, hit: 47, cover: 80, n: 525 } },
  '30m': { [-1]: { lo: -6.2, mid: -1.23, hi: 4.14, hit: 51, cover: 89, n: 340 }, [0]: { lo: -3.5, mid: -0.63, hi: 4.26, hit: 50, cover: 82, n: 352 }, [1]: { lo: -3.49, mid: -0.48, hi: 2.68, hit: 40, cover: 70, n: 220 } },
  '1h': { [-1]: { lo: -3.36, mid: 0.38, hi: 3.93, hit: 56, cover: 74, n: 744 }, [0]: { lo: -3.94, mid: -0.22, hi: 4.32, hit: 40, cover: 79, n: 789 }, [1]: { lo: -4.24, mid: -0.28, hi: 6.76, hit: 27, cover: 86, n: 339 } },
  '2h': { [-1]: { lo: -2.91, mid: 0, hi: 3.47, hit: 61, cover: 70, n: 389 }, [0]: { lo: -3.66, mid: -0.49, hi: 3.34, hit: 35, cover: 75, n: 408 }, [1]: { lo: -3.64, mid: -0.59, hi: 5.04, hit: 18, cover: 63, n: 115 } },
  '4h': { [-1]: { lo: -4.63, mid: -0.64, hi: 2.85, hit: 55, cover: 81, n: 701 }, [0]: { lo: -4.29, mid: -0.24, hi: 3.83, hit: 42, cover: 79, n: 734 }, [1]: { lo: -4.13, mid: -0.89, hi: 3.92, hit: 46, cover: 82, n: 437 } },
  '1d': { [-1]: { lo: -2.99, mid: -0.34, hi: 5.01, hit: 65, cover: 79, n: 353 }, [0]: { lo: -3, mid: -0.07, hi: 6.42, hit: 33, cover: 65, n: 319 }, [1]: { lo: -2.78, mid: -0.05, hi: 6.56, hit: 40, cover: 60, n: 148 } },
};
