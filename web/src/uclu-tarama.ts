// "Üçlü Tarama" page (18.12, user's request): the 3 Zaman rule over many Binance USDT-M pairs. 1h gives the
// direction, 15m the timing, 5m the entry, all from Trend Gücü on closed candles; AL / SAT = the three agree and 5m
// turned that way on its last closed candle (the same trigger as mtf-alarm.ts). A series is fetched again only after
// its candle has closed, and 5m only for pairs whose 1h and 15m already agree, so the load stays small.

import { logAlarm } from './alarm-log';
import { candles } from './api';
import { TRADFI } from './btc-signal';
import { TGF, trendPowerFilter, type Bar } from './indicators';
import type { Market } from './market';
import { playTriad } from './melody';
import { alarmCoins, mtfPlan } from './mtf-alarm';
import { olcumHtml } from './olcum';
import { mountScanBar } from './scan-bar';
import { load, save } from './storage';
import { trendCard, type TrendCard } from './trend-fx';
import { closedBars, lastClosed } from './trend-tarama';

export const UT_TFS = ['1h', '15m', '5m'] as const;
type Tf = (typeof UT_TFS)[number];
const SEC: Record<Tf, number> = { '1h': 3600, '15m': 900, '5m': 300 };
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD|XAU|XAG|PAXG)USDT$/;

interface Leg { bar: number; dir: number; ago: number; bars: Bar[] }
export type UtState = 'tetik' | 'gec' | 'hazir' | 'bekle';

/** Trend Gücü direction of closed candles and how many candles ago it turned. */
export function leg(bars: Bar[], cfg = TGF): Leg {
  const d = trendPowerFilter(bars, cfg).dir;
  let k = d.length - 1;
  while (k > 0 && d[k - 1] === d[k]) k--;
  return { bar: (bars.at(-1)?.time as number) ?? 0, dir: d.at(-1) ?? 0, ago: d.length - 1 - k, bars: bars.slice(-10) };
}

/** Where a pair stands, in the words of the 3 Zaman strip. */
export function utState(h: number, m: number, e: { dir: number; ago: number } | null): UtState {
  if (!h || h !== m) return 'bekle';
  if (!e || e.dir !== h) return 'hazir';
  return e.ago <= 3 ? 'tetik' : 'gec';
}

interface Hit { symbol: string; dir: 1 | -1; plan: ReturnType<typeof mtfPlan>; time: number }
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));
const base = (s: string) => s.replace(/USDT$/, '');
const clock = (s: number) => new Date(s * 1000).toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
const RANK: Record<UtState, number> = { tetik: 0, hazir: 1, gec: 2, bekle: 3 };

export class UcluTaramaView {
  private readonly el = document.querySelector<HTMLElement>('section.ut')!;
  private readonly body = this.el.querySelector<HTMLElement>('.tt-body')!;
  private readonly chime: (dir: number) => void;
  private readonly market: Market;
  private readonly onSelect: (symbol: string) => void;
  private active = false;
  private running = false;
  private done = 0;
  private total = 0;
  private at = 0;
  private legs = new Map<string, Leg>();
  private retry = new Map<string, number>();
  private seen = new Set(load<string[]>('ut.seen', []));
  // the very first scan only learns what is already there
  private learning = load<string[] | null>('ut.seen', null) === null;
  private queue: Hit[] = [];

  constructor(market: Market, onSelect: (symbol: string) => void) {
    this.market = market;
    this.onSelect = onSelect;
    this.chime = mountScanBar(this.el, 'ut', playTriad, (dir) => this.preview(dir));
    this.el.addEventListener('click', (e) => {
      const x = e.target as HTMLElement, opt = x.closest<HTMLElement>('[data-k]');
      if (opt) {
        save(`ut.${opt.dataset.k}`, opt.dataset.k === 'count' ? Number(opt.dataset.v) : opt.dataset.v);
        this.render();
        if (opt.dataset.k === 'count') void this.scan();
        return;
      }
      const row = x.closest<HTMLElement>('tr[data-s]');
      if (row) this.onSelect(row.dataset.s!);
    });
    setTimeout(() => void this.scan(), 70_000);
    setInterval(() => void this.scan(), 20_000);
  }

  setActive(on: boolean) {
    this.active = on;
    if (on) { this.render(); void this.scan(); }
  }

  private coins() {
    const top = [...this.market.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol))
      .sort((a, b) => b.vol24h - a.vol24h).slice(0, load('ut.count', 50)).map((r) => r.symbol);
    // the coins armed on 3 Zaman are always in: this page rings for them too
    return top.length ? [...new Set([...top, ...alarmCoins().filter((s) => this.market.rows.has(s))])] : [];
  }

  private fresh(symbol: string, tf: Tf) {
    return (this.legs.get(`${symbol}|${tf}`)?.bar ?? -1) >= lastClosed(Date.now() / 1000, SEC[tf]);
  }

  /** The series a pair needs now: those behind their last closed candle, and 5m only while 1h and 15m agree. */
  private stale(symbol: string): Tf[] {
    const dir = (tf: Tf) => this.legs.get(`${symbol}|${tf}`)?.dir ?? 0;
    const due = (tf: Tf) => !this.fresh(symbol, tf) && (this.retry.get(`${symbol}|${tf}`) ?? 0) <= Date.now();
    const out = (['1h', '15m'] as Tf[]).filter(due);
    if (!out.length && dir('1h') && dir('1h') === dir('15m') && due('5m')) out.push('5m');
    return out;
  }

  private async scan() {
    if (this.running) return;
    const coins = this.coins();
    if (!coins.length) { if (this.active) setTimeout(() => void this.scan(), 5000); return; }
    const jobs = coins.filter((s) => this.stale(s).length);
    if (!jobs.length) { this.at = Date.now(); return; }
    this.running = true;
    this.done = 0;
    this.total = jobs.length;
    const cfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) };
    let failed = 0;
    const next = async (): Promise<void> => {
      const symbol = jobs.shift();
      if (!symbol) return;
      try {
        // the second look is for 5m, once 1h and 15m are known to agree
        for (let pass = 0; pass < 2; pass++) {
          for (const tf of this.stale(symbol)) {
            this.retry.set(`${symbol}|${tf}`, Date.now() + 18_000);
            this.legs.set(`${symbol}|${tf}`, leg(closedBars(await candles(symbol, tf, 1000), SEC[tf]), cfg));
          }
        }
        this.check(symbol);
      } catch {
        failed++;
        for (const tf of UT_TFS) if (!this.fresh(symbol, tf)) this.retry.set(`${symbol}|${tf}`, Date.now() + 2 * 60_000);
      }
      this.done++;
      if (this.active && this.done % 5 === 0) this.render();
      return next();
    };
    try { await Promise.all([next(), next()]); } finally { this.running = false; }
    this.at = Date.now();
    if (this.learning && failed < this.total / 2) { this.learning = false; save('ut.seen', [...this.seen]); }
    this.render();
  }

  private check(symbol: string) {
    const [h, m, e] = UT_TFS.map((tf) => this.legs.get(`${symbol}|${tf}`));
    if (!h || !m || !e || !UT_TFS.every((tf) => this.fresh(symbol, tf))) return;
    if (utState(h.dir, m.dir, e) !== 'tetik' || e.ago !== 0) return;
    const key = `${symbol}|${e.bar}|${e.dir}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (this.learning) return;
    save('ut.seen', [...this.seen].slice(-800));
    if (!load('ut.alarm', true)) return;
    this.queue.push({ symbol, dir: e.dir as 1 | -1, plan: mtfPlan(e.bars, e.dir as 1 | -1), time: e.bar + SEC['5m'] });
    // triggers of one close arrive together: one card and one tune for the bunch
    if (this.queue.length === 1) setTimeout(() => this.ring(this.queue.splice(0)), 4000);
  }

  private ring(hits: Hit[]) {
    trendCard(hits.map((h) => this.card(h)));
    for (const h of [...hits].reverse()) {
      logAlarm('uclu', { text: `Üçlü Tarama ${h.dir > 0 ? '▲ AL' : '▼ SAT'}: ${base(h.symbol)} 5dk giriş`, detail: `giriş ${fmt(h.plan.entry)} · stop ${fmt(h.plan.stop)} · hedef ${fmt(h.plan.target)}`, dir: h.dir, symbol: h.symbol, tf: '5m' });
    }
    for (const h of hits.slice(0, 5)) {
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`⚡ FETTAH · Üçlü Tarama ${h.dir > 0 ? '▲ AL' : '▼ SAT'}: ${base(h.symbol)}`, { body: `5dk giriş ≈ ${fmt(h.plan.entry)} · stop ${fmt(h.plan.stop)} · hedef ${fmt(h.plan.target)}`, tag: `fettah-ut-${h.symbol}` });
      } catch { /* the card already said it */ }
    }
    this.chime(hits[0].dir);
    this.render();
  }

  private card({ symbol, dir, plan: p, time }: Hit): TrendCard {
    const s = dir > 0 ? '▲' : '▼';
    return {
      theme: 'uclu', kicker: '⚡ ÜÇLÜ TARAMA ⚡', title: base(symbol), tf: '5dk giriş', sub: `1 saat ${s} · 15 dakika ${s} · 5 dakika ${s}`,
      dir, priceLabel: '5dk giriş', price: fmt(p.entry), stop: fmt(p.stop), stopPct: `%${((Math.abs(p.entry - p.stop) / p.entry) * 100).toFixed(1)} uzakta`,
      target: fmt(p.target), when: `${clock(time)} kapanışı`, fire: load('ut.fire', true), open: () => this.onSelect(symbol),
    };
  }

  /** The try buttons: the real card and tune, clearly marked as a rehearsal. */
  private preview(dir: 1 | -1) {
    const price = this.market.rows.get('BTCUSDT')?.price || 100;
    const plan = { entry: price, stop: price * (1 - dir * 0.01), target: price * (1 + dir * 0.02) };
    trendCard([{ ...this.card({ symbol: 'DENEME', dir, plan, time: 0 }), when: 'gerçek sinyal değil', open: () => {} }]);
    this.chime(dir);
  }

  private render() {
    if (!this.active) return;
    const show = load<string>('ut.show', 'hazir'), dirF = load<string>('ut.dir', 'hepsi'), count = load('ut.count', 50);
    const rows = this.coins().flatMap((symbol) => {
      const [h, m, e] = UT_TFS.map((tf) => this.legs.get(`${symbol}|${tf}`));
      if (!h || !m) return [];
      const st = utState(h.dir, m.dir, e ?? null);
      if ((show === 'tetik' && st !== 'tetik') || (show === 'hazir' && st === 'bekle') || (dirF !== 'hepsi' && h.dir !== Number(dirF))) return [];
      return [{ symbol, h, m, e: st === 'bekle' ? undefined : e, st }];
    }).sort((a, b) => RANK[a.st] - RANK[b.st] || (a.e?.ago ?? 0) - (b.e?.ago ?? 0));
    const btn = (k: string, v: string | number, text: string, cur: string | number) => `<button type="button" data-k="${k}" data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${text}</button>`;
    const arrow = (l?: Leg) => (l?.dir ? `<td class="${l.dir > 0 ? 'up' : 'down'}"><b>${l.dir > 0 ? '▲' : '▼'}</b></td>` : '<td>–</td>');
    const name = (st: UtState, d: number) => ({ tetik: `⚡ ${d > 0 ? 'AL' : 'SAT'} TETİĞİ`, hazir: `HAZIRLAN · ${d > 0 ? 'AL' : 'SAT'}`, gec: 'Geç kalınmış olabilir', bekle: 'BEKLE' })[st];
    const meta = this.running ? `taranıyor ${this.done}/${this.total}` : this.at ? 'tarama güncel · her 5 dakikalık kapanışta yenilenir' : 'ilk tarama başlıyor…';
    this.body.innerHTML = `<div class="rs-bar">${btn('show', 'tetik', '⚡ Tetikler', show)}${btn('show', 'hazir', 'Tetik + Hazırlan', show)}${btn('show', 'hepsi', 'Hepsi', show)}<span class="rs-sep"></span>${btn('dir', 'hepsi', 'AL + SAT', dirF)}${btn('dir', 1, '▲ AL', dirF)}${btn('dir', -1, '▼ SAT', dirF)}<span class="rs-sep"></span>${[30, 50, 100].map((n) => btn('count', n, `${n} coin`, count)).join('')}<span class="rs-meta">${meta}</span></div>
<table class="tt-table"><tr><th>Coin</th><th>Durum</th><th>1 saat<small> yön</small></th><th>15 dakika<small> zamanlama</small></th><th>5 dakika<small> giriş</small></th><th>5dk dönüşü</th><th>Giriş</th><th>Stop</th><th>Hedef (2R)</th></tr>${rows.map(({ symbol, h, m, e, st }) => {
  const p = e && st === 'tetik' ? mtfPlan(e.bars, e.dir as 1 | -1) : null;
  return `<tr data-s="${symbol}" class="${st === 'tetik' && e!.ago === 0 ? 'new' : ''}"><th>${base(symbol)}</th><td class="ut-${st} ${st === 'bekle' || st === 'gec' ? '' : h.dir > 0 ? 'up' : 'down'}">${name(st, h.dir)}</td>${arrow(h)}${arrow(m)}${arrow(e)}<td>${!e || st === 'hazir' ? '–' : e.ago === 0 ? '<b class="tt-new">YENİ</b>' : `${e.ago} mum önce`}</td><td>${p ? fmt(p.entry) : '–'}</td><td>${p ? fmt(p.stop) : '–'}</td><td>${p ? fmt(p.target) : '–'}</td></tr>`;
}).join('') || `<tr><td colspan="9" class="rs-wait">${this.running || !this.at ? 'Taranıyor…' : 'Bu filtreye uyan coin yok.'}</td></tr>`}</table>
${olcumHtml('uclu')}
<p class="w3-note">3 Zaman'daki kuralın aynısı, Binance USDT-M vadeli: Trend Gücü yönü <b>1 saatte yönü, 15 dakikada zamanlamayı, 5 dakikada girişi</b> verir. Alarm, üçü aynı yöndeyken 5 dakikalık son kapanan mum o yöne dönünce bir kez çalar. Giriş son 5 dakikalık kapanış, stop son 10 mumun dibi ya da tepesi, hedef 2R. Satıra tıklayınca üçlü grafik açılır. Kuralın geçmişteki sonucu için <b>📏 Ölç</b>. Yatırım tavsiyesi değildir.</p>`;
  }
}
