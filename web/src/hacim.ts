// Is the volume growing or drying up? (18.12, user's request). Two answers from the candles themselves:
// the pace (last 5 closed candles against what is usual: the same hours of the days before, or the 20 candles before) and the total (the last window against the one before it).
// The candle still open is left out of both, it would always look like a fall.

import { TGF, trendPowerFilter, type Bar } from './indicators';
import { load } from './storage';
import type { CandleDto } from './types';

export const HACIM = { son: 5, once: 20, esik: 0.1, toplamEsik: 0.05 };
type Yon = 1 | 0 | -1;
export interface HacimDurum { hiz: number; hizYon: Yon; toplam: number | null; toplamYon: Yon; toplamSu: number; /** seconds the total covers */ sure: number; /** compared with the same hours of earlier days, so the busy session does not pass for growth */ saatine: boolean; /** price change in % over the same last candles */ fiyat: number; /** pace of the open candle against the usual one, null in its first 15 % */ canli: number | null }

const sum = (b: CandleDto[]) => b.reduce((a, x) => a + x.volume, 0);
const yon = (v: number, e: number): Yon => (v >= e ? 1 : v <= -e ? -1 : 0);
/** candles in the total: a day up to 1 h, a week for 2 h and 4 h, a month of days; one hour on 1 m */
export const pencere = (sec: number) => (sec < 300 ? 60 : sec <= 3600 ? 86_400 / sec : sec <= 14_400 ? 604_800 / sec : 30);

const orta = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** the last five candles up to i against the usual volume, null where there is too little behind it; medians, so that one spike does not colour twenty candles */
function oran(b: CandleDto[], i: number, sec: number): { v: number; saatine: boolean } | null {
  const { son, once } = HACIM, day = 86_400 / sec, K = sec <= 3600 ? Math.min(7, Math.floor((i - son + 1) / day)) : 0;
  let su = 0;
  for (let j = i - son + 1; j <= i; j++) su += b[j]?.volume ?? 0;
  if (K >= 3) {
    let usual = 0, ok = true;
    for (let j = i - son + 1; j <= i && ok; j++) {
      const same: number[] = [];
      // a missing candle would shift the hours: only what carries the very same time of day counts
      for (let k = 1; k <= K; k++) { const c = b[j - k * day]; if (c && c.time === b[j].time - k * 86_400) same.push(c.volume); }
      if (same.length < 3) ok = false; else usual += orta(same);
    }
    if (ok && usual > 0) return { v: su / usual - 1, saatine: true };
  }
  if (i < son + once - 1) return null;
  const o = orta(b.slice(i - son - once + 1, i - son + 1).map((x) => x.volume));
  return o > 0 ? { v: su / son / o - 1, saatine: false } : null;
}

export function hacimDurum(bars: CandleDto[], sec: number, now = Date.now() / 1000): HacimDurum | null {
  const last = bars.at(-1), open = !!last && last.time + sec > now, b = open ? bars.slice(0, -1) : bars, { son, once } = HACIM;
  if (b.length < son + once + 1) return null;
  const o = oran(b, b.length - 1, sec);
  if (!o) return null;
  const hiz = o.v, n = Math.min(pencere(sec), Math.floor(b.length / 2)), su = sum(b.slice(-n)), eski = sum(b.slice(-2 * n, -n));
  const toplam = eski > 0 ? su / eski - 1 : null, part = open ? (now - last!.time) / sec : 0, usual = sum(b.slice(-once)) / once;
  return {
    hiz, saatine: o.saatine, hizYon: yon(hiz, HACIM.esik), toplam, toplamYon: toplam === null ? 0 : yon(toplam, HACIM.toplamEsik), toplamSu: su, sure: n * sec,
    fiyat: (b.at(-1)!.close / b.at(-1 - son)!.close - 1) * 100, canli: open && part >= 0.15 && usual > 0 ? last!.volume / part / usual : null,
  };
}

/** the same question for every single candle, for its colour; the candle still open stays neutral */
export function hacimRenk(bars: CandleDto[], sec: number, now = Date.now() / 1000): Yon[] {
  return bars.map((b, i) => (b.time + sec > now ? 0 : yon(oran(bars, i, sec)?.v ?? 0, HACIM.esik)));
}

/** Who sent the market orders over the last five closed candles, -1…+1, and whether the price answered; null without that data (Gate.io). */
export interface Baski { pay: number; /** the pushing side did not move the price */ bos: 1 | -1 | 0 }
export function baski(bars: CandleDto[], sec: number, now = Date.now() / 1000): Baski | null {
  const b = bars.filter((x) => x.time + sec <= now).slice(-HACIM.son - 1), w = b.slice(1), v = sum(w);
  if (w.length < HACIM.son || !(v > 0) || w.some((x) => x.buy === undefined)) return null;
  const pay = (2 * w.reduce((a, x) => a + x.buy!, 0) - v) / v, p = w.at(-1)!.close - b[0].close;
  return { pay, bos: pay >= 0.1 && p <= 0 ? 1 : pay <= -0.1 && p >= 0 ? -1 : 0 };
}

/** Marks on single columns: "emek" = twice the usual volume, at most half the usual way; "kirilim" = first close beyond the last 20 candles, with its volume. */
export interface HacimOlay { i: number; tur: 'emek' | 'kirilim'; dir: 1 | -1 | 0; kat: number }
export function hacimOlay(bars: CandleDto[], sec: number, now = Date.now() / 1000): HacimOlay[] {
  const out: HacimOlay[] = [], tr = bars.map((b, i) => Math.max(b.high, bars[i - 1]?.close ?? b.high) - Math.min(b.low, bars[i - 1]?.close ?? b.low));
  let onceki: 1 | -1 | 0 = 0;
  for (let i = 21; i < bars.length && bars[i].time + sec <= now; i++) {
    const w = bars.slice(i - 20, i), mv = orta(w.map((x) => x.volume)), mt = orta(tr.slice(i - 20, i)), c = bars[i].close;
    const dir = c > Math.max(...w.map((x) => x.high)) ? 1 : c < Math.min(...w.map((x) => x.low)) ? -1 : 0, kat = mv > 0 ? bars[i].volume / mv : 0;
    if (dir && dir !== onceki && kat) out.push({ i, tur: 'kirilim', dir, kat });
    else if (kat >= 2 && mt > 0 && Math.abs(c - bars[i - 1].close) <= 0.5 * mt) out.push({ i, tur: 'emek', dir: 0, kat });
    onceki = dir;
  }
  return out;
}
const kez = (v: number) => `${v.toFixed(1).replace('.', ',')} kat`;
export const olayYazi = (o: HacimOlay) => (o.tur === 'emek' ? `Çok hacim, az yol (${kez(o.kat)})` : `20 mumun ${o.dir > 0 ? 'tepesi aşıldı' : 'dibi kırıldı'} · ${o.kat >= 1.5 ? 'hacimli' : o.kat < 1 ? 'hacimsiz' : 'olağan hacimli'} (${kez(o.kat)})`);
export const baskiYazi = (b: Baski) => (b.bos > 0 ? 'Alıcı bastı, fiyat çıkmadı' : b.bos < 0 ? 'Satıcı bastı, fiyat düşmedi' : '');

export interface TrendGucu { dir: 1 | -1; /** 0-100 */ guc: number; artan: boolean }
/** direction and power of "Trend Gücü + Filtre" on the last closed candle, with the user's own settings */
export function trendGucu(bars: CandleDto[], sec: number, now = Date.now() / 1000): TrendGucu | null {
  const last = bars.at(-1), b = last && last.time + sec > now ? bars.slice(0, -1) : bars;
  if (b.length < 60) return null;
  const L = trendPowerFilter(b as Bar[], { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) }).last;
  return L.dir && L.power !== null ? { dir: L.dir > 0 ? 1 : -1, guc: L.power, artan: !!L.rising } : null;
}

export const sureAd = (s: number) => (s >= 172_800 ? `${Math.round(s / 86_400)} gün` : s >= 3600 ? `${Math.round(s / 3600)} saat` : `${Math.round(s / 60)} dk`);
export const yuzde = (v: number | null) => (v === null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}%${Math.abs(v * 100).toFixed(0)}`);
export const YON_AD: Record<Yon, string> = { 1: '▲ ARTIYOR', 0: '◆ SABİT', '-1': '▼ AZALIYOR' };
export const YON_SINIF: Record<Yon, string> = { 1: 'art', 0: 'ayni', '-1': 'azal' };

/** what price and volume did together, no forecast */
export function hacimOku(d: HacimDurum): string {
  const f = d.fiyat > 0.1 ? 'yükselirken' : d.fiyat < -0.1 ? 'düşerken' : 'yerinde sayarken';
  return `Fiyat ${f} hacim ${d.hizYon > 0 ? 'artıyor' : d.hizYon < 0 ? 'azalıyor' : 'olağan düzeyde'}${d.saatine ? ' (saatine göre)' : ''}.`;
}
