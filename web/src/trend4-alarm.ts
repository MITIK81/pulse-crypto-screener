// Alarms of the four trend indicators (19.12, user's request: each with its own on/off button). All start switched off.
// Every 5 minutes, closed candles, each indicator only on the timeframe it was measured best on.

import { candles } from './api';
import { TRADFI } from './btc-signal';
import { STABLE } from './divalarm';
import type { Market } from './market';
import { playMelody } from './melody';
import { load, save } from './storage';
import { sonSinyal, type Sinyal, type Trend4Id } from './trend4';

export const T4: { id: Trend4Id; key: string; name: string; icon: string; tf: string; tfAd: string; bars: number }[] = [
  { id: 'emas', key: 'emasAlarm', name: 'EMA şeridi', icon: '🎗', tf: '1h', tfAd: '1s', bars: 1000 },
];
const PAIRS = 25;
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));
const label = (a: (typeof T4)[number]) => `${load(a.key, false) ? '🔔' : '🔕'} ${a.name} ${a.tfAd} alarmı ${load(a.key, false) ? 'açık' : 'kapalı'}`;

export const trend4Html = () => `<fieldset class="tgf-set"><legend>Trend indikatörleri · alarmlar</legend>${T4.map((a) => `<button type="button" class="t4-alarm" data-t4="${a.id}" title="Hacme göre ilk ${PAIRS} coin, ${a.tfAd} grafik, kapanmış mum, 5 dakikada bir">${label(a)}</button>`).join(' ')}</fieldset>`;

export const t4Baslik = (a: (typeof T4)[number], symbol: string, dir: number) => `${a.icon} ${a.name} ${dir > 0 ? '▲ AL' : a.id === 'dtt' ? '▼ ÇIK' : '▼ SAT'}: ${symbol.replace(/USDT$/, '')} ${a.tfAd}`;

export class Trend4Alarm {
  private running = false;
  private again = false;
  private audio: AudioContext | null = null;

  private readonly market: Market;

  constructor(market: Market) {
    this.market = market;
    // the alarm page takes a missing key for "on"
    for (const a of T4) if (load<boolean | null>(a.key, null) === null) save(a.key, false);
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.t4-alarm');
      const a = btn && T4.find((x) => x.id === btn.dataset.t4);
      if (!btn || !a) return;
      const on = !load(a.key, false);
      save(a.key, on);
      btn.textContent = label(a);
      // what happened while it was off is old news: the next scan only learns
      save(`t4.seen.${a.id}`, null);
      if (on) { this.chime(1); void this.scan(); }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 110_000);
    setInterval(() => void this.scan(), 5 * 60_000);
  }

  async scan() {
    if (this.running) { this.again = true; return; }
    const active = T4.filter((a) => load(a.key, false));
    const symbols = [...this.market.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, PAIRS).map((r) => r.symbol);
    if (!active.length || !symbols.length) return;
    this.running = true;
    try {
      for (const a of active) {
        const seen = load<string[] | null>(`t4.seen.${a.id}`, null), keys: string[] = [], hits: { symbol: string; s: Sinyal }[] = [];
        let failed = 0;
        for (const symbol of symbols) {
          try {
            const bars = (await candles(symbol, a.tf, a.bars)).slice(0, -1), s = sonSinyal(a.id, bars);
            if (!s) continue;
            const key = `${symbol}|${bars.at(-1)!.time}|${s.dir}`;
            if (seen?.includes(key)) continue;
            keys.push(key); hits.push({ symbol, s });
          } catch { failed++; }
        }
        // switched off meanwhile, or the exchange did not answer: nothing is learnt and nothing rings
        if (!load(a.key, false) || failed > symbols.length / 2) continue;
        save(`t4.seen.${a.id}`, [...(seen ?? []), ...keys].slice(-200));
        if (seen && hits.length) this.ring(a, hits);
      }
    } finally {
      this.running = false;
      if (this.again) { this.again = false; void this.scan(); }
    }
  }

  private ring(a: (typeof T4)[number], hits: { symbol: string; s: Sinyal }[]) {
    const box = document.getElementById('toasts');
    for (const { symbol, s } of hits.slice(0, 5)) {
      const text = t4Baslik(a, symbol, s.dir);
      const detail = `${s.detay} · kapanış ${fmt(s.price)}${s.stop ? ` · stop ${fmt(s.stop)}` : ''}${s.target ? ` · hedef ${fmt(s.target)}` : ''}`;
      const toast = document.createElement('div');
      toast.className = `toast ${s.dir > 0 ? 'up' : 'down'}`;
      toast.dataset.t4c = `${symbol}|${a.tf}`;
      toast.setAttribute('role', 'alert');
      toast.innerHTML = `<b>${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      box?.prepend(toast);
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${text}`, { body: detail, tag: `t4-${a.id}-${symbol}` });
      } catch { /* the toast already said it */ }
    }
    if (hits.length > 5) box?.insertAdjacentHTML('afterbegin', `<div class="toast"><b>+${hits.length - 5} ${a.name} daha</b><span>${a.tfAd}</span><button type="button" class="toast-x" aria-label="Kapat">×</button></div>`);
    this.chime(hits[0].s.dir);
  }

  private chime(dir: number) {
    try { this.audio ??= new AudioContext(); void this.audio.resume(); playMelody(this.audio, dir, 1); } catch { /* no audio */ }
  }
}
