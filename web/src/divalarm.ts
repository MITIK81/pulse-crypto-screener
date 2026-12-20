// RSI uyumsuzluk: çoklu zaman dilimi + alarm (16.12, user's request). Uses the chart's own
// `divergences()` (RSI 14, pivots 3 bars each side, regular divergences only):
//   Boğa = price makes a lower low while RSI makes a higher low  → possible turn up
//   Ayı  = price makes a higher high while RSI makes a lower high → possible turn down
// A divergence is known 3 bars after its second pivot; `latestDivergence` gives the newest one and
// how many closed bars ago it was confirmed, plus a MACD check. The alarm scans the 30 most traded
// non-stablecoin pairs on 5m/15m/30m/1h/4h/1d
// every 5 minutes and rings for a divergence confirmed on the last closed candle; each rings once.

import { candles } from './api';
import { divergences, macd, rsi, type Bar } from './indicators';
import type { Market } from './market';
import { playMelody } from './melody';
import { load, save } from './storage';
import { btcTrend } from './wave3';
import { teknikYorum } from './yorum';

const WIDTH = 3; // the pivot width divergences() uses
export const DIV_TFS = ['5m', '15m', '30m', '1h', '4h', '1d'] as const;
const TFS = DIV_TFS;
export const DIV_LABEL: Record<string, string> = { '5m': '5dk', '15m': '15dk', '30m': '30dk', '1h': '1s', '4h': '4s', '1d': '1g' };
const LABEL = DIV_LABEL;
// stablecoins barely move: no divergence worth trading there
export const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD)USDT$/;
const PAIRS = 20;
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));

export interface DivInfo { macdOk: boolean; bull: boolean; from: number; to: number; ago: number; rsiFrom: number; rsiTo: number; priceFrom: number; priceTo: number }

/** The newest divergence on closed bars and how many bars ago it became known. */
export function latestDivergence(bars: Bar[]): DivInfo | null {
  const segs = divergences(bars);
  if (!segs.length) return null;
  const s = segs.reduce((a, b) => (b.to > a.to ? b : a));
  const closes = bars.map((b) => b.close);
  const r = rsi(closes, 14);
  // MACD teyidi: at the confirming bar the histogram turns the divergence's way, or the MACD line
  // diverges from price too (higher low / lower high between the same two pivots)
  const m = macd(closes), c = Math.min(bars.length - 1, s.to + WIDTH);
  const h0 = m.hist[c] ?? 0, h1 = m.hist[c - 1] ?? 0;
  const turn = s.bull ? h0 > h1 : h0 < h1;
  const lf = m.line[s.from], lt = m.line[s.to];
  const both = lf != null && lt != null && (s.bull ? lt > lf : lt < lf);
  return { macdOk: turn || both, bull: !!s.bull, from: s.from, to: s.to, ago: bars.length - 1 - (s.to + WIDTH), rsiFrom: r[s.from] ?? 0, rsiTo: r[s.to] ?? 0, priceFrom: s.fromPrice, priceTo: s.toPrice };
}

export interface DivRow { symbol: string; tf: string; d: DivInfo; price: number; note?: string }
/** the last scan: divergences confirmed within the last 3 closed candles, for the list in the menu */
export const divState: { rows: DivRow[]; at: number; failed: number; total: number; btc: Record<string, number> } = { rows: [], at: 0, failed: 0, total: 0, btc: {} };
export function divListHtml(): string {
  if (!divState.at) return '<div class="div-list"><small>İlk tarama açılıştan ~2,5 dk sonra başlar; borsa yoğunsa birkaç dakika sürebilir.</small></div>';
  const rows = divState.rows.slice(0, 40).map((r) =>
    `<button type="button" class="div-row ${r.d.bull ? 'up' : 'down'}" data-div="${r.symbol}|${r.tf}"><b>${r.symbol.replace(/USDT$/, '')}</b> ${LABEL[r.tf]} ${r.d.bull ? '▲ boğa' : '▼ ayı'} · RSI ${r.d.rsiFrom.toFixed(0)}→${r.d.rsiTo.toFixed(0)} · MACD ${r.d.macdOk ? '✓' : '✗'} · ${r.d.ago} mum önce${r.note ? `<small class="div-note">🤖 ${r.note}</small>` : ''}</button>`).join('');
  const btc = TFS.map((tf) => `${LABEL[tf]} ${divState.btc[tf] > 0 ? '▲' : divState.btc[tf] < 0 ? '▼' : '–'}`).join(' · ');
  return `<div class="div-list"><small>BTC trendi: ${btc} — yalnız BTC ile aynı yöndekiler (▲ boğa, ▼ ayı)</small><small>Son tarama ${new Date(divState.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} · ${divState.rows.length} uyumsuzluk (son 3 mum)${divState.failed ? ` · ${divState.failed}/${divState.total} grafik alınamadı` : ''}</small>${rows}</div>`;
}

export const divAlarmLabel = () => (load('divAlarm', true) ? '🔔 RSI uyumsuzluk alarmı açık' : '🔕 RSI uyumsuzluk alarmı kapalı');

export class DivergenceAlarm {
  private readonly market: Market;
  private readonly onSelect: (symbol: string, tf: string) => void;
  private running = false;
  private seen = new Set<string>(load<string[]>('div.seen', []));
  private learning = load<string[] | null>('div.seen', null) === null;
  private audio: AudioContext | null = null;

  constructor(market: Market, onSelect: (symbol: string, tf: string) => void) {
    this.market = market;
    this.onSelect = onSelect;
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.div-alarm');
      if (btn) {
        const on = !load('divAlarm', true);
        save('divAlarm', on);
        btn.textContent = divAlarmLabel();
        if (on) { this.chime(1); void this.scan(); }
        return;
      }
      const toast = (e.target as HTMLElement).closest<HTMLElement>('.toast[data-div], .div-row');
      if (toast && !(e.target as HTMLElement).closest('.toast-x')) { const [s, tf] = toast.dataset.div!.split('|'); this.onSelect(s, tf); }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 150_000); // after the startup scans of the other alarms
    setInterval(() => void this.scan(), 5 * 60_000);
  }

  async scan() {
    if (this.running || !load('divAlarm', true)) return;
    const symbols = [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).filter((r) => !STABLE.test(r.symbol)).slice(0, PAIRS).map((r) => r.symbol);
    if (!symbols.length) return;
    this.running = true;
    const jobs = symbols.flatMap((symbol) => TFS.map((tf) => ({ symbol, tf })));
    const total = jobs.length;
    const hits: Array<{ key: string; symbol: string; tf: string; d: DivInfo; price: number }> = [];
    let failed = 0;
    const rows: DivRow[] = [];
    // BTC trend filter (user's request 16.12): only divergences that point the way BTCUSDT.P trends on
    // that timeframe (EMA50/200, same as Çoklu onay / Fırsat); a flat BTC lets nothing through
    const btc: Record<string, number> = {};
    for (const tf of TFS) {
      try { btc[tf] = btcTrend((await candles('BTCUSDT', tf, 300)).slice(0, -1)); } catch { btc[tf] = 0; }
    }
    divState.btc = btc;
    const withBtc = (tf: string, d: DivInfo) => (d.bull ? btc[tf] > 0 : btc[tf] < 0);
    const next = async (): Promise<void> => {
      const job = jobs.shift();
      if (!job) return;
      try {
        const bars = (await candles(job.symbol, job.tf, 300)).slice(0, -1);
        await new Promise((r) => setTimeout(r, 120));
        const d = latestDivergence(bars);
        if (d && d.ago <= 3 && withBtc(job.tf, d)) rows.push({ symbol: job.symbol, tf: job.tf, d, price: bars.at(-1)!.close, note: teknikYorum(bars, { dir: d.bull ? 1 : -1, btc: btc[job.tf] }) });
        if (d && d.ago === 0 && withBtc(job.tf, d)) {
          const key = `${job.symbol}|${job.tf}|${bars[d.to].time}|${d.bull ? 1 : -1}`;
          if (!this.seen.has(key)) { this.seen.add(key); hits.push({ key, symbol: job.symbol, tf: job.tf, d, price: bars.at(-1)!.close }); }
        }
      } catch {
        failed++;
      }
      return next();
    };
    // two at a time: the other scanners share the exchange's rate limit (Gate answers 429 otherwise)
    await Promise.all([next(), next()]);
    this.running = false;
    // MACD-confirmed first, then the freshest; shown even when part of the scan failed
    divState.rows = rows.sort((a, b) => Number(b.d.macdOk) - Number(a.d.macdOk) || a.d.ago - b.d.ago);
    divState.at = Date.now();
    divState.failed = failed;
    divState.total = total;
    const list = document.querySelector('.div-list');
    if (list) list.outerHTML = divListHtml();
    if (failed > total / 2) return;
    save('div.seen', [...this.seen].slice(-400));
    if (this.learning) { this.learning = false; return; }
    if (hits.length) this.ring(hits.sort((a, b) => Number(b.d.macdOk) - Number(a.d.macdOk)));
  }

  private ring(hits: Array<{ key: string; symbol: string; tf: string; d: DivInfo; price: number }>) {
    const toasts = document.getElementById('toasts');
    for (const h of hits.slice(0, 5)) {
      const text = `〰 RSI ${h.d.bull ? 'boğa' : 'ayı'} uyumsuzluğu${h.d.macdOk ? ' + MACD ✓' : ''}: ${h.symbol.replace(/USDT$/, '')} ${LABEL[h.tf]} ${h.d.bull ? '▲' : '▼'}`;
      const detail = `fiyat ${fmt(h.d.priceFrom)} → ${fmt(h.d.priceTo)}, RSI ${h.d.rsiFrom.toFixed(0)} → ${h.d.rsiTo.toFixed(0)} · şimdi ${fmt(h.price)}`;
      if (toasts) {
        const toast = document.createElement('div');
        toast.className = `toast ${h.d.bull ? 'up' : 'down'}`;
        toast.dataset.div = `${h.symbol}|${h.tf}`;
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `<b>${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        toasts.prepend(toast);
      }
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Pulse · ${text}`, { body: detail, tag: `pulse-div-${h.key}` });
      } catch {
        // the toast and the tune already said it
      }
    }
    if (hits.length > 5 && toasts) {
      const more = document.createElement('div');
      more.className = 'toast';
      more.innerHTML = `<b>+${hits.length - 5} RSI uyumsuzluğu daha</b><span>İndikatörler menüsündeki listede</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(more);
    }
    this.chime(hits[0].d.bull ? 1 : -1);
  }

  private chime(dir: number) {
    try { this.audio ??= new AudioContext(); void this.audio.resume(); playMelody(this.audio, dir, 1); } catch { /* no audio */ }
  }
}
