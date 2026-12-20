// "🧱 Destek / Direnç" buttons on the main chart itself, its top row (19.12, user's request: "anlık destek ve direnç, güzel, animasyonlu
// butonlar"). The three nearest resistances and supports of the open chart, from the closed candles of its own
// timeframe (srtrade.ts levels, touched 2+ times), with the live distance. The nearest one on each side is
// drawn on the chart by itself (user's request); a tap shows or hides the line of any level.
// The motion is slow and soft and runs even when Windows animations are off, because the user asked for it.

import { LineStyle, type IPriceLine, type ISeriesApi } from 'lightweight-charts';
import { px } from './format';
import { atr, type Bar } from './indicators';
import { SR, srTrade, type SrLevel } from './srtrade';
import { load, save } from './storage';

const SHOWN = 3;
export interface Seviye { price: number; touches: number }
/** Levels closer than half an ATR to each other become one button, the one touched more often. */
export function sadelestir(levels: SrLevel[], w: number): Seviye[] {
  const out: Seviye[] = [];
  for (const l of levels.filter((x) => x.touches >= SR.minTouches).sort((a, b) => b.touches - a.touches || b.last - a.last)) {
    if (!out.some((o) => Math.abs(o.price - l.price) < w * 0.5)) out.push({ price: l.price, touches: l.touches });
  }
  return out.sort((a, b) => a.price - b.price);
}
/** Nearest first on each side of the price: what was a resistance is a support once the price is above it. */
export function yakinlar(levels: Seviye[], price: number, n = SHOWN) {
  return {
    direnc: levels.filter((l) => l.price > price).sort((a, b) => a.price - b.price).slice(0, n),
    destek: levels.filter((l) => l.price <= price).sort((a, b) => b.price - a.price).slice(0, n),
  };
}

/** Lines to draw: the nearest level on each side and those the user switched on, without those the user switched off. */
export function cizilecek(y: { direnc: Seviye[]; destek: Seviye[] }, on: Set<number>, off: Set<number>): Set<number> {
  const near = [y.destek[0], y.direnc[0]].filter(Boolean).map((l) => l.price);
  return new Set([...near, ...on].filter((p) => !off.has(p)));
}

export interface SeviyeKaynak { symbol: string; tf: string; bars: Bar[]; price: number; series: ISeriesApi<'Candlestick'> | null; loading: boolean }

export class SeviyeSerit {
  private readonly strip = document.createElement('div');
  private readonly btn = document.createElement('button');
  private readonly read: () => SeviyeKaynak;
  private levels: Seviye[] = [];
  private w = 0;
  private barsKey = '';
  private shownKey = '';
  private lines = new Map<number, { line: IPriceLine; up: boolean }>();
  /** what the user switched on and off by hand on the open chart */
  private on = new Set<number>();
  private off = new Set<number>();
  private series: ISeriesApi<'Candlestick'> | null = null;
  private lastPrice = 0;

  constructor(read: () => SeviyeKaynak) {
    this.read = read;
    const { strip, btn } = this;
    strip.id = 'sd-strip';
    btn.type = 'button'; btn.id = 'sd-btn'; btn.className = 'btn ha-btn'; btn.textContent = '🧱'; btn.title = 'Destek / direnç butonlarını göster';
    document.getElementById('focus-btn')!.before(btn);
    document.querySelector('.chart-area')!.append(strip);
    btn.addEventListener('click', () => { save('sd.on', true); this.draw(); });
    strip.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (b?.dataset.act === 'x') { save('sd.on', false); this.clear(); this.shownKey = ''; this.draw(); }
      else if (b?.dataset.p) this.pick(Number(b.dataset.p));
    });
    this.draw();
    setInterval(() => this.draw(), 1000);
  }

  private clear() {
    // a rebuilt chart took its lines with it
    for (const { line } of this.lines.values()) if (this.series === this.read().series) this.series?.removePriceLine(line);
    this.lines.clear();
  }

  private pick(price: number) {
    if (this.lines.has(price)) { this.on.delete(price); this.off.add(price); }
    else { this.off.delete(price); this.on.add(price); }
    this.draw();
  }

  /** Puts up the lines that are missing, takes down those no longer wanted, redraws one whose side changed. */
  private cizgiler(series: ISeriesApi<'Candlestick'>, want: Set<number>, now: number) {
    for (const [p, l] of this.lines) if (!want.has(p) || l.up !== p > now) { series.removePriceLine(l.line); this.lines.delete(p); }
    for (const p of want) {
      const level = this.levels.find((l) => l.price === p), up = p > now;
      if (!level || this.lines.has(p)) continue;
      this.lines.set(p, { up, line: series.createPriceLine({ price: p, color: up ? '#ff4d6d' : '#19d98b', lineWidth: 2, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: `${up ? 'Direnç' : 'Destek'} ×${level.touches}` }) });
    }
  }

  private draw() {
    const on = load('sd.on', true);
    this.strip.hidden = !on;
    this.btn.hidden = on;
    if (!on) return;
    const s = this.read();
    if (s.series !== this.series) { this.lines.clear(); this.series = s.series; }
    if (s.loading || s.bars.length < 60 || !s.price) {
      if (this.shownKey !== 'wait') { this.shownKey = 'wait'; this.clear(); this.strip.innerHTML = '<span class="sd-title">🧱 Destek / Direnç</span><span class="gf-empty">Seviyeler hesaplanıyor…</span>'; }
      return;
    }
    // the last candle is still forming: levels move only when one closes
    const barsKey = `${s.symbol}|${s.tf}|${s.bars.at(-1)!.time}`;
    if (barsKey !== this.barsKey) {
      const closed = s.bars.slice(0, -1);
      if (!this.barsKey.startsWith(`${s.symbol}|${s.tf}|`)) { this.lastPrice = 0; this.on.clear(); this.off.clear(); }
      this.barsKey = barsKey;
      this.w = atr(closed, 14).at(-1) ?? 0;
      this.levels = sadelestir(srTrade(closed).levels, this.w);
      // a choice lasts only while its level exists
      for (const set of [this.on, this.off]) for (const p of set) if (!this.levels.some((l) => l.price === p)) set.delete(p);
    }
    const near = yakinlar(this.levels, s.price), { direnc, destek } = near;
    if (s.series) this.cizgiler(s.series, cizilecek(near, this.on, this.off), s.price);
    const all = [...destek].reverse().concat(direnc);
    const key = `${s.symbol}|${s.tf}|${destek.map((l) => l.price)}|${direnc.map((l) => l.price)}|${[...this.lines.keys()]}`;
    if (key !== this.shownKey) {
      const chip = (l: Seviye, i: number, up: boolean) => `<button type="button" class="sd-chip ${up ? 'sd-ust' : 'sd-alt'}${this.crossed(l.price, s.price) ? ' kir' : ''}" style="--n:${i};--g:${Math.min(1, l.touches / 8)}" data-p="${l.price}" aria-pressed="${this.lines.has(l.price)}" title="${l.touches} kez dokunuldu. Basınca grafikte çizgisi açılır / kapanır."><i></i><b>${up ? '▲' : '▼'}<span class="sd-ad"> ${up ? 'Direnç' : 'Destek'}</span> ${i + 1}</b><em>${px(l.price)}</em><span class="sd-uzak"></span><small>×${l.touches}</small></button>`;
      this.strip.innerHTML = `<span class="sd-title" title="Açık grafiğin kapanmış mumlarından; en az 2 kez dokunulmuş seviyeler">🧱</span><div class="sd-list">${
        [...destek].reverse().map((l, i) => chip(l, destek.length - 1 - i, false)).join('') || '<span class="gf-empty">Altta seviye yok</span>'}<span class="sd-fiyat" title="Şu anki fiyat"><b></b></span>${
        direnc.map((l, i) => chip(l, i, true)).join('') || '<span class="gf-empty">Üstte seviye yok</span>'}</div><button type="button" class="gf-i" data-act="x" aria-label="Destek / direnç butonlarını gizle" title="Gizle (üstteki 🧱 geri getirir)">×</button>`;
      this.shownKey = key;
    }
    // only the texts change every second, so the motion is never restarted
    this.strip.querySelector('.sd-fiyat b')!.textContent = px(s.price);
    this.strip.querySelectorAll<HTMLElement>('.sd-chip').forEach((el, i) => {
      const l = all[i], far = Math.abs(l.price - s.price);
      el.querySelector('.sd-uzak')!.textContent = `%${((far / s.price) * 100).toFixed(2).replace('.', ',')}`;
      el.classList.toggle('yakin', this.w > 0 && far <= this.w * 0.5);
    });
    this.lastPrice = s.price;
  }

  private crossed(level: number, now: number) { return this.lastPrice > 0 && (this.lastPrice - level) * (now - level) < 0; }
}
