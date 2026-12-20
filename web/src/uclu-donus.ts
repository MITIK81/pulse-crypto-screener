// "Üçlü dönüş" (18.12, user's request): MACD, Bollinger and RSI pointing to the same turn within a few candles. Up: the low
// touched the lower band (20, 2), RSI 14 was at 30 or below, the MACD line crossed above its signal line. Down: mirrored.
// The event stands at the closed candle where the count reaches two or three, so it never moves afterwards.

import { UCLU_OLCUM } from './uclu-donus-olcum';
import { bollinger, macd, rsi, type Bar } from './indicators';

export const UCLU = { window: 6, low: 30, high: 70, gap: 12 };
export interface Donus { i: number; dir: 1 | -1; count: 2 | 3; parts: { bant: boolean; rsi: boolean; macd: boolean } }

/** One event per turn: a turn that grows from two to three signs gives a second event, a repeat within `gap` candles none. */
export function ucluDonus(bars: Bar[]): Donus[] {
  const c = bars.map((b) => b.close), bb = bollinger(c), r = rsi(c, 14), m = macd(c).hist, out: Donus[] = [];
  const seen = { 1: { bant: -99, rsi: -99, macd: -99 }, '-1': { bant: -99, rsi: -99, macd: -99 } }, last = { 1: { i: -99, count: 0 }, '-1': { i: -99, count: 0 } };
  for (let i = 1; i < bars.length; i++) {
    if (bb.lower[i] === null || bb.upper[i] === null || r[i] === null || m[i] === null || m[i - 1] === null) continue;
    for (const dir of [1, -1] as const) {
      const at = seen[dir], was = last[dir];
      if (dir > 0 ? bars[i].low <= bb.lower[i]! : bars[i].high >= bb.upper[i]!) at.bant = i;
      if (dir > 0 ? r[i]! <= UCLU.low : r[i]! >= UCLU.high) at.rsi = i;
      if (m[i]! * dir > 0 && m[i - 1]! * dir <= 0) at.macd = i;
      const on = (k: number) => i - k < UCLU.window, parts = { bant: on(at.bant), rsi: on(at.rsi), macd: on(at.macd) };
      const count = Number(parts.bant) + Number(parts.rsi) + Number(parts.macd);
      // band and RSI alone only say that the move is stretched; a turn needs the MACD cross as well
      if (!parts.macd || count < 2) continue;
      if (i - was.i < UCLU.gap && count <= was.count) continue;
      was.i = i; was.count = count;
      out.push({ i, dir, count: count as 2 | 3, parts });
    }
  }
  return out;
}

export const ucluTitle = (d: Donus) => `🔱 Üçlü dönüş ${d.count}/3 ${d.dir > 0 ? '▲' : '▼'}`;
export function ucluText(d: Donus): string {
  const mark = (on: boolean) => (on ? '✓' : '✗');
  return `${d.count === 3 ? 'Güçlü' : 'Orta'} ${d.dir > 0 ? 'yukarı' : 'aşağı'} dönüş işareti. Bollinger ${d.dir > 0 ? 'alt' : 'üst'} bandı ${mark(d.parts.bant)} · RSI ${d.dir > 0 ? '30 altı' : '70 üstü'} ${mark(d.parts.rsi)} · MACD kesişimi ${mark(d.parts.macd)}.`;
}
export function ucluOdds(tf: string, d: Donus): string {
  const m = UCLU_OLCUM[tf]?.[d.count === 3 ? (d.dir > 0 ? 'up3' : 'down3') : d.dir > 0 ? 'up2' : 'down2'];
  if (!m || !m.n) return 'Bu zaman diliminde ölçülmedi.';
  return `Geçmişte ${m.n} örnekte 12 mum sonra %${m.hit} tuttu (aynı dönemde rastgele an: %${m.base}).${m.n < 100 ? ' Örnek az.' : ''}`;
}
