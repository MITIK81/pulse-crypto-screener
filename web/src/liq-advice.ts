// Likidasyon kartı: the last 5 minutes of liquidations read the way the Likidasyonlar guide does.
// A one-sided flush with price still running means the move may be ending (do not chase it); the
// same flush with price already holding means the turn may be starting (prepare, wait for your
// own signal). Little liquidation means a calm market, where breakouts tend to last.

export interface LiqAdvice { tone: 'up' | 'down' | 'wait' | 'calm'; title: string; text: string }
export const LIQ_RULE = { side: 0.7, move: 0.3, calmMarket: 100_000, calmCoin: 20_000 };

const usdK = (v: number) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}K`);

export function adviseLiq(longs: number, shorts: number, move: number | null, calm: number): LiqAdvice {
  const R = LIQ_RULE;
  const total = longs + shorts;
  const m = move ?? 0;
  const sum = `long ${usdK(longs)} · short ${usdK(shorts)}${move === null ? '' : ` · fiyat 5dk ${m >= 0 ? '+' : ''}${m.toFixed(2)}%`}`;
  if (total < calm) return { tone: 'calm', title: '◆ SAKİN', text: `${sum} · likidasyon az; kırılım olursa daha sağlıklı` };
  const ls = longs / total;
  if (ls >= R.side && m <= -R.move) return { tone: 'wait', title: '⏸ BEKLE · dip yakın olabilir', text: `${sum} · longlar tasfiye ediliyor, düşüş hızlandı. SHORT'a geç girme; AL için dönüş sinyali bekle` };
  if (ls >= R.side) return { tone: 'up', title: "▲ AL'a HAZIRLAN", text: `${sum} · longlar silindi ama fiyat tutunuyor. Satış baskısı tükeniyor olabilir; girişi kendi AL sinyalinle yap` };
  if (ls <= 1 - R.side && m >= R.move) return { tone: 'wait', title: '⏸ BEKLE · tepe yakın olabilir', text: `${sum} · short sıkışması, yükselişi zorla kapananlar yapıyor. LONG'a geç girme; SAT için teyit bekle` };
  if (ls <= 1 - R.side) return { tone: 'down', title: "▼ SAT'a HAZIRLAN", text: `${sum} · shortlar silindi ama fiyat yükselemiyor. Alış baskısı tükeniyor olabilir; girişi kendi SAT sinyalinle yap` };
  return { tone: 'wait', title: '⏸ BEKLE · iki taraf da patlıyor', text: `${sum} · dalgalı, iki yönlü piyasa; yön netleşene kadar bekle` };
}
