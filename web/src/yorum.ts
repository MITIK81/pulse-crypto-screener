// Teknik yorum (16.12, user's request): a short Turkish paragraph for one coin on one timeframe, built
// by rules from closed candles. Not an AI model and not advice: it describes the chart (trend, RSI,
// MACD, volume, volatility, nearest swing levels, BTC agreement) and names the risk against the setup.
// Used by the RSI uyumsuzluk list and the 3. Dalga table.

import { atr, ema, macd, rsi, sma, type Bar } from './indicators';

export interface YorumCtx {
  /** the setup's direction: 1 = up (AL / boğa), -1 = down (SAT / ayı) */
  dir: 1 | -1;
  /** BTCUSDT.P trend on the same timeframe (1 / -1 / 0), if known */
  btc?: number;
}

const pct = (a: number, b: number) => ((a - b) / b) * 100;
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));

/** Rule-based comment; empty when there are too few candles. */
export function teknikYorum(bars: Bar[], ctx: YorumCtx): string {
  if (bars.length < 60) return '';
  const closes = bars.map((b) => b.close);
  const last = bars.length - 1;
  const price = closes[last];
  const up = ctx.dir > 0;
  const parts: string[] = [];
  const risks: string[] = [];

  // trend: EMA50 vs EMA200 (or EMA20 vs 50 when history is short)
  const slowLen = bars.length >= 210 ? 200 : 50;
  const fast = ema(closes, slowLen === 200 ? 50 : 20).at(-1), slow = ema(closes, slowLen).at(-1);
  if (fast != null && slow != null) {
    const trend = fast > slow ? 1 : -1;
    parts.push(`Trend ${trend > 0 ? 'yukarı' : 'aşağı'} (EMA${slowLen === 200 ? '50/200' : '20/50'})${trend === ctx.dir ? ', kurulumla aynı yönde' : ''}.`);
    if (trend !== ctx.dir) risks.push('kurulum coinin kendi trendine karşı');
  }

  // RSI
  const r = rsi(closes, 14)[last];
  if (r != null) {
    const zone = r >= 70 ? 'aşırı alım' : r <= 30 ? 'aşırı satım' : r >= 55 ? 'güçlü bölge' : r <= 45 ? 'zayıf bölge' : 'nötr';
    parts.push(`RSI ${r.toFixed(0)} (${zone}).`);
    if (up && r >= 70) risks.push('RSI aşırı alımda, geri çekilme gelebilir');
    if (!up && r <= 30) risks.push('RSI aşırı satımda, tepki yükselişi gelebilir');
  }

  // MACD
  const m = macd(closes);
  const h0 = m.hist[last], h1 = m.hist[last - 1];
  if (h0 != null && h1 != null) {
    const side = h0 > 0 ? 'pozitif' : 'negatif';
    const move = h0 > h1 ? 'güçleniyor' : 'zayıflıyor';
    const fits = up ? h0 > h1 : h0 < h1;
    parts.push(`MACD histogramı ${side} ve ${up ? move : h0 < h1 ? 'aşağı ivmeleniyor' : 'aşağı ivme azalıyor'}${fits ? ' (teyit)' : ''}.`);
    if (!fits) risks.push('MACD momentumu henüz teyit etmiyor');
  }

  // volume of the last closed candle vs its 20-bar average
  const vols = bars.map((b) => b.volume);
  const vAvg = sma(vols, 20)[last];
  if (vAvg) {
    const k = vols[last] / vAvg;
    if (k >= 1.5) parts.push(`Hacim ortalamanın ${k.toFixed(1)} katı, ilgi yüksek.`);
    else if (k <= 0.6) { parts.push('Hacim düşük.'); risks.push('düşük hacim hareketi zayıflatabilir'); }
  }

  // volatility
  const a = atr(bars, 14)[last];
  if (a) parts.push(`Ortalama mum boyu (ATR) fiyatın %${((a / price) * 100).toFixed(2)}'i.`);

  // nearest swing levels in the last 50 candles
  const win = bars.slice(-50, -1);
  const hi = Math.max(...win.map((b) => b.high)), lo = Math.min(...win.map((b) => b.low));
  if (hi > price) parts.push(`Yakın direnç ${fmt(hi)} (%${pct(hi, price).toFixed(1)} yukarıda)`);
  else parts.push(`Fiyat son 50 mumun tepesinin üstünde (${fmt(hi)})`);
  if (lo < price) parts[parts.length - 1] += `, destek ${fmt(lo)} (%${Math.abs(pct(lo, price)).toFixed(1)} aşağıda).`;
  else parts[parts.length - 1] += `, son 50 mumun dibinin altında (${fmt(lo)}).`;
  if (up && hi > price && pct(hi, price) < 1) risks.push('dirence çok yakın');
  if (!up && lo < price && pct(price, lo) < 1) risks.push('desteğe çok yakın');

  // BTC
  if (ctx.btc) parts.push(ctx.btc === ctx.dir ? 'BTC trendi aynı yönde.' : 'BTC trendi ters yönde.');
  if (ctx.btc && ctx.btc !== ctx.dir) risks.push('BTC ters yönde');

  const verdict = risks.length === 0 ? 'Göstergeler kurulumla uyumlu.' : `Dikkat: ${risks.join('; ')}.`;
  return `${parts.join(' ')} ${verdict} Yatırım tavsiyesi değildir.`;
}
