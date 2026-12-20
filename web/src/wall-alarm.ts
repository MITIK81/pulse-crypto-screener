// Duvardan sekme alarmı (17.12, user's request): an order book wall that has stood for 5+ minutes, the
// last CLOSED 5m candle came within 0.3% of it, did not close through it, and turned back off it
// (a green candle closing above a bid wall, a red one below an ask wall). Stop just behind the wall,
// targets 2R and 3R. Only the ~30 pairs whose books are watched; BTC 1h trend filter like the other
// alarms. Each candle rings once (pulse.wall.seen); the first scan only learns.

import { candles } from './api';
import type { Bar } from './indicators';
import type { Market } from './market';

import { load, save } from './storage';
import type { Wall } from './types';
import { btcTrend } from './wave3';
import { focusSignal } from './focus-signal';
import { confirm, passes, playTriple, type Confirm } from './confirm';
import { setupFlash } from './setup-fx';

export const WALL_RULE = { minAgeSec: 300, nearPct: 0.3, breakPct: 0.15, stopPct: 0.25 };
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));
const usd = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M$` : `${Math.round(v / 1e3)}K$`);

export interface WallBounce { dir: 1 | -1; wall: Wall; entry: number; stop: number; t1: number; t2: number }

/** The bounce on this candle off the biggest qualifying wall, or null. */
export function wallBounce(bar: Bar, walls: Wall[]): WallBounce | null {
  const R = WALL_RULE;
  const ok = walls.filter((w) => w.age >= R.minAgeSec).sort((a, b) => b.size - a.size);
  for (const w of ok) {
    if (w.side === 'BID') {
      const near = bar.low <= w.price * (1 + R.nearPct / 100);
      const held = bar.low >= w.price * (1 - R.breakPct / 100) && bar.close > w.price;
      if (near && held && bar.close > bar.open) {
        const stop = w.price * (1 - R.stopPct / 100);
        const risk = bar.close - stop;
        if (risk > 0) return { dir: 1, wall: w, entry: bar.close, stop, t1: bar.close + 2 * risk, t2: bar.close + 3 * risk };
      }
    } else {
      const near = bar.high >= w.price * (1 - R.nearPct / 100);
      const held = bar.high <= w.price * (1 + R.breakPct / 100) && bar.close < w.price;
      if (near && held && bar.close < bar.open) {
        const stop = w.price * (1 + R.stopPct / 100);
        const risk = stop - bar.close;
        if (risk > 0) return { dir: -1, wall: w, entry: bar.close, stop, t1: bar.close - 2 * risk, t2: bar.close - 3 * risk };
      }
    }
  }
  return null;
}

export const wallLabel = () => (load('wallAlarm', true) ? '🔔 Duvardan sekme alarmı açık' : '🔕 Duvardan sekme alarmı kapalı');

interface Hit { key: string; symbol: string; b: WallBounce; time: number; close: number; c: Confirm }

export class WallAlarm {
  private readonly market: Market;
  private readonly onSelect: (symbol: string) => void;
  private running = false;
  private seen = new Set<string>(load<string[]>('wall.seen', []));
  private learning = load<string[] | null>('wall.seen', null) === null;
  private audio: AudioContext | null = null;
  private lastBar = 0;
  private btc = 0;
  private btcAt = 0;

  constructor(market: Market, onSelect: (symbol: string) => void) {
    this.market = market;
    this.onSelect = onSelect;
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.wall-alarm');
      if (btn) {
        const on = !load('wallAlarm', true);
        save('wallAlarm', on);
        btn.textContent = wallLabel();
        if (on) this.chime(1);
        return;
      }
      const toast = (e.target as HTMLElement).closest<HTMLElement>('.toast[data-wall]');
      if (toast && !(e.target as HTMLElement).closest('.toast-x')) this.onSelect(toast.dataset.wall!);
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    // a 5m candle closes every 5 minutes; check 20 s after each close
    setInterval(() => {
      const bar = Math.floor((Date.now() - 20_000) / 300_000);
      if (bar !== this.lastBar) { this.lastBar = bar; void this.scan(); }
    }, 15_000);
  }

  async scan() {
    if (this.running || !load('wallAlarm', true)) return;
    const symbols = [...new Set(this.market.walls.map((w) => w.symbol))];
    if (!symbols.length) return;
    this.running = true;
    if (Date.now() - this.btcAt > 10 * 60_000) {
      try { this.btc = btcTrend((await candles('BTCUSDT', '1h', 300)).slice(0, -1)); this.btcAt = Date.now(); } catch { this.btc = 0; }
    }
    const hits: Hit[] = [];
    let failed = 0;
    for (const symbol of symbols) {
      try {
        const bars = (await candles(symbol, '5m', 30)).slice(0, -1); // closed candles only
        const bar = bars.at(-1);
        if (!bar) continue;
        const b = wallBounce(bar, this.market.wallsFor(symbol));
        if (b && b.dir === this.btc) {
          const key = `${symbol}|${bar.time}`;
          if (!this.seen.has(key)) {
            this.seen.add(key);
            const c = await confirm(symbol, '5m', b.dir, bars);
            if (passes(c)) hits.push({ key, symbol, b, time: Number(bar.time), close: bar.close, c });
          }
        }
      } catch {
        failed++;
      }
    }
    this.running = false;
    if (failed > symbols.length / 2) return;
    save('wall.seen', [...this.seen].slice(-400));
    if (this.learning) { this.learning = false; return; }
    if (hits.length) this.ring(hits);
  }

  private ring(hits: Hit[]) {
    const toasts = document.getElementById('toasts');
    for (const h of hits.slice(0, 5)) {
      const b = h.b;
      const text = `🧲 Duvardan sekme: ${h.symbol.replace(/USDT$/, '')} 5dk ${b.dir > 0 ? '▲ AL' : '▼ SAT'}`;
      const detail = `${b.dir > 0 ? 'alış' : 'satış'} duvarı ${fmt(b.wall.price)} · ${usd(b.wall.size)} · ${Math.round(b.wall.age / 60)} dk · giriş ${fmt(b.entry)} · stop ${fmt(b.stop)} · H1 ${fmt(b.t1)} · H2 ${fmt(b.t2)}`;
      if (toasts) {
        const toast = document.createElement('div');
        toast.className = `toast ${b.dir > 0 ? 'up' : 'down'}${h.c.all ? ' triple' : ''}`;
        toast.dataset.wall = h.symbol;
        toast.addEventListener('click', (e) => {
          if ((e.target as HTMLElement).closest('.toast-x')) return;
          focusSignal({ time: h.time, close: h.close, dir: b.dir, label: 'Duvar', entry: b.entry, stop: b.stop, targets: [b.t1, b.t2] }, []);
        });
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `<b>${h.c.all ? '★★★ ' : ''}${text}</b><span>${detail}</span><span class="confirm-line">${h.c.text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        toasts.prepend(toast);
      }
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`FETTAH · ${text}`, { body: detail, tag: `pulse-wall-${h.key}` });
      } catch {
        // the toast and the tune already said it
      }
    }
    const best = hits.find((h) => h.c.all);
    if (best) setupFlash(`${best.symbol.replace(/USDT$/, '')} · 5dk · ${best.b.dir > 0 ? 'LONG' : 'SHORT'}`, `Duvardan sekme · giriş ${fmt(best.b.entry)} · stop ${fmt(best.b.stop)} · H1 ${fmt(best.b.t1)}`, best.b.dir, 'triple', '★★★ ÜÇLÜ TEYİT ★★★', ['BTC ✓', 'Üst TF ✓', 'Hacim ✓']);
    this.chime(hits[0].b.dir);
  }

  private chime(dir: number) {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
      void playTriple(this.audio, dir);
    } catch {
      // no audio available
    }
  }
}
