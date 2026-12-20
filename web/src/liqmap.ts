// "Likidasyon Haritası" (17.12, user's request): an estimated liquidation heatmap per coin, in the style
// of the well-known heatmaps, built only from Binance candles (no exchange liquidation-level data exists
// for free). Model: on every closed candle, longs and shorts open at the close in proportion to the
// candle's USDT volume, spread over 10x/25x/50x/100x. Each one's liquidation price (entry × (1 ∓ 1/L ± mmr))
// stays "live" until price trades through it, then it is gone (those positions were liquidated).
// What is left, binned by price, is where liquidations probably wait: long ones below, short ones above.

import { candles } from './api';
import { base, px } from './format';
import type { Bar } from './indicators';
import type { Market } from './market';
import { load, save } from './storage';
import { btcTrend } from './wave3';
import { pressure, pressureBar } from './flow';

/** Three model variants, like the common heatmap sites offer. */
export const MODELS: Record<1 | 2 | 3, { name: string; lev: [number, number][]; swingsOnly: boolean; hint: string }> = {
  1: { name: 'Model 1 · Genel', lev: [[10, 0.3], [25, 0.3], [50, 0.25], [100, 0.15]], swingsOnly: false, hint: 'her mumda açılan pozisyonlar, 10x-100x karışık' },
  2: { name: 'Model 2 · Yüksek kaldıraç', lev: [[25, 0.2], [50, 0.4], [100, 0.4]], swingsOnly: false, hint: 'kısa vadeli 25x-100x pozisyonlar, fiyata yakın kümeler' },
  3: { name: 'Model 3 · Dip/Tepe girişleri', lev: [[5, 0.15], [10, 0.25], [25, 0.3], [50, 0.2], [100, 0.1]], swingsOnly: true, hint: 'yalnız salınım dip/tepelerinde açılan pozisyonlar (FOMO/kırılım girişleri), daha seçici' },
};
export type ModelId = 1 | 2 | 3;
const MMR = 0.005;
export const BINS = 90;

export interface LiqMap {
  lo: number; hi: number;
  /** cells[col][bin]: live long (below) + short (above) liquidation USDT at that time column */
  cells: Float64Array[];
  /** final column split by side */
  longs: Float64Array; shorts: Float64Array;
  bars: Bar[];
}

/** Pure model, exported for tests. `cols` time columns are sampled over the last bars. */
export function liqMap(bars: Bar[], cols = 120, model: ModelId = 1): LiqMap | null {
  const { lev: LEV, swingsOnly } = MODELS[model];
  if (bars.length < 40) return null;
  const last = bars.at(-1)!.close;
  const span = Math.max(...bars.slice(-cols).map((b) => b.high)) / Math.min(...bars.slice(-cols).map((b) => b.low));
  const half = Math.min(0.25, Math.max(0.04, (span - 1) * 0.9)); // ±4%…±25% around price
  const lo = last * (1 - half), hi = last * (1 + half);
  const bin = (p: number) => Math.floor(((p - lo) / (hi - lo)) * BINS);
  type Pos = { p: number; w: number; long: boolean; alive: boolean };
  const pos: Pos[] = [];
  const cells: Float64Array[] = [];
  const start = Math.max(0, bars.length - cols);
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    // price traded through: those liquidations happened
    for (const q of pos) if (q.alive && (q.long ? b.low <= q.p : b.high >= q.p)) q.alive = false;
    // model 3: only candles that are a local high or low (5 either side, the right side as far as known)
    let mult = 1;
    if (swingsOnly) {
      const win = bars.slice(Math.max(0, i - 5), i + 6);
      const isHi = win.every((x) => x.high <= b.high), isLo = win.every((x) => x.low >= b.low);
      mult = isHi || isLo ? 4 : 0;
    }
    if (mult) for (const [lev, share] of LEV) {
      const w = (b.volume / 2) * share * mult;
      pos.push({ p: b.close * (1 - 1 / lev + MMR), w, long: true, alive: true });
      pos.push({ p: b.close * (1 + 1 / lev - MMR), w, long: false, alive: true });
    }
    if (i >= start) {
      const col = new Float64Array(BINS);
      for (const q of pos) if (q.alive) { const k = bin(q.p); if (k >= 0 && k < BINS) col[k] += q.w; }
      cells.push(col);
    }
  }
  const longs = new Float64Array(BINS), shorts = new Float64Array(BINS);
  for (const q of pos) if (q.alive) { const k = bin(q.p); if (k >= 0 && k < BINS) (q.long ? longs : shorts)[k] += q.w; }
  return { lo, hi, cells, longs, shorts, bars: bars.slice(start) };
}

export interface Cluster { price: number; usd: number; dist: number }

/** The n heaviest separate clusters on one side (each at least 4 bins apart), nearest first. */
export function topClusters(m: LiqMap, side: 'long' | 'short', n = 3): Cluster[] {
  const arr = side === 'long' ? m.longs : m.shorts;
  const last = m.bars.at(-1)!.close;
  const cand: { k: number; v: number }[] = [];
  for (let k = 1; k < BINS - 1; k++) {
    const p = m.lo + ((k + 0.5) / BINS) * (m.hi - m.lo);
    if (side === 'long' ? p < last : p > last) cand.push({ k, v: arr[k - 1] + arr[k] + arr[k + 1] });
  }
  cand.sort((a, b) => b.v - a.v);
  const pick: { k: number; v: number }[] = [];
  for (const c of cand) { if (c.v <= 0 || pick.length >= n) break; if (pick.every((q) => Math.abs(q.k - c.k) >= 4)) pick.push(c); }
  return pick.map(({ k, v }) => { const price = m.lo + ((k + 0.5) / BINS) * (m.hi - m.lo); return { price, usd: v, dist: (price / last - 1) * 100 }; })
    .sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist));
}
/** The heaviest 3-bin cluster on one side. */
export function biggest(m: LiqMap, side: 'long' | 'short'): Cluster | null {
  const arr = side === 'long' ? m.longs : m.shorts;
  const last = m.bars.at(-1)!.close;
  let best = -1, bi = -1;
  for (let k = 1; k < BINS - 1; k++) {
    const v = arr[k - 1] + arr[k] + arr[k + 1];
    const p = m.lo + ((k + 0.5) / BINS) * (m.hi - m.lo);
    if ((side === 'long' ? p < last : p > last) && v > best) { best = v; bi = k; }
  }
  if (bi < 0 || best <= 0) return null;
  const price = m.lo + ((bi + 0.5) / BINS) * (m.hi - m.lo);
  return { price, usd: best, dist: (price / last - 1) * 100 };
}

const TFS = ['15m', '1h', '4h'] as const;
const TF_LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s' };
const usdK = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(2)}B$` : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M$` : `${(v / 1e3).toFixed(0)}K$`);

interface Row { symbol: string; map: LiqMap; long: Cluster | null; short: Cluster | null; bars: Bar[] }

export class LiqMapView {
  private readonly market: Market;
  private readonly open: (symbol: string, tf: string) => void;
  private readonly el = document.getElementById('lm-body')!;
  private readonly meta = document.getElementById('lm-meta')!;
  private readonly canvas = document.getElementById('lm-canvas') as HTMLCanvasElement;
  private readonly title = document.getElementById('lm-title')!;
  private readonly tfBar = document.getElementById('lm-tfs')!;
  private tf: string = load('lm.tf', '1h');
  private model: ModelId = load<ModelId>('lm.model', 1);
  private readonly modelBar = document.getElementById('lm-models')!;
  private rows: Row[] = [];
  private selected: string = load('lm.sym', 'BTCUSDT');
  private running = false;
  private again = false;
  private btcDir = 0;
  private readonly comment = document.getElementById('lm-comment')!;
  private lastRun = 0;
  private timer = 0;
  /** geometry of the last draw, for the mouse read-out */
  private geo: { m: LiqMap; mw: number; side: number; cw: number; bh: number; H: number; last: number } | null = null;
  private tip: HTMLDivElement | null = null;
  private line: HTMLDivElement | null = null;

  /** Mouse read-out over the map (17.12, user's request): price under the cursor, distance from the price,
   *  estimated liquidations at that level at the hovered moment and what is still open there now. */
  private hover(e: MouseEvent) {
    const g = this.geo, host = this.canvas.parentElement!;
    if (!g) return;
    if (!this.tip) {
      this.tip = document.createElement('div'); this.tip.className = 'lm-tip';
      this.line = document.createElement('div'); this.line.className = 'lm-hline';
      host.append(this.line, this.tip);
    }
    const rc = this.canvas.getBoundingClientRect();
    const x = e.clientX - rc.left, yy = e.clientY - rc.top;
    if (x < 0 || yy < 0 || x > g.mw + g.side || yy > g.H) { this.leave(); return; }
    const { m } = g;
    const k = Math.max(0, Math.min(BINS - 1, Math.floor((g.H - yy) / g.bh)));
    const price = m.lo + ((g.H - yy) / g.H) * (m.hi - m.lo);
    const col = Math.max(0, Math.min(m.cells.length - 1, Math.floor(x / g.cw)));
    const bar = m.bars[Math.min(m.bars.length - 1, col)];
    const atTime = x <= g.mw ? m.cells[col][k] : 0;
    const longNow = m.longs[k], shortNow = m.shorts[k];
    const dist = (price / g.last - 1) * 100;
    const when = bar ? new Date(Number(bar.time) * 1000).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    const above = price > g.last;
    const now = above ? shortNow : longNow;
    const heat = (() => { let mx = 0; for (let i = 0; i < BINS; i++) mx = Math.max(mx, m.longs[i], m.shorts[i]); return mx ? now / mx : 0; })();
    const level = heat >= 0.66 ? '🔥 yoğun küme' : heat >= 0.33 ? 'orta' : now > 0 ? 'zayıf' : 'boş';
    this.tip.innerHTML = `<b>${px(price)}</b> <span class="${dist >= 0 ? 'up' : 'down'}">${dist >= 0 ? '+' : ''}${dist.toFixed(2)}%</span>
      <div>Şu an açık: ${above ? `<span class="down">short lik. ${usdK(shortNow)}</span>` : `<span class="up">long lik. ${usdK(longNow)}</span>`} · ${level}</div>
      ${x <= g.mw ? `<div class="lm-tip-sub">${when} anında bu seviyede: ${usdK(atTime)}</div>` : ''}
      <div class="lm-tip-sub">${above ? 'Fiyat buraya çıkarsa short\'lar patlar' : 'Fiyat buraya inerse long\'lar patlar'} · tahmin</div>`;
    const hr = host.getBoundingClientRect();
    const left = e.clientX - hr.left, top = e.clientY - hr.top;
    this.tip.style.display = this.line!.style.display = 'block';
    this.line!.style.top = `${top}px`;
    this.tip.style.left = `${Math.min(left + 14, hr.width - 250)}px`;
    this.tip.style.top = `${Math.max(4, Math.min(top + 14, hr.height - 90))}px`;
  }

  private leave() {
    if (this.tip) this.tip.style.display = 'none';
    if (this.line) this.line.style.display = 'none';
  }

  constructor(market: Market, open: (symbol: string, tf: string) => void) {
    this.market = market;
    this.open = open;
    this.canvas.addEventListener('mousemove', (e) => this.hover(e));
    this.canvas.addEventListener('mouseleave', () => this.leave());
    this.tfBar.innerHTML = TFS.map((tf) => `<button type="button" data-tf="${tf}">${TF_LABEL[tf]}</button>`).join('');
    this.tfBar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tf]');
      if (!b || b.dataset.tf === this.tf) return;
      this.tf = b.dataset.tf!;
      save('lm.tf', this.tf);
      void this.scan();
    });
    this.el.addEventListener('click', (e) => {
      const tr = (e.target as HTMLElement).closest<HTMLElement>('tr[data-sym]');
      if (!tr) return;
      if ((e.target as HTMLElement).closest('.lm-open')) { this.open(tr.dataset.sym!, this.tf); return; }
      this.selected = tr.dataset.sym!;
      save('lm.sym', this.selected);
      this.renderTable();
      this.draw();
    });
    this.modelBar.innerHTML = ([1, 2, 3] as ModelId[]).map((m) => `<button type="button" data-m="${m}" title="${MODELS[m].hint}">${MODELS[m].name}</button>`).join('');
    this.modelBar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-m]');
      if (!b || Number(b.dataset.m) === this.model) return;
      this.model = Number(b.dataset.m) as ModelId;
      save('lm.model', this.model);
      // same candles, new model: recompute at once instead of downloading again
      this.rows = this.rows.flatMap((r) => {
        const map = liqMap(r.bars, 120, this.model);
        return map ? [{ ...r, map, long: biggest(map, 'long'), short: biggest(map, 'short') }] : [];
      });
      this.paintTfs();
      this.renderTable();
      this.draw();
    });
    new ResizeObserver(() => this.draw()).observe(this.canvas.parentElement!);
    this.paintTfs();
  }

  setActive(on: boolean) {
    clearInterval(this.timer);
    if (!on) return;
    if (Date.now() - this.lastRun > 3 * 60_000) void this.scan(); else this.draw();
    this.timer = window.setInterval(() => void this.scan(), 3 * 60_000);
  }

  private paintTfs() {
    for (const b of this.tfBar.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.tf === this.tf));
    for (const b of this.modelBar.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.m) === this.model));
  }

  private async scan() {
    if (this.running) { this.again = true; return; }
    this.running = true;
    this.paintTfs();
    const symbols = [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, 30).map((r) => r.symbol);
    if (!symbols.length) { this.running = false; this.meta.textContent = 'parite listesi bekleniyor…'; setTimeout(() => void this.scan(), 5000); return; }
    if (!symbols.includes(this.selected) && symbols.length) this.selected = symbols[0];
    this.meta.textContent = `taranıyor… 0/${symbols.length}`;
    try { this.btcDir = btcTrend((await candles('BTCUSDT', this.tf, 1000)).slice(0, -1)); } catch { this.btcDir = 0; }
    const out: Row[] = [];
    let done = 0;
    const queue = [...symbols];
    await Promise.all([0, 1].map(async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        try {
          const bars = (await candles(s, this.tf, 1000)).slice(0, -1).slice(-400);
          const map = liqMap(bars, 120, this.model);
          if (map) out.push({ symbol: s, map, long: biggest(map, 'long'), short: biggest(map, 'short'), bars });
        } catch { /* skip */ }
        this.meta.textContent = `taranıyor… ${++done}/${symbols.length}`;
        if (s === this.selected) { this.rows = [...out]; this.draw(); }
      }
    }));
    this.rows = symbols.map((s) => out.find((r) => r.symbol === s)).filter((r): r is Row => !!r);
    this.lastRun = Date.now();
    this.running = false;
    this.meta.textContent = `${this.rows.length} coin · ${TF_LABEL[this.tf]} · ${new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
    this.renderTable();
    this.draw();
    if (this.again) { this.again = false; void this.scan(); }
  }

  private renderTable() {
    this.el.innerHTML = this.rows.map((r) => {
      const l = r.long, s = r.short;
      const pull = magnet(r.map).pull;
      const mag = !l || !s ? '–' : pull > 0 ? '<span class="up">▲ yukarı çekiyor</span>' : pull < 0 ? '<span class="down">▼ aşağı çekiyor</span>' : 'dengeli';
      const cell = (c: Cluster | null, cls: string) => (c ? `<b class="${cls}">${px(c.price)}</b><small>${c.dist >= 0 ? '+' : ''}${c.dist.toFixed(2)}% · ${usdK(c.usd)}</small>` : '–');
      return `<tr data-sym="${r.symbol}" class="${r.symbol === this.selected ? 'sel' : ''}"><td><b>${base(r.symbol)}</b><small>${px(r.map.bars.at(-1)!.close)}</small></td>`
        + `<td class="lm-c">${cell(s, 'down')}</td><td class="lm-c">${cell(l, 'up')}</td><td>${mag}</td><td><button type="button" class="lm-open" title="Grafikte aç">📈</button></td></tr>`;
    }).join('') || '<tr><td colspan="5" class="empty-note">Taranıyor…</td></tr>';
  }

  /** Heatmap: time → right, price ↑, colour = live estimated liquidations; price line on top, side bars right. */
  private draw() {
    const r = this.rows.find((x) => x.symbol === this.selected);
    const cv = this.canvas;
    const box = cv.parentElement!.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.max(200, box.width) * dpr;
    cv.height = Math.max(200, box.height) * dpr;
    cv.style.width = `${Math.max(200, box.width)}px`;
    cv.style.height = `${Math.max(200, box.height)}px`;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = cv.width / dpr, H = cv.height / dpr;
    g.fillStyle = '#0b0820';
    g.fillRect(0, 0, W, H);
    if (!r) { this.title.textContent = `${base(this.selected)} · hazırlanıyor…`; return; }
    const m = r.map;
    const side = 110, axis = 70;
    const mw = W - side - axis, cols = m.cells.length;
    const cw = mw / cols, bh = H / BINS;
    let max = 0;
    for (const c of m.cells) for (const v of c) if (v > max) max = v;
    const color = (t: number) => {
      // dark purple → teal → green → yellow, the usual heatmap ramp
      const s = Math.sqrt(t);
      const stops = [[11, 8, 32], [58, 24, 110], [20, 140, 150], [60, 200, 90], [250, 230, 60]];
      const x = s * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
      const c = stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    };
    m.cells.forEach((c, x) => {
      for (let k = 0; k < BINS; k++) {
        if (c[k] <= 0) continue;
        g.fillStyle = color(c[k] / max);
        g.fillRect(x * cw, H - (k + 1) * bh, Math.ceil(cw) + 0.5, Math.ceil(bh) + 0.5);
      }
    });
    const y = (p: number) => H - ((p - m.lo) / (m.hi - m.lo)) * H;
    // candles
    m.bars.forEach((b, x) => {
      const up = b.close >= b.open;
      g.strokeStyle = g.fillStyle = up ? 'rgba(38,230,160,.95)' : 'rgba(255,80,100,.95)';
      const cx = x * cw + cw / 2;
      g.beginPath(); g.moveTo(cx, y(b.high)); g.lineTo(cx, y(b.low)); g.stroke();
      const top = y(Math.max(b.open, b.close)), bot = y(Math.min(b.open, b.close));
      g.fillRect(cx - Math.max(1, cw * 0.3), top, Math.max(2, cw * 0.6), Math.max(1, bot - top));
    });
    const last = m.bars.at(-1)!.close;
    this.geo = { m, mw, side, cw, bh, H, last };
    g.setLineDash([4, 4]); g.strokeStyle = '#ffffff'; g.beginPath(); g.moveTo(0, y(last)); g.lineTo(mw, y(last)); g.stroke(); g.setLineDash([]);
    // side bars: what is left now, long (green, below) and short (red, above)
    let smax = 0;
    for (let k = 0; k < BINS; k++) smax = Math.max(smax, m.longs[k], m.shorts[k]);
    for (let k = 0; k < BINS; k++) {
      const yy = H - (k + 1) * bh;
      if (m.shorts[k] > 0) { g.fillStyle = 'rgba(255,90,110,.85)'; g.fillRect(mw, yy, (m.shorts[k] / smax) * (side - 6), Math.max(1, bh - 1)); }
      if (m.longs[k] > 0) { g.fillStyle = 'rgba(40,220,150,.85)'; g.fillRect(mw, yy, (m.longs[k] / smax) * (side - 6), Math.max(1, bh - 1)); }
    }
    // price axis + biggest clusters
    g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '11px system-ui'; g.textBaseline = 'middle';
    for (let i = 0; i <= 8; i++) { const p = m.lo + ((m.hi - m.lo) * i) / 8; g.fillText(px(p), mw + side + 4, y(p)); }
    g.fillStyle = '#fff'; g.fillText(`▶ ${px(last)}`, mw + side + 4, y(last));
    const tag = (c: Cluster | null, col: string, label: string) => {
      if (!c) return;
      g.strokeStyle = col; g.lineWidth = 1.5; g.setLineDash([2, 3]);
      g.beginPath(); g.moveTo(0, y(c.price)); g.lineTo(mw + side, y(c.price)); g.stroke(); g.setLineDash([]); g.lineWidth = 1;
      g.fillStyle = col; g.font = 'bold 11px system-ui';
      g.fillText(`${label} ${px(c.price)} · ${c.dist >= 0 ? '+' : ''}${c.dist.toFixed(2)}% · ${usdK(c.usd)}`, 8, y(c.price) - 8);
      g.font = '11px system-ui';
    };
    const shorts = topClusters(m, 'short'), longs = topClusters(m, 'long');
    // levels: thin dashed lines for the 2nd/3rd clusters, the biggest one labelled on the map
    for (const [list, col] of [[shorts, 'rgba(255,128,149,.55)'], [longs, 'rgba(92,240,176,.55)']] as const) {
      for (const c of list) { g.strokeStyle = col; g.setLineDash([1, 4]); g.beginPath(); g.moveTo(0, y(c.price)); g.lineTo(mw + side, y(c.price)); g.stroke(); }
      g.setLineDash([]);
    }
    tag(r.short, '#ff8095', '🔴 En büyük short likidasyon kümesi');
    tag(r.long, '#5cf0b0', '🟢 En büyük long likidasyon kümesi');
    // legend box: the three levels on each side, nearest first, in plain words
    const lines: [string, string][] = [
      ['#ffd76a', 'LİKİDASYON SEVİYELERİ (fiyata yakından uzağa)'],
      ['#ff8095', '▲ Üstte · short likidasyonları (fiyat yükselirse patlar)'],
      ...shorts.map((c, i): [string, string] => ['#ffc2cc', `  ${i + 1}) ${px(c.price)}   +${c.dist.toFixed(2)}%   ${usdK(c.usd)}`]),
      ['#fff', `▶ Şu anki fiyat ${px(last)}`],
      ['#5cf0b0', '▼ Altta · long likidasyonları (fiyat düşerse patlar)'],
      ...longs.map((c, i): [string, string] => ['#c4ffe6', `  ${i + 1}) ${px(c.price)}   ${c.dist.toFixed(2)}%   ${usdK(c.usd)}`]),
    ];
    const bw = 330, lh = 16, bx = 10, by = 10;
    g.fillStyle = 'rgba(8,6,24,.82)'; g.strokeStyle = 'rgba(255,215,106,.5)';
    g.beginPath(); g.roundRect(bx, by, bw, lines.length * lh + 12, 8); g.fill(); g.stroke();
    lines.forEach(([col, text], i) => { g.fillStyle = col; g.font = i === 0 ? 'bold 11px system-ui' : '12px system-ui'; g.fillText(text, bx + 10, by + 14 + i * lh); });
    // colour scale
    const sx = mw - 170, sy = H - 22;
    for (let i = 0; i < 120; i++) { g.fillStyle = color(i / 119); g.fillRect(sx + i, sy, 1, 8); }
    g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '10px system-ui';
    g.fillText('az', sx - 16, sy + 4); g.fillText('çok likidasyon', sx + 124, sy + 4);
    const row = this.market.rows.get(r.symbol);
    const paint = (flow: Flow) => {
      this.comment.innerHTML = `<h3>🤖 ${base(r.symbol)} · ${TF_LABEL[this.tf]} yorumu</h3>`
        + `<div class="lm-flow">${pressureBar(flow.buy, 'Alıcı baskısı (1s) ')}<span>Fonlama ${flow.funding === null ? '–' : `${flow.funding >= 0 ? '+' : ''}${flow.funding.toFixed(3)}%`}</span><span>OI 15dk ${flow.oi15 === null ? '–' : `${flow.oi15 >= 0 ? '+' : ''}${flow.oi15.toFixed(1)}%`}</span></div>`
        + liqComment(m, this.btcDir, base(r.symbol), r.symbol === 'BTCUSDT', flow);
    };
    const btcRow = this.rows.find((x) => x.symbol === 'BTCUSDT');
    const flow: Flow = { buy: null, funding: row?.funding ?? null, oi15: row?.oiCh15m ?? null, corr: btcRow && r.symbol !== 'BTCUSDT' ? correlation(m.bars, btcRow.map.bars) : null, dom: null };
    paint(flow);
    const sym = r.symbol;
    void Promise.all([pressure(sym, '5m').catch(() => ({ hour: null })), btcDominance(this.market.rows.get('BTCUSDT')?.ch24h ?? null)])
      .then(([p, dom]) => { if (this.selected === sym) paint({ ...flow, buy: p.hour, dom }); });
    this.title.textContent = `${base(r.symbol)} · ${TF_LABEL[this.tf]} · tahmini likidasyon haritası · ${MODELS[this.model].name}`;
  }
}

/**
 * Kural tabanlı yorum (not an AI model, nothing leaves the computer): nearest clusters up and down,
 * which side is heavier (the "magnet") and whether BTC's trend on the same timeframe agrees.
 */
export interface Flow { buy: number | null; funding: number | null; oi15: number | null; corr?: number | null; dom?: Dominance | null }
export interface Dominance { btc: number; trend: number }

/** Pearson correlation of candle-to-candle returns over the last n candles (aligned by time). */
export function correlation(a: Bar[], b: Bar[], n = 100): number | null {
  const bt = new Map(b.map((x) => [Number(x.time), x.close]));
  const ra: number[] = [], rb: number[] = [];
  const tail = a.slice(-(n + 1));
  for (let i = 1; i < tail.length; i++) {
    const p0 = bt.get(Number(tail[i - 1].time)), p1 = bt.get(Number(tail[i].time));
    if (!p0 || !p1) continue;
    ra.push(tail[i].close / tail[i - 1].close - 1); rb.push(p1 / p0 - 1);
  }
  if (ra.length < 20) return null;
  const ma = ra.reduce((s, v) => s + v, 0) / ra.length, mb = rb.reduce((s, v) => s + v, 0) / rb.length;
  let c = 0, va = 0, vb = 0;
  for (let i = 0; i < ra.length; i++) { c += (ra[i] - ma) * (rb[i] - mb); va += (ra[i] - ma) ** 2; vb += (rb[i] - mb) ** 2; }
  return va > 0 && vb > 0 ? c / Math.sqrt(va * vb) : null;
}

let domCache: { at: number; v: Dominance | null } = { at: 0, v: null };
/**
 * BTC dominance from CoinGecko /global (free, CORS open), 10 min cache. Its direction: BTC's 24h
 * change against the whole market's 24h market-cap change (BTC beating the market = dominance rising).
 */
export async function btcDominance(btc24h: number | null): Promise<Dominance | null> {
  if (Date.now() - domCache.at < 10 * 60_000) return domCache.v;
  try {
    const r = await fetch('https://api.coingecko.com/api/v3/global', { signal: AbortSignal.timeout(10_000) });
    const d = (await r.json()) as { data: { market_cap_percentage: { btc: number }; market_cap_change_percentage_24h_usd: number } };
    const diff = btc24h === null ? 0 : btc24h - d.data.market_cap_change_percentage_24h_usd;
    domCache = { at: Date.now(), v: { btc: d.data.market_cap_percentage.btc, trend: diff > 0.3 ? 1 : diff < -0.3 ? -1 : 0 } };
  } catch { domCache = { at: Date.now() - 8 * 60_000, v: domCache.v }; }
  return domCache.v;
}

/** Same rule as the comment: sum of the 3 biggest clusters each side, 1.3x heavier wins. */
export function magnet(m: LiqMap): { pull: number; up: number; dn: number } {
  const up = topClusters(m, 'short').reduce((s, c) => s + c.usd, 0), dn = topClusters(m, 'long').reduce((s, c) => s + c.usd, 0);
  return { pull: up > dn * 1.3 ? 1 : dn > up * 1.3 ? -1 : 0, up, dn };
}

export function liqComment(m: LiqMap, btc: number, coin: string, isBtc: boolean, flow: Flow = { buy: null, funding: null, oi15: null }): string {
  const up = topClusters(m, 'short'), dn = topClusters(m, 'long');
  if (!up.length || !dn.length) return 'Yorum için yeterli küme yok.';
  const { pull, up: sumUp, dn: sumDn } = magnet(m);
  const u = up[0], d = dn[0];
  const bigU = up.reduce((a, c) => (c.usd > a.usd ? c : a)), bigD = dn.reduce((a, c) => (c.usd > a.usd ? c : a));
  const btcTxt = isBtc ? '' : btc > 0 ? 'BTC bu zaman diliminde YUKARI (EMA50 > EMA200).' : btc < 0 ? 'BTC bu zaman diliminde AŞAĞI (EMA50 < EMA200).' : 'BTC yönsüz.';
  const out: string[] = [];
  out.push(`<b>Olası yukarı hedef:</b> ${px(u.price)} (+${u.dist.toFixed(2)}%)${bigU !== u ? `, büyük küme ${px(bigU.price)} (+${bigU.dist.toFixed(2)}%)` : ''} — buradaki short likidasyonları fiyatı mıknatıs gibi çekebilir.`);
  out.push(`<b>Olası aşağı hedef:</b> ${px(d.price)} (${d.dist.toFixed(2)}%)${bigD !== d ? `, büyük küme ${px(bigD.price)} (${bigD.dist.toFixed(2)}%)` : ''} — long likidasyonları burada birikmiş.`);
  out.push(pull > 0 ? `<b>Mıknatıs:</b> üst taraf ${(sumUp / sumDn).toFixed(1)} kat daha ağır → yukarı süpürme ihtimali daha yüksek.`
    : pull < 0 ? `<b>Mıknatıs:</b> alt taraf ${(sumDn / sumUp).toFixed(1)} kat daha ağır → aşağı süpürme ihtimali daha yüksek.`
    : '<b>Mıknatıs:</b> iki taraf dengeli → önce yakın olan küme (ya da yatay seyir) beklenir.');
  const dir = isBtc ? pull : btc;
  if (!isBtc) out.push(`<b>BTC'ye göre:</b> ${btcTxt}`);
  // order flow: buyers vs sellers (last hour), funding (who is crowded) and open interest (new money or not)
  let flowScore = 0;
  const fl: string[] = [];
  if (flow.buy !== null) {
    const b = Math.round(flow.buy * 100);
    if (b >= 55) { flowScore++; fl.push(`son 1 saatte <span class="up">alıcılar baskın (%${b})</span>`); }
    else if (b <= 45) { flowScore--; fl.push(`son 1 saatte <span class="down">satıcılar baskın (%${100 - b})</span>`); }
    else fl.push(`alıcı/satıcı dengeli (%${b} alış)`);
  }
  if (flow.funding !== null) {
    const f = flow.funding;
    if (f >= 0.03) { flowScore -= 0.5; fl.push(`fonlama <span class="down">+${f.toFixed(3)}%</span>: longlar kalabalık → aşağıdaki long kümesi süpürülmeye daha açık`); }
    else if (f <= -0.03) { flowScore += 0.5; fl.push(`fonlama <span class="up">${f.toFixed(3)}%</span>: shortlar kalabalık → yukarıdaki short kümesi süpürülmeye (short sıkışması) daha açık`); }
    else fl.push(`fonlama normal (${f >= 0 ? '+' : ''}${f.toFixed(3)}%)`);
  }
  if (flow.oi15 !== null) {
    const o = flow.oi15;
    if (o >= 1) fl.push(`açık pozisyon 15 dk'da <b>+${o.toFixed(1)}%</b>: yeni kaldıraçlı pozisyon giriyor → kümeler büyüyor, sert süpürme riski artıyor`);
    else if (o <= -1) fl.push(`açık pozisyon 15 dk'da <b>${o.toFixed(1)}%</b>: pozisyonlar kapanıyor/likide oluyor → kümeler eriyor, hareket yorulabilir`);
    else fl.push(`açık pozisyon sabit (${o >= 0 ? '+' : ''}${o.toFixed(1)}%)`);
  }
  if (fl.length) out.push(`<b>Akış:</b> ${fl.join(' · ')}.`);
  // BTC correlation and dominance: how much BTC's direction should weigh for this coin
  let btcWeight = 1;
  const bt: string[] = [];
  if (!isBtc && flow.corr !== null && flow.corr !== undefined) {
    const c = flow.corr;
    if (c >= 0.7) { btcWeight = 1.5; bt.push(`BTC ile korelasyon <b>yüksek (${c.toFixed(2)})</b>: BTC nereye giderse bu coin büyük ihtimalle oraya gider, BTC yönü belirleyici`); }
    else if (c >= 0.4) bt.push(`BTC ile korelasyon <b>orta (${c.toFixed(2)})</b>: BTC yönü önemli ama tek başına yetmez`);
    else { btcWeight = 0.5; bt.push(`BTC ile korelasyon <b>düşük (${c.toFixed(2)})</b>: bu coin kendi hikâyesiyle hareket ediyor, kümeler ve akış daha önemli`); }
  }
  if (flow.dom) {
    const d = flow.dom;
    const t = d.trend > 0 ? 'yükseliyor' : d.trend < 0 ? 'düşüyor' : 'yatay';
    bt.push(`BTC dominansı <b>%${d.btc.toFixed(1)}</b> ve ${t}${isBtc ? '' : d.trend > 0 ? ' → altcoinler BTC\'ye göre zayıf kalabilir, yukarı kümelere temkinli bak' : d.trend < 0 ? ' → para altcoinlere akıyor, yukarı kümeler daha ulaşılabilir' : ''}`);
  }
  if (bt.length) out.push(`<b>BTC etkisi:</b> ${bt.join(' · ')}.`);
  const fdir = flowScore >= 1 ? 1 : flowScore <= -1 ? -1 : 0;
  let plan: string;
  if (pull !== 0 && dir === pull) {
    plan = pull > 0
      ? `Kümeler ve ${isBtc ? 'yapı' : 'BTC'} aynı yönde (YUKARI). Senaryo: ${coin} için ${px(u.price)} ve sonra ${px(bigU.price)} hedeflenebilir; ${px(d.price)} altına sarkma bu senaryoyu bozar (stop bölgesi).`
      : `Kümeler ve ${isBtc ? 'yapı' : 'BTC'} aynı yönde (AŞAĞI). Senaryo: ${coin} için ${px(d.price)} ve sonra ${px(bigD.price)} hedeflenebilir; ${px(u.price)} üstü bu senaryoyu bozar (stop bölgesi).`;
  } else if (pull !== 0 && dir !== 0) {
    plan = `Kümeler ${pull > 0 ? 'yukarıyı' : 'aşağıyı'}, BTC ${dir > 0 ? 'yukarıyı' : 'aşağıyı'} gösteriyor — çelişki var. Önce ${pull > 0 ? px(u.price) : px(d.price)} süpürmesi gelip sonra BTC yönüne dönüş olabilir; acele etmeden teyit beklemek daha güvenli.`;
  } else {
    plan = `Net yön yok. ${px(d.price)} – ${px(u.price)} arası bant içinde kalma ihtimali; bandın kırıldığı yöne göre hareket etmek daha mantıklı.`;
  }
  if (!isBtc && btcWeight >= 1.5 && btc !== 0 && pull !== 0 && btc !== pull) plan += ` Korelasyon yüksek olduğu için BTC'nin ${btc > 0 ? 'yukarı' : 'aşağı'} yönü kümelerden daha ağır basar.`;
  if (!isBtc && btcWeight <= 0.5 && pull !== 0) plan += ` Korelasyon düşük; burada kümelerin ${pull > 0 ? 'yukarı' : 'aşağı'} çekimi BTC'den daha önemli.`;
  if (!isBtc && flow.dom?.trend === 1 && pull > 0) plan += ' Dominans yükselirken altcoin yükselişleri sık sık yarım kalır; hedefi yakın küme tut.';
  if (fdir !== 0) plan += fdir === pull || fdir === dir
    ? ` Alıcı/satıcı akışı da ${fdir > 0 ? 'yukarıyı' : 'aşağıyı'} destekliyor.`
    : ` Ancak alıcı/satıcı akışı ${fdir > 0 ? 'yukarı' : 'aşağı'} yönlü — ters sinyal, temkinli ol.`;
  out.push(`<b>Değerlendirme:</b> ${plan}`);
  out.push('<small>Kurallara dayalı otomatik yorum (tahmini model, borsa verisi değil). Yatırım tavsiyesi değildir; stopsuz işlem açma.</small>');
  return out.map((x) => `<p>${x}</p>`).join('');
}
