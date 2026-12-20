// Darvas boxes (18.12, user's request). A new high that holds for three candles is the box top, the lowest low after it that holds for
// three candles is the bottom; a close above the top is AL. The stop starts under the box and climbs to the bottom of every newer box.
// SAT is the same thing upside down (Darvas himself only bought).

import type { Bar } from './indicators';
import { load } from './storage';

/** look: the top must be the highest of this many candles; hold: candles a top / bottom has to stand; vol: break volume against the 20-candle average */
export interface DarvasAyar { look: number; hold: number; vol: number; /** a wick over the top while the box is open raises the level that has to be closed beyond */ fitil: boolean; /** a dip under the low the whole move started from is a collapse, not a box */ cokus: boolean; /** may this break be traded? (measurements) */ gate?: (x: Gecit) => boolean }
/** Prices here are turned over for SAT, so a rule is written once, for AL. */
export interface Gecit { i: number; dir: 1 | -1; h: number[]; l: number[]; c: number[]; top: number; bottom: number; topAt: number; at: number; start: number; seri: number; hacim: boolean; bars: Bar[] }
export const DARVAS: DarvasAyar = { look: 50, hold: 3, vol: 1.5, fitil: true, cokus: true };
export const DARVAS_COST = 0.0014;

export interface Kutu { dir: 1 | -1; from: number; /** candle on which the box was complete */ at: number; /** last candle inside, or the last one there is */ to: number; top: number; bottom: number; end: 'kirildi' | 'bozuldu' | null }
export interface DarvasIslem { dir: 1 | -1; i: number; entry: number; stop: number; trail: number; hacim: boolean; exit: number | null; exitAt: number | null; r: number | null }
export interface Darvas { kutular: Kutu[]; islemler: DarvasIslem[]; /** breaks, also those while a trade was already open */ kirilim: Array<{ i: number; dir: 1 | -1; kutu: Kutu; hacim: boolean; /** would open a trade: none is open and the filter lets it through */ islem: boolean }> }

/** The one analysts' filter that helped most widely (8 of 10 timeframe × side pairs): the last two swing highs and lows (10 candles each side, so known 10 candles late) both go the way of the break. */
export function dowYonu({ i, h, l }: Pick<Gecit, 'i' | 'h' | 'l'>): boolean {
  const H: number[] = [], L: number[] = [];
  for (let j = i - 10; j > 12 && j > i - 400 && (H.length < 2 || L.length < 2); j--) {
    if (H.length < 2 && h[j] === Math.max(...h.slice(j - 10, j + 11))) H.push(h[j]);
    if (L.length < 2 && l[j] === Math.min(...l.slice(j - 10, j + 11))) L.push(l[j]);
  }
  return H.length > 1 && L.length > 1 && H[0] > H[1] && L[0] > L[1];
}
export const darvasDow = () => load('dv.dow', true);
export const darvasAyar = (): DarvasAyar => (darvasDow() ? { ...DARVAS, gate: dowYonu } : DARVAS);

function side(bars: Bar[], dir: 1 | -1, o: DarvasAyar): Darvas {
  const n = bars.length, h = bars.map((b) => (dir > 0 ? b.high : -b.low)), l = bars.map((b) => (dir > 0 ? b.low : -b.high)), c = bars.map((b) => b.close * dir);
  const out: Darvas = { kutular: [], islemler: [], kirilim: [] };
  let stage = 0, top = 0, topAt = 0, bottom = 0, botAt = 0, start = 0, wick = 0, seri = 0, box: Kutu | null = null, open: DarvasIslem | null = null;
  for (let i = o.look; i < n; i++) {
    if (open && i > open.i) {
      const s = open.trail * dir;
      if (l[i] <= s) {
        const exit = Math.min(s, bars[i].open * dir) * dir;
        open.exit = exit; open.exitAt = i;
        open.r = (((exit - open.entry) * dir) / open.entry - DARVAS_COST) / (Math.abs(open.entry - open.stop) / open.entry);
        open = null;
      }
    }
    if (stage === 3 && box) {
      box.to = i;
      if (c[i] > (o.fitil ? wick : top)) {
        box.end = 'kirildi';
        let v = 0;
        for (let k = i - 20; k < i; k++) v += bars[k].volume / 20;
        const hacim = bars[i].volume > o.vol * v;
        seri++;
        const islem: boolean = !open && (!o.gate || o.gate({ i, dir, h, l, c, top, bottom, topAt: box.from, at: box.at, start, seri, hacim, bars }));
        out.kirilim.push({ i, dir, kutu: box, hacim, islem });
        if (islem && i + 1 < n) {
          const entry = bars[i + 1].open;
          // a gap through the whole box leaves nothing to risk against
          if ((entry - bottom * dir) * dir > 0) { open = { dir, i, entry, stop: bottom * dir, trail: bottom * dir, hacim, exit: null, exitAt: null, r: null }; out.islemler.push(open); }
        }
        stage = 1; top = h[i]; topAt = i; box = null;
      } else if (c[i] < bottom) { box.end = 'bozuldu'; stage = 0; box = null; } else wick = Math.max(wick, h[i]);
      continue;
    }
    if (stage === 2) {
      if (h[i] > top) { stage = 1; top = h[i]; topAt = i; continue; }
      if (o.cokus && l[i] < start) { stage = 0; continue; }
      if (l[i] < bottom) { bottom = l[i]; botAt = i; } else if (i - botAt >= o.hold) {
        stage = 3; wick = top;
        box = { dir, from: topAt, at: i, to: i, top: dir > 0 ? top : -bottom, bottom: dir > 0 ? bottom : -top, end: null };
        out.kutular.push(box);
        if (open && bottom > open.trail * dir) open.trail = bottom * dir;
      }
      continue;
    }
    if (stage === 1) {
      if (h[i] > top) { top = h[i]; topAt = i; } else if (i - topAt >= o.hold) {
        stage = 2; botAt = topAt + 1;
        for (let k = topAt + 1; k <= i; k++) if (l[k] <= l[botAt]) botAt = k;
        bottom = l[botAt];
      }
      continue;
    }
    if (h[i] >= Math.max(...h.slice(i - o.look, i))) { stage = 1; top = h[i]; topAt = i; seri = 0; start = Math.min(...l.slice(i - o.look, i + 1)); }
  }
  return out;
}

export function darvas(bars: Bar[], o = DARVAS): Darvas {
  const a = side(bars, 1, o), b = side(bars, -1, o), by = (x: { i: number }, y: { i: number }) => x.i - y.i;
  return { kutular: [...a.kutular, ...b.kutular].sort((x, y) => x.at - y.at), islemler: [...a.islemler, ...b.islemler].sort(by), kirilim: [...a.kirilim, ...b.kirilim].sort(by) };
}
