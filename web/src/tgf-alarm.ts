// Trend Gücü + Filtre alarm: in the background, runs the indicator over the coins and timeframes chosen
// in its menu (tgf-menu.ts; the coin on the chart every minute, the others every 5) and plays the MIDI tune (plus toast and Windows notification) when a new trend
// AL / SAT label appears on the last closed bars. The switch sits in the indicator's settings.

import { candles } from './api';
import { TGF, trendPowerFilter } from './indicators';
import type { Market } from './market';
import { playMelody } from './melody';
import { load, save } from './storage';
import { isMuted } from './scorecard';
import { playCustom } from './custom-sound';
import { alarmEvents } from './alarm-log';
import { mountTgfMenu, TGF_TFS, tgfPick, tgfSymbols } from './tgf-menu';

const LABEL: Record<string, string> = Object.fromEntries(TGF_TFS);
const MAX_AGE = 1;
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));

export const tgfAlarmLabel = () => (load('tgfAlarm', true) ? '🔔 AL/SAT alarmı açık' : '🔕 AL/SAT alarmı kapalı');

export class TgfAlarm {
  private readonly market: Market;
  private readonly open: () => string;
  private running = false;
  private seen = new Set<string>(load<string[]>('tgfAlarm.seen', []));
  private audio: AudioContext | null = null;

  constructor(market: Market, open: () => string) {
    this.market = market;
    this.open = open;
    mountTgfMenu((dir) => this.chime(dir));
    document.addEventListener('tgf-alarm-set', () => {
      document.querySelectorAll('.tgf-alarm').forEach((b) => { b.textContent = tgfAlarmLabel(); b.setAttribute('aria-pressed', String(load('tgfAlarm', true))); });
      void this.scan();
    });
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.tgf-alarm');
      if (!btn) return;
      const on = !load('tgfAlarm', true);
      save('tgfAlarm', on);
      btn.textContent = tgfAlarmLabel();
      btn.setAttribute('aria-pressed', String(on));
      document.dispatchEvent(new CustomEvent('tgf-alarm-label'));
      if (on) {
        if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
        this.chime(1);
        void this.scan();
      }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 35_000);
    let turn = 0;
    setInterval(() => void this.scan(++turn % 5 !== 0), 60_000);
  }

  async scan(quick = false) {
    if (this.running || !load('tgfAlarm', true)) return;
    const pick = tgfPick(), shown = this.open();
    const symbols = tgfSymbols(pick.scope, shown, [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).map((r) => r.symbol), quick);
    if (!symbols.length) return;
    this.running = true;
    const cfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) };
    // 2h, 4h and 1d labels of the other coins ring from the Trend Tarama page while its alarm is on: not twice for one label
    const there = load('tt.alarm', true);
    const jobs = symbols.flatMap((symbol) => pick.tfs.filter((tf) => symbol === shown || !there || !/^(2h|4h|1d)$/.test(tf)).map((tf) => ({ symbol, tf })));
    const fresh: Array<{ key: string; symbol: string; tf: string; dir: number; price: number; power: number | null }> = [];
    const next = async (): Promise<void> => {
      const job = jobs.shift();
      if (!job) return;
      try {
        const bars = (await candles(job.symbol, job.tf, 500)).slice(0, -1);
        const g = trendPowerFilter(bars, cfg);
        const flip = g.trendFlips.at(-1);
        if (flip && bars.length - 1 - flip.i <= MAX_AGE && (flip.dir > 0 ? pick.al : pick.sat)) {
          const key = `${job.symbol}|${job.tf}|${bars[flip.i].time}|${flip.dir}`;
          if (!this.seen.has(key)) fresh.push({ key, symbol: job.symbol, tf: job.tf, dir: flip.dir, price: bars[flip.i].close, power: g.last.power });
        }
      } catch {
        // one pair that did not load is not worth failing the scan for
      }
      return next();
    };
    await Promise.all([next(), next(), next(), next()]);
    for (const f of fresh) this.seen.add(f.key);
    save('tgfAlarm.seen', [...this.seen].slice(-500));
    this.running = false;
    // quiet where the Karne found this source losing (if asked for), and where Trend Tarama has just rung for the same label
    const loud = fresh.filter((f) => !(pick.mute && isMuted('tgf', f.tf)) && !alarmEvents().some((e) => e.id === 'trend' && e.symbol === f.symbol && e.tf === f.tf && e.dir === f.dir && Date.now() - e.at < 3_600_000));
    if (loud.length) this.ring(loud);
  }

  private ring(fresh: Array<{ key: string; symbol: string; tf: string; dir: number; price: number; power: number | null }>) {
    const toasts = document.getElementById('toasts');
    for (const f of fresh.slice(0, 5)) {
      const text = `Trend ${f.dir > 0 ? '▲ AL' : '▼ SAT'}: ${f.symbol.replace(/USDT$/, '')} ${LABEL[f.tf]}`;
      const detail = `Trend Gücü + Filtre · kapanış ${fmt(f.price)}${f.power !== null ? ` · güç ${Math.round(f.power)}` : ''}`;
      if (toasts) {
        const toast = document.createElement('div');
        toast.className = `toast ${f.dir > 0 ? 'up' : 'down'}`;
        toast.dataset.sym = f.symbol;
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `<b>${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        toasts.prepend(toast);
      }
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Pulse · ${text}`, { body: detail, tag: `pulse-tgf-${f.key}` });
      } catch {
        // the toast and the tune already said it
      }
    }
    if (fresh.length > 5 && toasts) {
      const more = document.createElement('div');
      more.className = 'toast';
      more.innerHTML = `<b>+${fresh.length - 5} trend AL/SAT daha</b><span>Trend Gücü + Filtre</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(more);
    }
    this.chime(fresh[0].dir);
  }

  private chime(dir: number) {
    void playCustom(dir > 0 ? 'tgf-al' : 'tgf-sat').then((played) => {
      if (played) return;
      try {
        this.audio ??= new AudioContext();
        void this.audio.resume();
        playMelody(this.audio, dir);
      } catch {
        // no audio available
      }
    });
  }
}
