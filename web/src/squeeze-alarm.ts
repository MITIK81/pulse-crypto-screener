// Sıkışma kırılımı alarmı (17.12, user's request): in the background, every 5 minutes, the 30 highest
// volume pairs on 15m, 1h, 4h and 1d; rings when squeezeStrategy opens a trade on the last CLOSED candle
// (Bollinger inside Keltner coil, then a 20-bar range break on a volume burst). Each entry rings once
// (symbol|tf|candle time kept in pulse.sq.seen); the first scan only learns.

import { candles } from './api';
import { squeezeStrategy } from './indicators';
import type { Market } from './market';

import { load, save } from './storage';
import { btcTrend } from './wave3';
import { focusSignal } from './focus-signal';
import { confirm, passes, playTriple, type Confirm } from './confirm';
import { setupFlash } from './setup-fx';

const TFS = ['15m', '1h', '4h', '1d'] as const;
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s', '1d': '1g' };
const PAIRS = 30;
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));

export const squeezeLabel = () => (load('sqAlarm', true) ? '🔔 Sıkışma kırılımı alarmı açık' : '🔕 Sıkışma kırılımı alarmı kapalı');

interface Hit { key: string; symbol: string; tf: string; dir: 1 | -1; entry: number; stop: number; target: number; time: number; close: number; c: Confirm }

export class SqueezeAlarm {
  private readonly market: Market;
  private readonly onSelect: (symbol: string, tf: string) => void;
  private running = false;
  private seen = new Set<string>(load<string[]>('sq.seen', []));
  private learning = load<string[] | null>('sq.seen', null) === null;
  private audio: AudioContext | null = null;

  constructor(market: Market, onSelect: (symbol: string, tf: string) => void) {
    this.market = market;
    this.onSelect = onSelect;
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.sq-alarm');
      if (btn) {
        const on = !load('sqAlarm', true);
        save('sqAlarm', on);
        btn.textContent = squeezeLabel();
        if (on) { this.chime(1); void this.scan(); }
        return;
      }
      const toast = (e.target as HTMLElement).closest<HTMLElement>('.toast[data-sq]');
      if (toast && !(e.target as HTMLElement).closest('.toast-x')) { const [s, tf] = toast.dataset.sq!.split('|'); this.onSelect(s, tf); }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 100_000);
    setInterval(() => void this.scan(), 5 * 60_000);
  }

  async scan() {
    if (this.running || !load('sqAlarm', true)) return;
    const symbols = [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, PAIRS).map((r) => r.symbol);
    if (!symbols.length) return;
    this.running = true;
    const jobs = symbols.flatMap((symbol) => TFS.map((tf) => ({ symbol, tf })));
    const total = jobs.length;
    const hits: Hit[] = [];
    let failed = 0;
    // BTC trend filter, like the other alarms: only breakouts the way BTCUSDT.P trends on that timeframe (EMA50/200)
    const btc: Record<string, number> = {};
    for (const tf of TFS) {
      try { btc[tf] = btcTrend((await candles('BTCUSDT', tf, 300)).slice(0, -1)); } catch { btc[tf] = 0; }
    }
    const next = async (): Promise<void> => {
      const job = jobs.shift();
      if (!job) return;
      try {
        const bars = (await candles(job.symbol, job.tf, 300)).slice(0, -1); // closed candles only
        const res = squeezeStrategy(bars);
        const last = bars.length - 1;
        const t = [...res.trades, ...(res.open ? [res.open] : [])].find((x) => x.entryIndex === last);
        if (t && Math.sign(t.dir) === btc[job.tf]) {
          const key = `${job.symbol}|${job.tf}|${bars[last].time}`;
          if (!this.seen.has(key)) {
            this.seen.add(key);
            const c = await confirm(job.symbol, job.tf, t.dir > 0 ? 1 : -1, bars);
            if (passes(c)) hits.push({ key, symbol: job.symbol, tf: job.tf, dir: t.dir > 0 ? 1 : -1, entry: t.entry, stop: t.stop, target: t.target, time: Number(bars[last].time), close: bars[last].close, c });
          }
        }
      } catch {
        failed++;
      }
      return next();
    };
    await Promise.all([next(), next(), next()]);
    this.running = false;
    if (failed > total / 2) return;
    save('sq.seen', [...this.seen].slice(-400));
    if (this.learning) { this.learning = false; return; }
    if (hits.length) this.ring(hits);
  }

  private ring(hits: Hit[]) {
    const toasts = document.getElementById('toasts');
    for (const h of hits.slice(0, 5)) {
      const text = `🗜 Sıkışma kırılımı: ${h.symbol.replace(/USDT$/, '')} ${LABEL[h.tf]} ${h.dir > 0 ? '▲ AL' : '▼ SAT'}`;
      const detail = `giriş ${fmt(h.entry)} · stop ${fmt(h.stop)} · hedef ${fmt(h.target)}`;
      if (toasts) {
        const toast = document.createElement('div');
        toast.className = `toast ${h.dir > 0 ? 'up' : 'down'}${h.c.all ? ' triple' : ''}`;
        toast.dataset.sq = `${h.symbol}|${h.tf}`;
        toast.addEventListener('click', (e) => {
          if ((e.target as HTMLElement).closest('.toast-x')) return;
          focusSignal({ time: h.time, close: h.close, dir: h.dir, label: 'Sıkışma', entry: h.entry, stop: h.stop, targets: [h.target] }, ['squeeze']);
        });
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `<b>${h.c.all ? '★★★ ' : ''}${text}</b><span>${detail}</span><span class="confirm-line">${h.c.text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        toasts.prepend(toast);
      }
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`FETTAH · ${text}`, { body: detail, tag: `pulse-sq-${h.key}` });
      } catch {
        // the toast and the tune already said it
      }
    }
    if (hits.length > 5 && toasts) {
      const more = document.createElement('div');
      more.className = 'toast';
      more.innerHTML = `<b>+${hits.length - 5} sıkışma kırılımı daha</b><span>15dk/1s/4s/1g</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(more);
    }
    const best = hits.find((h) => h.c.all);
    if (best) setupFlash(`${best.symbol.replace(/USDT$/, '')} · ${LABEL[best.tf]} · ${best.dir > 0 ? 'LONG' : 'SHORT'}`, `Sıkışma kırılımı · giriş ${fmt(best.entry)} · stop ${fmt(best.stop)} · hedef ${fmt(best.target)}`, best.dir, 'triple', '★★★ ÜÇLÜ TEYİT ★★★', ['BTC ✓', `Üst TF ✓`, 'Hacim ✓']);
    this.chime(hits[0].dir);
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
