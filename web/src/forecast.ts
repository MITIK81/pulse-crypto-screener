// "Olasılık tahmini" (18.12, user's request): where the price may go in the next 6 candles, on the open timeframe and on
// the ones above and below it, as neon arrows. The probability is a small machine-learning model (logistic regression)
// over the analysts' votes (forecast-votes.ts). Its weights were fitted on the older 65 % of the candles of 24 coins and
// judged on the newer 35 %. Result (18.12.2026): the direction came out close to a coin toss, the 80 % band held. So the
// arrow shows which way most analysts lean, beside it stand the model's probability and how often that lean was right.

import type { IChartApi, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts';
import { castVotes, VOTE_NAME, VOTES } from './forecast-votes';
import { MODEL } from './forecast-model';
import { atr, type Bar } from './indicators';
import { load, save } from './storage';

/** How many candles ahead every forecast looks; the model was measured for this number only. */
export const AHEAD = 6;
export const TF_SEC: Record<string, number> = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14_400, '1d': 86_400 };
export const TF_LABEL: Record<string, string> = { '1m': '1dk', '5m': '5dk', '15m': '15dk', '30m': '30dk', '1h': '1s', '2h': '2s', '4h': '4s', '1d': '1g' };
const LADDER: Record<string, string[]> = { '1m': ['5m'], '5m': ['5m', '15m'], '15m': ['5m', '15m', '1h'], '30m': ['15m', '30m', '2h'], '1h': ['15m', '1h', '4h'], '2h': ['30m', '2h', '4h'], '4h': ['1h', '4h', '1d'], '1d': ['4h', '1d'] };
/** Below, own, above; only timeframes the model was measured on. */
export const ladder = (tf: string) => (LADDER[tf] ?? []).filter((t) => MODEL[t]);

export interface Forecast {
  tf: string;
  /** probability that the price stands higher after 6 candles, in % */
  up: number;
  /** the way most analysts lean; 0 when the two sides differ by less than two */
  dir: -1 | 0 | 1;
  /** the usual size of such a move in the likelier direction, and the band that held 80 % of the moves */
  target: number; low: number; high: number;
  hit: number;
  bulls: string[]; bears: string[];
}

export function forecast(closed: Bar[], tf: string): Forecast | null {
  const m = MODEL[tf], votes = m && castVotes(closed);
  if (!m || !votes) return null;
  const up = 100 / (1 + Math.exp(-votes.reduce((sum, v, i) => sum + v * m.w[i], 0)));
  const price = closed[closed.length - 1].close, range = atr(closed, 14).at(-1) ?? 0;
  // a fall in a wild market can reach below zero in candle sizes; the price cannot
  const at = (k: number) => Math.max(price * 0.05, price + k * range);
  const named = (side: number) => VOTES.filter((v, i) => v !== 'stretch' && v !== 'htf' && Math.sign(votes[i]) === side && Math.abs(votes[i]) > 0.1).map((v) => VOTE_NAME[v]);
  const bulls = named(1), bears = named(-1), lead = bulls.length - bears.length, dir = lead >= 2 ? 1 : lead <= -2 ? -1 : 0;
  return { tf, up, dir, target: at(dir * m.mid), low: at(m.lo), high: at(m.hi), hit: m.hit, bulls, bears };
}

export const forecastOn = () => load<boolean>('forecast', true);
export function setForecast(on: boolean) {
  save('forecast', on);
  document.dispatchEvent(new Event('pulse:forecast'));
}

export const price = (v: number) => (v >= 1000 ? v.toFixed(0) : v >= 100 ? v.toFixed(1) : v >= 1 ? v.toFixed(3) : v.toPrecision(3));
const COLOR = { 1: '#2bff9e', [-1]: '#ff3d68', 0: '#ffd54a' } as Record<number, string>;

type Target = Parameters<NonNullable<ReturnType<IPrimitivePaneView['renderer']>>['draw']>[0];

/** The arrows, the 80 % band and the neon words, right of the last candle. */
export class ForecastLayer implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<'Candlestick'> | null = null;
  private redraw: (() => void) | null = null;
  private list: Forecast[] = [];
  private from = { index: 0, price: 0, seconds: 1 };
  private readonly views: IPrimitivePaneView[] = [{ zOrder: () => 'top', renderer: () => ({ draw: (t: Target) => this.draw(t) }) }];

  attached(p: SeriesAttachedParameter<Time>) { this.chart = p.chart as unknown as IChartApi; this.series = p.series as ISeriesApi<'Candlestick'>; this.redraw = p.requestUpdate; }
  detached() { this.chart = null; this.series = null; this.redraw = null; }
  paneViews() { return this.views; }

  set(list: Forecast[], from = this.from) { this.list = list; this.from = from; this.redraw?.(); }

  /** Room right of the last candle for the longest arrow, in candles of the chart. */
  static room(tf: string) { const all = ladder(tf); return forecastOn() && all.length ? Math.max(30, Math.ceil((TF_SEC[all[all.length - 1]] / TF_SEC[tf]) * AHEAD) + 14) : 0; }

  private draw(target: Target) {
    const { chart, series, from } = this;
    if (!chart || !series || !this.list.length) return;
    const X = (i: number) => chart.timeScale().logicalToCoordinate(i as Logical), Y = (p: number) => series.priceToCoordinate(p);
    const x0 = X(from.index), y0 = Y(from.price);
    if (x0 === null || y0 === null) return;
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize: size }) => {
      const words: Array<{ x: number; y: number; text: string; color: string; own: boolean }> = [];
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const f of this.list) {
        const color = COLOR[f.dir], own = TF_SEC[f.tf] === from.seconds;
        const span = Math.max((TF_SEC[f.tf] / from.seconds) * AHEAD, 3), x1 = X(from.index + span), y1 = Y(f.target), top = Y(f.high), bottom = Y(f.low);
        if (x1 === null || y1 === null || top === null || bottom === null) continue;
        if (own) {
          const g = ctx.createLinearGradient(x0, 0, x1, 0);
          g.addColorStop(0, `${color}08`); g.addColorStop(1, `${color}30`);
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, top); ctx.lineTo(x1, bottom); ctx.closePath(); ctx.fill();
        }
        // a dark edge first, then the colour: the arrow stands out on candles, lines and every background
        const a = Math.atan2(y1 - y0, x1 - x0), s = own ? 22 : 18, wide = own ? 5 : 3.5;
        const head = () => {
          ctx.beginPath(); ctx.moveTo(x1 + 6 * Math.cos(a), y1 + 6 * Math.sin(a));
          for (const side of [-0.48, 0.48]) ctx.lineTo(x1 - s * Math.cos(a + side), y1 - s * Math.sin(a + side));
          ctx.closePath();
        };
        for (const edge of [true, false]) {
          ctx.strokeStyle = ctx.fillStyle = edge ? 'rgba(4, 6, 14, .9)' : color;
          ctx.shadowColor = color; ctx.shadowBlur = edge ? 0 : 16;
          ctx.lineWidth = edge ? wide + 4 : wide;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - 8 * Math.cos(a), y1 - 8 * Math.sin(a)); ctx.stroke();
          head();
          if (edge) { ctx.lineWidth = 4; ctx.stroke(); } else ctx.fill();
        }
        ctx.shadowBlur = 0;
        const chance = Math.round(f.dir < 0 ? 100 - f.up : f.up);
        words.push({ x: x1 + 14, y: y1, color, own, text: f.dir ? `${TF_LABEL[f.tf]} ${f.dir > 0 ? '▲' : '▼'} ${f.dir > 0 ? f.bulls.length : f.bears.length}/${f.bulls.length + f.bears.length} analist · ihtimal %${chance} → ${price(f.target)}` : `${TF_LABEL[f.tf]} ◆ analistler kararsız` });
      }
      // the words never cover one another or leave the pane
      words.sort((a, b) => a.y - b.y);
      for (let i = 1; i < words.length; i++) words[i].y = Math.max(words[i].y, words[i - 1].y + 25);
      const over = Math.max(0, (words.at(-1)?.y ?? 0) - (size.height - 16));
      ctx.textBaseline = 'middle';
      for (const w of words) {
        ctx.font = `800 ${w.own ? 15 : 13}px "Manrope Variable", "Onest Variable", sans-serif`;
        ctx.shadowBlur = 0;
        // no room beside the head: the words step off the arrow, to the side it points at
        const wide = ctx.measureText(w.text).width, x = Math.min(w.x, size.width - wide - 10), y = Math.max(14, w.y - over + (x < w.x ? (w.y < y0 ? -24 : 24) : 0));
        if (x < 0) continue;
        ctx.fillStyle = 'rgba(6, 9, 20, .72)';
        ctx.beginPath(); ctx.roundRect(x - 7, y - 11, wide + 14, 22, 7); ctx.fill();
        ctx.shadowColor = w.color; ctx.fillStyle = w.color;
        for (const blur of [16, 7]) { ctx.shadowBlur = blur; ctx.fillText(w.text, x, y); }
        ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255, 255, 255, .55)'; ctx.fillText(w.text, x, y);
      }
      ctx.restore();
    });
  }
}
