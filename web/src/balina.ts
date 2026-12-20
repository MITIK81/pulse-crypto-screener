// "Balina işaretleri" (18.12, user's request): candles in which unusually large market money went one way. Volume at least three
// times the average of the 20 candles before, and the buyers' share a standard deviation off this coin's own last 200 candles.
// Nobody can see who traded: the mark says "large money", not "a whale for certain".

import { BALINA_OLCUM } from './balina-olcum';
import type { Bar } from './indicators';
import { usd } from './para-akisi';

export const BALINA = { times: 3, z: 1, base: 200, short: 20 };
export interface Balina { i: number; dir: 1 | -1; net: number; times: number; share: number; /** the candle closed against the money: somebody took the other side */ absorbed: boolean }

export function balinalar(bars: Bar[], o = BALINA): Balina[] {
  const out: Balina[] = [];
  const share = bars.map((b) => (b.buy === undefined || !(b.volume > 0) ? null : b.buy / b.volume));
  for (let i = o.base; i < bars.length; i++) {
    const s = share[i], b = bars[i];
    if (s === null) continue;
    let vol = 0;
    for (let k = i - o.short; k < i; k++) vol += bars[k].volume;
    const times = vol > 0 ? b.volume / (vol / o.short) : 0;
    if (times < o.times) continue;
    const base = share.slice(i - o.base, i).filter((x): x is number => x !== null);
    if (base.length < o.base / 2) continue;
    const mean = base.reduce((a, x) => a + x, 0) / base.length, sd = Math.sqrt(base.reduce((a, x) => a + (x - mean) ** 2, 0) / base.length) || 1e-9, z = (s - mean) / sd;
    if (Math.abs(z) < o.z || (s - 0.5) * z <= 0) continue;
    const dir = z > 0 ? 1 : -1;
    out.push({ i, dir, net: (2 * s - 1) * b.volume, times, share: s * 100, absorbed: (b.close - b.open) * dir < 0 });
  }
  return out;
}

export const balinaTitle = (d: Balina) => `🐋 Balina ${d.dir > 0 ? 'alımı' : 'satışı'}`;
export function balinaText(d: Balina): string {
  return `Mumda net ${usd(d.net)} ${d.dir > 0 ? 'alım' : 'satış'}, hacim ortalamanın ${d.times.toFixed(1)} katı, alıcı payı %${d.share.toFixed(0)}.${d.absorbed ? ` Mum yine de ${d.dir > 0 ? 'düşüşle' : 'yükselişle'} kapandı: karşı taraf ${d.dir > 0 ? 'alımı' : 'satışı'} karşılamış.` : ''}`;
}
export function balinaOdds(tf: string, d: Balina): string {
  const m = BALINA_OLCUM[tf]?.[d.dir > 0 ? 'up' : 'down'];
  return m?.n ? `Geçmişte ${m.n} örnekte 12 mum sonra fiyat %${m.hit} bu yöndeydi (rastgele an: %${m.base}).${m.n < 100 ? ' Örnek az.' : ''}${m.hit <= m.base - 8 ? ' Yani çoğu zaman bu yönde sürmedi: kovalamayın.' : ''}` : 'Bu zaman diliminde ölçülmedi.';
}
