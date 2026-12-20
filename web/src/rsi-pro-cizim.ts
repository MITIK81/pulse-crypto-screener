// The RSI Pro pane (rsi-pro.ts), drawn by a primitive on the RSI series: glow zones, the curve green over 50 and red under it, trend
// lines, break rings with a name, divergences, and the last value in a pill.

import type { IChartApiBase, IPrimitivePaneRenderer, ISeriesApi, ISeriesPrimitive, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts';
import { lineAt, rsiWord, type RsiPro } from './rsi-pro';

const UP = '#2bff9e', DOWN = '#ff5c80', GOLD = '#ffd54a';
const a = (hex: string, k: number) => hex + Math.round(k * 255).toString(16).padStart(2, '0');

export class RsiProCizim implements ISeriesPrimitive<Time> {
  private chart: IChartApiBase<Time> | null = null;
  private series: ISeriesApi<'Line'> | null = null;
  private update: (() => void) | null = null;
  private data: RsiPro | null = null;
  private readonly views = [{ renderer: () => ({ draw: (t: Parameters<IPrimitivePaneRenderer['draw']>[0]) => this.draw(t) }) }];

  attached(p: SeriesAttachedParameter<Time>) { this.chart = p.chart; this.series = p.series as ISeriesApi<'Line'>; this.update = p.requestUpdate; }
  detached() { this.chart = this.series = this.update = null; }
  set(data: RsiPro) { this.data = data; this.update?.(); }
  paneViews() { return this.views; }

  private draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]) {
    const { chart, series, data } = this;
    if (!chart || !series || !data) return;
    const time = chart.timeScale(), x = (i: number) => time.logicalToCoordinate(i as Logical) as number | null, y = (v: number) => (series.priceToCoordinate(v) ?? 0) as number;
    const n = data.rsi.length - 1, range = time.getVisibleLogicalRange(), from = Math.max(0, Math.floor(range?.from ?? 0) - 1), to = Math.min(n, Math.ceil(range?.to ?? n) + 1);
    target.useMediaCoordinateSpace(({ context: g, mediaSize: { width: w, height: h } }) => {
      g.save();
      g.lineJoin = g.lineCap = 'round';
      // the two zones
      const zone = (edge: number, end: number, color: string) => {
        const s = g.createLinearGradient(0, edge, 0, end);
        s.addColorStop(0, a(color, 0.05)); s.addColorStop(1, a(color, 0.34));
        g.fillStyle = s; g.fillRect(0, Math.min(edge, end), w, Math.abs(end - edge));
        g.strokeStyle = a(color, 0.7); g.lineWidth = 1; g.setLineDash([6, 5]);
        g.beginPath(); g.moveTo(0, edge); g.lineTo(w, edge); g.stroke(); g.setLineDash([]);
      };
      zone(y(70), 0, DOWN); zone(y(30), h, UP);
      const mid = y(50);
      g.strokeStyle = 'rgba(255,255,255,.22)'; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke(); g.setLineDash([]);

      // the curve, once per side of 50: filled towards the middle, then a wide soft stroke and a bright thin one
      const path = new Path2D(), fill = new Path2D();
      let first: number | null = null, lastX = 0;
      for (let i = from; i <= to; i++) {
        const v = data.rsi[i], px = x(i);
        if (v === null || px === null) continue;
        if (first === null) { first = px; path.moveTo(px, y(v)); fill.moveTo(px, mid); } else path.lineTo(px, y(v));
        fill.lineTo(px, y(v)); lastX = px;
      }
      if (first === null) { g.restore(); return; }
      fill.lineTo(lastX, mid); fill.closePath();
      for (const up of [true, false]) {
        const color = up ? UP : DOWN, s = g.createLinearGradient(0, mid, 0, up ? y(80) : y(20));
        s.addColorStop(0, a(color, 0)); s.addColorStop(1, a(color, 0.42));
        g.save();
        g.beginPath(); g.rect(0, up ? 0 : mid, w, up ? mid : h - mid); g.clip();
        g.fillStyle = s; g.fill(fill);
        g.strokeStyle = a(color, 0.24); g.lineWidth = 8; g.stroke(path);
        g.strokeStyle = color; g.lineWidth = 2.4; g.stroke(path);
        g.restore();
      }

      // trend lines: running ones bright, finished ones thin
      const pill = (text: string, px: number, py: number, color: string, above: boolean, strong: boolean) => {
        g.font = `${strong ? 800 : 700} ${strong ? 12 : 10.5}px "Onest Variable", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const tw = g.measureText(text).width + 12, cx = Math.min(w - tw / 2 - 4, Math.max(tw / 2 + 4, px)), cy = Math.min(h - 11, Math.max(11, py + (above ? -17 : 17)));
        g.beginPath(); g.roundRect(cx - tw / 2, cy - 9, tw, 18, 6);
        if (strong) { g.shadowColor = color; g.shadowBlur = 12; }
        g.fillStyle = strong ? color : 'rgba(6,9,20,.86)'; g.fill(); g.shadowBlur = 0;
        g.strokeStyle = color; g.lineWidth = 1; g.stroke();
        g.fillStyle = strong ? '#06101c' : color; g.fillText(text, cx, cy + 0.5);
      };
      for (const l of data.lines.slice(-14)) {
        const end = l.live ? n + 4 : l.end, x1 = x(l.i1), x2 = x(end);
        if (x1 === null || x2 === null || x2 < 0) continue;
        const color = l.top ? DOWN : UP;
        g.beginPath(); g.moveTo(x1, y(l.v1)); g.lineTo(x2, y(lineAt(l, end)));
        if (l.live) { g.shadowColor = color; g.shadowBlur = 12; }
        g.strokeStyle = a(color, l.live ? 1 : l.broken ? 0.7 : 0.3); g.lineWidth = l.live ? 3 : 1.6; g.stroke(); g.shadowBlur = 0;
        if (l.live || l.broken) for (const [i, v] of [[l.i1, l.v1], [l.i2, l.v2]]) { const q = x(i); if (q !== null) { g.beginPath(); g.arc(q, y(v), 3.5, 0, 7); g.fillStyle = GOLD; g.fill(); } }
      }
      // divergences
      for (const d of data.divs) {
        const x1 = x(d.from), x2 = x(d.to);
        if (x1 === null || x2 === null || x2 < 0) continue;
        const color = d.bull ? '#38bdf8' : '#ff9f1c';
        g.beginPath(); g.moveTo(x1, y(d.fromRsi)); g.lineTo(x2, y(d.toRsi));
        g.setLineDash([7, 4]); g.strokeStyle = color; g.lineWidth = 2.4; g.stroke(); g.setLineDash([]);
        pill(d.bull ? 'Boğa uyumsuzluğu' : 'Ayı uyumsuzluğu', x2, y(d.toRsi), color, !d.bull, false);
      }
      // breaks; the last one named in full
      const newest = data.breaks.at(-1);
      for (const b of data.breaks.slice(-14)) {
        const bx = x(b.i), v = data.rsi[b.i];
        if (bx === null || v === null || bx < 0) continue;
        const color = b.dir > 0 ? UP : DOWN, hot = b === newest, by = y(v);
        g.shadowColor = color; g.shadowBlur = hot ? 16 : 6;
        g.beginPath(); g.arc(bx, by, hot ? 5 : 3.5, 0, 7); g.fillStyle = '#fff'; g.fill();
        g.beginPath(); g.arc(bx, by, hot ? 11 : 7, 0, 7); g.strokeStyle = color; g.lineWidth = 2; g.stroke(); g.shadowBlur = 0;
        pill(hot ? `${b.dir > 0 ? '▲' : '▼'} KIRILIM · ${n - b.i ? `${n - b.i} mum önce` : 'şimdi'}` : b.dir > 0 ? '▲' : '▼', bx, by, color, b.dir < 0, hot);
      }
      // now
      const now = data.rsi[n], nx = x(n);
      if (now !== null && now !== undefined && nx !== null) {
        const s = rsiWord(now), live = data.lines.filter((l) => l.live).map((l) => (l.top ? 'düşen çizgi' : 'yükselen çizgi')).join(' + ');
        g.shadowColor = s.color; g.shadowBlur = 16; g.beginPath(); g.arc(nx, y(now), 5, 0, 7); g.fillStyle = '#fff'; g.fill(); g.shadowBlur = 0;
        g.font = '800 13px "Onest Variable", sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
        const text = `RSI ${now.toFixed(1)} · ${s.text}${live ? ` · ${live}` : ''}`, tw = g.measureText(text).width + 18;
        g.beginPath(); g.roundRect(8, 6, tw, 22, 7); g.fillStyle = 'rgba(6,9,20,.86)'; g.fill(); g.strokeStyle = s.color; g.lineWidth = 1.2; g.stroke();
        g.fillStyle = s.color; g.fillText(text, 17, 17.5);
      }
      g.restore();
    });
  }
}
