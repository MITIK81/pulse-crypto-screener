// "Trend Tarama" page (18.12, user's request): Trend Gücü + Filtre AL / SAT labels on 2h, 4h and 1d only, over
// Binance USDT-M pairs. A label counts once its candle has closed (before that it can still vanish). A series is
// fetched again only when a new candle has closed, so the steady load is small. A label on the newest closed
// candle rings once: the huge burning card (trend-fx.ts), Windows notification, its own tune. Stop = the DİP / TEPE of the label ∓ 0.25 ATR.

import { candles } from './api';
import { TRADFI } from './btc-signal';
import { atr, TGF, trendPowerFilter, type Bar } from './indicators';
import type { Market } from './market';
import { playEpic } from './melody';
import { logAlarm } from './alarm-log';
import { mountScanBar } from './scan-bar';
import { load, save } from './storage';
import { trendCard, type TrendCard } from './trend-fx';

export const TT_TFS = ['2h', '4h', '1d'] as const;
export const TT_SEC: Record<string, number> = { '2h': 7200, '4h': 14_400, '1d': 86_400 };
const LABEL: Record<string, string> = { '2h': '2 saat', '4h': '4 saat', '1d': 'günlük' };
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD|XAU|XAG|PAXG)USDT$/;
const BARS = 500;

export interface TtLabel { dir: 1 | -1; ago: number; time: number; price: number; stop: number; power: number | null }

/** Open time of the newest candle that has closed by `now` (seconds). */
export const lastClosed = (now: number, sec: number) => Math.floor(now / sec) * sec - sec;

/**
 * Candles that are known to be finished. The newest one is always left out: from the shared cache it may be a copy
 * taken while it was still open, and by now its time is up although its close is not the real one.
 */
export const closedBars = (got: Array<{ time: unknown }>, sec: number) =>
  got.slice(0, -1).filter((b) => (b.time as number) + sec <= Date.now() / 1000) as Bar[];

/** The newest AL / SAT label of closed candles; `ago` 0 = on the candle that closed last. */
export function latestLabel(bars: Bar[], cfg = TGF): TtLabel | null {
  if (bars.length < 60) return null;
  const g = trendPowerFilter(bars, cfg), f = g.trendFlips.at(-1);
  if (!f) return null;
  const a = atr(bars, 14)[f.i] ?? 0;
  return { dir: f.dir, ago: bars.length - 1 - f.i, time: bars[f.i].time as number, price: bars[f.i].close, stop: f.startPrice - f.dir * 0.25 * a, power: g.last.power };
}

interface Cell { bar: number; retry: number; label: TtLabel | null; err: boolean }
interface Hit { symbol: string; tf: string; label: TtLabel }

const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));
const when = (s: number) => new Date(s * 1000).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const base = (s: string) => s.replace(/USDT$/, '');

export class TrendTaramaView {
  private readonly el = document.querySelector<HTMLElement>('section.tt')!;
  private readonly body = this.el.querySelector<HTMLElement>('.tt-body')!;
  private readonly chime: (dir: number) => void;
  private readonly market: Market;
  private readonly onSelect: (symbol: string, tf: string) => void;
  private active = false;
  private running = false;
  private done = 0;
  private total = 0;
  private at = 0;
  private cells = new Map<string, Cell>();
  private seen = new Set(load<string[]>('tt.seen', []));
  // the very first scan only learns what is already there
  private learning = load<string[] | null>('tt.seen', null) === null;
  private queue: Hit[] = [];

  constructor(market: Market, onSelect: (symbol: string, tf: string) => void) {
    this.market = market;
    this.onSelect = onSelect;
    this.el.addEventListener('click', (e) => {
      const x = e.target as HTMLElement;
      const opt = x.closest<HTMLElement>('[data-k]');
      if (opt) {
        save(`tt.${opt.dataset.k}`, opt.dataset.k === 'count' || opt.dataset.k === 'age' ? Number(opt.dataset.v) : opt.dataset.v);
        this.render();
        if (opt.dataset.k === 'count') void this.scan();
        return;
      }
      const row = x.closest<HTMLElement>('tr[data-s]');
      if (row) this.onSelect(row.dataset.s!, row.dataset.tf!);
    });
    this.chime = mountScanBar(this.el, 'tt', playEpic, (dir) => this.preview(dir));
    setTimeout(() => void this.scan(), 50_000);
    setInterval(() => void this.scan(), 60_000);
  }

  setActive(on: boolean) {
    this.active = on;
    if (on) { this.render(); void this.scan(); }
  }

  private coins() {
    const n = load('tt.count', 100);
    return [...this.market.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol))
      .sort((a, b) => b.vol24h - a.vol24h).slice(0, n || undefined).map((r) => r.symbol);
  }

  private async scan() {
    if (this.running) return;
    const coins = this.coins();
    if (!coins.length) { if (this.active) setTimeout(() => void this.scan(), 5000); return; }
    const now = Date.now();
    const jobs = coins.flatMap((symbol) => TT_TFS.map((tf) => ({ symbol, tf }))).filter(({ symbol, tf }) => {
      const c = this.cells.get(`${symbol}|${tf}`);
      return !c || (c.retry <= now && (c.err || c.bar < lastClosed(now / 1000, TT_SEC[tf])));
    });
    if (!jobs.length) { this.at = now; return; }
    this.running = true;
    this.done = 0;
    this.total = jobs.length;
    const cfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) };
    let failed = 0;
    const next = async (): Promise<void> => {
      const job = jobs.shift();
      if (!job) return;
      const key = `${job.symbol}|${job.tf}`, sec = TT_SEC[job.tf];
      try {
        const got = await candles(job.symbol, job.tf, BARS);
        const bars = closedBars(got, sec);
        const label = latestLabel(bars, cfg);
        // the shared cache may be a minute or two behind a fresh close: ask again shortly
        this.cells.set(key, { bar: (bars.at(-1)?.time as number) ?? 0, retry: Date.now() + 50_000, label, err: false });
        // only the candle that closed last: after a long sleep old labels are listed, not rung
        if (label && label.ago === 0 && label.time >= lastClosed(Date.now() / 1000, sec)) this.hit({ symbol: job.symbol, tf: job.tf, label });
      } catch {
        failed++;
        this.cells.set(key, { bar: 0, label: null, ...this.cells.get(key), retry: Date.now() + 3 * 60_000, err: true });
      }
      this.done++;
      if (this.active && this.done % 10 === 0) this.render();
      return next();
    };
    try {
      await Promise.all([next(), next()]);
    } finally {
      this.running = false;
    }
    this.at = Date.now();
    if (this.learning && failed < this.total / 2) { this.learning = false; save('tt.seen', [...this.seen]); }
    this.render();
  }

  private hit(h: Hit) {
    const key = `${h.symbol}|${h.tf}|${h.label.time}|${h.label.dir}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (this.learning) return;
    save('tt.seen', [...this.seen].slice(-1500));
    if (!load('tt.alarm', true)) return;
    this.queue.push(h);
    // labels of one close arrive together: one tune for the bunch
    if (this.queue.length === 1) setTimeout(() => this.ring(this.queue.splice(0)), 4000);
  }

  private ring(hits: Hit[]) {
    trendCard(hits.map((h) => this.card(h)));
    for (const h of [...hits].reverse()) {
      logAlarm('trend', { text: `Trend Tarama ${h.label.dir > 0 ? '▲ AL' : '▼ SAT'}: ${base(h.symbol)} ${LABEL[h.tf]}`, detail: 'Trend Gücü + Filtre etiketi', dir: h.label.dir, symbol: h.symbol, tf: h.tf });
    }
    for (const h of hits.slice(0, 5)) {
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`🔥 FETTAH · Trend ${h.label.dir > 0 ? '▲ AL' : '▼ SAT'}: ${base(h.symbol)} ${LABEL[h.tf]}`, { body: `Etiket fiyatı ${fmt(h.label.price)} · stop ${fmt(h.label.stop)}`, tag: `fettah-tt-${h.symbol}-${h.tf}` });
      } catch { /* the card already said it */ }
    }
    this.chime(hits[0].label.dir);
    this.render();
  }

  private card({ symbol, tf, label: l }: Hit): TrendCard {
    return {
      title: base(symbol), tf: LABEL[tf], dir: l.dir, price: fmt(l.price), stop: fmt(l.stop),
      stopPct: `%${((Math.abs(l.price - l.stop) / l.price) * 100).toFixed(1)} uzakta`,
      when: `${when(l.time + TT_SEC[tf])} kapanışı`, fire: load('tt.fire', true), open: () => this.onSelect(symbol, tf),
    };
  }

  /** The try buttons: the real card and tune, clearly marked as a rehearsal. */
  private preview(dir: 1 | -1) {
    const price = this.market.rows.get('BTCUSDT')?.price || 100, stop = price * (1 - dir * 0.1);
    trendCard([{ title: 'DENEME', tf: '4 saat', dir, price: fmt(price), stop: fmt(stop), stopPct: '%10.0 uzakta', when: 'gerçek sinyal değil', fire: load('tt.fire', true), open: () => {} }]);
    this.chime(dir);
  }

  private render() {
    if (!this.active) return;
    const tf = load('tt.tf', 'hepsi'), dir = load('tt.dir', 'hepsi'), age = load('tt.age', 10), count = load('tt.count', 100);
    const coins = new Set(this.coins());
    const rows: Array<Hit & { now: number }> = [];
    for (const [key, c] of this.cells) {
      const [symbol, t] = key.split('|');
      if (!c.label || !coins.has(symbol) || (tf !== 'hepsi' && t !== tf) || (dir !== 'hepsi' && c.label.dir !== Number(dir)) || (age >= 0 && c.label.ago > age)) continue;
      rows.push({ symbol, tf: t, label: c.label, now: this.market.rows.get(symbol)?.price ?? 0 });
    }
    const closeAt = (h: Hit) => h.label.time + TT_SEC[h.tf];
    rows.sort((a, b) => closeAt(b) - closeAt(a));
    const btn = (k: string, v: string | number, text: string, cur: string | number) => `<button type="button" data-k="${k}" data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${text}</button>`;
    const meta = this.running ? `taranıyor ${this.done}/${this.total}` : this.at ? 'tarama güncel · her mum kapanışında yenilenir' : 'ilk tarama başlıyor…';
    this.body.innerHTML = `<div class="rs-bar">${btn('tf', 'hepsi', 'Hepsi', tf)}${TT_TFS.map((t) => btn('tf', t, LABEL[t], tf)).join('')}<span class="rs-sep"></span>${btn('dir', 'hepsi', 'AL + SAT', dir)}${btn('dir', 1, '▲ AL', dir)}${btn('dir', -1, '▼ SAT', dir)}<span class="rs-sep"></span>${btn('age', 0, 'Son mum', age)}${btn('age', 10, 'Son 10 mum', age)}${btn('age', -1, 'Tümü', age)}<span class="rs-sep"></span>${btn('count', 50, '50 coin', count)}${btn('count', 100, '100 coin', count)}${btn('count', 0, 'Bütün coinler', count)}<span class="rs-meta">${meta}</span></div>
<table class="tt-table"><tr><th>Coin</th><th>Zaman</th><th>Etiket</th><th>Mum kapanışı</th><th>Kaç mum önce</th><th>Etiket fiyatı</th><th>Şimdi</th><th>Etiketten beri</th><th>Stop (dip/tepe)</th></tr>${rows.slice(0, 300).map((h) => {
  const l = h.label, d = h.now ? ((h.now - l.price) / l.price) * 100 * l.dir : null;
  return `<tr data-s="${h.symbol}" data-tf="${h.tf}" class="${l.ago === 0 ? 'new' : ''}"><th>${base(h.symbol)}</th><td>${LABEL[h.tf]}</td><td class="${l.dir > 0 ? 'up' : 'down'}"><b>${l.dir > 0 ? '▲ AL' : '▼ SAT'}</b></td><td>${when(closeAt(h))}</td><td>${l.ago === 0 ? '<b class="tt-new">YENİ</b>' : l.ago}</td><td>${fmt(l.price)}</td><td>${h.now ? fmt(h.now) : '–'}</td><td class="${d === null ? '' : d >= 0 ? 'up' : 'down'}">${d === null ? '–' : `${d >= 0 ? '+' : '−'}%${Math.abs(d).toFixed(2)}`}</td><td>${fmt(l.stop)} <small>%${((Math.abs(l.price - l.stop) / l.price) * 100).toFixed(1)}</small></td></tr>`;
}).join('') || `<tr><td colspan="9" class="rs-wait">${this.running || !this.at ? 'Taranıyor…' : 'Bu filtreye uyan etiket yok.'}</td></tr>`}</table>
<p class="w3-note">Trend Gücü + Filtre'nin AL/SAT etiketleri, Binance USDT-M vadeli, yalnız 2 saat, 4 saat ve günlük. Etiket mum kapanmadan kaybolabildiği için alarm <b>mum kapanınca</b> çalar, her etikette bir kez. "Etiketten beri" etiketin yönündeki harekettir (artı = etiket yönünde). Stop: AL'da trendin dibinin, SAT'ta tepesinin 0,25 ATR ötesi. Satıra tıklayınca grafik açılır. <b>Dikkat:</b> geçmiş ölçümde bu etiketler tek başına güvenilir kazanç göstermedi. Yatırım tavsiyesi değildir.</p>`;
  }
}
