// Alarm of the RSI 7 copy of Trend Gücü + Filtre (18.12, user's request; widened 19.12): AL/SAT trend flips and DİP AL / TEPE SAT
// labels on the 2h, 4h and daily charts, for the 50 most-traded USDT perpetuals. Measured on the daily chart only, where the copy
// stayed ahead after costs (+0.17R over 842 labels); the shorter charts were not measured. Switch: the AL/SAT menu.

import { candles } from './api';
import { playCustom } from './custom-sound';
import { px } from './format';
import { TGF, trendPowerFilter, type Bar } from './indicators';
import { playSoft } from './melody';
import { load, save } from './storage';

export const TGF7_TFS: Array<[string, number]> = [['2h', 7200], ['4h', 14_400], ['1d', 86_400]];
export const TGF7_COINS = 50;
const TF_LABEL: Record<string, string> = { '2h': '2s', '4h': '4s', '1d': '1g' };
export const tgf7On = () => load('tgf7Alarm', true);

export type Tgf7Event = { label: string; dir: 1 | -1; time: number; price: number };

/** Labels on the last of these closed candles: AL/SAT trend flips and DİP AL / TEPE SAT signals (RSI 7). */
export function sonEtiketler(closed: Bar[], settings = TGF): Tgf7Event[] {
  if (!closed.length) return [];
  const r = trendPowerFilter(closed, { ...settings, rsiLen: 7 }), n = closed.length - 1, last = closed[n];
  const out: Tgf7Event[] = [];
  const flip = r.trendFlips.at(-1);
  if (flip && flip.i === n) out.push({ label: flip.dir > 0 ? 'AL' : 'SAT', dir: flip.dir, time: last.time, price: last.close });
  for (const s of r.signals) if (s.i === n) out.push({ label: s.dir > 0 ? 'DİP AL' : 'TEPE SAT', dir: s.dir, time: last.time, price: last.close });
  return out;
}

export class Tgf7Alarm {
  private readonly busiest: () => string[];
  private readonly seen = new Set<string>(load<string[]>('tgf7Alarm.seen', []));
  private running = false;
  private audio: AudioContext | null = null;

  constructor(busiest: () => string[]) {
    this.busiest = busiest;
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 110_000);
    setInterval(() => void this.scan(), 300_000);
  }

  async scan() {
    if (this.running || !tgf7On()) return;
    this.running = true;
    const learning = !load('tgf7Alarm.init', false);
    const cfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) }, fresh: Array<{ symbol: string; tf: string; ev: Tgf7Event }> = [];
    const coins = this.busiest().filter(Boolean).slice(0, TGF7_COINS);
    const found: Array<{ symbol: string; tf: string; label: string; dir: 1 | -1; price: number; time: number }> = [];
    let failed = 0;
    for (const symbol of coins) {
      for (const [tf, sec] of TGF7_TFS) {
        try {
          const now = Date.now() / 1000;
          const closed = (await candles(symbol, tf, 300)).filter((b) => b.time + sec <= now);
          for (const ev of sonEtiketler(closed, cfg)) {
            const key = `${symbol}|${tf}|${ev.time}|${ev.label}`;
            // a label older than two candles belongs to a coin whose candles stopped
            if (now - ev.time > 2 * sec) continue;
            found.push({ symbol, tf, label: ev.label, dir: ev.dir, price: ev.price, time: ev.time });
            if (this.seen.has(key)) continue;
            this.seen.add(key);
            if (!learning) fresh.push({ symbol, tf, ev });
          }
        } catch {
          failed++;
          // tried again in five minutes
        }
      }
    }
    this.running = false;
    if (failed > coins.length * TGF7_TFS.length / 2) return; // mostly failed: do not learn from a broken scan
    save('tgf7Alarm.seen', [...this.seen].slice(-1000));
    save('tgf7Alarm.last', { at: Date.now(), coins: coins.length, items: found.slice(0, 200) });
    document.dispatchEvent(new Event('tgf7-scan'));
    if (learning) { save('tgf7Alarm.init', true); return; }
    if (!fresh.length) return;
    for (const f of fresh.slice(0, 5)) this.show(f);
    const up = fresh[0].ev.dir > 0;
    void playCustom(up ? 'tgf-al' : 'tgf-sat').then((played) => {
      if (played) return;
      try { this.audio ??= new AudioContext(); void this.audio.resume(); playSoft(this.audio, fresh[0].ev.dir); } catch { /* no audio available */ }
    });
  }

  private show({ symbol, tf, ev }: { symbol: string; tf: string; ev: Tgf7Event }) {
    const arrow = ev.dir > 0 ? '▲' : '▼';
    const title = `RSI 7 ${arrow} ${ev.label}: ${symbol.replace(/USDT$/, '')} ${TF_LABEL[tf] ?? tf}`;
    const text = `Trend Gücü + Filtre · RSI 7, ${TF_LABEL[tf] ?? tf} kapanış ${px(ev.price)}. Stop şarttır. Yatırım tavsiyesi değildir.`;
    const toast = document.createElement('div');
    toast.className = `toast ${ev.dir > 0 ? 'up' : 'down'}`;
    toast.dataset.sym = `${symbol}|${tf}`;
    toast.setAttribute('role', 'alert');
    toast.innerHTML = `<b>${title}</b><span>${text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
    document.getElementById('toasts')?.prepend(toast);
    try {
      if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${title}`, { body: text, tag: `fettah-rsi7-${symbol}-${tf}` });
    } catch {
      // the card and the tune already said it
    }
  }
}
