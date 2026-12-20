// EW Radar alarm: in the background, runs the Elliott Wave Radar over the most traded pairs on
// 15m, 1h and 4h and plays the MIDI tune (plus toast and Windows notification) when the count
// gets a new wave: its last labelled point is not the one the previous scan saw. The first scan
// of a pair only learns what is there. The switch sits at the bottom of the indicator menu.

import { candles } from './api';
import { EWR, elliottRadar } from './indicators';
import type { Market } from './market';
import { playMelody } from './melody';
import { load, save } from './storage';
import { isMuted } from './scorecard';

const TFS = ['15m', '1h', '4h'] as const;
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s' };
const PAIRS = 30;
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));

const TYPE: Record<string, string> = { IMP: 'İtki', ABC: 'Zigzag A-B-C', FLAT: 'Flat A-B-C', DEV4: 'W1-W4', AMB: '1-2 / A-B' };

export const ewrAlarmLabel = () => (load('ewrAlarm', true) ? '🔔 AL/SAT alarmı açık' : '🔕 EW dalga alarmı kapalı');

export class EwrAlarm {
  private readonly market: Market;
  private running = false;
  private last: Record<string, string> = load<Record<string, string>>('ewrAlarm.last', {});
  private audio: AudioContext | null = null;

  constructor(market: Market) {
    this.market = market;
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.ewr-alarm');
      if (!btn) return;
      const on = !load('ewrAlarm', true);
      save('ewrAlarm', on);
      btn.textContent = ewrAlarmLabel();
      btn.setAttribute('aria-pressed', String(on));
      if (on) {
        if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
        this.chime(1);
        void this.scan();
      }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 45_000);
    setInterval(() => void this.scan(), 5 * 60_000);
  }

  async scan() {
    if (this.running || !load('ewrAlarm', true)) return;
    const symbols = [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, PAIRS).map((r) => r.symbol);
    if (!symbols.length) return;
    this.running = true;
    const jobs = symbols.flatMap((symbol) => TFS.map((tf) => ({ symbol, tf })));
    const fresh: Array<{ key: string; symbol: string; tf: string; dir: number; price: number; wave: string; type: string; score: number }> = [];
    const next = async (): Promise<void> => {
      const job = jobs.shift();
      if (!job) return;
      try {
        const bars = (await candles(job.symbol, job.tf, 500)).slice(0, -1);
        const r = elliottRadar(bars, EWR);
        const point = r.points.at(-1);
        const wave = r.labels.at(-1);
        if (r.type === 'NONE' || r.broken || !point || !wave || r.score < EWR.minScore) return next();
        const id = `${job.symbol}|${job.tf}`;
        // only a new pivot counts; the radar relabelling the same pivots is not a new wave
        const pivotTime = bars[point.i]?.time ?? 0;
        const key = String(pivotTime);
        const before = this.last[id];
        if (before === undefined || pivotTime > Number(before.split('|')[0])) this.last[id] = key;
        if (before !== undefined && pivotTime > Number(before.split('|')[0])) fresh.push({ key: `${id}|${key}`, symbol: job.symbol, tf: job.tf, dir: r.dir, price: point.p, wave, type: r.type, score: Math.round(r.score) });
      } catch {
        // one pair that did not load is not worth failing the scan for
      }
      return next();
    };
    await Promise.all([next(), next(), next(), next()]);
    save('ewrAlarm.last', this.last);
    this.running = false;
    // the Karne found this source losing on that timeframe: stay quiet there
    const loud = fresh.filter((f) => !isMuted('ewr', f.tf));
    if (loud.length) this.ring(loud);
  }

  private ring(fresh: Array<{ key: string; symbol: string; tf: string; dir: number; price: number; wave: string; type: string; score: number }>) {
    const toasts = document.getElementById('toasts');
    for (const f of fresh.slice(0, 5)) {
      const text = `EW yeni dalga ${f.wave}: ${f.symbol.replace(/USDT$/, '')} ${LABEL[f.tf]} ${f.dir > 0 ? '▲' : '▼'}`;
      const detail = `EW Radar · ${TYPE[f.type] ?? f.type} · dalga ucu ${fmt(f.price)} · uyum ${f.score}`;
      if (toasts) {
        const toast = document.createElement('div');
        toast.className = `toast ${f.dir > 0 ? 'up' : 'down'}`;
        toast.dataset.sym = f.symbol;
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `<b>${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        toasts.prepend(toast);
      }
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Pulse · ${text}`, { body: detail, tag: `pulse-ewr-${f.key}` });
      } catch {
        // the toast and the tune already said it
      }
    }
    if (fresh.length > 5 && toasts) {
      const more = document.createElement('div');
      more.className = 'toast';
      more.innerHTML = `<b>+${fresh.length - 5} yeni EW dalgası daha</b><span>EW Radar</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(more);
    }
    this.chime(fresh[0].dir);
  }

  private chime(dir: number) {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
      playMelody(this.audio, dir);
    } catch {
      // no audio available
    }
  }
}
