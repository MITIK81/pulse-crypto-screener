// The liquidation clusters on the live chart (18.12, user's request: "canlı grafikte güzel bir efekt ve animasyon"): glowing heat
// bands right of the last candle, and a stream of light to the first cluster the trend points to and from there to the one opposite.
// Its own canvas over the price pane, so that only this is redrawn, 24 times a second and only while it can be seen. Slow, no flashes.

import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import { price } from './forecast';
import { type Kume, type LiqHedef } from './liq-hedef';

const FRAME = 1000 / 24, UP = '43,255,158', GO = '255,213,74', BACK = '56,225,255'; // the way is gold and blue, so that it is not taken for a forecast arrow
/** the colours of the heatmap page: violet, turquoise, yellow */
const heat = (h: number) => (h > 0.75 ? '255,213,74' : h > 0.45 ? '45,212,191' : '155,123,255');
type P = [number, number];
/** a point of the bow from a over c to b */
export const bow = (a: P, c: P, b: P, t: number): P => [0, 1].map((k) => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t * t * b[k]) as P;

export class LiqYol {
  private readonly canvas = document.createElement('canvas');
  private readonly host: HTMLElement;
  private chart: IChartApi | null = null;
  private series: ISeriesApi<'Candlestick'> | null = null;
  private data: LiqHedef | null = null;
  private index = 0;
  private drawn = 0;
  private running = false;

  constructor(host: HTMLElement) {
    this.host = host;
    this.canvas.className = 'liq-yol';
    this.canvas.setAttribute('aria-hidden', 'true');
  }

  attach(chart: IChartApi, series: ISeriesApi<'Candlestick'>) { this.chart = chart; this.series = series; this.data = null; this.host.append(this.canvas); }

  set(data: LiqHedef | null, index: number) {
    this.data = data;
    this.index = index;
    this.canvas.hidden = !data;
    if (data && !this.running) { this.running = true; requestAnimationFrame(this.tick); }
  }

  private readonly tick = (now: number) => {
    if (!this.data) { this.running = false; return; }
    requestAnimationFrame(this.tick);
    if (now - this.drawn < FRAME || !this.canvas.offsetParent) return;
    this.drawn = now;
    this.paint(now / 1000);
  };

  private paint(t: number) {
    const { chart, series, data } = this;
    if (!chart || !series || !data) return;
    const w = chart.timeScale().width(), h = chart.panes()[0]?.getHeight() ?? 0, dpr = devicePixelRatio || 1, cv = this.canvas;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = `${w}px`; cv.style.height = `${h}px`; }
    const g = cv.getContext('2d')!, x0 = chart.timeScale().logicalToCoordinate(this.index as never), y = (p: number): number | null => series.priceToCoordinate(p);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (x0 === null || x0 > w - 60) return;
    const left = Math.max(0, x0), shown = [...data.ups, ...data.downs].map((k) => ({ k, y: y(k.price) })).filter((b): b is { k: Kume; y: number } => b.y !== null && b.y > 6 && b.y < h - 6);
    // heat bands, a light passing slowly along each
    for (const { k, y: v } of shown) {
      const c = heat(k.heat), tall = 6 + 12 * k.heat, breath = 0.75 + 0.25 * Math.sin(t * 1.6 + k.price), run = ((t / 5 + k.heat) % 1) * (w - left) + left;
      const fill = g.createLinearGradient(left, 0, w, 0);
      fill.addColorStop(0, `rgba(${c},0)`); fill.addColorStop(0.35, `rgba(${c},${0.3 * breath})`); fill.addColorStop(1, `rgba(${c},${0.7 * breath})`);
      g.fillStyle = fill;
      g.fillRect(left, v - tall / 2, w - left, tall);
      const glint = g.createRadialGradient(run, v, 0, run, v, 46);
      glint.addColorStop(0, `rgba(255,255,255,${0.4 * breath})`); glint.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = glint;
      g.fillRect(run - 46, v - tall / 2, 92, tall);
    }
    // the way: trend side first, then back to the other side
    const yn = y(data.now), yt = data.target && y(data.target.price), yo = data.other && y(data.other.price), room = w - left;
    if (x0 >= 0 && yn !== null && yt !== null && yt !== undefined && room > 120) {
      const rgb = GO, back = BACK, a: P = [x0, yn], b: P = [x0 + room * 0.56, yt], mid: P = [x0 + room * 0.4, yn];
      this.stream(g, a, mid, b, rgb, t, 1);
      if (yo !== null && yo !== undefined) this.stream(g, b, [x0 + room * 0.68, yt], [x0 + room * 0.8, yo], back, t, 0.7);
      // rings where the first leg arrives
      for (const lag of [0, 0.5]) {
        const s = (t / 2.6 + lag) % 1;
        g.beginPath(); g.arc(b[0], b[1], 4 + 22 * s, 0, 7);
        g.strokeStyle = `rgba(${rgb},${0.8 * (1 - s)})`; g.lineWidth = 2; g.stroke();
      }
    }
    // names at the right edge, kept apart
    g.font = '700 11px system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
    let floor = 0;
    for (const { k, y: v } of shown.sort((p, q) => p.y - q.y)) {
      const at = Math.max(v, floor), text = `${k === data.target ? '🎯' : '🔥'} ${price(k.price)}${k.chance === null ? '' : ` · %${k.chance}`}`, wide = g.measureText(text).width;
      floor = at + 18;
      g.fillStyle = 'rgba(6,9,20,.78)'; g.beginPath(); g.roundRect(w - wide - 14, at - 8, wide + 10, 16, 5); g.fill();
      g.fillStyle = k.side > 0 ? `rgb(${UP})` : 'rgb(255,128,150)'; g.fillText(text, w - 9, at);
    }
  }

  /** dashes flowing along a bow, and a comet with a tail */
  private stream(g: CanvasRenderingContext2D, a: P, c: P, b: P, rgb: string, t: number, power: number) {
    g.save();
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(...c, ...b);
    g.strokeStyle = `rgba(${rgb},${0.22 * power})`; g.lineWidth = 8; g.stroke();
    g.setLineDash([9, 9]); g.lineDashOffset = -t * 26;
    g.strokeStyle = `rgba(${rgb},${0.9 * power})`; g.lineWidth = 3.5; g.stroke();
    g.setLineDash([]);
    const head = (t / 3.2) % 1;
    for (let k = 14; k >= 0; k--) {
      const s = head - k * 0.012;
      if (s < 0) continue;
      const [x, y] = bow(a, c, b, s);
      g.beginPath(); g.arc(x, y, 6 * (1 - k / 18), 0, 7);
      g.fillStyle = k ? `rgba(${rgb},${0.55 * power * (1 - k / 15)})` : `rgba(255,255,255,${0.95 * Math.max(0.6, power)})`;
      g.fill();
    }
    g.restore();
  }
}
