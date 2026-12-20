// The MACD Pro pane (macd-pro.ts): glowing histogram, both lines, a ring with a name on every crossing, divergences, the reading at the left.

import type { IChartApiBase, IPrimitivePaneRenderer, ISeriesApi, ISeriesPrimitive, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts';
import type { MacdPro } from './macd-pro';

const UP = '#2bff9e', DOWN = '#ff5c80', LINE = '#4cc3ff', SIGNAL = '#ffb53e';
const a = (hex: string, k: number) => hex + Math.round(k * 255).toString(16).padStart(2, '0');

export class MacdProCizim implements ISeriesPrimitive<Time> {
  private chart: IChartApiBase<Time> | null = null;
  private series: ISeriesApi<'Line'> | null = null;
  private update: (() => void) | null = null;
  private data: MacdPro | null = null;
  private readonly views = [{ renderer: () => ({ draw: (t: Parameters<IPrimitivePaneRenderer['draw']>[0]) => this.draw(t) }) }];

  attached(p: SeriesAttachedParameter<Time>) { this.chart = p.chart; this.series = p.series as ISeriesApi<'Line'>; this.update = p.requestUpdate; }
  detached() { this.chart = this.series = this.update = null; }
  set(data: MacdPro) { this.data = data; this.update?.(); }
  paneViews() { return this.views; }

  private draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]) {
    const { chart, series, data } = this;
    if (!chart || !series || !data) return;
    const time = chart.timeScale(), x = (i: number) => time.logicalToCoordinate(i as Logical) as number | null, y = (v: number) => (series.priceToCoordinate(v) ?? 0) as number;
    const n = data.line.length - 1, range = time.getVisibleLogicalRange(), from = Math.max(0, Math.floor(range?.from ?? 0) - 1), to = Math.min(n, Math.ceil(range?.to ?? n) + 1);
    const bar = Math.max(1, time.options().barSpacing * 0.7);
    target.useMediaCoordinateSpace(({ context: g, mediaSize: { width: w, height: h } }) => {
      g.save();
      g.lineJoin = g.lineCap = 'round';
      const zero = y(0);
      g.strokeStyle = 'rgba(255,255,255,.3)'; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(0, zero); g.lineTo(w, zero); g.stroke(); g.setLineDash([]);
      // histogram: bright while it grows, pale while it shrinks
      for (let i = from; i <= to; i++) {
        const v = data.hist[i], px = x(i);
        if (v === null || px === null) continue;
        const grows = Math.abs(v) >= Math.abs(data.hist[i - 1] ?? 0), top = y(v);
        g.fillStyle = a(v >= 0 ? UP : DOWN, grows ? 0.75 : 0.32);
        g.fillRect(px - bar / 2, Math.min(top, zero), bar, Math.max(1, Math.abs(top - zero)));
      }
      const curve = (values: Array<number | null>, color: string, width: number) => {
        const path = new Path2D();
        let started = false;
        for (let i = from; i <= to; i++) {
          const v = values[i], px = x(i);
          if (v === null || px === null) continue;
          if (started) path.lineTo(px, y(v)); else path.moveTo(px, y(v));
          started = true;
        }
        g.strokeStyle = a(color, 0.22); g.lineWidth = width + 5; g.stroke(path);
        g.strokeStyle = color; g.lineWidth = width; g.stroke(path);
      };
      curve(data.signal, SIGNAL, 1.6);
      curve(data.line, LINE, 2.4);
      const pill = (text: string, px: number, py: number, color: string, above: boolean, strong: boolean) => {
        g.font = `${strong ? 800 : 700} ${strong ? 12 : 10.5}px "Onest Variable", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const tw = g.measureText(text).width + 12, cx = Math.min(w - tw / 2 - 4, Math.max(tw / 2 + 4, px)), cy = Math.min(h - 11, Math.max(11, py + (above ? -18 : 18)));
        g.beginPath(); g.roundRect(cx - tw / 2, cy - 9, tw, 18, 6);
        if (strong) { g.shadowColor = color; g.shadowBlur = 12; }
        g.fillStyle = strong ? color : 'rgba(6,9,20,.86)'; g.fill(); g.shadowBlur = 0;
        g.strokeStyle = color; g.lineWidth = 1; g.stroke();
        g.fillStyle = strong ? '#06101c' : color; g.fillText(text, cx, cy + 0.5);
      };
      for (const d of data.divs) {
        const x1 = x(d.from), x2 = x(d.to);
        if (x1 === null || x2 === null || x2 < 0) continue;
        const color = d.bull ? '#38bdf8' : '#ff9f1c';
        g.beginPath(); g.moveTo(x1, y(d.fromMacd)); g.lineTo(x2, y(d.toMacd));
        g.setLineDash([7, 4]); g.strokeStyle = color; g.lineWidth = 2.6; g.stroke(); g.setLineDash([]);
        pill(d.bull ? 'Boğa uyumsuzluğu' : 'Ayı uyumsuzluğu', x2, y(d.toMacd), color, !d.bull, false);
      }
      const newest = data.crosses.at(-1);
      for (const c of data.crosses.slice(-40)) {
        const cx = x(c.i), v = data.signal[c.i];
        if (cx === null || v === null || cx < 0 || cx > w) continue;
        const color = c.dir > 0 ? UP : DOWN, hot = c === newest, cy = y(v);
        g.shadowColor = color; g.shadowBlur = hot ? 16 : 5;
        g.beginPath(); g.arc(cx, cy, hot ? 4.5 : 3, 0, 7); g.fillStyle = '#fff'; g.fill();
        g.beginPath(); g.arc(cx, cy, hot ? 11 : 6.5, 0, 7); g.strokeStyle = color; g.lineWidth = 2; g.stroke(); g.shadowBlur = 0;
        if (hot) pill(`${c.dir > 0 ? '▲' : '▼'} KESİŞİM · ${n - c.i ? `${n - c.i} mum önce` : 'şimdi'}`, cx, cy, color, c.dir < 0, true);
      }
      const now = data.line[n], sig = data.signal[n];
      if (now != null && sig != null) {
        const up = now >= sig, color = up ? UP : DOWN;
        g.font = '800 13px "Onest Variable", sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
        const text = `MACD ${up ? 'sinyalin üstünde' : 'sinyalin altında'} · ${now >= 0 ? 'sıfırın üstünde' : 'sıfırın altında'}`, tw = g.measureText(text).width + 18;
        g.beginPath(); g.roundRect(8, 6, tw, 22, 7); g.fillStyle = 'rgba(6,9,20,.86)'; g.fill(); g.strokeStyle = color; g.lineWidth = 1.2; g.stroke();
        g.fillStyle = color; g.fillText(text, 17, 17.5);
      }
      g.restore();
    });
  }
}
