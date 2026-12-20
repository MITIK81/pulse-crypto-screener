// "Para akışı uyumsuzluğu" (18.12, user's request): money goes in while the price falls, or goes out while it rises.
// Money here is the net of market orders: what buyers took minus what sellers hit, in USDT, from Binance candles.
// A coin's own last 200 windows say what is unusual for it, because most coins lean a little to the sellers all the time.

import { atr, type Bar } from './indicators';

export const PARA = { window: 12, base: 200, z: 1, move: 1, gap: 6 };

export interface ParaRead {
  /** net market buying over the window: USDT, and share of the volume in % */
  net: number; share: number;
  /** how unusual that is for this coin (standard deviations) */
  z: number;
  /** price over the same window, in % and in candle ranges (ATR) */
  price: number; move: number;
  /** 1: money in, price down; −1: money out, price up; 0: they agree or nothing stands out */
  div: -1 | 0 | 1;
}
export interface ParaSignal { i: number; from: number; dir: 1 | -1; read: ParaRead }
export interface Para { last: ParaRead | null; signals: ParaSignal[] }

export function paraAkisi(bars: Bar[], o = PARA): Para {
  const W = o.window, range = atr(bars, 14), share: Array<number | null> = [], signals: ParaSignal[] = [];
  let net = 0, vol = 0, known = 0, last: ParaRead | null = null, before = 0;
  let sum = 0, square = 0, count = 0; // of the base windows, all closed before the candle being read
  const add = (b: Bar, side: 1 | -1) => {
    vol += side * b.volume;
    if (b.buy === undefined) return;
    net += side * (2 * b.buy - b.volume);
    known += side;
  };
  for (let i = 0; i < bars.length; i++) {
    add(bars[i], 1);
    if (i >= W) add(bars[i - W], -1);
    const s = i >= W && known === W && vol > 0 ? net / vol : null, r = range[i];
    share.push(s);
    last = null;
    if (s !== null && r && count >= o.base / 2) {
      const mean = sum / count, sd = Math.sqrt(Math.max(1e-12, square / count - mean * mean)), z = (s - mean) / sd;
      const start = bars[i - W].close, move = (bars[i].close - start) / r;
      const div = z >= o.z && s > 0 && move <= -o.move ? 1 : z <= -o.z && s < 0 && move >= o.move ? -1 : 0;
      last = { net, share: s * 100, z, price: (bars[i].close / start - 1) * 100, move, div };
      const previous = signals[signals.length - 1];
      if (div !== 0 && div !== before && (!previous || i - previous.i >= o.gap)) signals.push({ i, from: i - W, dir: div, read: last });
    }
    before = last ? last.div : 0;
    if (s !== null) { sum += s; square += s * s; count++; }
    const gone = i >= o.base ? share[i - o.base] : null;
    if (gone !== null) { sum -= gone; square -= gone * gone; count--; }
  }
  return { last, signals };
}

export function usd(v: number): string {
  const a = Math.abs(v), size = a >= 1e9 ? `${(a / 1e9).toFixed(2)} milyar` : a >= 1e6 ? `${(a / 1e6).toFixed(1)} milyon` : `${(a / 1e3).toFixed(0)} bin`;
  return `${v < 0 ? '−' : '+'}${size} $`;
}

export const paraTitle = (dir: number) => (dir > 0 ? 'Para giriyor, fiyat düşüyor' : 'Para çıkıyor, fiyat yükseliyor');

/** The state of the last window in plain sentences. */
export function paraText(r: ParaRead): string {
  const facts = `Son ${PARA.window} mumda net ${usd(r.net)}, fiyat ${r.price >= 0 ? '+' : '−'}%${Math.abs(r.price).toFixed(1)}.`;
  if (r.div > 0) return `${facts} Alıcılar alıyor ama fiyat iniyor: satış emirleri alımı karşılıyor.`;
  if (r.div < 0) return `${facts} Satıcılar satıyor ama fiyat çıkıyor: alış emirleri satışı karşılıyor.`;
  if (Math.abs(r.z) < PARA.z) return `${facts} Para akışı bu coin için olağan.`;
  if (Math.abs(r.move) < PARA.move) return `${facts} Olağandışı ${r.z > 0 ? 'alım' : 'satış'} var, fiyat henüz yerinde.`;
  return `${facts} ${Math.sign(r.net) === Math.sign(r.price) ? 'Para ve fiyat aynı yönde: uyumlu.' : 'Para ile fiyat karışık.'}`;
}
