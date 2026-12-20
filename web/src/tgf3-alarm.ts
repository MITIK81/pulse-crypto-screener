// Alarm of the RSI 3 copy of Trend Gücü + Filtre (19.12, user's request): AL / SAT trend flips only, on the 2h, 4h and daily
// charts, for the 50 most-traded USDT perpetuals. Same scan and candle cache as the RSI 7 alarm. Switch: the ⑦ RSI 7 menu.

import { candles } from './api';
import { playCustom } from './custom-sound';
import { px } from './format';
import { TGF, trendPowerFilter, type Bar } from './indicators';
import { playSoft } from './melody';
import { load, save } from './storage';

export const TGF3_TFS: Array<[string, number]> = [['2h', 7200], ['4h', 14_400], ['1d', 86_400]];
export const TGF3_COINS = 50;
const TF_LABEL: Record<string, string> = { '2h': '2s', '4h': '4s', '1d': '1g' };
export const tgf3On = () => load('tgf3Alarm', true);

export type Tgf3Event = { label: string; dir: 1 | -1; time: number; price: number };

/** Label on the last of these closed candles: AL / SAT trend flip of the RSI 3 copy, nothing else. */
export function sonEtiketler3(closed: Bar[], settings = TGF): Tgf3Event[] {
  if (!closed.length) return [];
  const r = trendPowerFilter(closed, { ...settings, rsiLen: 3 }), n = closed.length - 1, last = closed[n];
  const flip = r.trendFlips.at(-1);
  if (!flip || flip.i !== n) return [];
  return [{ label: flip.dir > 0 ? 'AL' : 'SAT', dir: flip.dir, time: last.time, price: last.close }];
}

export class Tgf3Alarm {
  private readonly busiest: () => string[];
  private readonly seen = new Set<string>(load<string[]>('tgf3Alarm.seen', []));
  private running = false;
  private audio: AudioContext | null = null;

  constructor(busiest: () => string[]) {
    this.busiest = busiest;
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 120_000);
    setInterval(() => void this.scan(), 300_000);
  }

  async scan() {
    if (this.running || !tgf3On()) return;
    this.running = true;
    const learning = !load('tgf3Alarm.init', false);
    const cfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) }, fresh: Array<{ symbol: string; tf: string; ev: Tgf3Event }> = [];
    const coins = this.busiest().filter(Boolean).slice(0, TGF3_COINS);
    let failed = 0;
    for (const symbol of coins) {
      for (const [tf, sec] of TGF3_TFS) {
        try {
          const now = Date.now() / 1000;
          const closed = (await candles(symbol, tf, 300)).filter((b) => b.time + sec <= now);
          for (const ev of sonEtiketler3(closed, cfg)) {
            const key = `${symbol}|${tf}|${ev.time}|${ev.label}`;
            // a label older than two candles belongs to a coin whose candles stopped
            if (now - ev.time > 2 * sec) continue;
            if (this.seen.has(key)) continue;
            this.seen.add(key);
            if (!learning) fresh.push({ symbol, tf, ev });
          }
        } catch {
          failed++;
        }
      }
    }
    this.running = false;
    if (failed > coins.length * TGF3_TFS.length / 2) return; // mostly failed: do not learn from a broken scan
    save('tgf3Alarm.seen', [...this.seen].slice(-1000));
    document.dispatchEvent(new Event('tgf3-scan'));
    if (learning) { save('tgf3Alarm.init', true); return; }
    if (!fresh.length) return;
    for (const f of fresh.slice(0, 5)) this.show(f);
    const up = fresh[0].ev.dir > 0;
    void playCustom(up ? 'tgf-al' : 'tgf-sat').then((played) => {
      if (played) return;
      try { this.audio ??= new AudioContext(); void this.audio.resume(); playSoft(this.audio, fresh[0].ev.dir); } catch { /* no audio available */ }
    });
  }

  private show({ symbol, tf, ev }: { symbol: string; tf: string; ev: Tgf3Event }) {
    const arrow = ev.dir > 0 ? '▲' : '▼';
    const title = `RSI 3 ${arrow} ${ev.label}: ${symbol.replace(/USDT$/, '')} ${TF_LABEL[tf] ?? tf}`;
    const text = `Trend Gücü + Filtre · RSI 3, ${TF_LABEL[tf] ?? tf} kapanış ${px(ev.price)}. Stop şarttır. Yatırım tavsiyesi değildir.`;
    const toast = document.createElement('div');
    toast.className = `toast ${ev.dir > 0 ? 'up' : 'down'}`;
    toast.dataset.sym = `${symbol}|${tf}`;
    toast.setAttribute('role', 'alert');
    toast.innerHTML = `<b>${title}</b><span>${text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
    document.getElementById('toasts')?.prepend(toast);
    try {
      if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${title}`, { body: text, tag: `fettah-rsi3-${symbol}-${tf}` });
    } catch {
      // the card and the tune already said it
    }
  }
}
