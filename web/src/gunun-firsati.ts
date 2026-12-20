// "Günün fırsatları" (18.12, user's request): one look at the last closed candle of a coin with every method the program has.
// The rule was picked from the measurement of 18.12 (24 coins, every period of it positive) and then walked forward candle by
// candle with this very function (GF_OLCUM). Where nothing held (5m-30m, 1h AL, 4h AL) nothing is offered.

import { castVotes, LOOK, VOTES } from './forecast-votes';
import { ichiDefaults, ichiTrades } from './ichimoku';
import { atr, ema, squeezeStrategy, TGF, trendPowerFilter, type Bar } from './indicators';
import { kumeSinyal } from './kume-sinyal';
import { patterns } from './patterns';
import { qzTrades } from './qzwave';
import { rsiTrend } from './rsitrend';
import { smc, smcTrades } from './smc';
import { srTrade } from './srtrade';
import { wavePro } from './wavepro';

export type GfTf = '1h' | '4h' | '1d';
export const GF_TFS: GfTf[] = ['1h', '4h', '1d'];
export const KAYNAK: Record<string, string> = {
  tgf: 'Trend Gücü', tgf7: 'Trend Gücü RSI 7', ob: 'Emir bloğu', choch: 'CHoCH dönüşü', ote: 'OTE bölgesi', ichi: 'Ichimoku', wave: 'Dalga sonu', qz: 'QZ uyum',
  rsit: 'RSI trend kırılımı', sr: 'Destek / direnç', pat: 'Formasyon', sq: 'Sıkışma kırılımı', kume: 'Likidasyon kümesi',
};
/** On the daily chart only these sources open a candidate. */
const GUNLUK = ['tgf7', 'choch', 'ichi', 'wave', 'rsit'];
const YAKIN = 6;

export interface Firsat { dir: 1 | -1; time: number; entry: number; stop: number; h1: number; target: number; risk: number; tetik: string[]; yakin: string[]; oy: { lehte: number; karsi: number }; yon: number }

/** The candidate of the last candle given, all of them closed; `btc`: the same candles of BTC. */
export function firsatBul(bars: Bar[], btc: Bar[], tf: GfTf): Firsat | null {
  const n = bars.length;
  if (n < LOOK + YAKIN || btc.length < 200) return null;
  const i = n - 1, range = atr(bars, 14)[i];
  if (!range) return null;
  const side = (b: Bar[]) => { const c = b.slice(-LOOK).map((x) => x.close); return Math.sign((ema(c, 50).at(-1) ?? 0) - (ema(c, 200).at(-1) ?? 0)); };
  const own = side(bars), lead = side(btc);
  // the costly part only where the trend of the coin and of BTC already agree
  if (tf !== '1d' && (!own || own !== lead)) return null;
  const votes = castVotes(bars);
  if (!votes) return null;
  const vote = (k: (typeof VOTES)[number]) => votes[VOTES.indexOf(k)];
  if (tf !== '1d' && (vote('htf') * own <= 0 || vote('ict') * own <= 0)) return null;

  const near: Array<{ k: string; i: number; dir: number }> = [];
  const add = (k: string, list: Array<{ dir: number; i?: number; entryIndex?: number }>) => { for (const e of list) { const at = e.i ?? e.entryIndex ?? -1; if (at > i - YAKIN && at <= i) near.push({ k, i: at, dir: e.dir }); } };
  const s = smc(bars);
  add('tgf', trendPowerFilter(bars).trendFlips); add('tgf7', trendPowerFilter(bars, { ...TGF, rsiLen: 7 }).trendFlips);
  add('ob', smcTrades(bars, 'ob', s)); add('choch', smcTrades(bars, 'choch', s)); add('ote', smcTrades(bars, 'ote', s));
  add('ichi', ichiTrades(bars, ichiDefaults(bars))); add('wave', wavePro(bars).trades); add('qz', qzTrades(bars));
  add('rsit', rsiTrend(bars).signals); add('sr', srTrade(bars).signals); add('pat', patterns(bars, 60)); add('sq', squeezeStrategy(bars).trades);
  for (let j = 0; j < YAKIN; j++) { const k = kumeSinyal(bars.slice(0, n - j)); if (k) near.push({ k: 'kume', i: i - j, dir: k.dir }); }

  const fit = ([1, -1] as const).filter((d) => {
    const now = near.filter((e) => e.i === i && e.dir === d), sources = new Set(near.filter((e) => e.dir === d).map((e) => e.k)).size;
    return tf === '1d' ? now.some((e) => GUNLUK.includes(e.k)) && sources >= 3 : d === own && now.length > 0 && sources >= 2;
  });
  if (fit.length !== 1) return null;
  const dir = fit[0], entry = bars[i].close, risk = 1.5 * range, names = (list: typeof near) => [...new Set(list.map((e) => KAYNAK[e.k]))];
  const mine = near.filter((e) => e.dir === dir);
  return {
    dir, time: bars[i].time, entry, risk, stop: entry - dir * risk, h1: entry + dir * risk, target: entry + dir * 2 * risk,
    tetik: names(mine.filter((e) => e.i === i)), yakin: names(mine),
    oy: { lehte: votes.filter((v) => v * dir > 0.2).length, karsi: votes.filter((v) => v * dir < -0.2).length },
    yon: [own, lead, vote('htf'), vote('ict')].filter((v) => v * dir > 0).length,
  };
}
