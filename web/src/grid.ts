import { Hacim3d } from './hacim3d';
import { TF_SEC } from './forecast';
import { forecast, forecastOn, price } from './forecast';
import { paraAkisi } from './para-akisi';
import {
  CandlestickSeries,
  createChart,
  createSeriesMarkers,
  LineSeries,
  HistogramSeries,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  LineStyle,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';

import { followBg } from './chart-bg';
import { candles } from './api';
import { EW_NAMES, TGF, bollinger, divergences, macd, elliottRadar, smartTrail, sma, structure, trendPowerFilter } from './indicators';
import { btcTrend } from './wave3';
import { CHART_FONT, INTERVALS, liveBar, type Bar } from './chart';
import { base, pct, priceDigits, px, tone, usd, chartTime } from './format';
import { t } from './i18n';
import type { Market } from './market';
import { load, save } from './storage';
import { ShapesPrimitive } from './studies';
import type { CandleDto, SymbolMetrics } from './types';

const CELLS = 12;
const HISTORY = 420; // the forecast's votes need 400 closed candles
const CACHE_MS = 60_000;
/** History requests in flight at once: a page of twelve should not hit the exchange in one burst. */
const PARALLEL = 4;
/** The page keeps its pairs for this long, so charts do not reshuffle while you read them. */
const REORDER_MS = 60_000;

type GridStudyId = 'trail' | 'ew' | 'tgf' | 'vol' | 'smc' | 'div' | 'btc' | 'bb' | 'macd' | 'para' | 'odds';
const GRID_STUDIES: Array<[GridStudyId, string]> = [
  ['trail', 'Smart trail'], ['ew', 'Elliott Dalga Radarı'], ['tgf', 'Trend Gücü + Filtre'], ['vol', 'Hacim teyidi'],
  ['smc', 'BOS / CHoCH + emir bloğu'], ['div', 'RSI uyumsuzluğu'], ['btc', 'BTC trend rozeti'], ['bb', 'Bollinger Bantları'], ['macd', 'MACD'],
  ['para', 'Para akışı uyumsuzluğu'], ['odds', '🔮 Olasılık'],
];
const gridStudies = (): Record<GridStudyId, boolean> => ({ trail: true, ew: true, tgf: true, vol: true, smc: true, div: true, btc: true, bb: true, macd: true, para: true, odds: true, ...load<Partial<Record<GridStudyId, boolean>>>('grid.studies', {}) });

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

interface Cell {
  box: HTMLElement;
  head: HTMLButtonElement;
  chartEl: HTMLElement;
  chart: IChartApi;
  candles: ISeriesApi<'Candlestick'>;
  /** Smart trail line (green up, red down) and the Elliott Wave Radar count, user's request 17.12 */
  trail: ISeriesApi<'Line'>;
  wave: ISeriesApi<'Line'>;
  marks: ISeriesMarkersPluginApi<Time>;
  /** the filled Trend Gücü AL / SAT labels of the big chart (19.12) */
  tags: ShapesPrimitive;
  ewTag: HTMLElement;
  odds: HTMLElement;
  data?: CandleDto[];
  bb: ISeriesApi<'Line'>[];
  macd: { hist: ISeriesApi<'Histogram'>; line: ISeriesApi<'Line'>; sig: ISeriesApi<'Line'> } | null;
  vol: ISeriesApi<'Histogram'>;
  obLines: IPriceLine[];
  walls: Map<string, IPriceLine>;
  symbol: string | null;
  /** symbol|interval of the candles on screen, null while loading */
  shown: string | null;
  last: Bar | null;
  token: number;
}

/**
 * The v1 chart grid: twelve live candlestick charts for the pairs the screener lists, in its
 * order, paged. History is fetched once per pair and timeframe; afterwards each chart follows
 * the market stream like the big chart does, and shows the order book walls of its pair.
 */
export class ChartGrid {
  private readonly root = document.getElementById('cells')!;
  private readonly tfEl = document.getElementById('g-tf')!;
  private readonly pageEl = document.getElementById('g-page')!;
  private readonly metaEl = document.getElementById('g-meta')!;
  private readonly market: Market;
  private readonly source: () => { rows: SymbolMetrics[]; label: string };
  private readonly onOpen: (symbol: string) => void;
  private readonly cache = new Map<string, { at: number; data: CandleDto[] }>();
  private cells: Cell[] = [];
  private interval = load('gridInterval', '15m');
  private page = 0;
  private pages = 1;
  private symbols: string[] = [];
  private orderedAt = 0;
  private active = false;
  private pointerInside = false;
  private queue: Array<() => Promise<void>> = [];
  private running = 0;

  constructor(
    market: Market,
    source: () => { rows: SymbolMetrics[]; label: string },
    onOpen: (symbol: string) => void,
  ) {
    this.market = market;
    this.source = source;
    this.onOpen = onOpen;
    this.renderTimeframes();
    this.mountStudyMenu();
    this.tfEl.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLElement>('[data-tf]');
      if (!button || button.dataset.tf === this.interval) return;
      this.interval = button.dataset.tf!;
      save('gridInterval', this.interval);
      this.renderTimeframes();
      this.fill();
    });
    document.getElementById('g-prev')!.addEventListener('click', () => this.turn(-1));
    document.getElementById('g-next')!.addEventListener('click', () => this.turn(1));
    this.root.addEventListener('pointerenter', () => (this.pointerInside = true));
    this.root.addEventListener('pointerleave', () => (this.pointerInside = false));

    market.delta.on((changes) => {
      if (!this.active) return;
      for (const [, row] of changes) {
        const cell = this.cells.find((c) => c.symbol === row.symbol);
        if (cell) this.tick(cell, row);
      }
    });
    market.wallsUpdated.on(() => this.active && this.cells.forEach((c) => this.syncWalls(c)));
    market.snapshot.on(() => this.active && this.reorder(true));
    setInterval(() => this.active && !this.pointerInside && this.reorder(false), 5_000);
  }

  setActive(active: boolean) {
    this.active = active;
    if (!active) return;
    if (!this.cells.length) this.build();
    this.reorder(true);
  }

  private turn(by: number) {
    const next = Math.min(this.pages - 1, Math.max(0, this.page + by));
    if (next === this.page) return;
    this.page = next;
    this.reorder(true);
  }

  /** Takes the screener's current list; a forced call also re-reads the order. */
  private reorder(force: boolean) {
    const { rows, label } = this.source();
    this.pages = Math.max(1, Math.ceil(rows.length / CELLS));
    this.page = Math.min(this.page, this.pages - 1);
    this.pageEl.textContent = `${this.page + 1} / ${this.pages}`;
    this.metaEl.textContent = t('{label}, {n} pairs, in screener order', { label, n: rows.length });
    if (!force && Date.now() - this.orderedAt < REORDER_MS) return;
    const next = rows.slice(this.page * CELLS, this.page * CELLS + CELLS).map((r) => r.symbol);
    this.orderedAt = Date.now();
    if (next.join() === this.symbols.join()) return;
    this.symbols = next;
    this.fill();
  }

  private renderTimeframes() {
    this.tfEl.innerHTML = Object.keys(INTERVALS)
      .map((tf) => `<button role="tab" data-tf="${tf}" aria-selected="${tf === this.interval}">${t(tf)}</button>`)
      .join('');
  }

  private build() {
    const up = css('--up');
    const down = css('--down');
    const ink3 = css('--ink-3');
    for (let i = 0; i < CELLS; i++) {
      const box = document.createElement('article');
      box.className = 'cell';
      box.innerHTML = `<button type="button" class="cell-head"></button><div class="cell-chart" data-failed="${t('History unavailable')}"></div>`;
      this.root.append(box);
      const head = box.querySelector<HTMLButtonElement>('.cell-head')!;
      const chartEl = box.querySelector<HTMLElement>('.cell-chart')!;
      const chart = createChart(chartEl, {
        autoSize: true,
        layout: { background: { color: 'transparent' }, textColor: ink3, fontFamily: CHART_FONT, fontSize: 10, attributionLogo: false },
        grid: { vertLines: { visible: false }, horzLines: { color: css('--rule-soft') } },
        rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.08 } },
        localization: chartTime.localization as never,
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 3, tickMarkFormatter: chartTime.tickMarkFormatter as never },
        crosshair: { vertLine: { color: ink3, labelVisible: false }, horzLine: { color: ink3, labelBackgroundColor: css('--rule') } },
      });
      followBg(chart);
      const candles = chart.addSeries(CandlestickSeries, {
        upColor: up,
        downColor: down,
        wickUpColor: up,
        wickDownColor: down,
        borderVisible: false,
        priceLineColor: ink3,
        priceLineStyle: LineStyle.Dotted,
      });
      const trail = chart.addSeries(LineSeries, { lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      const wave = chart.addSeries(LineSeries, { lineWidth: 1, color: css('--amber') || '#f5b041', priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, pointMarkersVisible: true });
      const marks = createSeriesMarkers(candles, []);
      const tags = new ShapesPrimitive();
      candles.attachPrimitive(tags);
      const ewTag = document.createElement('span');
      ewTag.className = 'cell-ew';
      ewTag.style.cssText = 'position:absolute;left:6px;top:4px;z-index:3;font-size:10px;opacity:.85;pointer-events:none;white-space:nowrap';
      chartEl.style.position = 'relative';
      const odds = document.createElement('span');
      odds.className = 'cell-odds';
      chartEl.append(ewTag, odds);
      const vol = chart.addSeries(HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false });
      chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 }, visible: false });
      const bbOpt = { lineWidth: 1 as const, color: 'rgba(120,144,255,.55)', priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
      const bb = [chart.addSeries(LineSeries, bbOpt), chart.addSeries(LineSeries, { ...bbOpt, lineStyle: LineStyle.Dashed }), chart.addSeries(LineSeries, bbOpt)];
      const cell: Cell = { box, head, chartEl, chart, candles, trail, wave, marks, tags, ewTag, odds, vol, obLines: [], bb, macd: null, walls: new Map(), symbol: null, shown: null, last: null, token: 0 };
      head.addEventListener('click', () => cell.symbol && this.onOpen(cell.symbol));
      chartEl.addEventListener('dblclick', () => cell.symbol && this.onOpen(cell.symbol));
      new Hacim3d(chart, chartEl, { small: true, bars: () => (cell.shown ? cell.data ?? [] : []), sec: () => TF_SEC[this.interval] ?? 3600, key: () => cell.shown ?? '', flat: (visible) => vol.applyOptions({ visible }) });
      this.cells.push(cell);
    }
  }

  /** Points every cell at its pair for this page and timeframe, loading only what changed. */
  private fill() {
    this.queue = [];
    this.cells.forEach((cell, i) => {
      const symbol = this.symbols[i] ?? null;
      cell.box.hidden = symbol === null;
      const key = symbol && `${symbol}|${this.interval}`;
      if (symbol === cell.symbol && key === cell.shown) return;
      cell.symbol = symbol;
      cell.shown = null;
      cell.last = null;
      cell.token++;
      // never let the previous pair's candles pass for the new one while it loads
      cell.candles.setData([]);
      cell.trail.setData([]);
      cell.wave.setData([]);
      cell.marks.setMarkers([]);
      cell.tags.set([]);
      cell.vol.setData([]);
      this.clearOb(cell);
      cell.ewTag.textContent = cell.odds.textContent = '';
      this.clearWalls(cell);
      if (!symbol) return;
      cell.box.classList.add('loading');
      const row = this.market.rows.get(symbol);
      if (row) this.renderHead(cell, row);
      const token = cell.token;
      this.enqueue(() => this.load(cell, symbol, this.interval, token));
    });
    this.pump();
  }

  private enqueue(job: () => Promise<void>) {
    this.queue.push(job);
  }

  private pump() {
    while (this.running < PARALLEL && this.queue.length) {
      const job = this.queue.shift()!;
      this.running++;
      void job().finally(() => {
        this.running--;
        this.pump();
      });
    }
  }

  private async load(cell: Cell, symbol: string, interval: string, token: number) {
    const key = `${symbol}|${interval}`;
    let entry = this.cache.get(key);
    if (!entry || Date.now() - entry.at > CACHE_MS) {
      try {
        entry = { at: Date.now(), data: await candles(symbol, interval, HISTORY, true) };
        this.cache.set(key, entry);
        if (this.cache.size > 120) this.cache.delete(this.cache.keys().next().value!);
      } catch {
        if (token === cell.token) cell.box.classList.replace('loading', 'failed');
        return;
      }
    }
    if (token !== cell.token || !entry.data.length) return; // the cell moved on to another pair meanwhile
    const bars: Bar[] = entry.data.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close }));
    this.paintStudies(cell, entry.data);
    const digits = priceDigits(bars.at(-1)!.close);
    cell.candles.applyOptions({ priceFormat: { type: 'custom', formatter: (v: number) => px(v), minMove: 10 ** -digits } });
    cell.candles.setData(bars);
    cell.last = bars.at(-1)!;
    cell.shown = key;
    cell.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, bars.length - 90), to: bars.length + 2 });
    cell.box.classList.remove('loading', 'failed');
    this.syncWalls(cell);
  }

  private clearOb(cell: Cell) {
    for (const l of cell.obLines) cell.candles.removePriceLine(l);
    cell.obLines = [];
  }

  private btcDir = new Map<string, { at: number; dir: number }>();

  /** BTCUSDT.P EMA50/200 direction on the grid's timeframe, refreshed every 5 minutes. */
  private async btc(interval: string): Promise<number> {
    const hit = this.btcDir.get(interval);
    if (hit && Date.now() - hit.at < 5 * 60_000) return hit.dir;
    try {
      const dir = btcTrend((await candles('BTCUSDT', interval, 300)).slice(0, -1));
      this.btcDir.set(interval, { at: Date.now(), dir });
      return dir;
    } catch {
      return hit?.dir ?? 0;
    }
  }

  /** Smart trail + Elliott Wave Radar + volume, structure/order blocks and RSI divergence (17.12). */
  private paintStudies(cell: Cell, data: CandleDto[]) {
    cell.data = data;
    const G = gridStudies();
    const closed = data.slice(0, -1);
    cell.trail.setData([]);
    cell.wave.setData([]);
    cell.vol.setData([]);
    for (const l of cell.bb) l.setData([]);
    this.clearOb(cell);
    cell.ewTag.textContent = '';
    cell.tags.set([]);
    if (!G.macd && cell.macd) {
      for (const sr of Object.values(cell.macd)) cell.chart.removeSeries(sr);
      cell.macd = null;
    }
    if (closed.length < 30) { cell.marks.setMarkers([]); return; }
    const up = css('--up');
    const down = css('--down');
    const amber = css('--amber') || '#f5b041';
    const time = (i: number) => closed[i].time as UTCTimestamp;
    const marks: SeriesMarker<Time>[] = [];
    if (G.trail) {
      try {
        const st = smartTrail(closed);
        cell.trail.setData(st.line.flatMap((v, i) => (v === null ? [] : [{ time: time(i), value: v, color: st.dir[i] > 0 ? up : down }])));
        for (const f of st.flips.slice(-6)) {
          const strong = f.score === 4;
          marks.push({ time: time(f.i), position: f.dir > 0 ? 'belowBar' : 'aboveBar', color: f.dir > 0 ? up : down, shape: f.dir > 0 ? 'arrowUp' : 'arrowDown', size: strong ? 1.2 : 0.7, text: strong ? '4/4' : '' });
        }
      } catch {
        // not enough data
      }
    }
    let ewText = '';
    if (G.ew) {
      try {
        const ew = elliottRadar(closed);
        const pts = ew.points.filter((p) => p.i >= 0);
        cell.wave.applyOptions({ color: ew.dir === 1 ? up : ew.dir === -1 ? down : amber });
        cell.wave.setData(pts.map((p) => ({ time: time(p.i), value: p.p })));
        for (let k = 1; k < pts.length; k++) {
          marks.push({ time: time(pts[k].i), position: pts[k].p > pts[k - 1].p ? 'aboveBar' : 'belowBar', color: amber, shape: 'square', size: 0.4, text: ew.labels[k - 1] ?? '' });
        }
        const arrow = ew.dir === 1 ? ' ▲' : ew.dir === -1 ? ' ▼' : '';
        if (ew.type !== 'NONE') ewText = `<span style="color:${ew.dir === 1 ? up : ew.dir === -1 ? down : amber}">EW ${EW_NAMES[ew.type]}${arrow} · ${ew.score.toFixed(0)}</span>`;
      } catch {
        // not enough data
      }
    }
    if (G.vol) {
      // volume confirmation: bars above twice the 20-bar average stand out, with a dot under them
      const vAvg = sma(closed.map((b) => b.volume), 20);
      cell.vol.setData(closed.map((b, i) => {
        const hot = vAvg[i] !== null && b.volume > 2 * vAvg[i]!;
        return { time: time(i), value: b.volume, color: hot ? (b.close >= b.open ? up : down) : 'rgba(128,128,128,.25)' };
      }));
      closed.forEach((b, i) => {
        if (i >= closed.length - 60 && vAvg[i] !== null && b.volume > 2 * vAvg[i]!) marks.push({ time: time(i), position: 'belowBar', color: amber, shape: 'circle', size: 0.3 });
      });
    }
    if (G.smc) {
      // structure breaks and the nearest live order block on each side
      try {
        const { breaks, blocks } = structure(closed);
        for (const b of breaks.slice(-2)) marks.push({ time: time(b.to), position: b.bull ? 'aboveBar' : 'belowBar', color: b.bull ? up : down, shape: 'circle', size: 0.3, text: b.label ?? 'BOS' });
        const last = closed.at(-1)!.close;
        const near = (bull: boolean) => blocks.filter((z) => z.bull === bull).sort((a, b) => Math.abs((a.top + a.bottom) / 2 - last) - Math.abs((b.top + b.bottom) / 2 - last))[0];
        for (const z of [near(true), near(false)]) {
          if (!z) continue;
          cell.obLines.push(cell.candles.createPriceLine({ price: (z.top + z.bottom) / 2, color: z.bull ? up : down, lineWidth: 1, lineStyle: LineStyle.SparseDotted, axisLabelVisible: false, title: 'OB' }));
        }
      } catch {
        // structure needs enough swings
      }
    }
    if (G.div) {
      try {
        for (const d of divergences(closed).sort((a, b) => a.to - b.to).slice(-2)) {
          marks.push({ time: time(d.to), position: d.bull ? 'belowBar' : 'aboveBar', color: d.bull ? up : down, shape: d.bull ? 'arrowUp' : 'arrowDown', size: 0.5, text: d.bull ? 'Div▲' : 'Div▼' });
        }
      } catch {
        // not enough data
      }
    }
    const closes = closed.map((b) => b.close);
    if (G.bb) {
      // Bollinger 20, 2σ: upper / middle (dashed) / lower
      const b = bollinger(closes, 20, 2);
      [b.upper, b.mid, b.lower].forEach((line, k) => cell.bb[k].setData(line.flatMap((v, i) => (v === null ? [] : [{ time: time(i), value: v }]))));
    }
    if (G.macd) {
      // MACD 12/26/9 in a small pane under the price
      if (!cell.macd) {
        const o = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
        cell.macd = {
          hist: cell.chart.addSeries(HistogramSeries, o, 1),
          line: cell.chart.addSeries(LineSeries, { ...o, lineWidth: 1, color: '#4f8cff' }, 1),
          sig: cell.chart.addSeries(LineSeries, { ...o, lineWidth: 1, color: '#ff9f43' }, 1),
        };
        cell.chart.panes().forEach((pn, i) => pn.setStretchFactor(i === 0 ? 4 : 1));
      }
      const m = macd(closes);
      const pts = (l: typeof m.line) => l.flatMap((v, i) => (v === null ? [] : [{ time: time(i), value: v }]));
      cell.macd.hist.setData(m.hist.flatMap((v, i) => (v === null ? [] : [{ time: time(i), value: v, color: v >= 0 ? (v >= (m.hist[i - 1] ?? 0) ? up : 'rgba(38,166,154,.45)') : (v <= (m.hist[i - 1] ?? 0) ? down : 'rgba(239,83,80,.45)') }])));
      cell.macd.line.setData(pts(m.line));
      cell.macd.sig.setData(pts(m.signal));
    }
    let tgfText = '';
    if (G.tgf) {
      // Trend Gücü + Filtre (17.12): the last three trend AL/SAT turns and the power badge
      try {
        const g = trendPowerFilter(closed, { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) });
        cell.tags.set(g.trendFlips.slice(-3).map((f) => ({ kind: 'tag', at: f.i, price: f.dir === 1 ? closed[f.i].low : closed[f.i].high, dir: f.dir, label: f.dir === 1 ? '▲ AL' : '▼ SAT', hot: f === g.trendFlips.at(-1) })));
        const L = g.last;
        if (L.power !== null) tgfText = `<span style="color:${L.dir > 0 ? up : L.dir < 0 ? down : 'inherit'}">TGF ${L.dir > 0 ? '▲' : L.dir < 0 ? '▼' : '–'} ${L.power.toFixed(0)}${L.rising ? '↑' : L.falling ? '↓' : ''}</span>`;
      } catch {
        // not enough data
      }
    }
    const tag = (btc: string) => { cell.ewTag.innerHTML = [btc, tgfText, ewText].filter(Boolean).join(' · '); };
    tag('');
    if (G.btc) {
      const token = cell.token;
      void this.btc(this.interval).then((dir) => {
        if (token !== cell.token) return;
        tag(`<b style="color:${dir > 0 ? up : dir < 0 ? down : 'inherit'}">${dir > 0 ? 'BTC ▲' : dir < 0 ? 'BTC ▼' : 'BTC –'}</b>`);
      });
    }
    marks.sort((a, b) => Number(a.time) - Number(b.time));
    if (G.para) {
      for (const s of paraAkisi(closed).signals.slice(-3)) marks.push({ time: time(s.i), position: s.dir > 0 ? 'belowBar' : 'aboveBar', color: s.dir > 0 ? '#22d3ee' : '#ff9f1c', shape: 'circle', size: 1, text: s.dir > 0 ? '💵 fiyat düşüyor' : '💸 fiyat yükseliyor' });
      marks.sort((a, b) => Number(a.time) - Number(b.time));
    }
    const f = G.odds && forecastOn() ? forecast(closed, this.interval) : null;
    cell.odds.textContent = f ? `🔮 ${f.dir > 0 ? '▲' : f.dir < 0 ? '▼' : '◆'} %${Math.round(f.dir < 0 ? 100 - f.up : f.up)}${f.dir ? ` → ${price(f.target)}` : ' kararsız'}` : '';
    cell.odds.dataset.dir = String(f?.dir ?? 0);
    cell.odds.title = f ? `Sonraki 6 mum; ölçülen isabet %${f.hit}. Yatırım tavsiyesi değildir.` : '';
    cell.marks.setMarkers(marks);
  }

  /** The grid's own indicator menu (17.12): a checkbox per study, kept in pulse.grid.studies. */
  private mountStudyMenu() {
    const box = document.createElement('details');
    box.className = 'g-studies';
    box.style.cssText = 'position:relative;margin-left:8px;font-size:12px';
    const G = gridStudies();
    box.innerHTML = `<summary style="cursor:pointer;list-style:none;padding:2px 8px;border:1px solid var(--rule);border-radius:6px">İndikatörler ▾</summary>
      <div style="position:absolute;z-index:20;top:26px;left:0;background:var(--panel, #111);border:1px solid var(--rule);border-radius:8px;padding:8px 10px;min-width:220px;display:grid;gap:4px">
      ${GRID_STUDIES.map(([id, name]) => `<label style="display:flex;gap:6px;align-items:center;white-space:nowrap"><input type="checkbox" data-gs="${id}"${G[id] ? ' checked' : ''}>${name}</label>`).join('')}
      </div>`;
    this.tfEl.after(box);
    box.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      const id = input.dataset.gs as GridStudyId | undefined;
      if (!id) return;
      save('grid.studies', { ...gridStudies(), [id]: input.checked });
      for (const cell of this.cells) if (cell.data && cell.shown) this.paintStudies(cell, cell.data);
    });
    document.addEventListener('pointerdown', (e) => { if (box.open && !(e.target as HTMLElement).closest('.g-studies')) box.open = false; });
  }

  private tick(cell: Cell, row: SymbolMetrics) {
    this.renderHead(cell, row);
    if (!cell.last || !cell.shown) return;
    cell.last = liveBar(cell.last, row.price, INTERVALS[this.interval], Math.floor(Date.now() / 1000));
    cell.candles.update(cell.last);
  }

  private renderHead(cell: Cell, r: SymbolMetrics) {
    const wall = this.market.nearestWall(r.symbol);
    cell.head.innerHTML = `<b>${base(r.symbol)}</b><span class="num">${px(r.price)}</span><span class="num ${tone(r.ch24h)}">${pct(r.ch24h)}</span>${
      wall && Math.abs(wall.distance) <= 1 ? `<span class="num wall ${wall.side === 'BID' ? 'up' : 'down'}">${usd(wall.size)} ${pct(wall.distance, 2)}</span>` : ''
    }<span class="num vol">${usd(r.vol24h)}</span>`;
    cell.head.title = t('Open {sym} in the terminal', { sym: base(r.symbol) });
  }

  /** Walls of the pair as dashed lines, diffed so the lines do not blink on every rescan. */
  private syncWalls(cell: Cell) {
    if (!cell.symbol || !cell.shown) return;
    const wanted = new Map(this.market.wallsFor(cell.symbol).map((w) => [`${w.side}:${w.price}`, w]));
    for (const [key, line] of cell.walls) {
      if (!wanted.has(key)) {
        cell.candles.removePriceLine(line);
        cell.walls.delete(key);
      }
    }
    for (const [key, w] of wanted) {
      if (cell.walls.has(key)) continue;
      cell.walls.set(
        key,
        cell.candles.createPriceLine({
          price: w.price,
          color: css(w.side === 'BID' ? '--up' : '--down'),
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: false,
        }),
      );
    }
  }

  private clearWalls(cell: Cell) {
    for (const line of cell.walls.values()) cell.candles.removePriceLine(line);
    cell.walls.clear();
  }
}
