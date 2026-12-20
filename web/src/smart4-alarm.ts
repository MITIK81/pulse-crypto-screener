// Smart trail 4 alarmı (16.12, user's request: "sadece dörtler"): in the background, every 5 minutes,
// the 30 most traded pairs on 15m, 1h and 4h; rings when the last CLOSED candle is a Smart trail flip
// scored 4/4 (flip + EMA 200 side + RSI 50 side + volume burst). Scores 1-3 never ring. Each flip
// rings once (symbol|tf|candle time kept in pulse.sm4.seen); the first scan only learns.

import { candles } from './api';
import { smartTrail } from './indicators';
import type { Market } from './market';
import { playMelody } from './melody';
import { load, save } from './storage';
import { btcTrend } from './wave3';

const TFS = ['15m', '1h', '4h'] as const;
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s' };
const PAIRS = 30;
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));

export const smart4Label = () => (load('sm4Alarm', true) ? '🔔 Smart trail 4 alarmı açık' : '🔕 Smart trail 4 alarmı kapalı');

interface Hit { key: string; symbol: string; tf: string; dir: 1 | -1; price: number; line: number }

export class Smart4Alarm {
  private readonly market: Market;
  private readonly onSelect: (symbol: string, tf: string) => void;
  private running = false;
  private seen = new Set<string>(load<string[]>('sm4.seen', []));
  private learning = load<string[] | null>('sm4.seen', null) === null;
  private audio: AudioContext | null = null;

  constructor(market: Market, onSelect: (symbol: string, tf: string) => void) {
    this.market = market;
    this.onSelect = onSelect;
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.sm4-alarm');
      if (btn) {
        const on = !load('sm4Alarm', true);
        save('sm4Alarm', on);
        btn.textContent = smart4Label();
        if (on) { this.chime(1); void this.scan(); }
        return;
      }
      const toast = (e.target as HTMLElement).closest<HTMLElement>('.toast[data-sm4]');
      if (toast && !(e.target as HTMLElement).closest('.toast-x')) { const [s, tf] = toast.dataset.sm4!.split('|'); this.onSelect(s, tf); }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 70_000);
    setInterval(() => void this.scan(), 5 * 60_000);
  }

  async scan() {
    if (this.running || !load('sm4Alarm', true)) return;
    const symbols = [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, PAIRS).map((r) => r.symbol);
    if (!symbols.length) return;
    this.running = true;
    const jobs = symbols.flatMap((symbol) => TFS.map((tf) => ({ symbol, tf })));
    const total = jobs.length;
    const hits: Hit[] = [];
    let failed = 0;
    // BTC trend filter (user's request 16.12): only flips the way BTCUSDT.P trends on that timeframe (EMA50/200)
    const btc: Record<string, number> = {};
    for (const tf of TFS) {
      try { btc[tf] = btcTrend((await candles('BTCUSDT', tf, 300)).slice(0, -1)); } catch { btc[tf] = 0; }
    }
    const next = async (): Promise<void> => {
      const job = jobs.shift();
      if (!job) return;
      try {
        const bars = (await candles(job.symbol, job.tf, 400)).slice(0, -1); // closed candles only
        const t = smartTrail(bars);
        const f = t.flips.at(-1);
        if (f && f.score === 4 && f.i === bars.length - 1 && f.dir === btc[job.tf]) {
          const key = `${job.symbol}|${job.tf}|${bars[f.i].time}`;
          if (!this.seen.has(key)) {
            this.seen.add(key);
            hits.push({ key, symbol: job.symbol, tf: job.tf, dir: f.dir as 1 | -1, price: bars[f.i].close, line: t.line[f.i] ?? NaN });
          }
        }
      } catch {
        failed++;
      }
      return next();
    };
    await Promise.all([next(), next(), next(), next()]);
    this.running = false;
    if (failed > total / 2) return;
    save('sm4.seen', [...this.seen].slice(-400));
    if (this.learning) { this.learning = false; return; }
    if (hits.length) this.ring(hits);
  }

  private ring(hits: Hit[]) {
    const toasts = document.getElementById('toasts');
    for (const h of hits.slice(0, 5)) {
      const text = `④ Smart trail 4/4: ${h.symbol.replace(/USDT$/, '')} ${LABEL[h.tf]} ${h.dir > 0 ? '▲ AL' : '▼ SAT'}`;
      const detail = `dönüş + EMA 200 + RSI + hacim · kapanış ${fmt(h.price)} · iz süren stop ${fmt(h.line)}`;
      if (toasts) {
        const toast = document.createElement('div');
        toast.className = `toast ${h.dir > 0 ? 'up' : 'down'}`;
        toast.dataset.sm4 = `${h.symbol}|${h.tf}`;
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `<b>${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        toasts.prepend(toast);
      }
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Pulse · ${text}`, { body: detail, tag: `pulse-sm4-${h.key}` });
      } catch {
        // the toast and the tune already said it
      }
    }
    if (hits.length > 5 && toasts) {
      const more = document.createElement('div');
      more.className = 'toast';
      more.innerHTML = `<b>+${hits.length - 5} Smart trail 4 daha</b><span>15dk/1s/4s</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(more);
    }
    this.chime(hits[0].dir);
  }

  private chime(dir: number) {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
      playMelody(this.audio, dir, 1);
    } catch {
      // no audio available
    }
  }
}
