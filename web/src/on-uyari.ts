// "Yeni trend yaklaşıyor" (18.12, user's request: tell me beforehand). Trend Gücü turns when RSI reaches the far side (70
// for a rise, 30 for a fall). The early warning is the first close at which RSI comes within 10 points of that side while
// the old trend still stands. It either turns or the old trend makes a new extreme; how often it turned is measured.

import { rsi, TGF, trendPowerFilter, type Bar } from './indicators';

export const ON_UYARI = { near: 10 };
/** dir: the trend that may be coming */
export interface OnUyari { i: number; dir: 1 | -1; rsi: number; turned: boolean | null }

export function onUyarilar(bars: Bar[], settings = TGF, g = trendPowerFilter(bars, settings), r = rsi(bars.map((b) => b.close), settings.rsiLen)): OnUyari[] {
  const out: OnUyari[] = [];
  let open: OnUyari | null = null;
  for (let i = 1; i < bars.length; i++) {
    const v = r[i], dir = g.dir[i];
    if (v === null || !dir) continue;
    if (open) {
      if (dir === open.dir) { open.turned = true; open = null; }
      else if (dir > 0 ? v >= settings.overbought : v <= settings.oversold) { open.turned = false; open = null; }
      continue;
    }
    if (dir !== g.dir[i - 1]) continue;
    const next = -dir as 1 | -1, line = next > 0 ? settings.overbought - ON_UYARI.near : settings.oversold + ON_UYARI.near;
    if ((v - line) * next >= 0 && ((r[i - 1] ?? v) - line) * next < 0) { open = { i, dir: next, rsi: v, turned: null }; out.push(open); }
  }
  return out;
}

// 18.12.2026, 24 coins: how many of the warnings were followed by the turn (30m and 2h: not measured on their own). This
// says that Trend Gücü turned, not that the price went on afterwards.
const TURNED: Record<string, number> = { '5m': 65, '15m': 68, '1h': 66, '4h': 60, '1d': 70 };
export const onText = (w: OnUyari, tf: string) => `RSI ${w.rsi.toFixed(0)}, dönüş eşiğine yaklaştı.${TURNED[tf] ? ` Geçmişte bu uyarıların %${TURNED[tf]} kadarında trend döndü.` : ''} Henüz dönmedi.`;
export const onTitle = (dir: number) => `⏳ Yeni ${dir > 0 ? 'yükseliş trendi yaklaşıyor ▲' : 'düşüş trendi yaklaşıyor ▼'}`;
