// Pulse Setups alarm: in the background, runs Pulse Setups over the most traded pairs on a few
// timeframes and rings (toast, sound, Windows notification) when a setup opens that was not
// there on the previous scan. Only setups opened on the last closed bars count, so a reload or a
// pair that newly entered the top list does not ring for an old trade.

import { candles, positioning } from './api';
import { setupsStrategy } from './indicators';
import type { Market } from './market';
import { load, save } from './storage';
import { playRomance } from './melody';
import { mountSoundPicker, playCustom } from './custom-sound';
import { setupFlash } from './setup-fx';
import { flowOn } from './studies';
import { isMuted } from './scorecard';

const TFS = ['15m', '1h', '4h'] as const;
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s' };
const PAIRS = 30;
const MAX_AGE = 2;
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));

export class SetupAlarm {
  private readonly market: Market;
  private running = false;
  private seen = new Set<string>(load<string[]>('setupAlarm.seen', []));
  private audio: AudioContext | null = null;

  constructor(market: Market) {
    this.market = market;
    const btn = document.getElementById('setup-alarm') as HTMLButtonElement | null;
    const paint = () => {
      if (!btn) return;
      const on = load('setupAlarm', true);
      btn.textContent = on ? '🔔 Setup alarmı açık' : '🔕 Setup alarmı kapalı';
      btn.setAttribute('aria-pressed', String(on));
    };
    btn?.addEventListener('click', () => {
      const on = !load('setupAlarm', true);
      save('setupAlarm', on);
      if (on) {
        this.audio ??= new AudioContext();
        void this.audio.resume();
        if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
        this.chime(1);
        setupFlash('Setup alarmı açık', 'yeni bir setup açılınca böyle haber vereceğim', 1);
        void this.scan();
      }
      paint();
    });
    paint();
    if (btn) mountSoundPicker(btn, 'setup', () => this.chime(1), '🔔 Setup alarm sesi', document.getElementById('su-stats'));
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 25_000);
    setInterval(() => void this.scan(), 5 * 60_000);
  }

  async scan() {
    if (this.running || !load('setupAlarm', true)) return;
    const symbols = [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, PAIRS).map((r) => r.symbol);
    if (!symbols.length) return;
    this.running = true;
    const jobs = symbols.flatMap((symbol) => TFS.map((tf) => ({ symbol, tf })));
    const fresh: Array<{ key: string; symbol: string; tf: string; dir: number; entry: number; stop: number; target: number }> = [];
    const next = async (): Promise<void> => {
      const job = jobs.shift();
      if (!job) return;
      try {
        const [all, flow] = await Promise.all([candles(job.symbol, job.tf, 1000), positioning(job.symbol, job.tf)]);
        const bars = all.slice(0, -1);
        const open = setupsStrategy(bars, flowOn(bars, flow), load('planScale', false)).open;
        if (open && bars.length - 1 - open.entryIndex <= MAX_AGE) {
          const key = `${job.symbol}|${job.tf}|${bars[open.entryIndex].time}`;
          if (!this.seen.has(key)) fresh.push({ key, symbol: job.symbol, tf: job.tf, dir: open.dir, entry: open.entry, stop: open.stop, target: open.target });
        }
      } catch {
        // one pair that did not load is not worth failing the scan for
      }
      return next();
    };
    await Promise.all([next(), next(), next(), next()]);
    for (const f of fresh) this.seen.add(f.key);
    save('setupAlarm.seen', [...this.seen].slice(-500));
    this.running = false;
    // the Karne found this source losing on that timeframe: stay quiet there
    const loud = fresh.filter((f) => !isMuted('setup', f.tf));
    if (loud.length) this.ring(loud);
  }

  private ring(fresh: Array<{ key: string; symbol: string; tf: string; dir: number; entry: number; stop: number; target: number }>) {
    const toasts = document.getElementById('toasts');
    for (const f of fresh.slice(0, 5)) {
      const text = `Yeni Pulse Setup: ${f.symbol.replace(/USDT$/, '')} ${LABEL[f.tf]} ${f.dir > 0 ? '▲ LONG' : '▼ SHORT'}`;
      const detail = `giriş ${fmt(f.entry)} · stop ${fmt(f.stop)} · hedef ${fmt(f.target)}`;
      if (toasts) {
        const toast = document.createElement('div');
        toast.className = `toast ${f.dir > 0 ? 'up' : 'down'}`;
        toast.dataset.sym = f.symbol;
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `<b>${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        toasts.prepend(toast);
      }
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Pulse · ${text}`, { body: detail, tag: `pulse-setup-${f.key}` });
      } catch {
        // the toast and the sound already said it
      }
    }
    const f0 = fresh[0];
    setupFlash(`${f0.symbol.replace(/USDT$/, '')} · ${LABEL[f0.tf]} · ${f0.dir > 0 ? '▲ LONG' : '▼ SHORT'}${fresh.length > 1 ? ` <small>+${fresh.length - 1} daha</small>` : ''}`, `giriş ${fmt(f0.entry)} · stop ${fmt(f0.stop)} · hedef ${fmt(f0.target)}`, f0.dir);
    this.chime(f0.dir);
  }

  /** The romantic music-box tune: major and rising for a long, minor and falling for a short. */
  private chime(dir: number) {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
      const audio = this.audio;
      void playCustom('setup').then((played) => { if (!played) playRomance(audio, dir); });
    } catch {
      // no audio available
    }
  }

}
