// "3. Dalga" view: scans the most traded pairs with the EW Radar count (elliottRadar) on seven
// timeframes and lists those where waves 1 and 2 are done and wave 3 is starting.
// A pair qualifies when the radar's best count is "1-2" (AMB), it is not broken, price has
// left the wave 2 end in the trend's direction and has not yet run far past the wave 1 end.

import { teknikYorum } from './yorum';
import { candles } from './api';
import { elliottRadar, ema, type Bar } from './indicators';
import type { Market } from './market';
import { load, save } from './storage';
import { playMehter } from './melody';
import { mountSoundPicker, playCustom } from './custom-sound';
import { setupFlash } from './setup-fx';
import { isMuted } from './scorecard';

export const W3_TFS = ['5m', '15m', '30m', '1h', '2h', '4h', '1d'] as const;
export type W3Tf = (typeof W3_TFS)[number];
const TF_LABEL: Record<W3Tf, string> = { '5m': '5dk', '15m': '15dk', '30m': '30dk', '1h': '1s', '2h': '2s', '4h': '4s', '1d': '1g' };

export interface W3Hit {
  symbol: string;
  tf: W3Tf;
  dir: 1 | -1;
  /** "Başlıyor": still under the wave 1 end; "Teyit": a close has broken it. */
  stage: 'Başlıyor' | 'Teyit';
  score: number;
  ratio: string;
  price: number;
  w1End: number;
  invalidation: number;
  target: number;
  /** bars since the wave 2 pivot */
  age: number;
  /** rule-based technical comment (yorum.ts) */
  note?: string;
  /** how far wave 3 has gone, as a share of wave 1 (0 = at the wave 2 end) */
  progress: number;
}

/** Wave 3 start on one series, or null. Exported for the tests. */
export function wave3Start(bars: Bar[]): Omit<W3Hit, 'symbol' | 'tf'> | null {
  if (bars.length < 60) return null;
  const r = elliottRadar(bars);
  if (r.type !== 'AMB' || r.broken || r.points.length < 3) return null;
  const [p0, p1, p2] = r.points;
  const dir = (r.dir >= 0 ? 1 : -1) as 1 | -1;
  const w1 = Math.abs(p1.p - p0.p);
  const price = bars[bars.length - 1].close;
  const progress = ((price - p2.p) * dir) / w1;
  const age = bars.length - 1 - p2.i;
  // a fresh wave 2 end, a well-fitting count, price on its way out and not deep into wave 3
  if (r.score < W3_RULES.minScore || age > W3_RULES.maxAge || !(progress >= W3_RULES.minProgress) || progress > 1.3) return null;
  // the first close past the wave 1 end; a break more than a few candles old is no longer a start
  let firstCross = -1;
  for (let k = p2.i + 1; k < bars.length; k++) if ((bars[k].close - p1.p) * dir > 0) { firstCross = k; break; }
  if (firstCross >= 0 && bars.length - 1 - firstCross >= W3_RULES.confirmBars) return null;
  const crossed = firstCross >= 0;
  return {
    dir, stage: crossed ? 'Teyit' : 'Başlıyor', score: Math.round(r.score), ratio: r.ratios.replace('W2/W1 = B/A ', ''),
    price, w1End: p1.p, invalidation: p0.p, target: w3Target(p0.p, p1.p, p2.p, dir),
    age, progress: Math.round(progress * 100) / 100,
  };
}

/** How strict "wave 3 is starting" is. */
export const W3_RULES = { minScore: 70, maxAge: 30, confirmBars: 3, minProgress: 0.4 };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));

/** Wave 3 = wave 2 end + 1.618 × wave 1. On a large drop the straight extension can fall to zero or
 *  below (ZEC 1g gave −204), so when it lands under 10% of the wave 2 price the same 1.618 is applied
 *  to the percentage move instead (wave 2 × (W1 end / W1 start)^1.618), which always stays positive. */
export function w3Target(p0: number, p1: number, p2: number, dir: number): number {
  const linear = p2 + dir * Math.abs(p1 - p0) * 1.618;
  if (dir > 0 || linear > p2 * 0.1) return linear;
  return p2 * Math.pow(p1 / p0, 1.618);
}

/** BTCUSDT.P trend on a timeframe: EMA50 above EMA200 = up (1), below = down (-1). */
export function btcTrend(bars: Bar[]): 1 | -1 | 0 {
  const c = bars.map((b) => b.close);
  const f = ema(c, 50).at(-1), s = ema(c, 200).at(-1);
  if (f == null || s == null) return 0;
  return f > s ? 1 : -1;
}

/** The last scan's candidates, for the daily summary. */
export const w3State: { hits: W3Hit[]; at: number } = { hits: [], at: 0 };

export class Wave3Scanner {
  private readonly market: Market;
  private readonly open: (symbol: string, tf: W3Tf) => void;
  private readonly body = document.getElementById('w3-body')!;
  private readonly meta = document.getElementById('w3-meta')!;
  private readonly tfBar = document.getElementById('w3-tfs')!;
  private readonly countSel = document.getElementById('w3-count') as HTMLSelectElement;
  private readonly runBtn = document.getElementById('w3-run') as HTMLButtonElement;
  private hits: W3Hit[] = [];
  private btc: Partial<Record<W3Tf, 1 | -1 | 0>> = {};
  private filter: W3Tf | 'all' = load('w3.tf', 'all');
  private running = false;
  private active = false;
  private lastRun = 0;
  private readonly alarmBtn = document.getElementById('w3-alarm') as HTMLButtonElement;
  private alarm: boolean = load('w3.alarm', true);
  /** what the previous scan found, kept across reloads so a reload does not ring again */
  private seen = new Set<string>(load<string[]>('w3.seen', []));
  /** nothing stored yet: the very first scan only learns what is there, it does not ring */
  private learning = load<string[] | null>('w3.seen', null) === null;
  private fresh = new Set<string>();
  private audio: AudioContext | null = null;

  constructor(market: Market, open: (symbol: string, tf: W3Tf) => void) {
    this.market = market;
    this.open = open;
    // scans in the background whichever view is open, so the alarm can ring
    setTimeout(() => void this.scan(), 15_000);
    setInterval(() => void this.scan(), 5 * 60_000);
    mountSoundPicker(this.alarmBtn, 'w3', () => this.chime(1));
    this.alarmBtn.addEventListener('click', () => {
      this.alarm = !this.alarm;
      save('w3.alarm', this.alarm);
      if (this.alarm) {
        // a click is the gesture the browser wants before it plays sound or asks to notify
        this.audio ??= new AudioContext();
        void this.audio.resume();
        if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
        this.chime(1);
        setupFlash('3. Dalga alarmı açık', 'yeni bir 3. dalga adayı çıkınca mehterle haber vereceğim', 1, 'mehter', '☾★ 3. Dalga ★☾');
      }
      this.paintAlarm();
    });
    document.addEventListener('pointerdown', () => { if (this.alarm) { this.audio ??= new AudioContext(); void this.audio.resume(); } }, { once: true });
    this.paintAlarm();
    this.countSel.value = String(load('w3.count', 40));
    this.countSel.addEventListener('change', () => save('w3.count', Number(this.countSel.value)));
    this.runBtn.addEventListener('click', () => void this.scan());
    this.tfBar.innerHTML = ['all', ...W3_TFS].map((tf) => `<button type="button" data-tf="${tf}">${tf === 'all' ? 'Tümü' : TF_LABEL[tf as W3Tf]}</button>`).join('');
    this.tfBar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tf]');
      if (!b) return;
      this.filter = b.dataset.tf as W3Tf | 'all';
      save('w3.tf', this.filter);
      this.render();
    });
    this.body.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('tr[data-sym]');
      if (row) this.open(row.dataset.sym!, row.dataset.tf as W3Tf);
    });
    this.render();
  }

  setActive(on: boolean) {
    this.active = on;
    // the background scan keeps it fresh; a first look before it ran starts one now
    if (on && !this.lastRun) void this.scan();
  }

  private paintAlarm() {
    this.alarmBtn.textContent = this.alarm ? '🔔 Alarm açık' : '🔕 Alarm kapalı';
    this.alarmBtn.setAttribute('aria-pressed', String(this.alarm));
  }

  /** New pairs (or a start that turned into a confirmation) since the previous scan. */
  private notify(found: W3Hit[]) {
    const key = (h: W3Hit) => `${h.symbol}|${h.tf}|${h.dir}|${h.stage}`;
    const keys = new Set(found.map(key));
    let fresh = found.filter((h) => !this.seen.has(key(h)));
    this.seen = keys;
    save('w3.seen', [...keys]);
    if (this.learning) {
      this.learning = false;
      this.fresh = new Set();
      return;
    }
    this.fresh = new Set(fresh.map(key));
    // the Karne found 3. Dalga losing on that timeframe: no sound or toast there (still marked YENİ)
    fresh = fresh.filter((h) => !isMuted('w3', h.tf));
    if (!fresh.length || !this.alarm) return;
    fresh.sort((a, b) => (a.stage === b.stage ? b.score - a.score : a.stage === 'Teyit' ? -1 : 1));
    const toasts = document.getElementById('toasts');
    for (const h of fresh.slice(0, 5)) {
      const text = `3. Dalga ${h.stage}: ${h.symbol.replace(/USDT$/, '')} ${TF_LABEL[h.tf]} ${h.dir > 0 ? '▲ AL' : '▼ SAT'}`;
      const detail = `fiyat ${fmt(h.price)} · W1 ucu ${fmt(h.w1End)} · geçersizlik ${fmt(h.invalidation)} · uyum ${h.score}`;
      if (toasts) {
        const toast = document.createElement('div');
        toast.className = `toast ${h.dir > 0 ? 'up' : 'down'}`;
        toast.dataset.sym = h.symbol;
        toast.setAttribute('role', 'alert');
        toast.innerHTML = `<b>${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        toasts.prepend(toast);
      }
      try {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(`Pulse · ${text}`, { body: detail, tag: `pulse-w3-${key(h)}` });
        }
      } catch {
        // the toast and the sound already said it
      }
    }
    if (fresh.length > 5 && toasts) {
      const more = document.createElement('div');
      more.className = 'toast';
      more.innerHTML = `<b>+${fresh.length - 5} yeni 3. dalga adayı daha</b><span>3. Dalga sekmesinde YENİ olarak işaretli</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(more);
    }
    const h0 = fresh[0];
    setupFlash(`${h0.symbol.replace(/USDT$/, '')} · ${TF_LABEL[h0.tf]} · ${h0.dir > 0 ? '▲ AL' : '▼ SAT'}${fresh.length > 1 ? ` <small>+${fresh.length - 1} daha</small>` : ''}`, `${h0.stage} · fiyat ${fmt(h0.price)} · geçersizlik ${fmt(h0.invalidation)} · uyum ${h0.score}`, h0.dir, 'mehter', '☾★ 3. Dalga başlıyor ★☾');
    this.chime(h0.dir);
  }

  /** The mehter march: climbing to the high tonic for a long, settling low for a short. */
  private chime(dir: number) {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
      const audio = this.audio;
      // the user's own file if they chose one, else the built-in march
      void playCustom('w3').then((played) => { if (!played) playMehter(audio, dir); });
    } catch {
      // no audio available
    }
  }


  private symbols(): string[] {
    const n = Number(this.countSel.value) || 40;
    return [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, n).map((r) => r.symbol);
  }

  async scan() {
    if (this.running) return;
    const symbols = this.symbols();
    if (!symbols.length) {
      this.meta.textContent = 'Piyasa verisi bekleniyor…';
      setTimeout(() => this.active && void this.scan(), 3_000);
      return;
    }
    this.running = true;
    this.runBtn.disabled = true;
    const jobs = symbols.flatMap((symbol) => W3_TFS.map((tf) => ({ symbol, tf })));
    const found: W3Hit[] = [];
    let done = 0;
    let failed = 0;
    // only setups in the direction of BTCUSDT.P's own trend on the same timeframe are kept
    const btc: Partial<Record<W3Tf, 1 | -1 | 0>> = {};
    await Promise.all(W3_TFS.map(async (tf) => {
      try { btc[tf] = btcTrend((await candles('BTCUSDT', tf, 300)).slice(0, -1)); } catch { btc[tf] = 0; }
    }));
    this.btc = btc;
    for (let from = 0; from < jobs.length; from += 6) {
      await Promise.all(jobs.slice(from, from + 6).map(async ({ symbol, tf }) => {
        try {
          const bars = await candles(symbol, tf, 300);
          // the forming candle would move the pivots: count on closed candles only
          const closed = bars.slice(0, -1);
          const hit = wave3Start(closed);
          if (hit && btc[tf] && hit.dir === btc[tf]) found.push({ symbol, tf, ...hit, note: teknikYorum(closed, { dir: hit.dir, btc: btc[tf] }) });
        } catch {
          failed++;
        }
        done++;
      }));
      this.meta.textContent = `Taranıyor… ${done}/${jobs.length} · ${found.length} aday`;
      await sleep(300);
    }
    this.hits = found;
    Object.assign(w3State, { hits: found, at: Date.now() });
    this.lastRun = Date.now();
    // a scan that mostly failed (network down) would make everything look new next time
    if (failed < jobs.length / 2) this.notify(found);
    this.running = false;
    this.runBtn.disabled = false;
    this.render(failed);
  }

  private render(failed = 0) {
    this.tfBar.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tf === this.filter)));
    const list = this.hits
      .filter((h) => this.filter === 'all' || h.tf === this.filter)
      .sort((a, b) => (a.stage === b.stage ? b.score - a.score : a.stage === 'Teyit' ? -1 : 1));
    if (this.lastRun) {
      const time = new Date(this.lastRun).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      const trend = W3_TFS.map((tf) => `${TF_LABEL[tf]} ${this.btc[tf] === 1 ? '▲' : this.btc[tf] === -1 ? '▼' : '–'}`).join(' ');
      this.meta.textContent = `BTC trendi (EMA50/200): ${trend} · yalnız BTC yönündeki adaylar · ${this.symbols().length} coin × 7 zaman dilimi · ${this.hits.length} aday · son tarama ${time}${failed ? ` · ${failed} istek alınamadı` : ''}`;
    } else if (!this.running) {
      this.meta.textContent = 'Henüz taranmadı';
    }
    if (!list.length) {
      this.body.innerHTML = `<tr><td colspan="10" class="w3-empty">${this.lastRun ? 'Bu zaman diliminde 3. dalga başlangıcı yok.' : 'Tarama başlıyor…'}</td></tr>`;
      return;
    }
    this.body.innerHTML = list.map((h) => `
      <tr data-sym="${h.symbol}" data-tf="${h.tf}">
        <td class="w3-sym">${h.symbol.replace(/USDT$/, '')}${this.fresh.has(`${h.symbol}|${h.tf}|${h.dir}|${h.stage}`) ? ' <span class="w3-new">YENİ</span>' : ''}</td>
        <td>${TF_LABEL[h.tf]}</td>
        <td><span class="w3-dir ${h.dir > 0 ? 'up' : 'down'}">${h.dir > 0 ? '▲ AL' : '▼ SAT'}</span></td>
        <td><span class="w3-stage ${h.stage === 'Teyit' ? 'ok' : ''}">${h.stage}</span></td>
        <td class="num">${h.score}</td>
        <td class="num">${h.ratio}</td>
        <td class="num">${fmt(h.price)}</td>
        <td class="num">${fmt(h.w1End)}</td>
        <td class="num w3-inv">${fmt(h.invalidation)}</td>
        <td class="num w3-tgt">${fmt(h.target)}</td>
      </tr>${h.note ? `<tr class="w3-note" data-sym="${h.symbol}" data-tf="${h.tf}"><td colspan="10">🤖 ${h.note}</td></tr>` : ''}`).join('');
  }
}
