// Alarm of the MACD crossing (18.12, user's request): the coin on the chart from 15m to 1d, BTC, ETH and SOL on 1h, 4h and 1d; every
// 2 minutes, closed candles only, and only while the crossing is fresh. The card says how often that kind of crossing went its way.

import { candles } from './api';
import { crossText, crossTitle, macdPro, type MacdCross } from './macd-pro';
import { MACD_OLCUM } from './macd-olcum';
import { playSoft } from './melody';
import { load, save } from './storage';

const OPEN: Record<string, number> = { '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14400, '1d': 86400 }, MAIN = ['1h', '4h', '1d'];
const LABEL: Record<string, string> = { '15m': '15dk', '30m': '30dk', '1h': '1s', '2h': '2s', '4h': '4s', '1d': '1g' };
const FRESH = 12 * 60;
export const macdAlarmLabel = () => (load('macdAlarm', true) ? '🔔 MACD kesişim alarmı açık' : '🔕 MACD kesişim alarmı kapalı');

export function macdOdds(tf: string, c: MacdCross) {
  const m = MACD_OLCUM[tf]?.[c.dir > 0 ? (c.deep ? 'upDeep' : 'up') : c.deep ? 'downDeep' : 'down'];
  if (!m) return '';
  const gain = m.hit - m.base;
  return `Geçmişte 12 mum sonra %${m.hit} bu yöndeydi (her zamanki %${m.base}): ${gain >= 5 ? 'biraz daha iyi' : gain <= -5 ? 'daha kötü, dikkat' : 'tek başına yön göstermez'}.`;
}

export class MacdAlarm {
  private readonly open: () => string;
  private running = false;
  private readonly seen = new Set<string>(load<string[]>('macdAlarm.seen', []));
  private audio: AudioContext | null = null;

  constructor(open: () => string) {
    this.open = open;
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.macd-alarm');
      if (!btn) return;
      const on = !load('macdAlarm', true);
      save('macdAlarm', on);
      btn.textContent = macdAlarmLabel();
      if (on) { this.chime(1); void this.scan(); }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 50_000);
    setInterval(() => void this.scan(), 2 * 60_000);
  }

  async scan() {
    if (this.running || !load('macdAlarm', true)) return;
    this.running = true;
    const shown = this.open(), hits: Array<{ symbol: string; tf: string; c: MacdCross }> = [];
    for (const symbol of new Set([shown, 'BTCUSDT', 'ETHUSDT', 'SOLUSDT'])) for (const tf of !symbol ? [] : symbol === shown ? Object.keys(OPEN) : MAIN) {
      try {
        const bars = (await candles(symbol, tf, 1000, true)).slice(0, -1), last = bars.length - 1, c = macdPro(bars).crosses.at(-1);
        if (!c || c.i !== last || Date.now() / 1000 - (bars[last].time + OPEN[tf]) > FRESH) continue;
        const key = `${symbol}|${tf}|${bars[last].time}`;
        if (!this.seen.has(key)) { this.seen.add(key); hits.push({ symbol, tf, c }); }
      } catch {
        // tried again in two minutes
      }
    }
    this.running = false;
    if (!hits.length) return;
    save('macdAlarm.seen', [...this.seen].slice(-200));
    const box = document.getElementById('toasts');
    for (const { symbol, tf, c } of hits.slice(0, 5)) {
      const title = `${crossTitle(c)}: ${symbol.replace(/USDT$/, '')} ${LABEL[tf]}`, text = `${crossText(c)} ${macdOdds(tf, c)}`, toast = document.createElement('div');
      toast.className = `toast ${c.dir > 0 ? 'up' : 'down'}`;
      toast.dataset.macd = `${symbol}|${tf}`;
      toast.setAttribute('role', 'alert');
      toast.innerHTML = `<b>${title}</b><span>${text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      box?.prepend(toast);
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${title}`, { body: text, tag: `fettah-macd-${symbol}-${tf}` });
      } catch {
        // the card and the tune already said it
      }
    }
    this.chime(hits[0].c.dir);
  }

  private chime(dir: number) {
    try { this.audio ??= new AudioContext(); void this.audio.resume(); playSoft(this.audio, dir); } catch { /* no audio available */ }
  }
}
