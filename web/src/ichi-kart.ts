// The card of "Ichimoku ufku" (ichi-ufuk.ts), apart from the long comment card (user's request). Own timeframe on top in
// bright pulsing letters, the ones above it below. Shown while the study 'ichiu' is on; can be dragged.

import { candles } from './api';
import { price, TF_LABEL, TF_SEC } from './forecast';
import { ichiUfuk, type Ufuk } from './ichi-ufuk';
import type { Bar } from './indicators';
import { load, save } from './storage';
import { above } from './ust-zaman';

const WAY = { 1: '▲ Yukarı', '-1': '▼ Aşağı', 0: '◆ Kararsız' } as const;
const tone = (d: number) => (d > 0 ? 'up' : d < 0 ? 'down' : 'flat');

export function ufukHtml(coin: string, list: Array<{ tf: string; u: Ufuk; close: number; at: number }>): string {
  const [own, ...rest] = list;
  if (!own) return '<p>Yeterli mum yok.</p>';
  const { u } = own, when = new Date(own.at * 1000).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const spot = own.close > u.top ? 'fiyat şu an bunun üstünde' : own.close < u.bottom ? 'fiyat şu an bunun altında' : 'fiyat şu an bunun içinde';
  return `<div class="uf-flash ${tone(u.dir)}">${WAY[u.dir]}<b>${price(u.low)} – ${price(u.high)}</b></div>
    <p>${coin} ${TF_LABEL[own.tf]}: 26 mum sonra (${when}) beklenen %80 aralık.</p>
    <p>☁ O günkü bulut: <b>${price(u.bottom)} – ${price(u.top)}</b>, ${spot}.</p>
    <p>${u.hit === null ? 'Ichimoku işaretleri birbiriyle uyuşmuyor, yön yok.' : `Bu yön geçmişte %${u.hit} tuttu${u.hit < 56 ? ', yani yazı turadan iyi değil' : ''}.`}</p>
    ${rest.length ? `<table>${rest.map((r) => `<tr><th>${TF_LABEL[r.tf]}</th><td class="${tone(r.u.dir)}">${WAY[r.u.dir]}</td><td>${price(r.u.low)} – ${price(r.u.high)}</td></tr>`).join('')}</table>` : ''}
    <small>Bulut kesindir, fiyat tahmindir. Yatırım tavsiyesi değildir.</small>`;
}

export async function ufukKarti(symbol: string, tf: string): Promise<string> {
  const list = (await Promise.all(above(tf).map(async (t) => {
    const bars = ((await candles(symbol, t, 1000, true)) as Bar[]).filter((b) => b.time + TF_SEC[t] <= Date.now() / 1000), u = ichiUfuk(bars, t), last = bars.at(-1);
    return u && last ? { tf: t, u, close: last.close, at: last.time + 27 * TF_SEC[t] } : null;
  }))).filter((x): x is NonNullable<typeof x> => !!x);
  return ufukHtml(symbol.replace(/USDT$/, ''), list[0]?.tf === tf ? list : []);
}

export interface KartOpts {
  title: string; /** where its place is kept */ place: string; /** first place beside the comment card: 0 above, 1 below; never over the forecast arrows on the right; 2 right of those, as a title bar at first */ row: 0 | 1 | 2;
  /** lower by this much at first, under another title bar */ drop?: number;
  on: () => boolean; close: () => void; body: (symbol: string, tf: string) => Promise<string>;
}

/** A small card on the chart that can be dragged and closed; redrawn every minute. */
export class Kart {
  private readonly box = document.createElement('div');
  private readonly host: HTMLElement;
  private readonly at: () => { symbol: string; tf: string };
  private readonly o: KartOpts;
  private run = 0;

  constructor(host: HTMLElement, at: () => { symbol: string; tf: string }, o: KartOpts) {
    this.host = host; this.at = at; this.o = o;
    this.box.className = 'uf-card';
    this.box.dataset.kart = o.place;
    this.box.hidden = true;
    this.box.innerHTML = `<div class="uf-head"><b>${o.title}</b><button type="button" class="uf-min" aria-label="Küçült / aç" title="Küçült / aç">▾</button><button type="button" class="uf-x" aria-label="Kapat" title="Yalnız kartı kapat; üstteki düğmesi geri açar">✕</button></div><div class="uf-body"></div>`;
    host.append(this.box);
    this.box.querySelector('.uf-x')!.addEventListener('click', () => { o.close(); void this.refresh(); });
    this.box.querySelector('.uf-min')!.addEventListener('click', () => { save(`${o.place}Min`, !this.small()); this.settle(); });
    this.box.addEventListener('dblclick', (e) => e.stopPropagation());
    this.box.querySelector<HTMLElement>('.uf-head')!.addEventListener('pointerdown', (e) => this.drag(e));
    document.addEventListener('pulse:studies-changed', () => void this.refresh());
    new ResizeObserver(() => this.settle()).observe(host);
    setInterval(() => void this.refresh(), 60_000);
  }

  async refresh() {
    const run = ++this.run, { symbol, tf } = this.at();
    if (!this.o.on()) { this.box.hidden = true; return; }
    // at once, not only when the candles are there
    const name = `${symbol}|${tf}`, body = this.box.querySelector<HTMLElement>('.uf-body')!;
    if (this.box.dataset.of !== name) { body.innerHTML = '<p>Hazırlanıyor…</p>'; this.box.dataset.of = name; }
    this.box.hidden = false;
    this.settle();
    const html = await this.o.body(symbol, tf).catch(() => '<p>Veri alınamadı, yeniden denenecek.</p>');
    if (run !== this.run) return;
    body.innerHTML = html;
    this.settle();
  }

  /** The button above the chart: a closed card or a mere title bar opens in full at its first place, an open one closes. */
  press(key: string): boolean {
    const open = !!this.box.hidden || this.small();
    save(key, open);
    if (open) {
      save(this.o.place, null);
      save(`${this.o.place}Min`, false);
      this.box.classList.remove('uf-new');
      void this.box.offsetWidth; // restarts the glow
      this.box.classList.add('uf-new');
    }
    void this.refresh();
    return open;
  }

  /** on a narrow chart the card starts as its title bar only */
  private small() { return load<boolean | null>(`${this.o.place}Min`, null) ?? (this.o.row === 2 || this.host.clientWidth < 1100); }

  private settle() {
    const p = load<{ x: number; y: number } | null>(this.o.place, null), w = this.host.clientWidth, h = this.host.clientHeight;
    if (this.box.hidden || !w) return;
    this.box.classList.toggle('small', this.small());
    const own = this.o.row === 2, wide = w >= 1100;
    this.box.style.maxHeight = `${Math.max(120, (h - 82) * [0.58, 0.42, 1][this.o.row])}px`;
    const roomX = Math.max(0, w - this.box.offsetWidth - 120), roomY = Math.max(0, h - this.box.offsetHeight - 36);
    const top = own ? (wide ? 78 : 146) + (this.small() ? this.o.drop ?? 0 : 0) : this.o.row ? (this.small() ? 112 : 6 + roomY) : 78;
    this.box.style.left = `${p ? 42 + p.x * roomX : Math.min(own && wide ? 728 : 440, 42 + roomX)}px`;
    this.box.style.top = `${p ? 6 + p.y * roomY : top}px`;
  }

  private drag(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    const x0 = e.clientX - this.box.offsetLeft, y0 = e.clientY - this.box.offsetTop, part = (v: number) => Math.min(1, Math.max(0, v));
    const move = (m: PointerEvent) => {
      const w = Math.max(1, this.host.clientWidth - this.box.offsetWidth - 120), h = Math.max(1, this.host.clientHeight - this.box.offsetHeight - 36);
      save(this.o.place, { x: part((m.clientX - x0 - 42) / w), y: part((m.clientY - y0 - 6) / h) });
      this.settle();
    };
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  }
}
