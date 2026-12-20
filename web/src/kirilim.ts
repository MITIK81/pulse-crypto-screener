// "Ana trend kırılımı" (18.12, user's request): the trend line of Trend Gücü + Filtre (it joins the swing where RSI was
// below 30 to the one where it was above 70, or the other way round) is drawn on to the right; the first candle that closes
// across it breaks the trend line. The line as it stood at that candle is used, so a mark never moves afterwards.

import { atr, TGF, trendPowerFilter, type Bar } from './indicators';

export const KIRILIM = { margin: 0.25, gap: 6 };
/** dir: the trend whose line broke (1: an uptrend broke downwards) */
export interface Kirilim { i: number; dir: 1 | -1; level: number }

export function trendKirilim(bars: Bar[], settings = TGF, g = trendPowerFilter(bars, settings)): { breaks: Kirilim[]; ray: Array<number | null>; broken: boolean } {
  const range = atr(bars, settings.atrLen), breaks: Kirilim[] = [];
  let broken = false, anchor = '';
  for (let i = 0; i < bars.length; i++) {
    const level = g.ray[i], end = g.rayEnd[i], dir = g.dir[i] as 1 | -1 | 0;
    if (level === null || end === null || !dir || !range[i]) continue;
    // a new extreme or a new trend draws a new line, which can break again
    const now = `${dir}|${end}`;
    if (now !== anchor) { anchor = now; broken = false; }
    if (broken || i === end || (bars[i].close - level) * dir >= -KIRILIM.margin * range[i]!) continue;
    broken = true;
    const last = breaks[breaks.length - 1];
    if (!last || last.dir !== dir || i - last.i >= KIRILIM.gap) breaks.push({ i, dir, level });
  }
  return { breaks, ray: g.ray, broken };
}

export const kirilimTitle = (dir: number) => `⚡ Ana trend kırıldı ${dir > 0 ? '▼' : '▲'}`;
export const kirilimText = (dir: number) => (dir > 0 ? 'Yükseliş çizgisinin altında kapandı.' : 'Düşüş çizgisinin üstünde kapandı.');
/** 18.12.2026, 24 coins: share of the breaks after which Trend Gücü turned before the old trend made a new extreme. */
const TURNED: Record<string, number> = { '15m': 25, '1h': 30, '4h': 20 };
export const kirilimOdds = (tf: string) => (TURNED[tf] ? `Geçmişte kırılımların %${TURNED[tf]} kadarında trend döndü, ötekilerde eski trend sürdü.` : '');
