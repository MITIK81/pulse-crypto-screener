// Çizgi alarmı (18.12, user's request): an alarm on a line drawn by hand (trend line, ray, level). It rings once when the
// live price reaches the line and once when a candle of the timeframe it was set on closes on the other side; then it is
// done. The line goes on to the right past its second point. Works for every coin, whichever chart is open.

import { rawCandles } from './api';
import type { Drawing, Point } from './draw';
import { base, px } from './format';
import type { Market } from './market';
import { playSoft } from './melody';
import { load, save } from './storage';

const TF: Record<number, [string, string]> = { 60: ['1m', '1dk'], 300: ['5m', '5dk'], 900: ['15m', '15dk'], 1800: ['30m', '30dk'], 3600: ['1h', '1s'], 7200: ['2h', '2s'], 14_400: ['4h', '4s'], 86_400: ['1d', '1g'] };
const NAMES: Partial<Record<Drawing['type'], string>> = { trend: 'trend çizgisi', ray: 'ışın', hline: 'yatay seviye' };
const MAX = 20;

export interface LineAlarm {
  /** the drawing it belongs to */
  id: number;
  symbol: string;
  step: number;
  type: Drawing['type'];
  points: Point[];
  /** where the price was when it was set: 1 above the line, -1 under it */
  side: 1 | -1;
  touched: boolean;
  /** unix seconds: when it was set, and the last candle close looked at */
  since: number;
  checked: number;
}

/** The price of the line at a moment; null before it begins, or for a line that stands upright. */
export function lineLevel(points: Point[], time: number): number | null {
  if (points.length === 1) return points[0].p;
  const [a, b] = points[0].t <= points[1].t ? points : [points[1], points[0]];
  if (a.t === b.t || time < a.t) return null;
  const level = a.p + ((b.p - a.p) * (time - a.t)) / (b.t - a.t);
  return level > 0 ? level : null;
}

/** True when the price is on the line or past it, seen from the side the alarm was set on. */
export const reached = (side: 1 | -1, price: number, level: number) => (price - level) * side <= 0;

export const canAlarm = (d: Drawing) => d.type in NAMES;

export class LineAlarms {
  private list = load<LineAlarm[]>('lineAlarms', []).filter((a) => a && a.symbol && Array.isArray(a.points) && a.points.length && TF[a.step]);
  private busy = false;
  private audio: AudioContext | null = null;
  private readonly market: Market;

  constructor(market: Market, onSelect: (symbol: string, tf: string) => void) {
    this.market = market;
    market.delta.on((changes) => this.live(changes.map(([, next]) => next)));
    market.snapshot.on(() => this.live([...market.rows.values()]));
    setInterval(() => void this.closes(), 5_000);
    document.addEventListener('pointerdown', () => this.wake(), { once: true });
    document.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      const toast = el.closest<HTMLElement>('.toast[data-line]');
      if (!toast || el.closest('.toast-x')) return;
      const [symbol, tf] = toast.dataset.line!.split('|');
      onSelect(symbol, tf);
    }, true);
  }

  has(id: number): boolean {
    return this.list.some((a) => a.id === id);
  }

  /** @returns a message when the alarm could not be set */
  toggle(symbol: string, d: Drawing, step: number): string | null {
    if (this.has(d.id)) {
      this.keep(this.list.filter((a) => a.id !== d.id));
      return null;
    }
    if (this.list.length >= MAX) return `En fazla ${MAX} alarm`;
    const made = this.make(symbol, d, step);
    if (!made) return 'Çizgi şu anki fiyata uzanmıyor';
    this.wake();
    try { if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); } catch { /* the toast is enough */ }
    this.keep([...this.list, made]);
    return null;
  }

  /** After any change of a pair's drawings: a moved line starts afresh, a deleted one takes its alarm along. */
  sync(symbol: string, drawings: Drawing[]) {
    if (!this.list.some((a) => a.symbol === symbol)) return;
    this.keep(this.list.flatMap((a) => {
      if (a.symbol !== symbol) return [a];
      const d = drawings.find((x) => x.id === a.id);
      if (!d) return [];
      if (JSON.stringify(d.points) === JSON.stringify(a.points)) return [a];
      const moved = this.make(symbol, d, a.step);
      return moved ? [moved] : [];
    }));
  }

  private make(symbol: string, d: Drawing, step: number): LineAlarm | null {
    const now = Date.now() / 1000, price = this.market.rows.get(symbol)?.price, level = lineLevel(d.points, now);
    if (!price || level === null || !TF[step] || !canAlarm(d)) return null;
    return { id: d.id, symbol, step, type: d.type, points: d.points.map((p) => ({ ...p })), side: price >= level ? 1 : -1, touched: false, since: now, checked: 0 };
  }

  private keep(list: LineAlarm[]) {
    this.list = list;
    save('lineAlarms', list);
  }

  private live(rows: Array<{ symbol: string; price: number }>) {
    if (!this.list.some((a) => !a.touched)) return;
    const prices = new Map(rows.map((r) => [r.symbol, r.price]));
    const now = Date.now() / 1000;
    for (const a of this.list) {
      const price = prices.get(a.symbol), level = lineLevel(a.points, now);
      if (a.touched || !price || level === null || !reached(a.side, price, level)) continue;
      a.touched = true;
      this.keep(this.list);
      this.ring(a, 'touch', price, level);
    }
  }

  /** Once per candle: did the one that just closed end on the other side? The exchange's own candle decides. */
  private async closes() {
    if (this.busy || !this.list.length) return;
    this.busy = true;
    try {
      const now = Date.now() / 1000;
      for (const a of [...this.list]) {
        const end = Math.floor(now / a.step) * a.step;
        if (end <= a.since || a.checked >= end || now - end < 2) continue;
        let close: number | undefined;
        try { close = (await rawCandles(a.symbol, TF[a.step][0], 3)).find((c) => c.time === end - a.step)?.close; } catch { continue; }
        // moved or deleted while the candle was on its way
        if (close === undefined || !this.list.includes(a)) continue;
        a.checked = end;
        const level = lineLevel(a.points, end);
        if (level !== null && close !== level && reached(a.side, close, level)) {
          this.keep(this.list.filter((x) => x !== a));
          this.ring(a, 'break', close, level);
        } else this.keep(this.list);
      }
    } finally {
      this.busy = false;
    }
  }

  private ring(a: LineAlarm, what: 'touch' | 'break', price: number, level: number) {
    const up = a.side < 0, [tf, label] = TF[a.step], name = NAMES[a.type]!;
    const text = `✏ Çizgi alarmı: ${base(a.symbol)} ${label} · ${what === 'touch' ? `fiyat ${name} üzerine geldi` : `mum ${name} ${up ? 'üstünde' : 'altında'} kapandı (kırılım ${up ? '▲' : '▼'})`}`;
    const detail = `${what === 'touch' ? 'fiyat' : 'kapanış'} ${px(price)} · çizgi ${px(level)} · ${what === 'touch' ? 'kırılırsa bir daha haber verir' : 'alarm tamamlandı'}`;
    const toasts = document.getElementById('toasts');
    if (toasts) {
      const t = document.createElement('div');
      t.className = `toast ${up ? 'up' : 'down'}`;
      t.dataset.sym = a.symbol;
      t.dataset.line = `${a.symbol}|${tf}`;
      t.setAttribute('role', 'alert');
      t.innerHTML = `<b>${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(t);
    }
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(`FETTAH · ${text}`, { body: detail, tag: `fettah-line-${a.id}-${what}` }); } catch { /* the toast said it */ }
    this.wake();
    if (this.audio) playSoft(this.audio, up ? 1 : -1, 1);
  }

  private wake() {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
    } catch { /* no sound available */ }
  }
}
