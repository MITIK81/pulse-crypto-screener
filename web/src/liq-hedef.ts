// "Likidasyon hedefleri" (18.12, user's request): to which clusters of estimated liquidations the price may go, and come back
// from, given the trend. The clusters are the model of the Likidasyon Haritası page (liqmap.ts, from candles, not exchange data);
// the trend is Trend Gücü's. The chance of each cluster is the share of such clusters (same timeframe, same side of the trend,
// same distance in candle ranges) that the price touched within the next 48 candles (liq-hedef-olcum.ts).

import { LIQ_OLCUM } from './liq-hedef-olcum';
import { atr, trendPowerFilter, TGF, type Bar } from './indicators';
import { liqMap, topClusters } from './liqmap';

export const LIQ_AHEAD = 48;
/** upper edges of the distance classes, in candle ranges (ATR 14); the last class is open */
export const LIQ_EDGES = [2, 4, 7, 12];
export const classOf = (ranges: number) => { const k = LIQ_EDGES.findIndex((e) => ranges < e); return k < 0 ? LIQ_EDGES.length : k; };

export interface Kume { price: number; usd: number; dist: number; side: 1 | -1; ranges: number; /** % of such clusters touched in the past; null: not measured */ chance: number | null; n: number; /** 0–1 against the heaviest shown */ heat: number }
export interface LiqHedef { tf: string; now: number; dir: -1 | 0 | 1; ups: Kume[]; downs: Kume[]; /** the first stop the trend points to, and the one on the other side */ target: Kume | null; other: Kume | null }

export function liqHedef(closed: Bar[], tf: string, settings = TGF): LiqHedef | null {
  const map = liqMap(closed.slice(-400), 120, 1), range = atr(closed, 14).at(-1);
  if (!map || !range) return null;
  const now = closed[closed.length - 1].close, dir = (trendPowerFilter(closed, settings).dir.at(-1) ?? 0) as -1 | 0 | 1, m = LIQ_OLCUM[tf];
  const read = (side: 1 | -1): Kume[] => topClusters(map, side > 0 ? 'short' : 'long', 3).map((c) => {
    const ranges = Math.abs(c.price - now) / range, seen = dir && m ? (side === dir ? m.with : m.against)[classOf(ranges)] : undefined;
    return { ...c, side, ranges, chance: seen && seen.n >= 50 ? seen.pct : null, n: seen?.n ?? 0, heat: 0 };
  });
  const ups = read(1), downs = read(-1), top = Math.max(1, ...ups.map((k) => k.usd), ...downs.map((k) => k.usd));
  for (const k of [...ups, ...downs]) k.heat = k.usd / top;
  return { tf, now, dir, ups, downs, target: (dir > 0 ? ups : dir < 0 ? downs : [])[0] ?? null, other: (dir > 0 ? downs : dir < 0 ? ups : [])[0] ?? null };
}

/** The second page of the Analiz card. */
export function liqHtml(h: LiqHedef | null, price: (v: number) => string): string {
  if (!h) return '<p>Likidasyon kümeleri için yeterli mum yok.</p>';
  const m = LIQ_OLCUM[h.tf], up = h.dir > 0, word = up ? '▲ yukarı' : '▼ aşağı';
  const row = (k: Kume) => `<tr class="${k === h.target ? 'own' : ''}"><th>${k === h.target ? '🎯' : k.side > 0 ? '▲' : '▼'} ${price(k.price)}</th><td class="${k.side > 0 ? 'up' : 'down'}">${k.dist >= 0 ? '+' : '−'}%${Math.abs(k.dist).toFixed(1)}</td><td><span class="lh-bar"><i style="width:${Math.round(k.heat * 100)}%"></i></span></td><td>${k.chance === null ? '–' : `%${k.chance}`}</td></tr>`;
  const way = !h.dir ? 'Trend yatay: öncelikli küme yok.'
    : !h.target ? `Trend ${word}, ama bu yönde belirgin küme görünmüyor.`
      : `Trend <b class="${up ? 'up' : 'down'}">${word}</b>. İlk hedef <b>${price(h.target.price)}</b>${h.other ? `, dönüşte karşı küme <b>${price(h.other.price)}</b>` : ''}.`;
  const past = h.dir && m?.first.n ? `<p>📚 Geçmişte fiyat, %${m.first.pct} oranında önce trend yönündeki kümeye gitti (yalnız uzaklığa bakılsa %${m.first.fair} beklenirdi). Oraya vardıktan sonra ${LIQ_AHEAD} mum içinde %${m.back.pct} oranında başladığı fiyata geri döndü.</p>` : '';
  return `<p class="lh-way">${way}</p><table class="lh"><tr><th>Küme</th><td>Uzaklık</td><td>Yoğunluk</td><td title="Bu uzaklıktaki kümelere geçmişte ${LIQ_AHEAD} mum içinde dokunulma oranı">İhtimal</td></tr>${[...h.ups].reverse().map(row).join('')}<tr class="lh-now"><th colspan="4">● Şimdi ${price(h.now)}</th></tr>${h.downs.map(row).join('')}</table>${past}
    <small>▲ üstte short, ▼ altta long likidasyonları. Kümeler mumlardan hesaplanan tahmindir, borsanın verisi değildir. İhtimal: ${LIQ_AHEAD} mum içinde dokunma oranı. Yatırım tavsiyesi değildir.</small>`;
}
