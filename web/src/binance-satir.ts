// Binance's figures inside the chart (18.12, user's request: "grafikte onları görebilirim"): the same numbers as in the boxes over the
// chart, with a few plain words each. Rules, not a forecast. The positions are the ones the boxes asked for: no request of its own.

import { pct, px, usd } from './format';
import type { Positioning, SymbolMetrics } from './types';

/** filled by the boxes over the chart (instrument.ts) */
export const binancePos: { symbol: string; data: Positioning | null } = { symbol: '', data: null };

type Tone = 'up' | 'down' | 'hot' | '';
export interface Satir { name: string; value: string; note: string; tone: Tone }

export function binanceSatirlari(r: Pick<SymbolMetrics, 'price' | 'funding' | 'oi' | 'oiCh15m' | 'vol24h'>, mark: number | undefined, p: Positioning | null): Satir[] {
  const share = (v: number | undefined) => (v ? (v / (1 + v)) * 100 : null);
  const all = p?.longShortAccounts.at(-1)?.value, top = p?.longShortTop.at(-1)?.value, taker = p?.takerBuySell.at(-1)?.value;
  const a = share(all), b = share(top), k = share(taker), gap = mark ? (mark / r.price - 1) * 100 : null;
  const side = (v: number | null): Tone => (v === null ? '' : v >= 52 ? 'up' : v <= 48 ? 'down' : '');
  const f = r.funding, oi = r.oiCh15m ?? 0;
  return [
    { name: 'Fonlama', value: f === null ? '–' : pct(f, 4), note: f === null ? '' : f >= 0.03 ? 'long kalabalık' : f <= -0.03 ? 'short kalabalık' : f > 0 ? 'longlar ödüyor' : f < 0 ? 'shortlar ödüyor' : 'dengede', tone: f !== null && Math.abs(f) >= 0.03 ? 'hot' : '' },
    { name: 'Açık poz.', value: usd(r.oi), note: r.oiCh15m === null ? '' : oi >= 1 ? 'yeni para giriyor' : oi <= -1 ? 'pozisyon kapanıyor' : 'sakin', tone: Math.abs(oi) >= 1 ? 'hot' : '' },
    { name: '24s hacim', value: usd(r.vol24h), note: '', tone: '' },
    { name: 'Mark', value: mark ? px(mark) : '–', note: gap === null ? '' : Math.abs(gap) < 0.05 ? 'fiyatla aynı' : gap > 0 ? 'fiyatın üstünde' : 'fiyatın altında', tone: '' },
    { name: 'Long/short', value: all ? `${all.toFixed(2)} · %${a!.toFixed(0)}` : '–', note: a === null ? '' : a >= 66 ? 'long kalabalık' : a <= 45 ? 'short kalabalık' : a >= 52 ? 'long fazla' : a <= 48 ? 'short fazla' : 'dengede', tone: a !== null && (a >= 66 || a <= 45) ? 'hot' : side(a) },
    { name: 'Büyük hesap', value: top ? `${top.toFixed(2)} · %${b!.toFixed(0)}` : '–', note: b === null ? '' : b >= 52 ? 'long tarafında' : b <= 48 ? 'short tarafında' : 'dengede', tone: side(b) },
    { name: 'Alıcı/satıcı', value: taker ? `${taker.toFixed(2)} · %${k!.toFixed(0)}` : '–', note: k === null ? '' : k >= 52 ? 'alıcı baskın' : k <= 48 ? 'satıcı baskın' : 'dengede', tone: side(k) },
  ];
}

export const binanceHtml = (rows: Satir[]) => `<div class="bn-row" title="Binance vadeli verileri. Yorumlar basit kurallardır, tahmin değildir. Long/short, büyük hesap ve alıcı/satıcıda yüzde: long olan ya da alan tarafın payı.">${rows.map((s) => `<span class="bn ${s.tone}"><i>${s.name}</i><b>${s.value}</b><small>${s.note || '&nbsp;'}</small></span>`).join('')}</div>`;
