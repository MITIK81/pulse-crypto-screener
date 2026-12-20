// Fonlama ve OI uyarısı: two things the price alone does not show, for the most traded pairs.
//  1. Extreme funding (Binance, percent per 8 h): >= +0.05% longs are crowded and paying,
//     <= -0.05% shorts are; crowded sides tend to get squeezed. Read from the live feed.
//  2. Price against open interest on the last 4 closed hours (1h candles + Binance OI history):
//     price up >= 1.5% while OI falls >= 2%  -> weak rise, shorts closing rather than new longs;
//     price down >= 1.5% while OI falls >= 2% -> weak fall, longs closing rather than new shorts;
//     price up >= 1.5% while OI rises >= 4%  -> strong rise on new longs (fuel, but crowding);
//     price down >= 1.5% while OI rises >= 4% -> strong fall on new shorts.
// Each warning rings once per funding period (8 h) or per 4-hour window; the first scan learns.

import { candles, positioning } from './api';
import type { Market } from './market';
import { playRobot } from './melody';
import { load, save } from './storage';

export const FLOW_RULE = { funding: 0.05, hours: 4, price: 1.5, oiDrop: 2, oiRise: 4 };
const PAIRS = 30;

export type FlowKind = 'fundHigh' | 'fundLow' | 'weakUp' | 'weakDown' | 'strongUp' | 'strongDown';
export const FLOW_TEXT: Record<FlowKind, { title: string; hint: string; dir: 1 | -1 }> = {
  fundHigh: { title: 'Aşırı pozitif fonlama', hint: 'longlar kalabalık ve ödüyor, long sıkışması riski', dir: -1 },
  fundLow: { title: 'Aşırı negatif fonlama', hint: 'shortlar kalabalık ve ödüyor, short sıkışması riski', dir: 1 },
  weakUp: { title: 'Zayıf yükseliş', hint: 'fiyat çıkıyor ama OI düşüyor: short kapanışı, yeni alıcı yok', dir: -1 },
  weakDown: { title: 'Zayıf düşüş', hint: 'fiyat düşüyor ama OI düşüyor: long kapanışı, yeni satıcı yok', dir: 1 },
  strongUp: { title: 'Güçlü yükseliş', hint: 'fiyat ve OI birlikte çıkıyor: yeni longlar giriyor', dir: 1 },
  strongDown: { title: 'Güçlü düşüş', hint: 'fiyat düşerken OI artıyor: yeni shortlar giriyor', dir: -1 },
};

/** Price change and OI change in percent over the same hours: which warning, if any. */
export function classifyFlow(pricePct: number, oiPct: number): FlowKind | null {
  const { price, oiDrop, oiRise } = FLOW_RULE;
  if (pricePct >= price && oiPct <= -oiDrop) return 'weakUp';
  if (pricePct <= -price && oiPct <= -oiDrop) return 'weakDown';
  if (pricePct >= price && oiPct >= oiRise) return 'strongUp';
  if (pricePct <= -price && oiPct >= oiRise) return 'strongDown';
  return null;
}

export const flowAlarmLabel = () => (load('flowAlarm', true) ? '🔔 Fonlama/OI uyarısı açık' : '🔕 Fonlama/OI uyarısı kapalı');

interface Hit { key: string; symbol: string; kind: FlowKind; detail: string }

export class FlowAlarm {
  private readonly market: Market;
  private running = false;
  private seen = new Set<string>(load<string[]>('flowAlarm.seen', []));
  private learning = load<string[] | null>('flowAlarm.seen', null) === null;
  private audio: AudioContext | null = null;

  constructor(market: Market) {
    this.market = market;
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.flow-alarm');
      if (!btn) return;
      const on = !load('flowAlarm', true);
      save('flowAlarm', on);
      btn.textContent = flowAlarmLabel();
      if (on) { this.chime(1); void this.scan(); }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 70_000);
    setInterval(() => void this.scan(), 5 * 60_000);
  }

  async scan() {
    if (this.running || !load('flowAlarm', true)) return;
    const rows = [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, PAIRS);
    if (!rows.length) return;
    this.running = true;
    const hits: Hit[] = [];
    const fundWindow = Math.floor(Date.now() / (8 * 3600_000));
    const flowWindow = Math.floor(Date.now() / (FLOW_RULE.hours * 3600_000));
    for (const r of rows) {
      if (r.funding === null) continue;
      const kind: FlowKind | null = r.funding >= FLOW_RULE.funding ? 'fundHigh' : r.funding <= -FLOW_RULE.funding ? 'fundLow' : null;
      if (kind) hits.push({ key: `${r.symbol}|${kind}|${fundWindow}`, symbol: r.symbol, kind, detail: `fonlama %${r.funding.toFixed(4)} / 8s` });
    }
    let failed = 0;
    const queue = [...rows];
    const next = async (): Promise<void> => {
      const r = queue.shift();
      if (!r) return;
      try {
        const [all, pos] = await Promise.all([candles(r.symbol, '1h', 1000), positioning(r.symbol, '1h')]);
        const bars = all.slice(0, -1);
        const end = bars.at(-1);
        const start = bars.at(-1 - FLOW_RULE.hours);
        const oi = pos.openInterest;
        const oiAt = (t: number) => { let v: number | null = null; for (const p of oi) if (p.time <= t) v = p.value; return v; };
        if (end && start) {
          const oiStart = oiAt(start.time * 1000 + 3600_000);
          const oiEnd = oiAt(end.time * 1000 + 3600_000);
          if (oiStart && oiEnd) {
            const pricePct = ((end.close - start.close) / start.close) * 100;
            const oiPct = ((oiEnd - oiStart) / oiStart) * 100;
            const kind = classifyFlow(pricePct, oiPct);
            if (kind) hits.push({ key: `${r.symbol}|${kind}|${flowWindow}`, symbol: r.symbol, kind, detail: `son ${FLOW_RULE.hours} saat: fiyat ${pricePct >= 0 ? '+' : ''}${pricePct.toFixed(1)}%, OI ${oiPct >= 0 ? '+' : ''}${oiPct.toFixed(1)}%` });
          }
        }
      } catch {
        failed++;
      }
      return next();
    };
    await Promise.all([next(), next()]);
    this.running = false;
    if (failed > rows.length / 2) return;
    const fresh = hits.filter((h) => !this.seen.has(h.key));
    for (const h of hits) this.seen.add(h.key);
    save('flowAlarm.seen', [...this.seen].slice(-400));
    if (this.learning) { this.learning = false; return; }
    if (fresh.length) this.ring(fresh);
  }

  private ring(hits: Hit[]) {
    const toasts = document.getElementById('toasts');
    for (const h of hits.slice(0, 5)) {
      const k = FLOW_TEXT[h.kind];
      const text = `${k.title}: ${h.symbol.replace(/USDT$/, '')}`;
      const detail = `${h.detail} · ${k.hint}`;
      if (toasts) {
        const toast = document.createElement('div');
        toast.className = `toast ${k.dir > 0 ? 'up' : 'down'}`;
        toast.dataset.sym = h.symbol;
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `<b>${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        toasts.prepend(toast);
      }
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Pulse · ${text}`, { body: detail, tag: `pulse-flow-${h.key}` });
      } catch {
        // the toast and the sound already said it
      }
    }
    if (hits.length > 5 && toasts) {
      const more = document.createElement('div');
      more.className = 'toast';
      more.innerHTML = `<b>+${hits.length - 5} fonlama/OI uyarısı daha</b><span>ilk 30 coin</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(more);
    }
    this.chime(FLOW_TEXT[hits[0].kind].dir);
  }

  private chime(dir: number) {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
      playRobot(this.audio, dir > 0, 0.7);
    } catch {
      // no audio available
    }
  }
}
