// What the price did in the 6 candles after a "Para akışı uyumsuzluğu" in the past (measured 18.12.2026 on 24 coins, about
// 1500 candles each). `up`: share of cases in which the price stood higher, `base`: the same share over all candles.

export const PARA_ODDS: Record<string, Partial<Record<1 | -1, { up: number; base: number; n: number }>>> = {
  '15m': { 1: { up: 51.9, base: 48.3, n: 135 }, [-1]: { up: 43.5, base: 48.3, n: 131 } },
  '1h': { 1: { up: 44.1, base: 44.5, n: 204 }, [-1]: { up: 42.3, base: 44.5, n: 111 } },
  '4h': { 1: { up: 44.4, base: 47.4, n: 99 }, [-1]: { up: 38.3, base: 47.4, n: 81 } },
};

export function paraOdds(tf: string, dir: 1 | -1): string {
  const o = PARA_ODDS[tf]?.[dir];
  if (!o) return 'Bu zaman dilimi için ölçülmüş ihtimal yok.';
  return `Geçmişte böyle ${o.n} durumun %${o.up.toFixed(0)}'inde fiyat 6 mum sonra yukarıdaydı (her zamanki oran %${o.base.toFixed(0)}).`;
}
