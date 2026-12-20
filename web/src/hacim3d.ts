// The volume under the candles as moving 3D columns (18.12, user's request), on every chart of the program: the main one,
// the three of "3 Zaman" and the grid. Own canvas over the chart, so the chart itself is not redrawn for the animation.
// Turquoise = volume growing, orange = drying up, so it is not mistaken for the green and red of the price.

import type { IChartApi } from 'lightweight-charts';
import { baski, baskiYazi, hacimOlay, olayYazi, type HacimOlay, trendGucu, type TrendGucu, hacimDurum, hacimRenk, sureAd, YON_AD, YON_SINIF, yuzde } from './hacim';
import { load } from './storage';
import type { CandleDto } from './types';

export const hacimAcik = () => load('hc.on', true);
/** Windows may ask for less motion; the user asked for these effects by name, so the program has its own switch. */
export const hareketAcik = () => load('hc.hareket', true);
export const hareketUygula = () => document.body.classList.toggle('hareket-yok', !hareketAcik());
const RENK = { 1: [34, 211, 238], 0: [139, 152, 190], '-1': [255, 138, 61] } as const;
const rgb = (c: readonly number[], k: number, a = 1) => `rgba(${c.map((v) => Math.round(k > 1 ? v + (255 - v) * (k - 1) : v * k)).join(',')},${a})`;

export interface Hacim3dOpts { bars: () => CandleDto[]; sec: () => number; /** names coin and timeframe: the columns grow anew when it changes */ key: () => string; small?: boolean; /** hides the flat columns underneath */ flat?: (visible: boolean) => void }

export class Hacim3d {
  private readonly chart: IChartApi;
  private readonly o: Hacim3dOpts;
  private readonly cv = document.createElement('canvas');
  private readonly pill = document.createElement('div');
  private readonly off = new AbortController();
  private readonly seen: IntersectionObserver;
  private visible = false;
  private raf = 0;
  private drawn = 0;
  private key = '';
  private born = 0;
  private stamp = '';
  private tone: Array<1 | 0 | -1> = [];
  private dir: 1 | 0 | -1 = 0;
  private level = 0;
  private trend: TrendGucu | null = null;
  private trendOf = '';
  private olay = new Map<number, HacimOlay>();
  private flat: boolean | null = null;

  constructor(chart: IChartApi, host: HTMLElement, o: Hacim3dOpts) {
    this.chart = chart; this.o = o;
    this.cv.className = 'hc-cv'; this.cv.setAttribute('aria-hidden', 'true');
    this.pill.className = `hc-pill${o.small ? ' small' : ''}`;
    host.append(this.cv, this.pill);
    this.seen = new IntersectionObserver((e) => { this.visible = e.at(-1)!.isIntersecting; });
    this.seen.observe(host);
    document.addEventListener('hacim-ayar', () => { this.stamp = ''; this.drawn = 0; }, { signal: this.off.signal });
    const step = (t: number) => {
      this.raf = requestAnimationFrame(step);
      // without motion it still has to follow the chart when that is dragged
      if (!this.visible || t - this.drawn < (o.small ? 90 : 40)) return;
      this.drawn = t;
      this.paint(t);
    };
    this.raf = requestAnimationFrame(step);
  }

  remove() { cancelAnimationFrame(this.raf); this.seen.disconnect(); this.off.abort(); this.cv.remove(); this.pill.remove(); }

  private paint(t: number) {
    const on = hacimAcik(), bars = on ? this.o.bars() : [], show = on && bars.length > 30;
    if (this.flat !== !show) { this.flat = !show; this.o.flat?.(!show); }
    this.cv.hidden = this.pill.hidden = !show;
    if (!show) return;
    const ts = this.chart.timeScale(), W = Math.round(ts.width()), H = Math.round(this.chart.panes()[0]?.getHeight() ?? 0), range = ts.getVisibleLogicalRange();
    if (!W || !H || !range) return;
    const key = this.o.key(), last = bars.at(-1)!, stamp = `${key}|${bars.length}|${last.time}|${last.volume}|${Math.floor(Date.now() / 10_000)}`, move = hareketAcik();
    if (key !== this.key) { this.key = key; this.born = t; this.level = 0; }
    if (stamp !== this.stamp) { this.stamp = stamp; this.tone = hacimRenk(bars, this.o.sec()); this.write(bars); }
    const area = Math.round(Math.min(150, Math.max(34, H * 0.2))), r = devicePixelRatio || 1, cw = Math.round(W * r), ch = Math.round(area * r);
    if (this.cv.width !== cw || this.cv.height !== ch) { this.cv.width = cw; this.cv.height = ch; this.cv.style.width = `${W}px`; this.cv.style.height = `${area}px`; }
    this.cv.style.top = `${H - area}px`;
    this.pill.style.top = `${H - area - (this.o.small ? 2 : 8)}px`; this.pill.style.maxWidth = `${W - 12}px`;
    const ctx = this.cv.getContext('2d')!;
    ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, W, area);
    const from = Math.max(0, Math.floor(range.from)), to = Math.min(bars.length - 1, Math.ceil(range.to));
    if (to < from) return;
    let top = 0;
    for (let i = from; i <= to; i++) top = Math.max(top, bars[i].volume);
    if (!top) return;
    // the scale glides when another stretch comes into view, instead of jumping
    this.level = !move || !this.level ? top : this.level + (top - this.level) * 0.2;
    const sp = ts.options().barSpacing, w = Math.max(1, sp * 0.62), d = sp < 4 ? 0 : Math.min(7, sp * 0.36), full = area - d - 4, sweep = move ? ((t / 7000) % 1.35) * (W + 260) - 130 : -999;
    const tops: Array<[number, number]> = [];
    for (let i = from; i <= to; i++) {
      const mid = ts.logicalToCoordinate(i as never);
      if (mid === null || mid < -sp || mid > W + sp) continue;
      const age = move ? Math.min(1, Math.max(0, (t - this.born - ((mid / W) * 500)) / 700)) : 1, grow = 1 - (1 - age) ** 3;
      const h = Math.max(1.5, Math.min(1, bars[i].volume / this.level) * full * grow), x = mid - w / 2, y = area - h, c = RENK[this.tone[i]];
      const live = i === bars.length - 1, light = Math.exp(-(((mid - sweep) / 60) ** 2)) * 0.55 + (live && move ? 0.25 + 0.25 * Math.sin(t / 450) : live ? 0.3 : 0);
      if (d) {
        ctx.fillStyle = rgb(c, 0.42 + light * 0.3, 0.92); ctx.beginPath(); ctx.moveTo(x + w, y); ctx.lineTo(x + w + d * 0.7, y - d * 0.7); ctx.lineTo(x + w + d * 0.7, area); ctx.lineTo(x + w, area); ctx.fill();
        ctx.fillStyle = rgb(c, 1.4 + light * 0.5, 0.97); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + d * 0.7, y - d * 0.7); ctx.lineTo(x + w + d * 0.7, y - d * 0.7); ctx.lineTo(x + w, y); ctx.fill();
        const g = ctx.createLinearGradient(0, y, 0, area); g.addColorStop(0, rgb(c, 1 + light, 0.95)); g.addColorStop(1, rgb(c, 0.45 + light * 0.4, 0.8)); ctx.fillStyle = g;
      } else ctx.fillStyle = rgb(c, 0.9 + light, 0.85);
      ctx.fillRect(x, y, w, h);
      const ev = this.olay.get(i);
      if (ev && sp >= 4) this.mark(ctx, ev, mid + d * 0.35, y - d * 0.7, w, move ? Math.sin(t / 900) : 0);
      tops.push([mid + d * 0.35, y - d * 0.7]);
    }
    if (move && this.dir && to === bars.length - 1 && tops.length) this.arrows(ctx, t, tops.at(-1)![0] + sp + 12, area, W);
  }

  /** white cap: much volume, little way; gold diamond: the last 20 candles left behind, full with volume, hollow without */
  private mark(ctx: CanvasRenderingContext2D, e: HacimOlay, x: number, y: number, w: number, beat: number) {
    if (e.tur === 'emek') { ctx.fillStyle = `rgba(255,255,255,${0.85 + beat * 0.15})`; ctx.fillRect(x - w / 2 - 1, y - 3.5, w + 2, 2.5); return; }
    const s = Math.min(5, w / 2 + 1) + beat * 0.5, cy = Math.max(s + 1, y - s - 3);
    ctx.beginPath(); ctx.moveTo(x, cy - s); ctx.lineTo(x + s, cy); ctx.lineTo(x, cy + s); ctx.lineTo(x - s, cy); ctx.closePath();
    ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 1.4; ctx.stroke();
    if (e.kat >= 1.5) { ctx.fillStyle = '#ffd54a'; ctx.fill(); }
  }

  /** three chevrons beside the newest candle, climbing or sinking with the volume */
  private arrows(ctx: CanvasRenderingContext2D, t: number, x: number, area: number, W: number) {
    if (x > W - 10) return;
    const s = this.o.small ? 4 : 7, run = area - s * 2 - 6;
    ctx.lineWidth = this.o.small ? 1.8 : 2.8; ctx.lineCap = ctx.lineJoin = 'round';
    for (let k = 0; k < 3; k++) {
      const p = (t / 2600 + k / 3) % 1, y = this.dir > 0 ? area - s - 2 - p * run : s + 3 + p * run;
      ctx.strokeStyle = rgb(RENK[this.dir], 1.15, Math.sin(p * Math.PI));
      ctx.beginPath(); ctx.moveTo(x - s, y + s * 0.6 * this.dir); ctx.lineTo(x, y - s * 0.4 * this.dir); ctx.lineTo(x + s, y + s * 0.6 * this.dir); ctx.stroke();
    }
  }

  private write(bars: CandleDto[]) {
    const d = hacimDurum(bars, this.o.sec());
    this.dir = d?.hizYon ?? 0;
    // worked out once a candle, not with every tick
    const of = `${this.key}|${bars.length}|${bars.at(-1)!.time}|${Math.floor(Date.now() / 60_000)}`;
    if (of !== this.trendOf) { this.trendOf = of; this.trend = trendGucu(bars, this.o.sec()); this.olay = new Map(hacimOlay(bars, this.o.sec()).map((e) => [e.i, e])); }
    const b = this.o.small ? null : baski(bars, this.o.sec()), son = [...this.olay.values()].at(-1), not = this.o.small ? [] : [b ? baskiYazi(b) : '', son && bars.length - 1 - son.i <= 3 ? olayYazi(son) : ''].filter(Boolean);
    const pay = b ? Math.round(50 + b.pay * 50) : 0, alt = `${b ? `<span class="hc-pay"><em class="al">ALICI %${pay}</em><i><b style="width:${pay}%"></b></i><em class="sat">SATICI %${100 - pay}</em></span>` : ''}${not.map((n) => `<span class="not">${n}</span>`).join('')}`;
    const g = this.trend, trend = g ? `<span class="${g.dir > 0 ? 'up' : 'down'}">${this.o.small ? '' : 'TREND GÜCÜ '}${g.dir > 0 ? '▲' : '▼'} <em>${g.guc.toFixed(0)}</em>${this.o.small ? (g.artan ? '↑' : '↓') : `<i class="hc-guc"><b style="width:${Math.min(100, g.guc).toFixed(0)}%"></b></i>${g.artan ? '↑ güçleniyor' : '↓ zayıflıyor'}`}</span>` : '';
    const html = !d ? '' : this.o.small ? `<span class="${YON_SINIF[d.hizYon]}">Hacim ${YON_AD[d.hizYon].slice(0, 1)} ${yuzde(d.hiz)}</span>${trend}`
      : `<span class="${YON_SINIF[d.hizYon]}"><i class="hc-kup"><b></b><b></b><b></b></i>HACİM ${YON_AD[d.hizYon]} <em>${yuzde(d.hiz)}</em></span><span class="${YON_SINIF[d.toplamYon]}">TOPLAM ${sureAd(d.sure)} ${YON_AD[d.toplamYon]} <em>${yuzde(d.toplam)}</em></span>${trend}${alt}`;
    if (this.pill.innerHTML !== html) this.pill.innerHTML = html;
  }
}
