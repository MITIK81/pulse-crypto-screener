// SMC alarmı (17.12, user's request): structure break (BOS/CHoCH) + pullback into an order block in the
// same direction, an overlapping unfilled FVG counts as extra strength. In the background, every 5 minutes,
// the 30 highest volume pairs on 15m, 1h and 4h, BTC trend filter like the other alarms. Rings when the
// last CLOSED candle is the first touch of the block. Each touch rings once (pulse.smc.seen); first scan learns.

import { candles } from './api';
import { atr, fairValueGaps, structure, type Bar } from './indicators';
import type { Market } from './market';

import { load, save } from './storage';
import { btcTrend } from './wave3';
import { focusSignal } from './focus-signal';
import { confirm, passes, playTriple, type Confirm } from './confirm';
import { setupFlash } from './setup-fx';

const TFS = ['15m', '1h', '4h'] as const;
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s' };
const PAIRS = 30;
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));

export interface SmcSetup {
  dir: 1 | -1;
  /** BOS (trend goes on) or CHoCH (trend just turned). */
  kind: string;
  fvg: boolean;
  entry: number;
  stop: number;
  t1: number;
  t2: number;
  obTop: number;
  obBottom: number;
}

/**
 * A setup on the last bar: the newest break sets the direction, the bar is the first one since the block
 * formed to dip into a live order block of that direction and close back on its far side of it.
 * Stop beyond the block by 0.25 ATR, targets 2R and 3R.
 */
export function smcSetup(bars: Bar[]): SmcSetup | null {
  if (bars.length < 60) return null;
  const { breaks, blocks } = structure(bars);
  const last = breaks.at(-1);
  if (!last) return null;
  const dir: 1 | -1 = last.bull ? 1 : -1;
  const i = bars.length - 1;
  const b = bars[i];
  const a = atr(bars, 14)[i];
  if (!a) return null;
  for (const ob of blocks.filter((z) => z.bull === last.bull && z.from < last.to).reverse()) {
    const touches = dir > 0 ? b.low <= ob.top && b.close > ob.top : b.high >= ob.bottom && b.close < ob.bottom;
    if (!touches) continue;
    // first touch since the break: no earlier bar after the break reached the block
    let earlier = false;
    for (let k = last.to + 1; k < i; k++) if (dir > 0 ? bars[k].low <= ob.top : bars[k].high >= ob.bottom) { earlier = true; break; }
    if (earlier) continue;
    const fvg = fairValueGaps(bars).some((g) => g.bull === last.bull && g.bottom <= ob.top && g.top >= ob.bottom);
    const stop = dir > 0 ? ob.bottom - 0.25 * a : ob.top + 0.25 * a;
    const risk = Math.abs(b.close - stop);
    if (risk <= 0) continue;
    return { dir, kind: last.label ?? 'BOS', fvg, entry: b.close, stop, t1: b.close + dir * 2 * risk, t2: b.close + dir * 3 * risk, obTop: ob.top, obBottom: ob.bottom };
  }
  return null;
}

export const smcLabel = () => (load('smcAlarm', true) ? '🔔 BOS + emir bloğu alarmı açık' : '🔕 BOS + emir bloğu alarmı kapalı');

interface Hit { key: string; symbol: string; tf: string; s: SmcSetup; time: number; c: Confirm }

export class SmcAlarm {
  private readonly market: Market;
  private readonly onSelect: (symbol: string, tf: string) => void;
  private running = false;
  private seen = new Set<string>(load<string[]>('smc.seen', []));
  private learning = load<string[] | null>('smc.seen', null) === null;
  private audio: AudioContext | null = null;

  constructor(market: Market, onSelect: (symbol: string, tf: string) => void) {
    this.market = market;
    this.onSelect = onSelect;
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.smc-alarm');
      if (btn) {
        const on = !load('smcAlarm', true);
        save('smcAlarm', on);
        btn.textContent = smcLabel();
        if (on) { this.chime(1); void this.scan(); }
        return;
      }
      const toast = (e.target as HTMLElement).closest<HTMLElement>('.toast[data-smc]');
      if (toast && !(e.target as HTMLElement).closest('.toast-x')) { const [s, tf] = toast.dataset.smc!.split('|'); this.onSelect(s, tf); }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 130_000);
    setInterval(() => void this.scan(), 5 * 60_000);
  }

  async scan() {
    if (this.running || !load('smcAlarm', true)) return;
    const symbols = [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, PAIRS).map((r) => r.symbol);
    if (!symbols.length) return;
    this.running = true;
    const jobs = symbols.flatMap((symbol) => TFS.map((tf) => ({ symbol, tf })));
    const total = jobs.length;
    const hits: Hit[] = [];
    let failed = 0;
    const btc: Record<string, number> = {};
    for (const tf of TFS) {
      try { btc[tf] = btcTrend((await candles('BTCUSDT', tf, 300)).slice(0, -1)); } catch { btc[tf] = 0; }
    }
    const next = async (): Promise<void> => {
      const job = jobs.shift();
      if (!job) return;
      try {
        const bars = (await candles(job.symbol, job.tf, 300)).slice(0, -1); // closed candles only
        const s = smcSetup(bars);
        if (s && s.dir === btc[job.tf]) {
          const key = `${job.symbol}|${job.tf}|${bars.at(-1)!.time}`;
          if (!this.seen.has(key)) {
            this.seen.add(key);
            const c = await confirm(job.symbol, job.tf, s.dir, bars);
            if (passes(c)) hits.push({ key, symbol: job.symbol, tf: job.tf, s, time: Number(bars.at(-1)!.time), c });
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
    save('smc.seen', [...this.seen].slice(-400));
    if (this.learning) { this.learning = false; return; }
    if (hits.length) this.ring(hits.sort((a, b) => Number(b.s.fvg) - Number(a.s.fvg)));
  }

  private ring(hits: Hit[]) {
    const toasts = document.getElementById('toasts');
    for (const h of hits.slice(0, 5)) {
      const s = h.s;
      const text = `🧱 ${s.kind} + emir bloğu${s.fvg ? ' + FVG ★' : ''}: ${h.symbol.replace(/USDT$/, '')} ${LABEL[h.tf]} ${s.dir > 0 ? '▲ AL' : '▼ SAT'}`;
      const detail = `giriş ${fmt(s.entry)} · stop ${fmt(s.stop)} · H1 ${fmt(s.t1)} · H2 ${fmt(s.t2)}`;
      if (toasts) {
        const toast = document.createElement('div');
        toast.className = `toast ${s.dir > 0 ? 'up' : 'down'}${h.c.all ? ' triple' : ''}`;
        toast.dataset.smc = `${h.symbol}|${h.tf}`;
        toast.addEventListener('click', (e) => {
          if ((e.target as HTMLElement).closest('.toast-x')) return;
          focusSignal({ time: h.time, close: s.entry, dir: s.dir, label: s.kind, entry: s.entry, stop: s.stop, targets: [s.t1, s.t2] }, ['ob', 'ms', 'fvg']);
        });
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `<b>${h.c.all ? '★★★ ' : ''}${text}</b><span>${detail}</span><span class="confirm-line">${h.c.text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        toasts.prepend(toast);
      }
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`FETTAH · ${text}`, { body: detail, tag: `pulse-smc-${h.key}` });
      } catch {
        // the toast and the tune already said it
      }
    }
    if (hits.length > 5 && toasts) {
      const more = document.createElement('div');
      more.className = 'toast';
      more.innerHTML = `<b>+${hits.length - 5} emir bloğu kurulumu daha</b><span>15dk/1s/4s</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(more);
    }
    const best = hits.find((h) => h.c.all);
    if (best) setupFlash(`${best.symbol.replace(/USDT$/, '')} · ${LABEL[best.tf]} · ${best.s.dir > 0 ? 'LONG' : 'SHORT'}`, `${best.s.kind} + emir bloğu${best.s.fvg ? ' + FVG' : ''} · giriş ${fmt(best.s.entry)} · stop ${fmt(best.s.stop)} · H1 ${fmt(best.s.t1)}`, best.s.dir, 'triple', '★★★ ÜÇLÜ TEYİT ★★★', ['BTC ✓', 'Üst TF ✓', 'Hacim ✓']);
    this.chime(hits[0].s.dir);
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
