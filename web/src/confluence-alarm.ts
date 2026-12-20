// Çoklu onay alarmı: in the background, for the most traded pairs on 15m, 1h and 4h, asks five
// sources which way they point and rings when enough of them agree with BTCUSDT.P's trend:
//   BTC trend (EMA50/200 on the same timeframe, the anchor; it must agree)
//   Trend Gücü + Filtre current trend
//   3. Dalga start / confirmation
//   Pulse Setups open trade
//   EW Radar count direction (unbroken, score >= minScore)
// It rings when a pair reaches the threshold (default 4 of 5, BTC included) on a scan where it did
// not have it before; the first scan only learns. Stronger than any single alarm: tune plays twice.

import { candles, positioning } from './api';
import { EWR, TGF, elliottRadar, setupsStrategy, trendPowerFilter } from './indicators';
import type { Market } from './market';
import { playMelody } from './melody';
import { load, save } from './storage';
import { flowOn } from './studies';
import { btcTrend, wave3Start } from './wave3';

const TFS = ['15m', '1h', '4h'] as const;
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s' };
const PAIRS = 30;
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));

export const confluenceLabel = () => (load('cfAlarm', true) ? '🔔 Çoklu onay alarmı açık' : '🔕 Çoklu onay alarmı kapalı');
export const confluenceMin = () => Math.min(5, Math.max(2, load('cfMin', 4)));

interface Hit { key: string; symbol: string; tf: string; dir: 1 | -1; agree: string[]; price: number }

export class ConfluenceAlarm {
  private readonly market: Market;
  private running = false;
  /** pairs that met the threshold on the previous scan, symbol|tf|dir */
  private had = new Set<string>(load<string[]>('cfAlarm.had', []));
  private learning = load<string[] | null>('cfAlarm.had', null) === null;
  private audio: AudioContext | null = null;

  constructor(market: Market) {
    this.market = market;
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.cf-alarm');
      if (btn) {
        const on = !load('cfAlarm', true);
        save('cfAlarm', on);
        btn.textContent = confluenceLabel();
        if (on) { this.chime(1); void this.scan(); }
      }
    });
    document.addEventListener('change', (e) => {
      const sel = e.target as HTMLSelectElement;
      if (sel.classList?.contains('cf-min')) { save('cfMin', Number(sel.value)); void this.scan(); }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 55_000);
    setInterval(() => void this.scan(), 5 * 60_000);
  }

  async scan() {
    if (this.running || !load('cfAlarm', true)) return;
    const symbols = [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, PAIRS).map((r) => r.symbol);
    if (!symbols.length) return;
    this.running = true;
    const need = confluenceMin();
    const tgfCfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) };
    const btc: Record<string, 1 | -1 | 0> = {};
    await Promise.all(TFS.map(async (tf) => {
      try { btc[tf] = btcTrend((await candles('BTCUSDT', tf, 300)).slice(0, -1)); } catch { btc[tf] = 0; }
    }));
    const jobs = symbols.flatMap((symbol) => TFS.map((tf) => ({ symbol, tf })));
    const now = new Set<string>();
    const hits: Hit[] = [];
    let failed = 0;
    const total = jobs.length;
    const next = async (): Promise<void> => {
      const job = jobs.shift();
      if (!job) return;
      const dir = btc[job.tf];
      if (dir) {
        try {
          const [all, flow] = await Promise.all([candles(job.symbol, job.tf, 1000), positioning(job.symbol, job.tf)]);
          const bars = all.slice(0, -1);
          const recent = bars.slice(-300);
          const agree = ['BTC trendi'];
          if (trendPowerFilter(bars, tgfCfg).last.dir === dir) agree.push('Trend Gücü');
          const w3 = wave3Start(recent);
          if (w3 && w3.dir === dir) agree.push(`3. Dalga ${w3.stage}`);
          const open = setupsStrategy(bars, flowOn(bars, flow), load('planScale', false)).open;
          if (open && open.dir === dir) agree.push('Pulse Setup');
          const ew = elliottRadar(recent, EWR);
          if (ew.type !== 'NONE' && !ew.broken && ew.score >= EWR.minScore && (ew.dir >= 0 ? 1 : -1) === dir) agree.push('EW Radar');
          if (agree.length >= need) {
            const key = `${job.symbol}|${job.tf}|${dir}`;
            now.add(key);
            if (!this.had.has(key)) hits.push({ key, symbol: job.symbol, tf: job.tf, dir, agree, price: bars.at(-1)!.close });
          }
        } catch {
          failed++;
        }
      }
      return next();
    };
    await Promise.all([next(), next(), next(), next()]);
    this.running = false;
    // a scan that mostly failed (network down) would make everything look new next time
    if (failed > total / 2) return;
    this.had = now;
    save('cfAlarm.had', [...now]);
    if (this.learning) { this.learning = false; return; }
    if (hits.length) this.ring(hits.sort((a, b) => b.agree.length - a.agree.length));
  }

  private ring(hits: Hit[]) {
    const toasts = document.getElementById('toasts');
    for (const h of hits.slice(0, 5)) {
      const text = `⭐ Çoklu onay ${h.agree.length}/5: ${h.symbol.replace(/USDT$/, '')} ${LABEL[h.tf]} ${h.dir > 0 ? '▲ AL' : '▼ SAT'}`;
      const detail = `${h.agree.join(' + ')} · fiyat ${fmt(h.price)}`;
      if (toasts) {
        const toast = document.createElement('div');
        toast.className = `toast ${h.dir > 0 ? 'up' : 'down'}`;
        toast.dataset.sym = h.symbol;
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `<b>${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        toasts.prepend(toast);
      }
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Pulse · ${text}`, { body: detail, tag: `pulse-cf-${h.key}`, requireInteraction: true });
      } catch {
        // the toast and the tune already said it
      }
    }
    if (hits.length > 5 && toasts) {
      const more = document.createElement('div');
      more.className = 'toast';
      more.innerHTML = `<b>+${hits.length - 5} çoklu onay daha</b><span>BTC yönünde</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(more);
    }
    this.chime(hits[0].dir);
  }

  /** The usual tune twice: this alarm should stand out from the single ones. */
  private chime(dir: number) {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
      const audio = this.audio;
      playMelody(audio, dir, 1);
      setTimeout(() => playMelody(audio, dir, 1), 900);
    } catch {
      // no audio available
    }
  }
}
