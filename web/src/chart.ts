import {
  CandlestickSeries,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  LineStyle,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';

import type { Alerts } from './alerts';
import { followBg, paintBg } from './chart-bg';
import { addWatermark, paintWatermark } from './watermark';
import { Hacim3d } from './hacim3d';
import { candles, positioning, rawCandles } from './api';
import { pressure, pressureBar, type Pressure } from './flow';
import { profileCard } from './volprofile';
import { FootprintFeed, imbalances, rowStep } from './footprint';
import { rsiTrend } from './rsitrend';
import { srTrade } from './srtrade';
import { latestDivergence, DIV_LABEL } from './divalarm';
import { DrawLayer, type ToolId } from './draw';
import { base, priceDigits, px, usd, chartTime } from './format';
import { t } from './i18n';
import { ICONS, type IconName } from './icons';
import { IndicatorMenu, renderBacktest } from './indicator-menu';
import { mountIndDock } from './ind-dock';
import { ZamanKurali } from './zaman-kurali';
import { setupsStrategy, TGF, type Trade } from './indicators';
import type { Market } from './market';
import { load, save } from './storage';
import { flowOn, Studies, type BacktestLine } from './studies';
import { ChartYorum } from './chart-yorum';
import { mountRrKart, rrKarti } from './rr-kart';
import { Kart, ufukKarti } from './ichi-kart';
import { ucluHtml } from './uclu-kart';
import { analizKarti } from './analiz-kart';
import { CeliskiKutu } from './celiski-kutu';
import { binanceHtml, binancePos, binanceSatirlari } from './binance-satir';
import { liqHedef } from './liq-hedef';
import { LiqYol } from './liq-yol';
import { SeviyeSerit } from './seviye-serit';
import { ForecastLayer, forecastOn, setForecast, type Forecast } from './forecast';
import { heikin, heikinNext } from './heikin';
import type { LineAlarms } from './line-alarm';
import { ToolFavs } from './tool-favs';
import type { CandleDto, Liquidation, Signal } from './types';

export const INTERVALS: Record<string, number> = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14_400, '1d': 86_400 };
/** Enough for a 200-bar average to settle and still leave strategies hundreds of bars to trade. */
const HISTORY = 1000;
/** Hue of the buttons as steps away from the theme's own colour (--key): the longer the timeframe, the further. */
const TF_HUE = [-30, -22, -14, -6, 6, 16, 28, 42];
export const CHART_FONT = '"Onest Variable", system-ui, sans-serif';

/** The drawing toolbar, top to bottom. */
const TOOLS: Array<[ToolId, IconName, string]> = [
  ['trend', 'trend', t('Trend line')],
  ['ray', 'ray', t('Ray')],
  ['hline', 'hline', t('Horizontal level')],
  ['rect', 'rect', t('Zone')],
  ['fib', 'fib', t('Fibonacci retracement')],
  ['measure', 'measure', t('Ruler: change, bars and time between two points')],
];
/** The key that takes each tool, shown in its hint (see TOOL_KEYS in draw.ts). */
const TOOL_KEY: Record<ToolId, string> = { trend: 'T', ray: 'R', hline: 'H', rect: 'Z', fib: 'X', measure: 'M' };
const MIN_MARKER_USD = 5_000;

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export interface Bar {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
}

/**
 * The forming candle after a new price. Once its interval is over a new one opens at the last
 * close, so there is no visual gap before the next history load.
 */
export function liveBar(last: Bar, price: number, step: number, nowSec: number): Bar {
  if (nowSec >= last.time + step) {
    const time = (Math.floor(nowSec / step) * step) as UTCTimestamp;
    return { time, open: last.close, high: price, low: price, close: price };
  }
  return { ...last, close: price, high: Math.max(last.high, price), low: Math.min(last.low, price) };
}

/**
 * History comes from /api/candles once per symbol and timeframe; after that the forming
 * candle follows the live price from the market stream, and liquidations of this pair
 * are pinned to the candle they happened in.
 */
export class PriceChart {
  private readonly el = document.getElementById('chart')!;
  private readonly tfEl = document.getElementById('tf')!;
  private readonly backtestEl = document.getElementById('bt')!;
  private readonly toolsEl = document.getElementById('tools')!;
  private readonly draw: DrawLayer;
  /** Open times of the candles on screen, in seconds: the drawings' time axis. */
  private times: number[] = [];
  private readonly menu: IndicatorMenu;
  private studies: Studies | null = null;
  /** The candles on screen with volume, which the indicators read; the last one is live. */
  private history: CandleDto[] = [];
  private hacim: Hacim3d | null = null;
  private chart: IChartApi | null = null;
  private candles: ISeriesApi<'Candlestick'> | null = null;
  private markers: ISeriesMarkersPluginApi<Time> | null = null;
  private markerList: SeriesMarker<Time>[] = [];
  private lastBar: Bar | null = null;
  /** time left on the forming candle, under the last price on the price scale */
  private countdown: HTMLElement | null = null;
  private countdownTimer = 0;
  // Canlı hacim (16.12, user's request): the last candle's volume bar grows live and a box shows
  // it in USDT and against the average of the 20 candles before it.
  private volSeries: ISeriesApi<'Histogram'> | null = null;
  private liveVol: HTMLElement | null = null;
  private celiski: CeliskiKutu | null = null;
  private volTimer = 0;
  private press: Pressure = { candle: null, hour: null };
  // Hacim ayak izi (16.12): live trades binned per candle and price row, shown in a panel
  private fp: FootprintFeed | null = null;
  private fpBox: HTMLElement | null = null;
  // RSI Trend çoklu zaman dilimi (16.12): 15dk/1s/4s/1g state, refreshed every 2 minutes
  private rtMtf = new Map<string, string>();
  private rtAt = 0;
  private rtSym = '';
  // Destek/Direnç trade çoklu zaman dilimi (16.12)
  private srMtf = new Map<string, string>();
  private srAt = 0;
  private srSym = '';
  private dvMtf = new Map<string, string>();
  private dvAt = 0;
  private dvSym = '';
  private wallLines = new Map<string, IPriceLine>();
  private alertLines = new Map<number, IPriceLine>();
  private positioningKey = '';
  private positioningAt = 0;
  private symbol = '';
  private interval = load('interval', '5m');
  private request = 0;

  private readonly market: Market;
  private readonly alerts: Alerts;
  /** The trade Pulse Setups holds on this chart, if any: what the position size is worked out for. */
  private planTrade: Trade | null = null;
  private scanning = false;
  /** Set by the page: a pair picked from the scan results. */
  onPick: (symbol: string) => void = () => undefined;
  /** A shared moment to show (unix seconds): centred and marked once the chart has loaded. */
  private moment: number | null = null;
  /** Heikin Ashi candles on screen; `history` and `lastBar` always stay the real ones. */
  private ha = load<boolean>('heikin', false);
  private haBars: Bar[] = [];
  /** The real price while the candles on screen are averages. */
  private realLine: IPriceLine | null = null;
  /** The starred drawing tools, in a bar over the chart. */
  private favs: ToolFavs | null = null;
  /** The candle last clicked on, the moment a share link points at. */
  private clicked: number | null = null;

  constructor(market: Market, alerts: Alerts) {
    this.market = market;
    this.alerts = alerts;
    alerts.changed.on(() => this.syncAlerts());
    this.yorum = new ChartYorum(this.el.parentElement!, () => ({ symbol: this.symbol, tf: this.interval, seconds: INTERVALS[this.interval] }), (list) => { this.odds = list; this.placeOdds(); });
    const at = () => ({ symbol: this.symbol, tf: this.interval });
    this.ufuk = new Kart(this.el.parentElement!, at, { title: '☁ Ichimoku · 26 mum sonra', place: 'ufukPlace', row: 0, on: () => this.menu.enabled.has('ichiu') && load('ufukKart', true), close: () => save('ufukKart', false), body: ufukKarti });
    this.uclu = new Kart(this.el.parentElement!, at, { title: '⏱ 3 Zaman · durum', place: 'ucluPlace', row: 1, on: () => load('ucluKart', true), close: () => { save('ucluKart', false); document.getElementById('uc-btn')?.setAttribute('aria-pressed', 'false'); }, body: ucluHtml });
    this.analiz = new Kart(this.el.parentElement!, at, { title: '🖼 Analiz · nereye gidebilir?', place: 'analizPlace', row: 2, on: () => load('analizKart', true), close: () => { save('analizKart', false); document.getElementById('an-btn')?.setAttribute('aria-pressed', 'false'); }, body: analizKarti });
    // its × folds it to the title bar, so it is never lost; it goes with the study
    this.rr = new Kart(this.el.parentElement!, at, { title: '📊 R:R Sistem', place: 'rrPlace', row: 2, drop: 34, on: () => this.menu.enabled.has('rrs'), close: () => save('rrPlaceMin', true), body: rrKarti });
    mountRrKart();
    this.mountForecast();
    this.draw = new DrawLayer(this.el, () => this.renderTools());
    this.renderTools();
    const risk = document.getElementById('plan-risk') as HTMLInputElement;
    risk.value = String(load('planRisk', 50));
    risk.addEventListener('input', () => {
      const value = Number(risk.value.replace(',', '.'));
      if (Number.isFinite(value) && value > 0) save('planRisk', value);
      this.renderSize();
    });
    const scale = document.getElementById('plan-scale') as HTMLInputElement;
    scale.checked = load('planScale', false);
    scale.addEventListener('change', () => {
      save('planScale', scale.checked);
      this.studies?.setScaleOut(scale.checked);
    });
    document.getElementById('plan-scan')!.addEventListener('click', () => void this.scan());
    document.getElementById('plan-found')!.addEventListener('click', (e) => {
      const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-sym]');
      if (hit) this.onPick(hit.dataset.sym!);
    });
    this.toolsEl.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!button || button.disabled) return;
      if (button.dataset.act === 'favs') this.favs?.toggleList(button);
      else if (button.dataset.act === 'magnet') this.draw.toggleMagnet();
      else if (button.dataset.act === 'keep') this.draw.toggleKeep();
      else if (button.dataset.act === 'delete') this.draw.deleteSelected();
      else if (button.dataset.act === 'clear') this.draw.clear();
      else this.draw.setTool((button.dataset.tool as ToolId) || null);
    });
    this.favs = new ToolFavs(this.toolsEl.parentElement!, () => [
      ...TOOLS.map(([id, icon, label]) => ({ id: id as string, icon: ICONS[icon], label: `${label} (Alt+${TOOL_KEY[id]})`, on: this.draw.tool === id })),
      { id: 'magnet', icon: ICONS.magnet, label: 'Mıknatıs', on: this.draw.magnetOn },
      { id: 'keep', icon: ICONS.pin, label: 'Aracı elde tut', on: this.draw.keepOn },
    ], (id) => {
      if (id === 'magnet') this.draw.toggleMagnet();
      else if (id === 'keep') this.draw.toggleKeep();
      else this.draw.setTool(this.draw.tool === id ? null : (id as ToolId));
    });
    this.mountHeikin();
    new SeviyeSerit(() => ({ symbol: this.symbol, tf: this.interval, bars: this.history, price: this.lastBar?.close ?? 0, series: this.candles, loading: this.el.classList.contains('loading') }));
    this.menu = new IndicatorMenu((ids) => {
      this.studies?.setEnabled(ids);
      void this.loadPositioning();
    });
    mountIndDock(this.menu);
    new ZamanKurali(this.menu, () => ({ symbol: this.symbol, tf: this.interval }));
    // the exchange refreshes these statistics every few minutes
    setInterval(() => void this.loadPositioning(), 60_000);
    this.renderTimeframes();
    this.tfEl.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLElement>('[data-tf]');
      if (button) this.setTimeframe(button.dataset.tf!);
    });
    market.delta.on((changes) => {
      const mine = changes.find(([, next]) => next.symbol === this.symbol);
      if (mine) this.tick(mine[1].price);
    });
    market.wallsUpdated.on(() => this.syncWalls());
    market.newSignals.on((fresh) => {
      const mine = fresh.filter((s) => s.symbol === this.symbol);
      if (mine.length) this.addSignalMarkers(mine);
    });
    market.newLiquidations.on((items) => {
      const mine = items.filter((l) => l.symbol === this.symbol);
      if (mine.length) this.addLiquidationMarkers(mine);
    });
  }

  /** Alarms on the lines the user draws. */
  useLineAlarms(alarms: LineAlarms) {
    this.draw.alarms = alarms;
  }

  show(symbol: string) {
    if (symbol === this.symbol) return;
    this.symbol = symbol;
    this.draw.setSymbol(symbol);
    void this.load();
  }

  private onBacktest(lines: BacktestLine[]) {
    renderBacktest(this.backtestEl, lines);
    const setups = lines.find((l) => l.id === 'setups');
    document.getElementById('plan-tools')!.hidden = !setups;
    this.planTrade = setups?.result.open ?? null;
    this.renderSize();
  }

  /** How much to buy or sell so that the stop costs exactly the chosen sum. */
  private renderSize() {
    const out = document.getElementById('plan-size')!;
    const risk = load('planRisk', 50);
    const trade = this.planTrade;
    if (!trade) {
      out.textContent = '';
      return;
    }
    const quantity = risk / Math.abs(trade.entry - trade.stop);
    out.textContent = t('size {q} {coin}, {usd} at entry', {
      q: quantity >= 100 ? quantity.toFixed(0) : quantity.toPrecision(3),
      coin: base(this.symbol),
      usd: usd(quantity * trade.entry),
    });
  }

  /**
   * Runs Pulse Setups over the most traded pairs on the current timeframe and lists the ones with
   * a trade open, newest first. A few pairs at a time: candles and exchange statistics come from
   * the same API as the chart's own.
   */
  private async scan() {
    if (this.scanning) return;
    this.scanning = true;
    const found = document.getElementById('plan-found')!;
    const button = document.getElementById('plan-scan') as HTMLButtonElement;
    button.disabled = true;
    const symbols = [...this.market.rows.values()].sort((a, b) => b.vol24h - a.vol24h).slice(0, 30).map((r) => r.symbol);
    const interval = this.interval;
    const hits: Array<{ symbol: string; trade: Trade; age: number }> = [];
    let done = 0;
    const next = async (): Promise<void> => {
      const symbol = symbols.shift();
      if (!symbol) return;
      try {
        const [bars, flow] = await Promise.all([candles(symbol, interval, HISTORY), positioning(symbol, interval)]);
        const open = setupsStrategy(bars, flowOn(bars, flow), load('planScale', false)).open;
        if (open) hits.push({ symbol, trade: open, age: bars.length - 1 - open.entryIndex });
      } catch {
        // one pair that did not load is not worth failing the scan for
      }
      found.textContent = t('scanning {n} of {m}', { n: ++done, m: 30 });
      return next();
    };
    await Promise.all([next(), next(), next(), next()]);
    hits.sort((a, b) => a.age - b.age);
    found.innerHTML = hits.length
      ? hits
          .map(
            ({ symbol, trade, age }) =>
              `<button type="button" data-sym="${symbol}"><b>${base(symbol)}</b><span class="${trade.dir === 1 ? 'up' : 'down'}">${trade.dir === 1 ? t('Long') : t('Short')}</span><span class="${trade.r >= 0 ? 'up' : 'down'}">${trade.r >= 0 ? '+' : ''}${trade.r.toFixed(1)}R</span><span class="mute">${t('{n} bars ago', { n: age })}</span></button>`,
          )
          .join('')
      : `<span class="mute">${t('No open setups on {tf} among them right now', { tf: interval })}</span>`;
    button.disabled = false;
    this.scanning = false;
  }

  /**
   * The chart as a picture: every pane, the drawings on top and a caption saying what and when,
   * so the file still makes sense in a chat a week later.
   */
  snapshot(): { canvas: HTMLCanvasElement; name: string } | null {
    if (!this.chart || !this.symbol) return null;
    const shot = this.chart.takeScreenshot();
    const scale = shot.width / Math.max(1, this.el.clientWidth);
    const head = Math.round(34 * scale);
    const canvas = document.createElement('canvas');
    canvas.width = shot.width;
    canvas.height = shot.height + head;
    const ctx = canvas.getContext('2d')!;
    const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    ctx.fillStyle = token('--bg-0') || '#0b0e13';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = token('--bg-1') || '#0b0e13';
    ctx.fillRect(0, head, shot.width, shot.height);
    paintBg(ctx, 0, head, shot.width, shot.height);
    paintWatermark(ctx, this.el, head, scale);
    ctx.drawImage(shot, 0, head);
    ctx.drawImage(this.draw.image, 0, head, shot.width, shot.height);

    const now = new Date();
    const stamp = new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
    const family = '"Onest Variable", system-ui, sans-serif';
    const pad = 12 * scale;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = token('--ink') || '#e6e9ef';
    ctx.font = `600 ${14 * scale}px ${family}`;
    ctx.fillText(this.symbol, pad, head / 2);
    const afterSymbol = pad + ctx.measureText(this.symbol).width + 10 * scale;
    ctx.fillStyle = token('--ink-2') || '#9aa3b2';
    ctx.font = `500 ${12 * scale}px ${family}`;
    ctx.fillText(`${this.interval}  Binance perpetual`, afterSymbol, head / 2);
    ctx.textAlign = 'right';
    // where it came from, so a picture passed around still leads back: the address and the mark
    const where = `${location.host}  ${stamp} TSİ`;
    ctx.fillText(where, canvas.width - pad, head / 2);
    const markX = canvas.width - pad - ctx.measureText(where).width - 14 * scale;
    ctx.fillStyle = token('--ink') || '#e6e9ef';
    ctx.font = `600 ${13 * scale}px ${family}`;
    ctx.fillText('FETTAH', markX, head / 2);
    // the key of the logo, same drawing as in app/index.html
    ctx.save();
    ctx.translate(markX - ctx.measureText('FETTAH').width - 16 * scale, head / 2);
    ctx.rotate(-Math.PI / 4);
    ctx.scale(scale, scale);
    ctx.translate(-12, -12);
    ctx.strokeStyle = ctx.fillStyle = '#f2c14e';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(6.2, 12, 4.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fill(new Path2D('M6.2 10.3l1.7 1.7-1.7 1.7-1.7-1.7zM11.2 9.7h1.5v1.3H23v2h-.2v4.6h-2.2V13h-1.5v3.4h-1.9V13h-4.5v1.3h-1.5z'));
    ctx.restore();
    return { canvas, name: `pulse-${this.symbol}-${this.interval}-${stamp.replace(/[: ]/g, '')}.png` };
  }

  setTimeframe(interval: string) {
    if (!(interval in INTERVALS) || interval === this.interval) return;
    this.interval = interval;
    save('interval', interval);
    this.renderTimeframes();
    if (this.symbol) void this.load();
  }

  get timeframe() {
    return this.interval;
  }

  /** Cursor, the drawing tools, then delete and clear. */
  private renderTools() {
    const tool = this.draw.tool;
    const button = (attrs: string, icon: IconName, label: string, pressed?: boolean) =>
      `<button type="button" ${attrs} title="${label}" aria-label="${label}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${ICONS[icon]}</button>`;
    this.toolsEl.innerHTML =
      button('data-tool=""', 'cursor', t('Cursor: select and move drawings'), tool === null) +
      button('data-act="favs"', 'starFill', 'Sık kullanılanlar') +
      TOOLS.map(([id, icon, label], i) => button(`data-tool="${id}" style="--h:${Math.round(-35 + (i * 80) / TOOLS.length)}"`, icon, `${label} (Alt+${TOOL_KEY[id]})`, tool === id)).join('') +
      '<hr>' +
      button('data-act="magnet"', 'magnet', t('Magnet: points stick to the open, high, low and close of candles'), this.draw.magnetOn) +
      button('data-act="keep"', 'pin', t('Keep the tool in hand to draw several in a row'), this.draw.keepOn) +
      button(`data-act="delete"${this.draw.hasSelection ? '' : ' disabled'}`, 'close', t('Delete the selected drawing (Del)')) +
      button(`data-act="clear"${this.draw.count ? '' : ' disabled'}`, 'trash', t('Remove all drawings on this pair'));
    this.favs?.paint();
  }

  /** Open interest, long/short and funding panes read the exchange's statistics, not the candles. */
  private async loadPositioning() {
    const studies = this.studies;
    if (!studies?.wantsPositioning || !this.symbol) return;
    // a rebuild and a menu change can ask for the same thing in the same moment
    const key = `${this.symbol}:${this.interval}:${this.request}`;
    if (key === this.positioningKey && Date.now() - this.positioningAt < 5_000) return;
    this.positioningKey = key;
    this.positioningAt = Date.now();
    const request = this.request;
    try {
      const data = await positioning(this.symbol, this.interval);
      // the chart may have moved on to another pair or timeframe while this was loading
      if (request === this.request && studies === this.studies) studies.setPositioning(data);
    } catch {
      // the panes stay empty; the next refresh tries again
    }
  }

  private renderTimeframes() {
    this.tfEl.innerHTML = Object.keys(INTERVALS)
      .map((tf, i) => `<button role="tab" style="--h:${TF_HUE[i]}" data-tf="${tf}" aria-selected="${tf === this.interval}">${t(tf)}</button>`)
      .join('');
  }

  private readonly yorum: ChartYorum;
  private readonly ufuk: Kart;
  private readonly rr: Kart;
  private readonly uclu: Kart;
  private readonly analiz: Kart;
  private liqYol: LiqYol | null = null;
  private liqKey = '';
  private odds: Forecast[] = [];
  private oddsLayer: ForecastLayer | null = null;

  /** The forecast starts at the newest candle and the live price. */
  private placeOdds() {
    if (this.lastBar && this.history.length) this.oddsLayer?.set(this.odds, { index: this.history.length - 1, price: this.lastBar.close, seconds: INTERVALS[this.interval] });
  }

  /** 🔮 button of the chart bar: the arrows and the comment card together. */
  private mountForecast() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'fc-btn';
    btn.className = 'btn ha-btn';
    btn.innerHTML = '🔮 <span>Olasılık</span>';
    btn.title = 'Olasılık tahmini ve otomatik yorum: aç / kapat';
    const paint = () => btn.setAttribute('aria-pressed', String(forecastOn()));
    paint();
    btn.addEventListener('click', () => {
      // card closed, arrows still there: the first press brings the card back
      const back = !forecastOn() || !load('chartKart', true);
      save('chartKart', true);
      setForecast(back);
    });
    document.addEventListener('pulse:forecast', () => { paint(); this.showLatest(); });
    document.getElementById('focus-btn')!.before(btn);
    const cloud = document.createElement('button'), shown = () => !!this.menu?.enabled.has('ichiu'), // the menu is made after this button
       mark = () => cloud.setAttribute('aria-pressed', String(shown()));
    cloud.type = 'button';
    cloud.id = 'uf-btn';
    cloud.className = 'btn ha-btn';
    cloud.innerHTML = '☁ <span>26 Mum</span>';
    cloud.title = 'Ichimoku: 26 mum sonrası kartı, aç / kapat';
    cloud.addEventListener('click', () => {
      const on = this.ufuk.press('ufukKart');
      if (on !== shown()) this.menu.set('ichiu', on); // the drawing on the chart goes with the button
    });
    document.addEventListener('pulse:studies-changed', mark);
    setTimeout(mark);
    btn.after(cloud);
    const three = document.createElement('button');
    three.type = 'button';
    three.id = 'uc-btn';
    three.className = 'btn ha-btn';
    three.innerHTML = '⏱ <span>Durum</span>';
    three.title = 'Üç zaman dilimine göre durum kartı, aç / kapat';
    three.setAttribute('aria-pressed', String(load('ucluKart', true)));
    three.addEventListener('click', () => three.setAttribute('aria-pressed', String(this.uclu.press('ucluKart'))));
    cloud.after(three);
    const pic = document.createElement('button');
    pic.type = 'button';
    pic.id = 'an-btn';
    pic.className = 'btn ha-btn';
    pic.innerHTML = '🖼 <span>Analiz</span>';
    pic.title = 'Fiyatın nereye gidebileceğini resimle gösteren kart, aç / kapat';
    pic.setAttribute('aria-pressed', String(load('analizKart', true)));
    pic.addEventListener('click', () => pic.setAttribute('aria-pressed', String(this.analiz.press('analizKart'))));
    three.after(pic);
  }

  private showLatest() {
    const n = this.history.length;
    if (n && this.chart) this.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 110), to: n + 3 + ForecastLayer.room(this.interval) });
  }

  private async load() {
    const request = ++this.request;
    const symbol = this.symbol;
    // dim the old chart right away: the previous pair must not pass for the new one
    this.el.classList.add('loading');
    let data: CandleDto[];
    try {
      data = await candles(symbol, this.interval, HISTORY, true);
    } catch (error) {
      if (request === this.request) this.showError(t('Could not load {tf} candles: {error}', { tf: this.interval, error: (error as Error).message }));
      return;
    }
    if (request !== this.request) return; // the user already switched to another pair or timeframe
    this.build(data);
    this.el.classList.remove('loading');
  }

  private build(data: CandleDto[]) {
    this.studies?.dispose();
    this.studies = null;
    this.chart?.remove();
    this.el.innerHTML = '';
    const up = css('--up');
    const down = css('--down');
    const ink3 = css('--ink-3');
    const rule = css('--rule');

    this.countdown = document.createElement('div');
    this.countdown.className = 'candle-countdown';
    clearInterval(this.countdownTimer);
    this.countdownTimer = window.setInterval(() => this.paintCountdown(), 1000);

    this.chart = createChart(this.el, {
      autoSize: true,
      layout: {
        background: { color: css('--bg-1') },
        textColor: ink3,
        fontFamily: CHART_FONT,
        fontSize: 11,
        attributionLogo: false, // credited in the status bar
      },
      grid: { vertLines: { visible: false }, horzLines: { color: css('--rule-soft') } },
      rightPriceScale: { borderVisible: false },
      localization: chartTime.localization as never,
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 4, tickMarkFormatter: chartTime.tickMarkFormatter as never },
      crosshair: {
        vertLine: { color: ink3, labelBackgroundColor: rule },
        horzLine: { color: ink3, labelBackgroundColor: rule },
      },
    });

    followBg(this.chart);
    addWatermark(this.el);

    const reference = data.at(-1)?.close ?? 1;
    const digits = priceDigits(reference);
    this.candles = this.chart.addSeries(CandlestickSeries, {
      upColor: up,
      downColor: down,
      wickUpColor: up,
      wickDownColor: down,
      borderVisible: false,
      priceLineColor: ink3,
      priceLineStyle: LineStyle.Dotted,
      // minMove has to be a power of ten or the library throws "unexpected base"
      priceFormat: { type: 'custom', formatter: (v: number) => px(v), minMove: 10 ** -digits },
    });
    const bars: Bar[] = data.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close }));
    this.lastBar = bars.at(-1) ?? null;
    this.realLine = null;
    this.drawCandles(bars);
    this.odds = [];
    this.oddsLayer = new ForecastLayer();
    this.candles.attachPrimitive(this.oddsLayer);
    (this.liqYol ??= new LiqYol(this.el)).attach(this.chart, this.candles);
    this.liqKey = '';

    const volume = this.volSeries = this.chart.addSeries(HistogramSeries, {
      priceScaleId: 'volume',
      priceFormat: { type: 'volume' },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volume.setData(
      data.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(46,189,133,.28)' : 'rgba(246,70,93,.28)',
      })),
    );

    this.history = data.map((c) => ({ ...c }));
    this.hacim?.remove();
    this.hacim = new Hacim3d(this.chart, this.el, { bars: () => this.history, sec: () => INTERVALS[this.interval], key: () => `${this.symbol}|${this.interval}`, flat: (visible) => volume.applyOptions({ visible }) });
    this.times = data.map((c) => c.time);
    void this.yorum.refresh();
    void this.ufuk.refresh();
    void this.rr.refresh();
    void this.uclu.refresh();
    void this.analiz.refresh();
    this.liveVol?.remove();
    this.liveVol = document.createElement('div');
    this.liveVol.className = 'live-vol';
    this.el.append(this.liveVol);
    this.el.querySelector('.cel-box')?.remove();
    this.celiski = new CeliskiKutu(this.el);
    this.paintVolume();
    clearInterval(this.volTimer);
    this.volTimer = window.setInterval(() => void this.pollVolume(), 5_000);
    this.draw.attach(this.chart, this.candles, () => this.times, INTERVALS[this.interval], () => this.history);
    this.studies = new Studies(this.chart, this.candles, (lines) => this.onBacktest(lines));
    this.studies.setScaleOut(load('planScale', false));
    const studies = this.studies, coin = this.symbol;
    studies.wantDaily = () => void candles(coin, '1d', 700).then((d) => { if (this.studies === studies) studies.setDaily(d.slice(0, -1)); }, () => undefined);
    this.studies.setEnabled(this.menu.enabled);
    this.studies.setBars(this.history);
    void this.loadPositioning();

    this.markerList = [];
    this.markers = createSeriesMarkers(this.candles, []);
    this.wallLines.clear();
    this.syncWalls();
    this.alertLines.clear();
    this.syncAlerts();
    // Alt + click: an alert at the price under the cursor
    this.clicked = null;
    this.chart.subscribeClick((param) => {
      const event = param.sourceEvent;
      if (!event?.altKey && param.time !== undefined) this.clicked = param.time as number;
      if (!event?.altKey || !param.point || !this.candles) return;
      const price = this.candles.coordinateToPrice(param.point.y);
      if (price !== null && price > 0) this.alerts.add(this.symbol, price);
    });
    this.addLiquidationMarkers(this.market.liquidations.filter((l) => l.symbol === this.symbol));
    this.addSignalMarkers(this.market.signals.filter((s) => s.symbol === this.symbol));
    this.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, bars.length - 110), to: bars.length + 3 + ForecastLayer.room(this.interval) });
    this.applyMoment();
  }

  /** Opens on a shared moment: kept until the chart has its candles, then centred and marked. */
  focusMoment(at: number) {
    this.moment = at;
    this.applyMoment();
  }

  private applyMoment() {
    if (this.moment === null || !this.chart || !this.markers || !this.times.length) return;
    const step = INTERVALS[this.interval];
    const time = Math.floor(this.moment / step) * step;
    const index = this.times.findIndex((t) => t >= time);
    // older than the history on screen: nothing to point at, the chart opens as usual
    if (index < 0 || this.times[0] > time) {
      this.moment = null;
      return;
    }
    this.markerList.push({ time: time as UTCTimestamp, position: 'aboveBar', color: css('--ink'), shape: 'arrowDown', size: 1.2, text: t('shared moment') });
    this.markerList.sort((a, b) => (a.time as number) - (b.time as number));
    this.markers.setMarkers(this.markerList);
    this.chart.timeScale().setVisibleLogicalRange({ from: index - 70, to: index + 40 });
    // the candle shown, for tests and anyone reading the page
    this.el.dataset.moment = String(time);
    this.moment = null;
  }

  /**
   * The moment a share link points at: the candle clicked last, else the latest signal on this pair
   * the chart can show, else now.
   */
  shareMoment(): number | null {
    if (this.clicked !== null) return this.clicked;
    const first = this.times[0];
    const signal = this.market.signals.find((s) => s.symbol === this.symbol && first !== undefined && s.time / 1000 >= first);
    return signal ? Math.floor(signal.time / 1000) : null;
  }

  /** the last two candles, uncached, every 5 s: one light request for the pair on screen */
  private async pollVolume() {
    if (!this.volSeries || document.hidden) return;
    const symbol = this.symbol, interval = this.interval;
    let rows: CandleDto[];
    try { rows = await rawCandles(symbol, interval, 2); } catch { return; }
    if (symbol !== this.symbol || interval !== this.interval || !this.volSeries) return;
    for (const c of rows) {
      const h = this.history.find((b) => b.time === c.time);
      if (h) h.volume = c.volume;
      else if (c.time > (this.history.at(-1)?.time ?? 0)) this.history.push({ ...c });
      else continue;
      // the series only takes its last bar or a newer one; an older candle (2 bars fetched) is skipped
      const lastT = (this.volSeries.data().at(-1)?.time as number | undefined) ?? 0;
      if (c.time >= lastT) this.volSeries.update({ time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? 'rgba(46,189,133,.28)' : 'rgba(246,70,93,.28)' });
    }
    try { this.press = await pressure(symbol, interval); } catch { this.press = { candle: null, hour: null }; }
    if (symbol !== this.symbol) return;
    this.paintVolume();
  }

  /** The clusters change only with a closed candle; asked once a second, worked out once a candle. */
  private paintLiq() {
    if (!this.liqYol || !this.history.length) return;
    const last = this.history.length - 1, on = this.menu.enabled.has('liqy'), key = `${on}|${this.symbol}|${this.interval}|${this.history[last].time}`;
    if (key === this.liqKey) return;
    this.liqKey = key;
    this.liqYol.set(on ? liqHedef(this.history.slice(0, -1), this.interval, { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) }) : null, last);
  }

  /** Single trades far above the usual minute of this pair, heard since the chart was opened. */
  private whales(avg: number, span: number): string {
    const fp = this.fp;
    if (!this.menu.enabled.has('balina') || !fp || fp.symbol !== this.symbol || !avg) return '';
    fp.large = Math.max(50_000, (avg / (span / 60)) * 0.1);
    const sum = (buy: boolean) => fp.big.filter((x) => x.buy === buy).reduce((a, x) => a + x.usdt, 0);
    const list = fp.big.slice(-3).reverse().map((x) => `<span class="${x.buy ? 'up' : 'down'}">${x.buy ? '▲' : '▼'} ${usd(x.usdt)}</span>`).join(' ');
    return `<div class="wh-row" title="Grafik açıldığından beri tek seferde ${usd(fp.large)} ve üstü işlemler (son 40)"><b>🐋 Büyük işlem</b> ${list ? `${list} <small>· toplam alım ${usd(sum(true))}, satış ${usd(sum(false))}</small>` : `<small>${usd(fp.large)} üstü bekleniyor</small>`}</div>`;
  }

  private paintVolume() {
    const box = this.liveVol, last = this.history.at(-1);
    if (!box || !last) return;
    let press = this.press;
    // Gate mode: no taker field in the candles, so count the trades heard live instead
    if (press.candle === null && this.fp && this.fp.symbol === this.symbol) {
      const cs = [...this.fp.candles.values()];
      const share = (list: typeof cs) => { const b = list.reduce((a, c) => a + c.buy, 0), t = list.reduce((a, c) => a + c.buy + c.sell, 0); return t > 0 ? b / t : null; };
      press = { candle: share(cs.filter((c) => c.time === last.time)), hour: share(cs.filter((c) => c.time > Date.now() / 1000 - 3600)) };
    }
    const prev = this.history.slice(-21, -1);
    const avg = prev.length ? prev.reduce((a, b) => a + b.volume, 0) / prev.length : 0;
    // how far into the candle we are, so a young candle is compared fairly
    const span = INTERVALS[this.interval];
    const done = Math.min(1, Math.max(0.02, (Date.now() / 1000 - last.time) / span));
    const pace = avg > 0 ? last.volume / done / avg : 0;
    const usdt = last.volume; // candles carry the quote (USDT) volume
    box.className = `live-vol${pace >= 2 ? ' hot' : pace >= 1.3 ? ' warm' : ''}`;
    // room for the box under the candles: they end above it instead of behind it
    // with oscillator panes open the box stays in the price pane, above them
    const panes = this.chart?.panes() ?? [], priceH = panes[0]?.getHeight() ?? 0, many = panes.length > 1 && priceH > 0;
    box.style.bottom = many ? `${Math.max(30, this.el.clientHeight - priceH + 6)}px` : '';
    const room = !this.menu.enabled.has('binance') ? 0.1 : many ? Math.min(0.34, Math.max(0.22, Math.ceil(((box.offsetHeight + 8) / priceH) * 25) / 25)) : 0.22;
    if (this.candles && this.candles.priceScale().options().scaleMargins.bottom !== room) this.candles.priceScale().applyOptions({ scaleMargins: { top: this.candles.priceScale().options().scaleMargins.top, bottom: room } });
    const row = this.menu.enabled.has('binance') ? this.market.rows.get(this.symbol) : undefined;
    box.innerHTML = (row ? binanceHtml(binanceSatirlari(row, this.market.marks.get(this.symbol), binancePos.symbol === this.symbol ? binancePos.data : null)) : '') + `<div class="lv-row"><span>${base(this.symbol)} fiyatı <b>${px(last.close)}</b></span><span>Bu mumda işlem <b>${usd(usdt)}</b></span><span>Normalde mum başına <b>${usd(avg)}</b></span><span>Bu hızla mum sonu ≈ <b>${usd(usdt / done)}</b></span></div>` +
      `<div class="pf-row">${pressureBar(press.candle, 'Bu mum ')}${pressureBar(press.hour, 'Son 1 saat ')}</div>${this.whales(avg, span)}` +
      ((this.menu.enabled.has('rsit') || this.menu.enabled.has('dow')) && this.rtMtf.get('_sym') === this.symbol ? `<div class="rt-mtf"><b>📈 ${this.menu.enabled.has('rsit') ? 'RSI Trend' : ''}${this.menu.enabled.has('rsit') && this.menu.enabled.has('dow') ? ' + ' : ''}${this.menu.enabled.has('dow') ? 'Dow' : ''}</b> ${['15m', '1h', '4h', '1d'].map((tf) => this.rtMtf.get(tf) ?? '').join('')}</div>` : '') +
      (this.menu.enabled.has('div') && this.dvMtf.get('_sym') === this.symbol ? `<div class="rt-mtf"><b>〰 RSI uyumsuzluk</b> ${['5m', '15m', '30m', '1h', '4h', '1d'].map((tf) => this.dvMtf.get(tf) ?? '').join('')}</div>` : '') +
      (this.studies?.donchianOzet ?? '') +
      (this.menu.enabled.has('srt') && this.srMtf.get('_sym') === this.symbol ? `<div class="rt-mtf"><b>🧱 Destek/Direnç</b> ${['15m', '1h', '4h', '1d'].map((tf) => this.srMtf.get(tf) ?? '').join('')}</div>` : '') +
      (profileCard.read ? `<div class="vp-card ${profileCard.read.verdict.toLowerCase()}"><b>📊 Hacim profili: ${profileCard.read.verdict === 'AL' ? '▲ AL' : profileCard.read.verdict === 'SAT' ? '▼ SAT' : '⏸ BEKLE'}</b> · ${profileCard.read.why}<small> · POC ${px(profileCard.read.poc)} · VAH ${px(profileCard.read.vah)} · VAL ${px(profileCard.read.val)} · kural tabanlı okuma, tavsiye değildir</small></div>` : '');
    this.celiski?.paint(this.symbol, this.interval, this.history.slice(0, -1), { width: box.offsetWidth, bottom: parseFloat(box.style.bottom) || 30 });
    box.title = `Bu mumda ${Math.round(usdt).toLocaleString('tr-TR')} USDT işlem gördü; son 20 mumun ortalaması ${Math.round(avg).toLocaleString('tr-TR')} USDT. 5 sn'de bir yenilenir.`;
  }

  private async loadDivMtf() {
    this.dvAt = Date.now();
    const sym = this.dvSym = this.symbol;
    for (const tf of ['5m', '15m', '30m', '1h', '4h', '1d']) {
      try {
        const cs = (await candles(sym, tf, 300)).slice(0, -1);
        if (sym !== this.symbol) return;
        const d = latestDivergence(cs);
        this.dvMtf.set(tf, `<span class="rt-tf"><b>${DIV_LABEL[tf]}</b> ${d && d.ago <= 30
          ? `<span class="${d.bull ? 'up' : 'down'}">${d.bull ? '▲ boğa' : '▼ ayı'}</span> <small>${d.ago} mum önce · RSI ${d.rsiFrom.toFixed(0)}→${d.rsiTo.toFixed(0)} · MACD ${d.macdOk ? '✓' : '✗'}</small>`
          : '<small>son 30 mumda yok</small>'}</span>`);
      } catch { this.dvMtf.set(tf, `<span class="rt-tf"><b>${DIV_LABEL[tf]}</b> veri yok</span>`); }
      this.dvMtf.set('_sym', sym);
    }
  }

  private async loadSrMtf() {
    this.srAt = Date.now();
    const sym = this.srSym = this.symbol;
    const fmt = (v: number) => v.toPrecision(6);
    for (const [tf, label] of [['15m', '15dk'], ['1h', '1s'], ['4h', '4s'], ['1d', '1g']] as const) {
      try {
        const cs = (await candles(sym, tf, 400)).slice(0, -1);
        if (sym !== this.symbol) return;
        const r = srTrade(cs);
        const px = cs[cs.length - 1].close;
        const strong = r.levels.filter((l) => l.touches >= 2);
        const res = strong.filter((l) => l.price > px).sort((a, b) => a.price - b.price)[0];
        const sup = strong.filter((l) => l.price <= px).sort((a, b) => b.price - a.price)[0];
        const g = r.signals.at(-1);
        const ago = g ? cs.length - 1 - g.i : 0;
        const sig = g && ago <= 30
          ? ` · <span class="${g.dir === 1 ? 'up' : 'down'}">${g.kind} ${g.dir === 1 ? 'AL' : 'SAT'}</span> <small>${ago} mum önce · giriş ${fmt(g.entry)} · stop ${fmt(g.stop)} · H1-3 ${g.targets.map(fmt).join(' / ')} · ${g.status}</small>`
          : ' · <small>yakın sinyal yok</small>';
        this.srMtf.set(tf, `<span class="rt-tf"><b>${label}</b> <em class="up">D</em> ${sup ? `${fmt(sup.price)} ×${sup.touches}` : '–'} · <em class="down">R</em> ${res ? `${fmt(res.price)} ×${res.touches}` : '–'}${sig}</span>`);
      } catch { this.srMtf.set(tf, `<span class="rt-tf"><b>${label}</b> veri yok</span>`); }
      this.srMtf.set('_sym', sym);
    }
  }

  private async loadRsiMtf() {
    this.rtAt = Date.now();
    const sym = this.rtSym = this.symbol;
    if (this.rtMtf.size && this.rtMtf.get('_sym') !== sym) this.rtMtf.clear();
    for (const [tf, label] of [['15m', '15dk'], ['1h', '1s'], ['4h', '4s'], ['1d', '1g']] as const) {
      try {
        const cs = await candles(sym, tf, 300);
        if (sym !== this.symbol) return;
        const t = rsiTrend(cs);
        const g = t.signals.at(-1);
        const ago = g ? cs.length - 1 - g.i : 0;
        const st = t.state === 1 ? '<em class="up">▲</em>' : t.state === -1 ? '<em class="down">▼</em>' : '–';
        const sig = g && ago <= 30 ? ` <span class="${g.dir === 1 ? 'up' : 'down'}">${g.dir === 1 ? 'AL' : 'SAT'}</span> <small>${ago} mum önce · ${g.status}</small>` : '';
        const d = t.dowSignals.at(-1);
        const dow = `Dow ${t.dow === 1 ? '<em class="up">▲</em>' : t.dow === -1 ? '<em class="down">▼</em>' : '–'}` +
          (d && d.exitAt === null ? ` <span class="${d.dir === 1 ? 'up' : 'down'}">${d.dir === 1 ? 'AL' : 'SAT'}</span> <small>${d.entry.toPrecision(6)} · stop ${d.stop.toPrecision(6)} · H1-3 ${d.targets.map((x) => x.toPrecision(6)).join(' / ')} · ${d.status}</small>` : '');
        const on = (id: 'rsit' | 'dow') => this.menu.enabled.has(id);
        this.rtMtf.set(tf, `<span class="rt-tf"><b>${label}</b> ${on('rsit') ? `${st} RSI ${t.last?.toFixed(0) ?? '–'}${sig}` : ''}${on('rsit') && on('dow') ? ' · ' : ''}${on('dow') ? dow : ''}</span>`);
      } catch { this.rtMtf.set(tf, `<span class="rt-tf"><b>${label}</b> veri yok</span>`); }
      this.rtMtf.set('_sym', sym);
    }
  }

  private paintFootprint() {
    const on = this.menu.enabled.has('fprint');
    const span = INTERVALS[this.interval];
    if (!this.history.length) return;
    // the trade feed always runs for the pair on screen: it also feeds the alıcı baskısı bars when
    // Binance's kline field is out of reach (Gate mode); the panel itself only when the study is on
    if (!this.fp || this.fp.symbol !== this.symbol || this.fp.interval !== span) {
      this.fp?.close();
      const recent = this.history.slice(-20);
      const avg = recent.reduce((a, b) => a + (b.high - b.low), 0) / Math.max(1, recent.length);
      this.fp = new FootprintFeed(this.symbol, span, rowStep(avg, 10));
    }
    if (!on) { this.fpBox?.remove(); this.fpBox = null; return; }
    if (!this.fpBox || !this.fpBox.isConnected) {
      this.fpBox = document.createElement('div');
      this.fpBox.className = 'fp-box';
      this.el.append(this.fpBox);
    }
    const fp = this.fp, step = fp.step;
    const k = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}K` : v > 0 ? v.toFixed(0) : '·');
    const cs = [...fp.candles.values()].sort((a, b) => a.time - b.time).slice(-5);
    if (!cs.length) {
      this.fpBox.innerHTML = `<b>👣 Hacim ayak izi</b> · ${fp.status} · ilk işlemler bekleniyor…`;
      return;
    }
    const prices = new Set<number>();
    for (const c of cs) for (const pr of c.rows.keys()) prices.add(pr);
    const all = [...prices].sort((a, b) => b - a);
    const last = this.lastBar?.close ?? 0;
    // at most 16 rows, centred on the price now
    const at = Math.max(0, all.findIndex((pr) => pr <= last));
    const rowsShown = all.slice(Math.max(0, at - 8), Math.max(0, at - 8) + 16);
    const imb = cs.map((c) => imbalances(c, step));
    const poc = cs.map((c) => { let best = 0, bp = NaN; for (const r of c.rows.values()) if (r.buy + r.sell > best) { best = r.buy + r.sell; bp = r.price; } return bp; });
    const head = cs.map((c) => `<th>${new Date(c.time * 1000).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}${c.partial ? '*' : ''}</th>`).join('');
    const body = rowsShown.map((pr) => `<tr class="${last >= pr && last < pr + step ? 'now' : ''}"><td class="fp-px">${px(pr)}</td>${cs.map((c, i) => {
      const r = c.rows.get(pr);
      if (!r) return '<td></td>';
      const cls = [imb[i].get(pr) === 'buy' ? 'ib' : imb[i].get(pr) === 'sell' ? 'is' : '', poc[i] === pr ? 'poc' : ''].join(' ');
      return `<td class="${cls}"><span class="s">${k(r.sell)}</span>×<span class="b">${k(r.buy)}</span></td>`;
    }).join('')}</tr>`).join('');
    const delta = cs.map((c) => { const d = c.buy - c.sell; return `<td class="${d >= 0 ? 'b' : 's'}">${d >= 0 ? '+' : '−'}${k(Math.abs(d))}</td>`; }).join('');
    this.fpBox.innerHTML = `<div class="fp-head"><b>👣 Hacim ayak izi</b> · satış × alış (USDT) · satır ${px(step)} · <small>${fp.status}</small></div>
      <table><thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody><tfoot><tr><td>Delta</td>${delta}</tr></tfoot></table>
      <div class="fp-note"><span class="ib">yeşil</span>/<span class="is">kırmızı</span> = 3× dengesizlik · çerçeve = mumun en çok işlem gören satırı · * = grafik açılınca başlayan, eksik mum</div>`;
  }

  private paintCountdown() {
    this.paintLiq();
    this.paintVolume(); // once a second: also picks up the profile card after the studies compute
    this.paintFootprint();
    if (this.menu.enabled.has('div') && (Date.now() - this.dvAt > 120_000 || this.dvSym !== this.symbol)) void this.loadDivMtf();
    if (this.menu.enabled.has('srt') && (Date.now() - this.srAt > 120_000 || this.srSym !== this.symbol)) void this.loadSrMtf();
    if ((this.menu.enabled.has('rsit') || this.menu.enabled.has('dow')) && (Date.now() - this.rtAt > 120_000 || this.rtSym !== this.symbol)) void this.loadRsiMtf();
    const box = this.countdown;
    if (!box || !this.chart || !this.candles || !this.lastBar) return;
    if (!box.isConnected) this.el.append(box);
    const step = INTERVALS[this.interval];
    const now = Math.floor(Date.now() / 1000);
    const left = Math.max(0, this.lastBar.time + step - now) || step - (now % step);
    const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), sec = left % 60;
    const two = (v: number) => String(v).padStart(2, '0');
    box.textContent = h ? `${h}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`;
    const y = this.candles.priceToCoordinate(this.lastBar.close);
    const width = this.chart.priceScale('right').width();
    if (y === null || !width) { box.style.display = 'none'; return; }
    box.style.display = '';
    box.style.top = `${Math.round(y) + 11}px`;
    box.style.width = `${width}px`;
    box.classList.toggle('down', this.lastBar.close < this.lastBar.open);
    box.classList.toggle('soon', left <= 10);
  }

  private tick(price: number) {
    if (!this.candles || !this.lastBar) return;
    this.lastBar = liveBar(this.lastBar, price, INTERVALS[this.interval], Math.floor(Date.now() / 1000));
    if (this.ha) {
      if (this.haBars.at(-1)?.time === this.lastBar.time) this.haBars.pop();
      const bar = heikinNext(this.lastBar, this.haBars.at(-1));
      this.haBars.push(bar);
      this.candles.update(bar);
      this.realLine?.applyOptions({ price });
    } else this.candles.update(this.lastBar);

    const last = this.history.at(-1);
    if (last && last.time === this.lastBar.time) Object.assign(last, this.lastBar);
    else {
      this.history.push({ ...this.lastBar, volume: 0 });
      this.times.push(this.lastBar.time);
    }
    this.studies?.live(this.history);
  }

  /** The candles as the user wants to see them: real, or Heikin Ashi with the real price as a line of its own. */
  private drawCandles(bars: Bar[]) {
    if (!this.candles) return;
    this.haBars = this.ha ? heikin(bars) : [];
    this.candles.setData(this.ha ? this.haBars : bars);
    this.candles.applyOptions({ lastValueVisible: !this.ha, priceLineVisible: !this.ha });
    if (this.realLine) this.candles.removePriceLine(this.realLine);
    this.realLine = this.ha && this.lastBar
      ? this.candles.createPriceLine({ price: this.lastBar.close, color: css('--ink-3'), lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: '' })
      : null;
  }

  private mountHeikin() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'ha-btn';
    btn.className = 'btn ha-btn';
    btn.innerHTML = '🕯<span> Heikin Ashi</span>';
    const paint = () => {
      btn.setAttribute('aria-pressed', String(this.ha));
      btn.title = this.ha ? 'Heikin Ashi açık: gerçek mumlara dön' : 'Heikin Ashi mumlarını göster (ortalama fiyat, trend daha sade görünür)';
    };
    btn.addEventListener('click', () => {
      this.ha = !this.ha;
      save('heikin', this.ha);
      paint();
      this.drawCandles(this.history.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })));
    });
    paint();
    document.getElementById('share-btn')?.before(btn);
  }

  /** Walls of this pair as dashed price lines, updated in place so they do not flicker. */
  private syncWalls() {
    if (!this.candles) return;
    const wanted = new Map(this.market.wallsFor(this.symbol).map((w) => [`${w.side}:${w.price}`, w]));
    for (const [key, line] of this.wallLines) {
      if (!wanted.has(key)) {
        this.candles.removePriceLine(line);
        this.wallLines.delete(key);
      }
    }
    for (const [key, wall] of wanted) {
      const existing = this.wallLines.get(key);
      if (existing) {
        existing.applyOptions({ title: usd(wall.size) });
        continue;
      }
      this.wallLines.set(
        key,
        this.candles.createPriceLine({
          price: wall.price,
          color: css(wall.side === 'BID' ? '--up' : '--down'),
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: usd(wall.size),
        }),
      );
    }
  }

  /** This pair's price alerts as solid amber lines, so they read differently from walls. */
  private syncAlerts() {
    if (!this.candles) return;
    const wanted = new Map(this.alerts.for(this.symbol).map((a) => [a.id, a]));
    for (const [id, line] of this.alertLines) {
      if (!wanted.has(id)) {
        this.candles.removePriceLine(line);
        this.alertLines.delete(id);
      }
    }
    for (const [id, alert] of wanted) {
      if (this.alertLines.has(id)) continue;
      this.alertLines.set(
        id,
        this.candles.createPriceLine({
          price: alert.level,
          color: css('--ind-amber'),
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: t('alert'),
        }),
      );
    }
  }

  private addLiquidationMarkers(items: Liquidation[]) {
    if (!this.markers || !this.lastBar) return;
    const step = INTERVALS[this.interval];
    for (const l of items) {
      if (l.price * l.quantity < MIN_MARKER_USD) continue;
      const time = (Math.floor(l.time / 1000 / step) * step) as UTCTimestamp;
      this.markerList.push(
        l.side === 'LONG'
          ? { time, position: 'belowBar', color: css('--down'), shape: 'circle', size: 0.6 }
          : { time, position: 'aboveBar', color: css('--up'), shape: 'circle', size: 0.6 },
      );
    }
    this.markerList.sort((a, b) => (a.time as number) - (b.time as number));
    this.markers.setMarkers(this.markerList);
  }

  /** Where the detector fired on this pair, in the accent colour so they stand apart from liquidations. */
  private addSignalMarkers(signals: Signal[]) {
    if (!this.markers || !this.lastBar) return;
    const step = INTERVALS[this.interval];
    const accent = css('--accent');
    for (const s of signals) {
      const time = (Math.floor(s.time / 1000 / step) * step) as UTCTimestamp;
      this.markerList.push(
        s.type === 'PUMP'
          ? { time, position: 'belowBar', color: accent, shape: 'arrowUp', size: 0.8 }
          : s.type === 'DUMP'
            ? { time, position: 'aboveBar', color: accent, shape: 'arrowDown', size: 0.8 }
            : { time, position: 'aboveBar', color: accent, shape: 'square', size: 0.5 },
      );
    }
    this.markerList.sort((a, b) => (a.time as number) - (b.time as number));
    this.markers.setMarkers(this.markerList);
  }

  private showError(message: string) {
    this.el.classList.remove('loading');
    this.studies?.dispose();
    this.studies = null;
    renderBacktest(this.backtestEl, []);
    this.draw.detach();
    this.chart?.remove();
    this.chart = null;
    this.candles = null;
    this.el.innerHTML = `<p class="empty-note">${message}</p>`;
  }
}
