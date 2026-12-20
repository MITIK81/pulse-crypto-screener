import {
  createSeriesMarkers,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type AutoscaleInfo,
  type IChartApi,
  type IChartApiBase,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type ISeriesPrimitive,
  type LineSeriesPartialOptions,
  type Logical,
  type SeriesAttachedParameter,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';

import { px, usd } from './format';
import { t as tr } from './i18n';
import { stAyar, stKlasik } from './st-klasik';
import { darvas, darvasAyar } from './darvas';
import { DarvasIsik, type IsikKutu } from './darvas-isik';
import { load } from './storage';
import { focus } from './focus-signal';
import { liquidityLevels } from './liquidity';
import { autoFib } from './fib';
import { volumeProfile, profileRead, profileCard } from './volprofile';
import { rsiTrend, lineValues } from './rsitrend';
import { rsiPro } from './rsi-pro';
import { RsiProCizim } from './rsi-pro-cizim';
import { macdPro } from './macd-pro';
import { MacdProCizim } from './macd-pro-cizim';
import { vwapMacd } from './vwapmacd';
import { rrOpts, rrPair, rrSistem } from './rr-sistem';
import { srTrade } from './srtrade';
import { liqSweep } from './liqsweep';
import { patterns } from './patterns';
import { channel, chanText } from './regchan';
import { macdDivs } from './macddiv';
import { gannBoxes, GANN_LEVELS, GANN_SOFT } from './gannbox';
import { p121, p121Pending } from './p121';
import { qzWave, qzTrades } from './qzwave';
import { qzToolkit } from './qztoolkit';
import { smc as smcCalc, smcTrades } from './smc';
import { wavePro } from './wavepro';
import { ichimoku, ichiTrades, htfSide, htfFor, ichiDefaults } from './ichimoku';
import { pivotEtiket, WN, WN_NAMES, waveNavigator, type WnPivot } from './wavenav';
import {
  bollinger,
  divergences,
  ema,
  fairValueGaps,
  hyperWave,
  macd,
  rsi,
  tradeVolumeIndex,
  rsi2Strategy,
  setupsStrategy,
  type Flow,
  smartTrail,
  squeezeStrategy,
  structure,
  trendPowerFilter,
  elliottRadar,
  EW_NAMES,
  TGF,
  type Bar,
  type Line,
  type StrategyResult,
  type Trail,
} from './indicators';
import type { Point, Positioning } from './types';
import { adviseFlow } from './flow-advice';
import { paraAkisi } from './para-akisi';
import { evreTitle, tgfZikzak, trendEvre, zikzak } from './evre';
import { trendKirilim } from './kirilim';
import { ichiUfuk } from './ichi-ufuk';
import { ucluDonus, ucluTitle } from './uclu-donus';
import { balinalar } from './balina';
import { usd as money } from './para-akisi';
import { geriTest, geriTitle } from './geri-test';
import { donchian, emaSerit, gunIndeksi, ott, rangeFilter, T4_RULE, type Donchian } from './trend4';
import { onUyarilar } from './on-uyari';

export type StudyId =
  | 'tvi' | 'ema' | 'bb' | 'vwap' | 'st' | 'darvas' | 'dtt' | 'rngf' | 'ott' | 'emas' | 'smart' | 'tgf' | 'tgf7' | 'tgf3' | 'ewr' | 'lqt' | 'wnav' | 'fibo' | 'vprof' | 'fprint' | 'rsit' | 'dow' | 'srt' | 'lqsw' | 'pat' | 'rch' | 'mdv' | 'gann' | 'p121' | 'qz' | 'qzt' | 'ichi' | 'smc' | 'smcp' | 'wpro' | 'rrs' | 'para' | 'evre' | 'ichiu' | 'donus' | 'liqy' | 'balina' | 'binance' | 'rsip' | 'macdp'
  | 'fvg' | 'ob' | 'ms' | 'div'
  | 'rsi' | 'macd' | 'hw'
  | 'setups' | 'rsi2' | 'squeeze'
  | 'oi' | 'ls' | 'taker' | 'fund';

/** Studies drawn from the exchange's statistics rather than from the candles on screen. */
export const POSITIONING: StudyId[] = ['oi', 'ls', 'taker', 'fund'];

export interface StudyInfo {
  id: StudyId;
  name: string;
  hint: string;
  group: 'Overlays' | 'Smart money' | 'Oscillators' | 'Strategies' | 'Positioning';
}

export const STUDIES: StudyInfo[] = [
  { id: 'liqy', name: 'Likidasyon yolu', hint: 'trende göre gidilebilecek likidasyon kümeleri, canlı ve hareketli (tahmini)', group: 'Overlays' },
  { id: 'balina', name: 'Balina işaretleri', hint: 'hacmin en az 3 kat arttığı, paranın tek yöne aktığı mumlar', group: 'Overlays' },
  { id: 'donus', name: 'Üçlü dönüş', hint: 'MACD kesişimi, Bollinger bandı ve RSI 30/70 birkaç mum içinde birleşince', group: 'Overlays' },
  { id: 'ichiu', name: 'Ichimoku 26 mum sonrası', hint: 'bulutun 26 mum sonraki yeri ve fiyat için beklenen aralık, ayrı kartta', group: 'Overlays' },
  { id: 'binance', name: 'Binance verileri', hint: 'fonlama, açık pozisyon, hacim, mark, long/short, büyük hesaplar ve alıcı/satıcı, grafiğin içinde', group: 'Overlays' },
  { id: 'evre', name: 'Zikzak trend kanalı', hint: 'zikzak ve trend kanalı; trend başlangıcı, sürüyor ya da sonu olabilir, nedenleriyle', group: 'Overlays' },
  { id: 'para', name: 'Para akışı uyumsuzluğu', hint: 'para girerken fiyat düşüyor ya da para çıkarken fiyat yükseliyorsa işaret koyar', group: 'Overlays' },
  { id: 'ema', name: 'EMA 20 / 50 / 200', hint: 'moving averages', group: 'Overlays' },
  { id: 'bb', name: 'Bollinger 20, 2', hint: 'volatility bands', group: 'Overlays' },
  { id: 'srt', name: 'Destek/Direnç trade', hint: 'seviyelerde sıçrama ve kırılım AL/SAT, giriş-stop-3 hedef, 4 zaman dilimi', group: 'Overlays' },
  { id: 'p121', name: '121 formasyonu', hint: 'X-A-B-C sonrası D bölgesi (XB = BD), giriş, stop ve 3 hedef; 3 ölçekte', group: 'Overlays' },
  { id: 'gann', name: 'Gann kutusu (otomatik)', hint: 'son dip/tepe kırılınca önceki tepeden dibe kutu; fiyat ve zamanda 0 / 1 / 3 / 3.5', group: 'Overlays' },
  { id: 'mdv', name: 'MACD uyumsuzluk trade', hint: 'trend kanalı yönünde MACD uyumsuzluğu, kesişimle giriş, stop ve 3 hedef', group: 'Overlays' },
  { id: 'rch', name: 'Dinamik trend kanalı', hint: 'ana (300-500 mum) ve güncel (50-150 mum) regresyon kanalı, uzunluğunu kendi seçer; trend yönü', group: 'Overlays' },
  { id: 'pat', name: 'Formasyon Avcısı', hint: 'hacimli mum formasyonları, ikili dip/tepe, OBO/TOBO, kama, harmonik; AL/SAT, giriş-stop-3 hedef', group: 'Overlays' },
  { id: 'lqsw', name: 'Lik. süpürme · Model 3', hint: 'dip/tepe likidasyon kümesi süpürülünce AL/SAT, giriş-stop-3 hedef', group: 'Overlays' },
  { id: 'vwap', name: 'VWAP', hint: 'VWAP + MACD: ±1σ/±2σ bantlar, AL/SAT, giriş-stop-3 hedef', group: 'Overlays' },
  { id: 'st', name: 'Supertrend (Al / Sat)', hint: 'ATR 10 × 3 çizgisi, dönüşte AL / SAT, renkli dolgu', group: 'Overlays' },
  { id: 'darvas', name: 'Darvas kutuları', hint: 'yeni zirve / dip kutuları, kırılımda AL / SAT, kutuyla yükselen stop', group: 'Overlays' },
  { id: 'emas', name: 'EMA 8 / 21 / 55 şeridi', hint: 'üç ortalama aynı sıraya dizilince AL / SAT; deneme, 1 saat', group: 'Overlays' },
  { id: 'smart', name: 'Smart trail', hint: 'ATR trail, flips scored 1 to 4', group: 'Overlays' },
  { id: 'tgf', name: 'Trend Gücü + Filtre', hint: 'RSI trend çizgileri, trend dönüşünde AL / SAT', group: 'Overlays' },
  { id: 'tgf7', name: 'Trend Gücü + Filtre · RSI 7', hint: 'aynı indikatör RSI 7 ile: beyaz çizgiler, daha sık AL / SAT', group: 'Overlays' },
  { id: 'tgf3', name: 'Trend Gücü + Filtre · RSI 3', hint: 'aynı indikatör RSI 3 ile: yalnızca trend çizgisi ve AL / SAT etiketleri, alarmı ⑦ RSI 7 menüsünde', group: 'Overlays' },
  { id: 'fibo', name: 'Oto Fibonacci', hint: 'son 150 mumun ana salınımına geri çekilme + uzatma seviyeleri', group: 'Overlays' },
  { id: 'fprint', name: 'Hacim ayak izi', hint: 'canlı işlemlerden mum içi alış × satış, delta ve dengesizlikler', group: 'Overlays' },
  { id: 'vprof', name: 'Hacim profili', hint: 'son 200 mumda fiyat seviyelerine göre hacim: POC, değer alanı, boşluklar', group: 'Overlays' },
  { id: 'lqt', name: 'Likidite hedefleri', hint: 'en yakın 2 üst ve 2 alt likidite seviyesi', group: 'Overlays' },
  { id: 'ewr', name: 'Elliott Wave Radar', hint: 'kurallı dalga sayımı, Fib oranları, hedefler', group: 'Overlays' },
  { id: 'wnav', name: 'Wave Navigator', hint: 'itki, zigzag, diyagonal ve yassı formasyonları, güven puanı, W5/C hedefleri', group: 'Overlays' },
  { id: 'fvg', name: 'Fair value gaps', hint: 'unfilled imbalances', group: 'Smart money' },
  { id: 'ob', name: 'Order blocks', hint: 'last candle before a break', group: 'Smart money' },
  { id: 'ms', name: 'BOS / CHoCH', hint: 'breaks of structure', group: 'Smart money' },
  { id: 'div', name: 'RSI divergences', hint: 'price and momentum disagree', group: 'Smart money' },
  { id: 'rsip', name: 'RSI Pro', hint: 'efektli RSI: yeşil ve kırmızı trend çizgileri, kırılımlar, uyumsuzluklar; aynısı fiyatta da (kırılım tek başına yön göstermez: ölçümde isabet yazı tura kadar)', group: 'Oscillators' },
  { id: 'rsi', name: 'RSI 14', hint: 'own pane', group: 'Oscillators' },
  { id: 'rsit', name: 'RSI Trend', hint: 'RSI 14 üzerinde trend çizgileri, kırılım AL/SAT, giriş-stop-hedef, 4 zaman dilimi', group: 'Oscillators' },
  { id: 'rrs', name: 'R:R Sistem (10 strateji)', hint: 'Stokastik, MA, MACD, Bollinger, Supertrend: giriş, stop, TP1-4 ve iz süren stop', group: 'Strategies' },
  { id: 'smcp', name: 'SMC Tepe/Dip (HH/HL/LH/LL)', hint: 'HH, HL, LH, LL tepe/dipleri ve aralarında düz çizgi (yükselen yeşil, düşen kırmızı), yapı trendi', group: 'Overlays' },
  { id: 'wpro', name: 'Wave Navigator Pro', hint: 'Elliott sayımı takip edilir (geçerli/bozuldu), alt dalga kontrolü, üst zaman dilimi yapısı, hedefler ve geçersizlik; ABC ve itki sonu sinyalleri', group: 'Strategies' },
  { id: 'smc', name: 'SMC Toolkit', hint: 'BOS/CHoCH (ana + iç yapı), order block, FVG, eşit tepe/dip, süpürme, premium/discount/OTE, üst TF seviyeleri; OB geri testi giriş/stop/hedef', group: 'Strategies' },
  { id: 'ichi', name: 'Ichimoku Pro', hint: 'bulut (26 ileri), Tenkan/Kijun, trend yönü + üst zaman dilimi, giriş/stop/hedefler, likidite hedefi, kalite puanı, kural yorumu', group: 'Strategies' },
  { id: 'qzt', name: 'QZ Quant Toolkit', hint: 'SuperTrend motoru + Pulse filtresi, AL/SAT notu 1–4, Quant Trail, aşırı bölgeler, çıkış işaretleri, panel', group: 'Strategies' },
  { id: 'qz', name: 'QZ Dalga + Akış', hint: 'uyarlanır dalga (aralık + RSI), hacim akışı, uyum puanı −4…+4, dönüş ve uyumsuzluk', group: 'Oscillators' },
  { id: 'dow', name: 'Dow Teorisi (RSI)', hint: 'RSI tepe-dip sırası YT/AT/YD/AD, Dow AL/SAT, giriş-çıkış-stop-3 hedef', group: 'Oscillators' },
  { id: 'macdp', name: 'MACD Pro', hint: 'efektli MACD: belirgin kesişimler, uyumsuzluklar, güçlenen ve zayıflayan çubuklar; aynısı fiyatta da (kesişim tek başına yön göstermez)', group: 'Oscillators' },
  { id: 'macd', name: 'MACD 12, 26, 9', hint: 'own pane', group: 'Oscillators' },
  { id: 'tvi', name: 'Trade Volume Index', hint: 'own pane: hacim fiyat yönüne göre biriktirilir', group: 'Oscillators' },
  { id: 'hw', name: 'HyperWave + money flow', hint: 'momentum, turning points', group: 'Oscillators' },
  { id: 'setups', name: 'Pulse Setups', hint: 'trade plan from price and open interest, 3R target, after fees', group: 'Strategies' },
  { id: 'rsi2', name: 'RSI-2 pullback', hint: 'entries, stop, target, backtest', group: 'Strategies' },
  { id: 'squeeze', name: 'Squeeze breakout', hint: 'entries, stop, target, backtest', group: 'Strategies' },
  { id: 'oi', name: 'Open interest', hint: 'in USD, over time', group: 'Positioning' },
  { id: 'ls', name: 'Long/short ratio', hint: 'all accounts and top traders', group: 'Positioning' },
  { id: 'taker', name: 'Taker buy/sell', hint: 'who is hitting the market', group: 'Positioning' },
  { id: 'fund', name: 'Funding history', hint: 'rate at each payment', group: 'Positioning' },
];

/**
 * A statistic on the chart's own bars. With `fill` each bar shows the latest reading known by its
 * end, so a 5-minute statistic steps along a 1-minute chart; without it only the bar a reading
 * falls into gets a value, which is right for events such as a funding payment.
 */
export function alignPoints(times: number[], points: Point[], fill: boolean): Line {
  const out: Line = new Array<number | null>(times.length).fill(null);
  let next = 0;
  let last: number | null = null;
  for (let i = 0; i < times.length; i++) {
    const end = i + 1 < times.length ? times[i + 1] : Infinity;
    let inside: number | null = null;
    while (next < points.length && points[next].time < end) {
      last = points[next].value;
      if (points[next].time >= times[i]) inside = last;
      next++;
    }
    out[i] = fill ? last : inside;
  }
  return out;
}

/** Open interest on the chart's bars, for Pulse Setups. */
export function flowOn(bars: Bar[], data: Positioning | null): Flow | null {
  if (!data || !data.openInterest.length) return null;
  return { oi: alignPoints(bars.map((b) => b.time), data.openInterest, true) };
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** #rrggbb from the theme to rgba(); both the chart library and canvas parse that everywhere. */
export function alpha(hex: string, a: number) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${a})`;
}

// ---------- drawing primitive for zones and segments ----------

type Shape =
  | { kind: 'zone'; from: number; top: number; bottom: number; color: string; label?: string }
  /** a slanted filled band (17.12, trend channel): soft gradient fill, glowing edges */
  | { kind: 'band'; from: number; to: number; top: [number, number]; bottom: [number, number]; color: string; strength: number; glow: boolean }
  /** a glowing dot with a label (price out of the channel) */
  | { kind: 'dot'; at: number; price: number; color: string; label: string }
  | { kind: 'zig'; color?: string; points: Array<{ i: number; p: number; hi: boolean }>; tip: { i: number; p: number }; tags: Array<{ at: number; price: number; label: string; color: string; above: boolean }> }
  /** the space between a line and the candles, filled with one colour (18.12, Supertrend) */
  /** a Darvas box; live = still open, its light runs in the page above the chart (DarvasIsik) */
  | { kind: 'kutu'; from: number; to: number; top: number; bottom: number; dir: 1 | -1; state: 'aktif' | 'kirildi' | 'bozuldu'; shine: boolean; label: string }
  | { kind: 'dolgu'; from: number; a: number[]; b: number[]; color: string }
  | { kind: 'neon'; at: number; price: number; label: string; color: string; above: boolean }
  /** a filled AL / SAT label pointing at its candle (18.12); drawn over everything else, the newest one glows */
  | { kind: 'pivot'; at: number; price: number; dir: 1 | -1; text: string }
  | { kind: 'tag'; at: number; price: number; dir: 1 | -1; label: string; hot: boolean; white?: boolean }
  | {
      kind: 'segment';
      from: number;
      to: number;
      fromPrice: number;
      toPrice: number;
      color: string;
      dashed?: boolean;
      label?: string;
      /** where along the segment the label sits, and on which side of it */
      labelAt?: 'start' | 'mid' | 'end';
      above?: boolean;
      /** thicker and glowing */
      strong?: boolean;
    };

type DrawTarget = Parameters<IPrimitivePaneRenderer['draw']>[0];

/**
 * Lightweight Charts has no boxes or arbitrary segments, so SMC zones and strategy levels are
 * drawn by a series primitive: a plugin that gets a canvas after every redraw and maps bar
 * indices and prices to pixels through the chart's own scales.
 */
export class ShapesPrimitive implements ISeriesPrimitive<Time> {
  private shapes: Shape[] = [];
  private chart: IChartApiBase<Time> | null = null;
  private series: ISeriesApi<'Candlestick'> | null = null;
  private requestUpdate: (() => void) | null = null;
  private readonly isik = new DarvasIsik();
  private readonly views: IPrimitivePaneView[] = [
    { renderer: () => ({ draw: (target: DrawTarget) => this.draw(target) }) },
    { zOrder: () => 'top', renderer: () => ({ draw: (target: DrawTarget) => this.drawTags(target) }) },
  ];

  attached(param: SeriesAttachedParameter<Time>) {
    this.chart = param.chart;
    this.series = param.series as ISeriesApi<'Candlestick'>;
    this.requestUpdate = param.requestUpdate;
  }

  detached() {
    this.isik.place([], null, 0, 0);
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  set(shapes: Shape[]) {
    this.shapes = shapes;
    if (!shapes.some((s) => s.kind === 'kutu')) this.isik.place([], null, 0, 0);
    this.requestUpdate?.();
  }

  paneViews() {
    return this.views;
  }

  private drawTags(target: DrawTarget) {
    if (!this.chart || !this.series) return;
    const time = this.chart.timeScale(), series = this.series, small = time.options().barSpacing < 3;
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      for (const s of this.shapes) {
        if (s.kind !== 'tag') continue;
        const x = time.logicalToCoordinate(s.at as Logical), y = series.priceToCoordinate(s.price);
        if (x === null || y === null || x < -40 || x > mediaSize.width + 40) continue;
        const font = small && !s.hot ? 11 : s.hot ? 15 : 13, up = s.dir === 1;
        ctx.save();
        ctx.font = `800 ${font}px "Manrope Variable", "Onest Variable", sans-serif`;
        const w = ctx.measureText(s.label).width + font, h = font + 8, tip = s.white ? 34 : 7;
        // under the low for AL, over the high for SAT, and never cut off by the edge of the pane
        const top = Math.max(2, Math.min(mediaSize.height - h - 2, up ? y + 4 + tip : y - 4 - tip - h)), edge = up ? top : top + h;
        const g = ctx.createLinearGradient(0, top, 0, top + h);
        g.addColorStop(0, up ? '#14b866' : '#f0294b'); g.addColorStop(1, up ? '#067a3f' : '#b00626');
        ctx.beginPath();
        ctx.roundRect(x - w / 2, top, w, h, 5);
        ctx.moveTo(x - (s.white ? 2 : 6), edge); ctx.lineTo(x, edge + (up ? -tip : tip)); ctx.lineTo(x + (s.white ? 2 : 6), edge); ctx.closePath();
        ctx.shadowColor = s.white ? '#ffffff' : up ? '#14ff8a' : '#ff2b52'; ctx.shadowBlur = s.hot ? 18 : 5;
        ctx.fillStyle = s.white ? '#ffffff' : g; ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = s.white ? (up ? '#067a3f' : '#b00626') : 'rgba(255, 255, 255, .85)'; ctx.lineWidth = s.hot ? 1.6 : 1;
        ctx.beginPath(); ctx.roundRect(x - w / 2, top, w, h, 5); ctx.stroke();
        ctx.fillStyle = s.white ? (up ? '#067a3f' : '#b00626') : '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(s.label, x, top + h / 2 + 0.5);
        ctx.restore();
      }
    });
  }

  private draw(target: DrawTarget) {
    if (!this.chart || !this.series || !this.shapes.length) return;
    const time = this.chart.timeScale();
    const series = this.series;
    const x = (i: number) => time.logicalToCoordinate(i as Logical);
    const y = (p: number) => series.priceToCoordinate(p);
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const lit: IsikKutu[] = [];
      for (const s of this.shapes) {
        if (s.kind !== 'kutu') continue;
        const a = x(s.from), b = x(s.to), t = y(s.top), u = y(s.bottom);
        if (a === null || b === null || t === null || u === null || b < 0 || a > mediaSize.width) continue;
        const left = Math.round(a), top = Math.round(t), w = Math.max(6, Math.round(b) - left), hh = Math.max(4, Math.round(u) - top);
        const color = s.state === 'bozuldu' ? '#8fa0c4' : s.dir > 0 ? '#23e0a0' : '#ff5577', on = s.state === 'aktif', r = Math.min(7, hh / 2, w / 2);
        ctx.save();
        const g = ctx.createLinearGradient(0, top, 0, top + hh), k = on ? 0.26 : s.state === 'kirildi' ? 0.17 : 0.07;
        g.addColorStop(0, alpha(color, s.dir > 0 ? k : k * 0.25)); g.addColorStop(1, alpha(color, s.dir > 0 ? k * 0.25 : k));
        ctx.beginPath(); ctx.roundRect(left + 0.5, top + 0.5, w, hh, r); ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = alpha(color, on ? 1 : s.state === 'kirildi' ? 0.8 : 0.4); ctx.lineWidth = on ? 2 : 1.2;
        if (s.state === 'bozuldu') ctx.setLineDash([5, 4]);
        ctx.stroke(); ctx.setLineDash([]);
        // the edge the break goes through is the thick one
        if (s.state !== 'bozuldu') { const e = s.dir > 0 ? top + 0.5 : top + hh + 0.5; ctx.lineWidth = on ? 3.5 : 2.4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(left + r, e); ctx.lineTo(left + w - r, e); ctx.stroke(); }
        ctx.restore();
        if (on || s.shine) lit.push({ left, top, width: w, height: hh, dir: s.dir, live: on, label: s.label });
      }
      this.isik.place(lit, this.chart?.chartElement() ?? null, mediaSize.width, mediaSize.height);
      ctx.font = '500 10px "Onest Variable", sans-serif';
      ctx.lineWidth = 1;
      for (const s of this.shapes) {
        if (s.kind === 'kutu') continue;
        if (s.kind === 'tag') continue;
        if (s.kind === 'dolgu') {
          const pts = [...s.a.map((v, k) => [s.from + k, v]), ...s.b.map((v, k) => [s.from + k, v]).reverse()];
          if ((x(s.from) ?? 0) > mediaSize.width || (x(s.from + s.a.length) ?? 0) < 0) continue;
          ctx.beginPath();
          pts.forEach(([i, v], k) => { const px = x(i), py = y(v); if (px !== null && py !== null) { if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); } });
          ctx.closePath(); ctx.fillStyle = s.color; ctx.fill();
          continue;
        }
        if (s.kind === 'band') {
          const xa = x(s.from), xb = x(s.to), ta = y(s.top[0]), tb = y(s.top[1]), ba = y(s.bottom[0]), bb = y(s.bottom[1]);
          if (xa === null || xb === null || ta === null || tb === null || ba === null || bb === null) continue;
          const g = ctx.createLinearGradient(0, Math.min(ta, tb), 0, Math.max(ba, bb));
          const k = 0.1 + 0.12 * s.strength;
          g.addColorStop(0, alpha(s.color, k)); g.addColorStop(0.5, alpha(s.color, k * 0.25)); g.addColorStop(1, alpha(s.color, k));
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.moveTo(xa, ta); ctx.lineTo(xb, tb); ctx.lineTo(xb, bb); ctx.lineTo(xa, ba); ctx.closePath(); ctx.fill();
          ctx.save();
          ctx.strokeStyle = alpha(s.color, 0.95); ctx.lineWidth = 1.6 + s.strength;
          if (s.glow) { ctx.shadowColor = s.color; ctx.shadowBlur = 8 + 10 * s.strength; }
          for (const [p1, p2] of [[ta, tb], [ba, bb]]) { ctx.beginPath(); ctx.moveTo(xa, p1); ctx.lineTo(xb, p2); ctx.stroke(); }
          ctx.restore();
          continue;
        }
        if (s.kind === 'pivot') {
          const xp = x(s.at), yp = y(s.price);
          if (xp === null || yp === null || xp < -60 || xp > mediaSize.width + 60) continue;
          const [a, b, rest] = s.text.split(' '), head = `${s.dir > 0 ? '▼' : '▲'} ${a} ${b}`, tail = rest ? s.text.slice(a.length + b.length + 2) : '', color = s.dir > 0 ? '#2f6fe0' : '#d9641f';
          ctx.save();
          ctx.font = '700 12px "Manrope Variable", "Onest Variable", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          // far enough from the candle to clear the arrows and words of the other indicators
          const w = Math.max(ctx.measureText(head).width, ctx.measureText(tail).width) + 16, h = tail ? 34 : 20, cy = Math.max(h / 2 + 4, Math.min(mediaSize.height - h / 2 - 4, yp - s.dir * (46 + h / 2)));
          ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(xp, yp - s.dir * 4); ctx.lineTo(xp, cy); ctx.stroke();
          ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(xp - w / 2, cy - h / 2, w, h, 6); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.fillText(head, xp, tail ? cy - 7 : cy); if (tail) ctx.fillText(tail, xp, cy + 8);
          ctx.restore();
          continue;
        }
        if (s.kind === 'neon') {
          const xn = x(s.at), yn = y(s.price);
          if (xn === null || yn === null) continue;
          ctx.save();
          ctx.font = '800 14px "Manrope Variable", "Onest Variable", sans-serif';
          ctx.textBaseline = 'middle';
          const w = ctx.measureText(s.label).width, lx = Math.max(52, Math.min(mediaSize.width - w - 12, xn - w / 2)), ly = Math.max(52, Math.min(mediaSize.height - 16, yn + (s.above ? -18 : 18)));
          ctx.fillStyle = 'rgba(6, 9, 20, .72)';
          ctx.beginPath(); ctx.roundRect(lx - 8, ly - 12, w + 16, 24, 7); ctx.fill();
          ctx.fillStyle = ctx.shadowColor = s.color; ctx.shadowBlur = 12;
          ctx.fillText(s.label, lx, ly); ctx.fillText(s.label, lx, ly);
          ctx.restore();
          continue;
        }
        if (s.kind === 'zig') {
          const at = s.points.map((q) => ({ hi: q.hi, x: x(q.i), y: y(q.p) })).filter((q): q is { hi: boolean; x: NonNullable<typeof q.x>; y: NonNullable<typeof q.y> } => q.x !== null && q.y !== null);
          const tx = x(s.tip.i), ty = y(s.tip.p), UP = '#2bff9e', DOWN = '#ff5c80';
          ctx.save();
          ctx.lineJoin = ctx.lineCap = 'round';
          const leg = (x1: number, y1: number, x2: number, y2: number, dashed: boolean) => {
            const color = s.color ?? (y2 < y1 ? UP : DOWN);
            ctx.setLineDash(dashed ? [7, 6] : []);
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
            ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(4,8,20,.75)'; ctx.lineWidth = 6; ctx.stroke();
            ctx.shadowColor = color; ctx.shadowBlur = 10; ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke();
          };
          for (let k = 1; k < at.length; k++) leg(at[k - 1].x, at[k - 1].y, at[k].x, at[k].y, false);
          const end = at.at(-1);
          if (end && tx !== null && ty !== null) leg(end.x, end.y, tx, ty, true);
          ctx.setLineDash([]); ctx.shadowBlur = 0;
          for (const q of at) { ctx.beginPath(); ctx.arc(q.x, q.y, 4.5, 0, Math.PI * 2); ctx.fillStyle = '#ffd54a'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#0a1020'; ctx.stroke(); }
          ctx.font = '700 11.5px "Onest Variable", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          for (const g of s.tags) {
            const gx = x(g.at), gy = y(g.price);
            if (gx === null || gy === null) continue;
            const w = ctx.measureText(g.label).width + 14, cy = gy + (g.above ? -13 : 13);
            ctx.fillStyle = 'rgba(6,9,20,.85)'; ctx.beginPath(); ctx.roundRect(gx - w / 2, cy - 9, w, 18, 6); ctx.fill();
            ctx.lineWidth = 1; ctx.strokeStyle = g.color; ctx.stroke();
            ctx.fillStyle = g.color; ctx.fillText(g.label, gx, cy);
          }
          ctx.restore();
          continue;
        }
        if (s.kind === 'dot') {
          const xd = x(s.at), yd = y(s.price);
          if (xd === null || yd === null) continue;
          ctx.save();
          ctx.shadowColor = s.color; ctx.shadowBlur = 16; ctx.fillStyle = s.color;
          ctx.beginPath(); ctx.arc(xd, yd, 5, 0, Math.PI * 2); ctx.fill();
          ctx.lineWidth = 1.5; ctx.strokeStyle = alpha(s.color, 0.5); ctx.beginPath(); ctx.arc(xd, yd, 10, 0, Math.PI * 2); ctx.stroke();
          ctx.shadowBlur = 0; ctx.font = '700 11px "Onest Variable", sans-serif'; ctx.fillText(s.label, xd + 14, yd + 4);
          ctx.restore();
          continue;
        }
        if (s.kind === 'zone') {
          const x1 = x(s.from);
          const y1 = y(s.top);
          const y2 = y(s.bottom);
          if (x1 === null || y1 === null || y2 === null) continue;
          ctx.fillStyle = alpha(s.color, 0.1);
          ctx.fillRect(x1, y1, mediaSize.width - x1, y2 - y1);
          ctx.strokeStyle = alpha(s.color, 0.32);
          ctx.strokeRect(x1 + 0.5, y1 + 0.5, mediaSize.width - x1, y2 - y1);
          if (s.label) {
            ctx.fillStyle = alpha(s.color, 0.8);
            ctx.fillText(s.label, x1 + 4, y1 + 11);
          }
          continue;
        }
        const x1 = x(s.from);
        const x2 = x(s.to);
        const y1 = y(s.fromPrice);
        const y2 = y(s.toPrice);
        if (x1 === null || x2 === null || y1 === null || y2 === null) continue;
        ctx.strokeStyle = s.color;
        ctx.setLineDash(s.dashed ? (s.strong ? [8, 5] : [4, 3]) : []);
        if (s.strong) { ctx.lineWidth = 2.6; ctx.shadowColor = s.color; ctx.shadowBlur = 9; }
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 1; ctx.shadowBlur = 0;
        if (!s.label) continue;
        const at = s.labelAt ?? 'mid';
        const lx = at === 'start' ? x1 : at === 'end' ? x2 : (x1 + x2) / 2;
        const ly = at === 'start' ? y1 : at === 'end' ? y2 : (y1 + y2) / 2;
        const w = ctx.measureText(s.label).width;
        ctx.fillStyle = s.color;
        ctx.fillText(s.label, at === 'end' ? lx - w : at === 'start' ? lx : lx - w / 2, s.above ? ly - 5 : ly + 12);
      }
    });
  }
}

// ---------- the studies on one chart ----------

const quiet: LineSeriesPartialOptions = {
  lineWidth: 1,
  priceLineVisible: false,
  lastValueVisible: false,
  crosshairMarkerVisible: false,
};

interface Palette {
  up: string;
  down: string;
  accent: string;
  amber: string;
  violet: string;
  orange: string;
  ink: string;
  rule: string;
}

export interface BacktestLine {
  id: StudyId;
  name: string;
  result: StrategyResult;
}

/**
 * Owns every series, pane, marker and shape the enabled studies put on one price chart.
 * Toggling rebuilds the set from scratch; new data only replaces values in place, so a live
 * candle does not make anything flicker.
 */
export class Studies {
  private readonly chart: IChartApi;
  private readonly candles: ISeriesApi<'Candlestick'>;
  private readonly onBacktest: (lines: BacktestLine[]) => void;
  private readonly markers: ISeriesMarkersPluginApi<Time>;
  private readonly shapes = new ShapesPrimitive();
  private readonly palette: Palette;
  private enabled = new Set<StudyId>();
  private lines = new Map<string, ISeriesApi<'Line'> | ISeriesApi<'Histogram'>>();
  private bars: Bar[] = [];
  private lastLive = 0;
  private positioning: Positioning | null = null;
  private scaleOut = false;
  private rsiCizim: RsiProCizim | null = null;
  private macdCizim: MacdProCizim | null = null;

  constructor(chart: IChartApi, candles: ISeriesApi<'Candlestick'>, onBacktest: (lines: BacktestLine[]) => void) {
    this.chart = chart;
    this.candles = candles;
    this.onBacktest = onBacktest;
    this.markers = createSeriesMarkers(candles, []);
    candles.attachPrimitive(this.shapes);
    this.palette = {
      up: css('--up'),
      down: css('--down'),
      accent: css('--ind-blue'),
      amber: css('--ind-amber'),
      violet: css('--ind-violet'),
      orange: css('--ind-orange'),
      ink: css('--ink-3'),
      rule: css('--rule-strong'),
    };
  }

  setEnabled(ids: Iterable<StudyId>) {
    for (const series of this.lines.values()) this.chart.removeSeries(series);
    this.lines.clear();
    this.enabled = new Set(ids);
    this.createSeries();
    this.compute();
  }

  /** True when a pane needs the exchange's statistics, which the chart then has to fetch. */
  get wantsPositioning() {
    // Pulse Setups reads open interest too
    return this.enabled.has('setups') || POSITIONING.some((id) => this.enabled.has(id));
  }

  setPositioning(positioning: Positioning | null) {
    this.positioning = positioning;
    this.compute();
  }

  /** Donchian Trend Topluluğu always reads daily candles; the chart fetches them when this asks. */
  wantDaily: (() => void) | null = null;
  private dailyAsked = 0;
  private gun: { bars: Bar[]; d: Donchian } | null = null;
  /** The Donchian line of the info box; beside the price it ran into the forecast labels. */
  get donchianOzet(): string {
    const d = this.gun?.d, k = (d?.yon.length ?? 0) - 1;
    if (!this.enabled.has('dtt')) return '';
    if (!d || k < 0) return '<div class="rt-mtf"><b>🏔 Donchian günlük</b> veri bekleniyor…</div>';
    if (d.olcek[k] < 5) return '<div class="rt-mtf"><b>🏔 Donchian günlük</b> bu coin için yeterli geçmiş yok</div>';
    return `<div class="rt-mtf"><b>🏔 Donchian günlük</b> <span class="${d.yon[k] ? 'up' : 'down'}">${d.yon[k] ? '▲ trend yukarı' : '▼ yukarı trend yok'}</span> · puan ${d.puan[k]}/${d.olcek[k]}${d.stop[k] ? ` · 20 günlük stop ${px(d.stop[k]!)}` : ''}</div>`;
  }
  setDaily(bars: Bar[]) {
    this.gun = { bars, d: donchian(bars) };
    this.compute();
  }

  /** Whether Pulse Setups banks half of a trade at one R. */
  setScaleOut(on: boolean) {
    this.scaleOut = on;
    this.compute();
  }

  setBars(bars: Bar[]) {
    this.bars = bars;
    this.compute();
  }

  /** The forming candle changes twice a second; the studies follow it every couple of seconds. */
  live(bars: Bar[]) {
    this.bars = bars;
    const now = Date.now();
    if (now - this.lastLive < 2_000) return;
    this.lastLive = now;
    this.compute();
  }

  dispose() {
    this.advice?.remove();
    this.markers.detach();
    this.candles.detachPrimitive(this.shapes);
  }

  private add(key: string, pane: number, options: LineSeriesPartialOptions) {
    this.lines.set(key, this.chart.addSeries(LineSeries, { ...quiet, ...options }, pane));
  }

  private addHistogram(key: string, pane: number) {
    this.lines.set(key, this.chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane));
  }

  private createSeries() {
    const p = this.palette;
    const on = (id: StudyId) => this.enabled.has(id);
    if (on('ema')) {
      this.add('ema20', 0, { color: p.amber });
      this.add('ema50', 0, { color: p.accent });
      this.add('ema200', 0, { color: p.violet, lineWidth: 2 });
    }
    if (on('bb')) {
      this.add('bbUp', 0, { color: alpha(p.ink, 0.8) });
      this.add('bbMid', 0, { color: alpha(p.ink, 0.5), lineStyle: LineStyle.Dashed });
      this.add('bbLow', 0, { color: alpha(p.ink, 0.8) });
    }
    if (on('vwap')) {
      this.add('vwap', 0, { color: p.orange, lineWidth: 2 });
      for (const k of ['vwapU1', 'vwapD1']) this.add(k, 0, { color: alpha(p.orange, 0.45), lineWidth: 1, lineStyle: LineStyle.Dashed });
      for (const k of ['vwapU2', 'vwapD2']) this.add(k, 0, { color: alpha(p.orange, 0.3), lineWidth: 1, lineStyle: LineStyle.Dotted });
    }
    if (on('st')) {
      this.add('stUp', 0, { color: p.up, lineWidth: 2 });
      this.add('stDown', 0, { color: p.down, lineWidth: 2 });
    }
    if (on('dtt')) this.add('dttStop', 0, { color: p.amber, lineWidth: 2 });
    for (const [id, w] of [['rngf', 3], ['ott', 2]] as const) if (on(id)) {
      this.add(`${id}Line`, 0, { color: p.up, lineWidth: w });
    }
    if (on('ott')) this.add('ottAvg', 0, { color: p.accent });
    if (on('emas')) {
      this.add('emas8', 0, { color: p.up });
      this.add('emas21', 0, { color: p.amber });
      this.add('emas55', 0, { color: p.violet, lineWidth: 2 });
    }
    if (on('tgf')) {
      // the EMA200 line of this study is permanently removed (user's choice); emaMain is still used for the filter
      // trend power lines above/below price are kept off on purpose (user's choice)
    }
    if (on('smart')) {
      this.add('smartUp', 0, { color: alpha(p.up, 0.75), lineWidth: 2, lineStyle: LineStyle.Dotted });
      this.add('smartDown', 0, { color: alpha(p.down, 0.75), lineWidth: 2, lineStyle: LineStyle.Dotted });
    }

    // every oscillator gets a pane of its own under the price, in a fixed order
    let pane = 0;
    const tall = new Set<number>();
    const level = (series: ISeriesApi<'Line'>, price: number, strong = true) =>
      series.createPriceLine({ price, color: strong ? p.rule : alpha(p.rule, 0.5), lineStyle: LineStyle.Dotted, lineWidth: 1, axisLabelVisible: false });
    if (on('rsip')) {
      pane++;
      // the curve itself is drawn by the primitive; the series keeps the scale, the crosshair and the last value
      this.add('rsip', pane, { color: 'rgba(0,0,0,0)', lastValueVisible: true, title: 'RSI Pro', autoscaleInfoProvider: () => ({ priceRange: { minValue: 8, maxValue: 92 } }) });
      this.rsiCizim = new RsiProCizim();
      (this.lines.get('rsip') as ISeriesApi<'Line'>).attachPrimitive(this.rsiCizim);
      tall.add(pane);
    }
    if (on('macdp')) {
      pane++;
      this.add('macdp', pane, {
        lineVisible: false, lastValueVisible: true, title: 'MACD Pro',
        priceFormat: { type: 'custom', formatter: (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : String(Number(v.toPrecision(3)))), minMove: 1e-8 },
        autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
          const r = original()?.priceRange;
          if (!r) return null;
          const lo = Math.min(0, r.minValue), hi = Math.max(0, r.maxValue), room = (hi - lo) * 0.2;
          return { priceRange: { minValue: lo - room, maxValue: hi + room } };
        },
      });
      this.macdCizim = new MacdProCizim();
      (this.lines.get('macdp') as ISeriesApi<'Line'>).attachPrimitive(this.macdCizim);
      tall.add(pane);
    }
    if (on('tvi')) {
      pane++;
      this.add('tvi', pane, { color: p.violet, lineWidth: 2, lastValueVisible: true, title: 'TVI' });
    }
    if (on('rsi')) {
      pane++;
      this.add('rsi', pane, { color: p.violet, lineWidth: 2, lastValueVisible: true, title: 'RSI' });
      const line = this.lines.get('rsi') as ISeriesApi<'Line'>;
      level(line, 70);
      level(line, 30);
      level(line, 50, false);
    }
    if (on('rsit')) {
      pane++;
      this.add('rsit', pane, { color: p.violet, lineWidth: 2, lastValueVisible: true, title: 'RSI Trend' });
      this.add('rsitRes', pane, { color: p.down, lineWidth: 2 });
      this.add('rsitSup', pane, { color: p.up, lineWidth: 2 });
      const line = this.lines.get('rsit') as ISeriesApi<'Line'>;
      level(line, 70);
      level(line, 30);
      level(line, 50, false);
    }
    if (on('dow')) {
      pane++;
      this.add('dowRsi', pane, { color: alpha(p.amber, 0.9), lineWidth: 2, lastValueVisible: true, title: 'Dow · RSI' });
      level(this.lines.get('dowRsi') as ISeriesApi<'Line'>, 50, false);
    }
    if (on('macd')) {
      pane++;
      this.addHistogram('macdHist', pane);
      this.add('macd', pane, { color: p.accent, lastValueVisible: true, title: 'MACD' });
      this.add('macdSignal', pane, { color: p.amber });
    }
    if (on('ichi')) {
      this.add('ichiTenkan', 0, { color: '#3a9bf0', lineWidth: 1 });
      this.add('ichiKijun', 0, { color: '#e5484d', lineWidth: 2 });
    }
    if (on('qzt')) {
      this.add('qztTrail', 0, { color: p.accent, lineWidth: 2 });
      this.add('qztBand', 0, { color: p.accent, lineWidth: 1, lineStyle: LineStyle.Dotted });
      for (const k of ['qztUpIn', 'qztUpOut']) this.add(k, 0, { color: alpha(p.down, 0.55), lineWidth: 1, lineStyle: LineStyle.Dashed });
      for (const k of ['qztDnIn', 'qztDnOut']) this.add(k, 0, { color: alpha(p.up, 0.55), lineWidth: 1, lineStyle: LineStyle.Dashed });
    }
    if (on('qz')) {
      pane++;
      this.addHistogram('qzFlow', pane);
      this.add('qzTop', pane, { color: p.up, lineWidth: 4 });
      this.add('qzBot', pane, { color: p.down, lineWidth: 4 });
      this.add('qzWave', pane, { color: p.accent, lineWidth: 2, lastValueVisible: true, title: 'QZ dalga' });
      this.add('qzSignal', pane, { color: alpha(p.ink, 0.5) });
      const w = this.lines.get('qzWave') as ISeriesApi<'Line'>;
      level(w, 60);
      level(w, -60);
      level(w, 0, false);
    }
    if (on('hw')) {
      pane++;
      this.addHistogram('hwFlow', pane);
      this.add('hwWave', pane, { color: p.accent, lineWidth: 2, lastValueVisible: true, title: 'HW' });
      this.add('hwSignal', pane, { color: p.amber });
      const wave = this.lines.get('hwWave') as ISeriesApi<'Line'>;
      level(wave, 60);
      level(wave, -60);
      level(wave, 0, false);
    }
    if (on('oi')) {
      pane++;
      this.add('oi', pane, {
        color: p.accent, lineWidth: 2, lastValueVisible: true, title: 'OI',
        priceFormat: { type: 'custom', formatter: (v: number) => usd(v), minMove: 1 },
      });
    }
    if (on('ls')) {
      pane++;
      this.add('lsAccounts', pane, { color: p.amber, lineWidth: 2, lastValueVisible: true, title: tr('L/S accounts') });
      this.add('lsTop', pane, { color: p.violet, lastValueVisible: true, title: tr('L/S top traders') });
      level(this.lines.get('lsAccounts') as ISeriesApi<'Line'>, 1);
    }
    if (on('taker')) {
      pane++;
      // bars grow from 1: above it buyers were the aggressors, below it sellers
      this.lines.set('taker', this.chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: true, base: 1, title: tr('Takers') }, pane));
    }
    if (on('fund')) {
      pane++;
      this.lines.set('fund', this.chart.addSeries(HistogramSeries, {
        priceLineVisible: false, lastValueVisible: false, title: tr('Funding'),
        priceFormat: { type: 'custom', formatter: (v: number) => `${v.toFixed(4)}%`, minMove: 0.0001 },
      }, pane));
    }
    // the price keeps most of the height; each oscillator pane is a third of it
    const panes = this.chart.panes();
    panes.forEach((p, i) => p.setStretchFactor(i === 0 ? (tall.size > 1 ? 3.6 : 3) : tall.has(i) ? 1.3 : 1));
  }

  private set(key: string, values: Line) {
    this.lines.get(key)?.setData(this.bars.map((b, i) => (values[i] === null ? { time: b.time as UTCTimestamp } : { time: b.time as UTCTimestamp, value: values[i]! })));
  }

  private setColored(key: string, values: Line, a: number) {
    this.lines.get(key)?.setData(
      this.bars.map((b, i) => {
        const v = values[i];
        const time = b.time as UTCTimestamp;
        return v === null ? { time } : { time, value: v, color: alpha(v >= 0 ? this.palette.up : this.palette.down, a) };
      }),
    );
  }

  /** One line whose colour may change on the way. A series joins its points across a gap, so gaps are drawn invisibly. */
  private setPainted(key: string, values: Line, color: (i: number) => string) {
    let v = values.find((x) => x !== null) ?? null;
    this.lines.get(key)?.setData(this.bars.map((b, i) => {
      const time = b.time as UTCTimestamp, gap = values[i] === null || (i > 0 && values[i - 1] === null);
      v = values[i] ?? v;
      return v === null ? { time } : { time, value: v, color: gap ? 'rgba(0,0,0,0)' : color(i) };
    }));
  }

  /** A two-colour trail: the up series has values only where the direction is up, and vice versa. */
  private setTrail(prefix: string, trail: Trail) {
    this.set(`${prefix}Up`, trail.line.map((v, i) => (trail.dir[i] === 1 ? v : null)));
    this.set(`${prefix}Down`, trail.line.map((v, i) => (trail.dir[i] === -1 ? v : null)));
  }

  /** Statistics panes: the exchange's own series, laid onto the bars on screen. */
  private advice: HTMLDivElement | null = null;

  /** The Pozisyonlanma kartı: one plain verdict over whichever positioning panes are on. */
  private renderAdvice() {
    const want = new Set(POSITIONING.filter((id) => this.enabled.has(id)));
    const a = want.size && this.positioning ? adviseFlow(this.bars, this.positioning, want) : null;
    if (!a) { this.advice?.remove(); this.advice = null; return; }
    if (!this.advice || !this.advice.isConnected) {
      this.advice = document.createElement('div');
      this.advice.className = 'flow-card';
      this.advice.addEventListener('click', () => this.advice!.classList.toggle('mini'));
      this.chart.chartElement().parentElement?.appendChild(this.advice);
    }
    const cls = a.verdict === 'AL' ? 'up' : a.verdict === 'SAT' ? 'down' : 'wait';
    const icon = a.verdict === 'AL' ? '▲' : a.verdict === 'SAT' ? '▼' : '⏸';
    this.advice.dataset.v = cls;
    this.advice.title = 'Tıkla: küçült / büyüt';
    this.advice.innerHTML = `<div class="fc-head"><span class="fc-k">Pozisyonlanma</span><b class="fc-v ${cls}">${icon} ${a.title}</b></div>
      <div class="fc-note">${a.note}</div>
      ${a.rows.map((r) => `<div class="fc-row"><span class="fc-dot ${r.tone > 0 ? 'up' : r.tone < 0 ? 'down' : ''}${r.warn ? ' warn' : ''}">${r.warn ? '⚠' : r.tone > 0 ? '▲' : r.tone < 0 ? '▼' : '•'}</span><b>${r.label}</b><span>${r.text}</span></div>`).join('')}
      <div class="fc-foot">kapanmış mumlar · tavsiye değildir</div>`;
  }

  private computePositioning() {
    this.renderAdvice();
    const data = this.positioning;
    if (!data || !this.bars.length) return;
    const times = this.bars.map((b) => b.time);
    const p = this.palette;
    const histogram = (key: string, values: Line, colour: (v: number) => string) =>
      this.lines.get(key)?.setData(
        times.map((time, i) => (values[i] === null ? { time: time as UTCTimestamp } : { time: time as UTCTimestamp, value: values[i]!, color: colour(values[i]!) })),
      );
    this.set('oi', alignPoints(times, data.openInterest, true));
    this.set('lsAccounts', alignPoints(times, data.longShortAccounts, true));
    this.set('lsTop', alignPoints(times, data.longShortTop, true));
    histogram('taker', alignPoints(times, data.takerBuySell, true), (v) => alpha(v >= 1 ? p.up : p.down, 0.55));
    histogram('fund', alignPoints(times, data.funding, false), (v) => alpha(v >= 0 ? p.up : p.down, 0.8));
  }

  private compute() {
    const bars = this.bars;
    this.computePositioning();
    if (bars.length < 30) return;
    const p = this.palette;
    const on = (id: StudyId) => this.enabled.has(id);
    const closes = bars.map((b) => b.close);
    const time = (i: number) => bars[i].time as UTCTimestamp;
    const markers: SeriesMarker<Time>[] = [];
    const shapes: Shape[] = [];
    const backtests: BacktestLine[] = [];
    let ewInfo = '';
    let ewInfoAt: { i: number; p: number } | null = null;

    // the alarm signal the user clicked: label on its candle, entry/stop/targets to the right
    if (focus) {
      const fi = bars.findIndex((b) => Number(b.time) === focus!.time && Math.abs(b.close - focus!.close) <= Math.abs(focus!.close) * 1e-6);
      if (fi >= 0) {
        const f = focus;
        const col = f.dir === 1 ? p.up : p.down;
        const end = bars.length + 6;
        markers.push({ time: time(fi), position: f.dir === 1 ? 'belowBar' : 'aboveBar', color: col, shape: f.dir === 1 ? 'arrowUp' : 'arrowDown', size: 1.6, text: `${f.label} ${f.dir === 1 ? 'AL' : 'SAT'}` });
        shapes.push({ kind: 'segment', from: fi, to: end, fromPrice: f.entry, toPrice: f.entry, color: p.amber, label: `Giriş ${px(f.entry)}`, labelAt: 'end', above: f.dir === 1 });
        shapes.push({ kind: 'segment', from: fi, to: end, fromPrice: f.stop, toPrice: f.stop, color: p.down, dashed: true, label: `Stop ${px(f.stop)}`, labelAt: 'end', above: f.dir === -1 });
        f.targets.forEach((tp, k) => shapes.push({ kind: 'segment', from: fi, to: end, fromPrice: tp, toPrice: tp, color: p.up, dashed: true, label: `H${k + 1} ${px(tp)}`, labelAt: 'end', above: f.dir === 1 }));
      }
    }

    if (on('ema')) {
      this.set('ema20', ema(closes, 20));
      this.set('ema50', ema(closes, 50));
      this.set('ema200', ema(closes, 200));
    }
    if (on('bb')) {
      const bands = bollinger(closes);
      this.set('bbUp', bands.upper);
      this.set('bbMid', bands.mid);
      this.set('bbLow', bands.lower);
    }
    if (on('rrs')) {
      // R:R Sistem (18.12): the two chosen kinds, each trade as a box from entry to exit, with its targets and trailing stop
      const end = bars.length - 1 + 8, pair = rrPair();
      rrSistem(bars, rrOpts()).filter((k) => pair.includes(k.kind.id)).forEach((k, row) => {
        const { color, dir, name } = k.kind, tag = (i: number, text: string, far: boolean, c = color) => markers.push({ time: time(i), position: far === (dir > 0) ? 'aboveBar' : 'belowBar', color: c, shape: 'square', size: 0.5, text });
        for (const t of [...k.trades.slice(-12), ...(k.open ? [k.open] : [])]) {
          const to = t.exitAt ?? bars.length - 1, out = t.exit ?? bars[bars.length - 1].close, lost = (out - t.entry) * dir < 0, c = lost ? p.down : color;
          shapes.push({ kind: 'band', from: t.i, to: Math.max(to, t.i + 1), top: [Math.max(t.entry, out), Math.max(t.entry, out)], bottom: [Math.min(t.entry, out), Math.min(t.entry, out)], color: c, strength: 0.3, glow: false });
          markers.push({ time: time(t.i), position: dir > 0 ? 'belowBar' : 'aboveBar', color, shape: dir > 0 ? 'arrowUp' : 'arrowDown', size: 1.2, text: `${name} ${dir > 0 ? 'AL' : 'SAT'}` });
          const reached = t.hits.map((h, n) => ({ h, n })).filter((x) => x.h !== null), top = reached.at(-1);
          if (top) tag(top.h!, `TP${top.n + 1}`, true);
          if (t.exitAt !== null) tag(t.exitAt, `${t.end} ${t.r! > 0 ? '+' : ''}${t.r!.toFixed(1)}R`, t.end === 'TSL', c);
          for (let j = 1; j < t.path.length; j++) if ((t.path[j].p - t.entry) * dir > 0) shapes.push({ kind: 'segment', from: t.path[j - 1].i, to: t.path[j].i, fromPrice: t.path[j - 1].p, toPrice: t.path[j].p, color: alpha(color, 0.9) });
        }
        const q = k.open;
        if (!q) return;
        const line = (price: number, label: string, c: string, dashed: boolean) => shapes.push({ kind: 'segment', from: q.i, to: end + row * 10, fromPrice: price, toPrice: price, color: c, dashed, label: `${label} ${price.toPrecision(6)}`, labelAt: 'end', above: (price - q.entry) * dir >= 0 });
        line(q.entry, `${name} giriş`, color, false);
        line(q.trail, (q.trail - q.entry) * dir > 0 ? 'İz süren stop' : 'Stop', p.down, true);
        q.tps.forEach((v, n) => line(v, `${q.hits[n] !== null ? '✓ ' : ''}TP${n + 1}`, alpha(color, 0.75), true));
      });
    }
    if (on('srt')) {
      // Destek/Direnç trade (16.12): the strong levels around the price, signals, and the last plan
      const sr = srTrade(bars);
      const px = bars[bars.length - 1].close, end = bars.length - 1 + 8;
      const strong = sr.levels.filter((l) => l.touches >= 2);
      const above = strong.filter((l) => l.price > px).sort((a, b) => a.price - b.price).slice(0, 3);
      const below = strong.filter((l) => l.price <= px).sort((a, b) => b.price - a.price).slice(0, 3);
      for (const l of [...above, ...below]) {
        const res = l.price > px;
        shapes.push({ kind: 'segment', from: Math.max(l.first, bars.length - 150), to: end, fromPrice: l.price, toPrice: l.price, color: alpha(res ? p.down : p.up, Math.min(0.9, 0.35 + l.touches * 0.12)),
          label: `${res ? 'Direnç' : 'Destek'} ${l.price.toPrecision(6)} ×${l.touches}`, labelAt: 'start', above: res });
      }
      for (const g of sr.signals.slice(-15)) markers.push({ time: time(g.i), position: g.dir === 1 ? 'belowBar' : 'aboveBar', color: g.dir === 1 ? p.up : p.down, shape: g.dir === 1 ? 'arrowUp' : 'arrowDown', text: `D/D ${g.kind} ${g.dir === 1 ? 'AL' : 'SAT'} · ${g.status}` });
      const g = sr.signals.at(-1);
      if (g && bars.length - 1 - g.i <= 60) {
        const c = g.dir === 1 ? p.up : p.down;
        const pct = (v: number) => `${(((v - g.entry) / g.entry) * 100).toFixed(2)}%`;
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.entry, toPrice: g.entry, color: alpha(p.accent, 0.95), label: `D/D ${g.kind} ${g.dir === 1 ? 'AL' : 'SAT'} giriş ${g.entry.toPrecision(6)} · ${g.status}`, labelAt: 'end', above: g.dir === 1 });
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.stop, toPrice: g.stop, color: p.down, dashed: true, label: `D/D stop ${g.stop.toPrecision(6)} (${pct(g.stop)})`, labelAt: 'end', above: g.dir !== 1 });
        g.targets.forEach((tg, n) => shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: tg, toPrice: tg, color: alpha(c, 0.55 + n * 0.15), dashed: true, label: `D/D H${n + 1} ${tg.toPrecision(6)} (${pct(tg)})`, labelAt: 'end', above: g.dir === 1 }));
      }
    }
    if (on('p121')) {
      // 121 formasyonu (17.12): X-A-B-C-D legs, D zone, last trade plan; forming patterns show their waiting zone
      const ss = p121(bars), last = ss.at(-1), pend = p121Pending(bars);
      for (const g of ss.slice(-10)) markers.push({ time: time(g.i), position: g.dir === 1 ? 'belowBar' : 'aboveBar', color: g.dir === 1 ? p.up : p.down, shape: g.dir === 1 ? 'arrowUp' : 'arrowDown', text: `121 ${g.dir === 1 ? 'AL' : 'SAT'} · ${g.status}` });
      const legs = (g: { x: number; a: number; b: number; c: number; px: number; pa: number; pb: number; pc: number; d: number; td: number; dir: 1 | -1 }, dEnd: number, f: number) => {
        const c = g.dir === 1 ? p.up : p.down;
        const pts: [number, number, string][] = [[g.x, g.px, 'X'], [g.a, g.pa, 'A'], [g.b, g.pb, 'B'], [g.c, g.pc, 'C'], [dEnd, g.d, 'D']];
        for (let k = 1; k < pts.length; k++) shapes.push({ kind: 'segment', from: pts[k - 1][0], to: pts[k][0], fromPrice: pts[k - 1][1], toPrice: pts[k][1], color: alpha(c, 0.85 * f), dashed: k === 4, label: pts[k][2], labelAt: 'end', above: pts[k][1] >= pts[k - 1][1] });
        shapes.push({ kind: 'segment', from: g.x, to: g.b, fromPrice: g.px, toPrice: g.pb, color: alpha(p.violet, 0.5 * f), dashed: true, label: 'XB', labelAt: 'mid', above: true });
        shapes.push({ kind: 'segment', from: g.b, to: dEnd, fromPrice: g.pb, toPrice: g.d, color: alpha(p.violet, 0.5 * f), dashed: true, label: 'BD = XB', labelAt: 'mid', above: true });
      };
      const end = bars.length - 1 + 8;
      const plan = (g: { dir: 1 | -1; entry: number; stop: number; targets: number[] }, from: number, head: string) => {
        const pct = (v: number) => `${(((v - g.entry) / g.entry) * 100).toFixed(2)}%`;
        shapes.push({ kind: 'segment', from, to: end, fromPrice: g.entry, toPrice: g.entry, color: alpha(p.accent, 0.95), label: `${head} D ${g.entry.toPrecision(6)}`, labelAt: 'end', above: g.dir === 1 });
        shapes.push({ kind: 'segment', from, to: end, fromPrice: g.stop, toPrice: g.stop, color: p.down, dashed: true, label: `121 stop ${g.stop.toPrecision(6)} (${pct(g.stop)})`, labelAt: 'end', above: g.dir !== 1 });
        g.targets.forEach((t, n) => shapes.push({ kind: 'segment', from, to: end, fromPrice: t, toPrice: t, color: alpha(g.dir === 1 ? p.up : p.down, 0.55 + n * 0.15), dashed: true, label: `121 H${n + 1} ${t.toPrecision(6)} (${pct(t)})`, labelAt: 'end', above: g.dir === 1 }));
      };
      const pd = pend.at(-1);
      if (pd) { legs(pd, Math.max(pd.td, bars.length - 1), 1); plan(pd, pd.c, `121 ${pd.dir === 1 ? 'ALIM' : 'SATIM'} bölgesi bekleniyor ·`); }
      else if (last && bars.length - 1 - last.i <= 60) { legs(last, last.i, 1); plan(last, last.i, `121 ${last.dir === 1 ? 'AL' : 'SAT'} · ${last.status} ·`); }
    }
    if (on('gann')) {
      // Gann kutusu (17.12): latest box full, the one before faint; soft levels 0.5/1.618/2; faded when invalidated
      const all = gannBoxes(bars), last = bars[bars.length - 1].close;
      all.slice(-2).forEach((g, idx, arr) => {
        const main = idx === arr.length - 1, f = (main ? 1 : 0.35) * (g.invalid ? 0.4 : 1);
        const c = g.dir === 1 ? p.up : p.down, right = g.time(3.5), top = Math.max(g.price(0), g.price(3.5)), bot = Math.min(g.price(0), g.price(3.5));
        const tag = g.invalid ? ' (geçersiz: 0 aşıldı)' : main ? '' : ' (önceki)';
        for (const k of GANN_LEVELS) {
          const y = g.price(k), pct = (((y - last) / last) * 100).toFixed(2);
          shapes.push({ kind: 'segment', from: g.a, to: right, fromPrice: y, toPrice: y, color: alpha(k <= 1 ? p.amber : c, (k >= 3 ? 0.95 : 0.8) * f), dashed: k >= 3, label: main || k === 0 ? `Gann ${k} · ${y.toPrecision(6)} (${pct}%)${k >= 3 ? ' 🎯' : ''}${k === 0 ? tag : ''}` : undefined, labelAt: 'end', above: g.dir === 1 });
          if (main) { const x = Math.round(g.time(k)); shapes.push({ kind: 'segment', from: x, to: x, fromPrice: top, toPrice: bot, color: alpha(p.violet, 0.55 * f), dashed: true, label: k ? `zaman ${k}` : 'Gann 0', labelAt: 'start', above: g.dir !== 1 }); }
        }
        if (main) for (const k of GANN_SOFT) { const y = g.price(k); shapes.push({ kind: 'segment', from: g.b, to: right, fromPrice: y, toPrice: y, color: alpha(k === 0.5 ? p.amber : c, 0.4 * f), dashed: true, label: k === 0.5 ? `Gann 0.5 geri test ${y.toPrecision(6)}` : `Gann ${k} ${y.toPrecision(6)}`, labelAt: 'end', above: g.dir === 1 }); }
        shapes.push({ kind: 'band', from: g.a, to: g.b, top: [Math.max(g.pa, g.pb), Math.max(g.pa, g.pb)], bottom: [Math.min(g.pa, g.pb), Math.min(g.pa, g.pb)], color: p.amber, strength: 0.2 * f, glow: false });
        if (main) for (const k of [1, 3, 3.5]) shapes.push({ kind: 'segment', from: g.a, to: g.time(k), fromPrice: g.pa, toPrice: g.price(k), color: alpha(c, 0.6 * f), label: k === 1 ? `Gann köşegen (${g.dir === 1 ? 'yükseliş' : 'düşüş'} kırılımı)${tag}` : undefined, labelAt: 'mid', above: g.dir === 1 });
        markers.push({ time: time(g.brk), position: g.dir === 1 ? 'belowBar' : 'aboveBar', color: c, shape: g.dir === 1 ? 'arrowUp' : 'arrowDown', text: `Gann: ${g.dir === 1 ? 'tepe' : 'dip'} kırıldı` });
      });
    }
    if (on('mdv')) {
      // MACD uyumsuzluk trade (17.12): divergence lines on price, arrows, the last plan
      const ds = macdDivs(bars);
      for (const g of ds.slice(-15)) {
        markers.push({ time: time(g.i), position: g.bull ? 'belowBar' : 'aboveBar', color: g.bull ? p.up : p.down, shape: g.bull ? 'arrowUp' : 'arrowDown', text: `MACD uyums. ${g.bull ? 'AL' : 'SAT'} ${g.grade === 'güçlü' ? '★★' : g.grade === 'orta' ? '★' : '☆'} RSI ${g.rsiAt.toFixed(0)}${g.rsiDiv ? ' uyums.✓' : ''} · ${g.status}` });
        shapes.push({ kind: 'segment', from: g.a, to: g.b, fromPrice: g.pa, toPrice: g.pb, color: alpha(g.bull ? p.up : p.down, 0.9), label: g.bull ? '〰 boğa uyumsuzluğu' : '〰 ayı uyumsuzluğu', labelAt: 'mid', above: !g.bull });
      }
      const g = ds.at(-1);
      if (g && bars.length - 1 - g.i <= 60) {
        const end = bars.length - 1 + 8, c = g.dir === 1 ? p.up : p.down;
        const pct = (v: number) => `${(((v - g.entry) / g.entry) * 100).toFixed(2)}%`;
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.entry, toPrice: g.entry, color: alpha(p.accent, 0.95), label: `MACD uyums. ${g.dir === 1 ? 'AL' : 'SAT'} (${g.grade}, RSI ${g.rsiAt.toFixed(0)}) giriş ${g.entry.toPrecision(6)} · ${g.status}`, labelAt: 'end', above: g.dir === 1 });
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.stop, toPrice: g.stop, color: p.down, dashed: true, label: `MACD stop ${g.stop.toPrecision(6)} (${pct(g.stop)})`, labelAt: 'end', above: g.dir !== 1 });
        g.targets.forEach((tg, n) => shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: tg, toPrice: tg, color: alpha(c, 0.55 + n * 0.15), dashed: true, label: `MACD H${n + 1} ${tg.toPrecision(6)} (${pct(tg)})`, labelAt: 'end', above: g.dir === 1 }));
      }
    }
    if (on('rch')) {
      // Dinamik trend kanalı (17.12): big + small regression channel, lengths chosen by best fit, redrawn every candle
      const n = bars.length, ext = n - 1 + 10;
      const draw = (c: NonNullable<ReturnType<typeof channel>>, col: string, name: string, bold: boolean) => {
        const at = (k: number) => c.mid + c.slope * (k - (n - 1));
        const line = (off: number, color: string, dashed: boolean, label?: string, above = true) =>
          shapes.push({ kind: 'segment', from: c.start, to: ext, fromPrice: at(c.start) + off, toPrice: at(ext) + off, color, dashed, label, labelAt: 'start', above });
        // effects (17.12): gradient fill in the trend colour, glowing ±2σ edges (stronger trend → brighter)
        const st = c.strength === 'güçlü' ? 1 : c.strength === 'orta' ? 0.55 : 0.2;
        shapes.push({ kind: 'band', from: c.start, to: ext, top: [at(c.start) + 2 * c.sd, at(ext) + 2 * c.sd], bottom: [at(c.start) - 2 * c.sd, at(ext) - 2 * c.sd], color: col, strength: bold ? st : st * 0.6, glow: c.dir !== 0 });
        line(0, alpha(col, 0.7), true, `${name} (${c.len} mum) ${chanText(c)}`, bold);
        line(c.sd, alpha(col, 0.35), true);
        line(-c.sd, alpha(col, 0.35), true);
        if (Math.abs(c.pos) >= 1) shapes.push({ kind: 'dot', at: n - 1, price: bars[n - 1].close, color: c.pos > 0 ? p.up : p.down, label: `⚡ ${name} ${c.pos > 0 ? 'üst' : 'alt'} bandın dışında` });
      };
      const big = channel(bars, 300, 500), small = channel(bars, 50, 150, 5);
      if (big) draw(big, big.dir > 0 ? p.up : big.dir < 0 ? p.down : p.amber, 'Ana kanal', true);
      if (small) draw(small, p.accent, 'Güncel kanal', false);
    }
    if (on('pat')) {
      // Formasyon Avcısı (17.12): pattern arrows (★ = score), the shape of the latest chart pattern, and the last plan
      const ps = patterns(bars);
      for (const g of ps.slice(-25)) markers.push({ time: time(g.i), position: g.dir === 1 ? 'belowBar' : 'aboveBar', color: alpha(g.dir === 1 ? p.up : p.down, g.score >= 2 ? 1 : 0.55), shape: g.dir === 1 ? 'arrowUp' : 'arrowDown', text: `${g.name} ${g.dir === 1 ? 'AL' : 'SAT'} ${'★'.repeat(g.score)} · ${g.status}` });
      const shape = [...ps].reverse().find((g) => g.draw.length && bars.length - 1 - g.i <= 120);
      if (shape) for (const s of shape.draw) shapes.push({ kind: 'segment', from: s.a, to: s.b, fromPrice: s.pa, toPrice: s.pb, color: alpha(p.amber, 0.85), label: s.label ? `${shape.name} ${s.label}` : undefined, labelAt: 'start', above: true });
      const g = ps.at(-1);
      if (g && bars.length - 1 - g.i <= 60) {
        const end = bars.length - 1 + 8, c = g.dir === 1 ? p.up : p.down;
        const pct = (v: number) => `${(((v - g.entry) / g.entry) * 100).toFixed(2)}%`;
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.entry, toPrice: g.entry, color: alpha(p.accent, 0.95), label: `${g.name} ${g.dir === 1 ? 'AL' : 'SAT'} giriş ${g.entry.toPrecision(6)} · ${g.status}`, labelAt: 'end', above: g.dir === 1 });
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.stop, toPrice: g.stop, color: p.down, dashed: true, label: `Form. stop ${g.stop.toPrecision(6)} (${pct(g.stop)})`, labelAt: 'end', above: g.dir !== 1 });
        g.targets.forEach((tg, n) => shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: tg, toPrice: tg, color: alpha(c, 0.55 + n * 0.15), dashed: true, label: `Form. H${n + 1} ${tg.toPrecision(6)} (${pct(tg)})`, labelAt: 'end', above: g.dir === 1 }));
      }
    }
    if (on('lqsw')) {
      // Lik. süpürme · Model 3 (17.12): the heaviest Model 3 clusters as zones, sweep signals and the last plan
      const sw = liqSweep(bars);
      const end = bars.length - 1 + 8, from = Math.max(0, bars.length - 120);
      if (sw.shortZone) shapes.push({ kind: 'segment', from, to: end, fromPrice: sw.shortZone, toPrice: sw.shortZone, color: alpha(p.down, 0.8), label: `Model 3 short kümesi ${sw.shortZone.toPrecision(6)} (tepe)`, labelAt: 'start', above: true });
      if (sw.longZone) shapes.push({ kind: 'segment', from, to: end, fromPrice: sw.longZone, toPrice: sw.longZone, color: alpha(p.up, 0.8), label: `Model 3 long kümesi ${sw.longZone.toPrecision(6)} (dip)`, labelAt: 'start', above: false });
      for (const g of sw.signals.slice(-15)) markers.push({ time: time(g.i), position: g.dir === 1 ? 'belowBar' : 'aboveBar', color: g.dir === 1 ? p.up : p.down, shape: g.dir === 1 ? 'arrowUp' : 'arrowDown', text: `Lik. süpürme ${g.dir === 1 ? 'AL' : 'SAT'} · ${g.status}` });
      const g = sw.signals.at(-1);
      if (g && bars.length - 1 - g.i <= 60) {
        const c = g.dir === 1 ? p.up : p.down;
        const pct = (v: number) => `${(((v - g.entry) / g.entry) * 100).toFixed(2)}%`;
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.entry, toPrice: g.entry, color: alpha(p.accent, 0.95), label: `Süpürme ${g.dir === 1 ? 'AL' : 'SAT'} giriş ${g.entry.toPrecision(6)} · ${g.status}`, labelAt: 'end', above: g.dir === 1 });
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.stop, toPrice: g.stop, color: p.down, dashed: true, label: `Süpürme stop ${g.stop.toPrecision(6)} (${pct(g.stop)})`, labelAt: 'end', above: g.dir !== 1 });
        g.targets.forEach((tg, n) => shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: tg, toPrice: tg, color: alpha(c, 0.55 + n * 0.15), dashed: true, label: `Süpürme H${n + 1} ${tg.toPrecision(6)} (${pct(tg)})`, labelAt: 'end', above: g.dir === 1 }));
      }
    }
    if (on('vwap')) {
      // VWAP + MACD (16.12): bands, agreed AL/SAT, and the last signal's plan
      const vm = vwapMacd(bars);
      this.set('vwap', vm.vwap);
      this.set('vwapU1', vm.up1); this.set('vwapD1', vm.dn1); this.set('vwapU2', vm.up2); this.set('vwapD2', vm.dn2);
      for (const g of vm.signals.slice(-15)) markers.push({ time: time(g.i), position: g.dir === 1 ? 'belowBar' : 'aboveBar', color: g.dir === 1 ? p.up : p.down, shape: g.dir === 1 ? 'arrowUp' : 'arrowDown', text: `VWAP ${g.dir === 1 ? 'AL' : 'SAT'} · ${g.status}` });
      const g = vm.signals.at(-1);
      if (g && bars.length - 1 - g.i <= 60) {
        const end = bars.length - 1 + 7, c = g.dir === 1 ? p.up : p.down;
        const pct = (v: number) => `${(((v - g.entry) / g.entry) * 100).toFixed(2)}%`;
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.entry, toPrice: g.entry, color: alpha(p.orange, 0.95), label: `VWAP+MACD ${g.dir === 1 ? 'AL' : 'SAT'} giriş ${g.entry.toPrecision(6)} · ${g.status}`, labelAt: 'end', above: g.dir === 1 });
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.stop, toPrice: g.stop, color: p.down, dashed: true, label: `VWAP stop ${g.stop.toPrecision(6)} (${pct(g.stop)})`, labelAt: 'end', above: g.dir !== 1 });
        g.targets.forEach((tg, n) => shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: tg, toPrice: tg, color: alpha(c, 0.55 + n * 0.15), dashed: true, label: `VWAP H${n + 1} ${tg.toPrecision(6)} (${pct(tg)})`, labelAt: 'end', above: g.dir === 1 }));
      }
    }
    if (on('st')) {
      // the user's Pine code (18.12): line, coloured space up to the candles, AL / SAT at the line where it turned
      const o = stAyar(), trail = stKlasik(bars, o);
      this.setTrail('st', trail);
      const edge = [trail.line.findIndex((v) => v !== null), ...trail.flips.map((f) => f.i), bars.length];
      if (o.fill && edge[0] >= 0) for (let k = 1; k < edge.length; k++) {
        const run = bars.slice(edge[k - 1], edge[k]), side = trail.dir[edge[k - 1]];
        if (run.length) shapes.push({ kind: 'dolgu', from: edge[k - 1], a: run.map((b) => (b.open + b.high + b.low + b.close) / 4), b: trail.line.slice(edge[k - 1], edge[k]) as number[], color: alpha(side === 1 ? p.up : p.down, 0.13) });
      }
      if (o.labels) for (const f of trail.flips) shapes.push({ kind: 'tag', at: f.i, price: trail.line[f.i]!, dir: f.dir, label: f.dir === 1 ? '▲ ST AL' : '▼ ST SAT', hot: f === trail.flips.at(-1) });
    }
    if (on('darvas')) {
      const d = darvas(bars, darvasAyar()), last = bars.length - 1, yuzde = (k: { top: number; bottom: number }) => `%${(((k.top - k.bottom) / k.bottom) * 100).toFixed(1).replace('.', ',')}`;
      for (const k of d.kutular.slice(-14)) {
        const live = !k.end;
        shapes.push({ kind: 'kutu', from: k.from, to: live ? last + 6 : k.to, top: k.top, bottom: k.bottom, dir: k.dir, state: k.end ?? 'aktif', shine: k.end === 'kirildi' && last - k.to <= 3, label: live ? `📦 ${k.dir > 0 ? 'AL' : 'SAT'} kutusu · ${k.dir > 0 ? 'üst' : 'alt'} ${px(k.dir > 0 ? k.top : k.bottom)} aşılırsa · boy ${yuzde(k)}` : '' });
      }
      for (const t of d.islemler.slice(-14)) {
        shapes.push({ kind: 'tag', at: t.i, price: t.dir > 0 ? bars[t.i].low : bars[t.i].high, dir: t.dir, label: `${t.dir > 0 ? '▲ DARVAS AL' : '▼ DARVAS SAT'}${t.hacim ? ' ★' : ''}`, hot: t === d.islemler.at(-1) });
        if (t.exit === null) shapes.push({ kind: 'segment', from: t.i, to: last + 6, fromPrice: t.trail, toPrice: t.trail, color: '#ffc24d', dashed: true, strong: true, label: `Darvas stopu ${px(t.trail)}`, labelAt: 'end', above: t.dir < 0 });
      }
    }
    if (on('dtt')) {
      // again every hour (a day may have closed), or after a minute when the first answer never came
      if (Date.now() - this.dailyAsked > (this.gun ? 3_600_000 : 60_000)) { this.dailyAsked = Date.now(); this.wantDaily?.(); }
      if (this.gun) {
        const { bars: gb, d } = this.gun, at = gunIndeksi(bars, gb), last = bars.length - 1, k = at[last];
        this.setPainted('dttStop', at.map((j) => (j < 0 ? null : d.stop[j])), () => p.amber);
        for (let i = 1; i <= last; i++) {
          const a = at[i - 1], b = at[i];
          if (a >= 0 && b !== a && d.olcek[a] >= 5 && d.yon[b] !== d.yon[a]) shapes.push({ kind: 'tag', at: i, price: d.yon[b] ? bars[i].low : bars[i].high, dir: d.yon[b] ? 1 : -1, label: d.yon[b] ? '▲ DONCHIAN AL' : '▼ DONCHIAN ÇIK', hot: false });
        }
        if (k >= 0 && d.olcek[k] >= 5) {
          const stop = d.stop[k];
          if (stop) shapes.push({ kind: 'segment', from: last, to: last + 6, fromPrice: stop, toPrice: stop, color: p.amber, dashed: true, label: `Donchian stopu (20 gün) ${px(stop)}`, labelAt: 'end', above: false });
        }
      }
    }
    for (const [id, name, f] of [['rngf', 'RF', rangeFilter], ['ott', 'OTT', ott], ['emas', 'EMA', emaSerit]] as const) {
      if (!on(id)) continue;
      const g = f(bars), n = bars.length - 2;
      if (g.e8 && g.e21) { this.set('emas8', g.e8); this.set('emas21', g.e21); this.set('emas55', g.line); } else this.setPainted(`${id}Line`, g.line, (i) => (g.dir[i] > 0 ? p.up : p.down));
      if (g.avg) this.set('ottAvg', g.avg);
      // the forming candle may still change its mind; turns against EMA 50/200 are only a small faded arrow
      const closed = g.donusler.filter((d) => d.i <= n), son = closed.filter((d) => d.uyum).at(-1);
      for (const d of closed) {
        if (d.uyum) shapes.push({ kind: 'tag', at: d.i, price: d.dir > 0 ? bars[d.i].low : bars[d.i].high, dir: d.dir, label: `${d.dir > 0 ? '▲' : '▼'} ${name} ${d.dir > 0 ? 'AL' : 'SAT'}`, hot: d === son });
        else markers.push({ time: time(d.i), position: d.dir > 0 ? 'belowBar' : 'aboveBar', color: alpha(d.dir > 0 ? p.up : p.down, 0.4), shape: d.dir > 0 ? 'arrowUp' : 'arrowDown', size: 0.6, text: '' });
      }
      if (son && son === closed.at(-1) && n - son.i <= T4_RULE.maxBars) {
        const line = (v: number, label: string, color: string, dashed: boolean) => shapes.push({ kind: 'segment', from: son.i, to: n + 7, fromPrice: v, toPrice: v, color, dashed, label: `${name} ${label} ${px(v)}`, labelAt: 'end', above: v >= son.entry });
        line(son.entry, 'giriş', p.amber, false); line(son.stop, 'stop', p.down, true); line(son.target, 'hedef 2R', p.up, true);
      }
    }
    if (on('smart')) {
      const trail = smartTrail(bars);
      this.setTrail('smart', trail);
      for (const f of trail.flips) {
        // a flip everything agrees with is drawn in amber, weak ones fade
        const base = f.dir === 1 ? p.up : p.down;
        const color = f.score! >= 4 ? p.amber : alpha(base, f.score === 3 ? 1 : 0.55);
        markers.push(
          f.dir === 1
            ? { time: time(f.i), position: 'belowBar', color, shape: 'arrowUp', text: String(f.score) }
            : { time: time(f.i), position: 'aboveBar', color, shape: 'arrowDown', text: String(f.score) },
        );
      }
    }

    // Trend Gücü + Filtre and its RSI 7 copy (18.12, user's request): same rules and settings, only the RSI length and the colour differ
    for (const seven of [false, true]) {
      if (!on(seven ? 'tgf7' : 'tgf')) continue;
      const set = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}), ...(seven ? { rsiLen: 7 } : {}) }, base = seven ? set : TGF, WHITE = '#ffffff', tail = seven ? ' · RSI 7' : '';
      const g = trendPowerFilter(bars, set);

      // the power line is bright while power rises and faded while it falls
      const powerLine = (key: string, values: typeof g.powerUp, colour: string) =>
        this.lines.get(key)?.setData(bars.map((b, i) => {
          const v = values[i];
          const t = b.time as UTCTimestamp;
          return v === null ? { time: t } : { time: t, value: v, color: g.powerRising[i] ? colour : alpha(colour, 0.5) };
        }));
      if (!seven) { powerLine('tgfUp', g.powerUp, p.up); powerLine('tgfDown', g.powerDown, p.down); }
      // drawn as the zigzag of Zikzak trend kanalı: thick bright legs, green up and red down (18.12, user's request)
      if (g.lines.length) shapes.push({ kind: 'zig', ...(seven ? { color: WHITE } : {}), points: tgfZikzak(g.lines.slice(-25)), tip: { i: bars.length - 1, p: closes[bars.length - 1] }, tags: [] });
      // Ana trend kırılımı (18.12): the last line drawn on to the right, and where closes crossed it
      // Geri test (18.12): the zone of the new trend's first pullback; ön uyarı: the turn may be near
      const q = geriTest(bars, base, g).at(-1), w = onUyarilar(bars, base, g).at(-1), end = bars.length - 1;
      if (q && q.stage !== 'bozuldu' && end - (q.done ?? end) <= 20 && end - q.flip <= 80) {
        shapes.push({ kind: 'zone', from: q.flip, top: Math.max(...q.zone), bottom: Math.min(...q.zone), color: seven ? WHITE : q.dir > 0 ? p.up : p.down, label: q.stage === 'bekleniyor' ? `↩ Geri test bölgesi${tail}` : undefined });
        if (q.touch !== null && !(seven && w && w.turned === null)) shapes.push({ kind: 'neon', at: q.done ?? q.touch, price: q.depth, label: geriTitle(q) + tail, color: seven ? WHITE : q.dir > 0 ? '#2bff9e' : '#ff3d68', above: q.dir < 0 });
      }
      if (w && w.turned === null) shapes.push({ kind: 'neon', at: w.i, price: w.dir > 0 ? bars[w.i].high : bars[w.i].low, label: `⏳ Yeni trend yaklaşıyor ${w.dir > 0 ? '▲' : '▼'}${tail}`, color: seven ? WHITE : '#22d3ee', above: w.dir > 0 });
      const k = trendKirilim(bars, base, g), run = g.lines.at(-1), N = bars.length - 1, level = k.ray[N];
      if (run && level !== null && N > run.to) shapes.push({ kind: 'segment', from: run.to, to: N, fromPrice: run.toPrice, toPrice: level, color: alpha(seven ? WHITE : run.dir === 1 ? p.up : p.down, 0.75), dashed: true });
      for (const b of k.breaks.slice(-8)) {
        if (b === k.breaks.at(-1) && N - b.i <= 30) shapes.push({ kind: 'neon', at: b.i, price: b.level, label: seven ? `⚡ RSI 7 trendi kırıldı ${b.dir > 0 ? '▼' : '▲'}` : `⚡ Ana trend kırıldı ${b.dir > 0 ? '▼' : '▲'}`, color: seven ? WHITE : '#ffd54a', above: b.dir > 0 });
        else markers.push({ time: time(b.i), position: b.dir > 0 ? 'aboveBar' : 'belowBar', color: seven ? WHITE : '#ffd54a', shape: b.dir > 0 ? 'arrowDown' : 'arrowUp', size: 0.7, text: seven ? '' : '⚡ kırılım' });
      }
      // trend AL/SAT labels are always shown, every one of them (user's choice)
      // DİP/TEPE teyidi (16.12, user's request): around the turn (±3 bars) RSI 14 was stretched
      // (≤ 35 at a dip, ≥ 65 at a top) and, by the flip, the MACD histogram had turned the new way
      const rr = rsi(closes, seven ? 7 : 14), mh = macd(closes).hist;
      const conf = (f: { i: number; dir: 1 | -1; startIndex: number }) => {
        const win = rr.slice(Math.max(0, f.startIndex - 3), f.startIndex + 4).filter((v): v is number => v !== null);
        const rOk = f.dir === 1 ? Math.min(...win) <= 35 : Math.max(...win) >= 65;
        const h0 = mh[f.i] ?? 0, h1 = mh[f.i - 1] ?? 0;
        const mOk = f.dir === 1 ? h0 > h1 : h0 < h1;
        return `${rOk ? ' RSI✓' : ' RSI✗'}${mOk ? ' MACD✓' : ' MACD✗'}`;
      };
      for (const f of g.trendFlips) {
        shapes.push({ kind: 'tag', at: f.i, price: f.dir === 1 ? bars[f.i].low : bars[f.i].high, dir: f.dir, label: (f.dir === 1 ? '▲ AL' : '▼ SAT') + (seven ? ' 7' : ''), hot: f === g.trendFlips.at(-1), ...(seven ? { white: true } : {}) });
        // RSI 7 turns about three times as often: its DİP / TEPE words would cover the candles
        if (seven) continue;
        markers.push(f.dir === 1
          ? { time: time(f.startIndex), position: 'belowBar', color: alpha(p.ink, 0.8), shape: 'circle', size: 0.5, text: `DİP${conf(f)}` }
          : { time: time(f.startIndex), position: 'aboveBar', color: alpha(p.ink, 0.8), shape: 'circle', size: 0.5, text: `TEPE${conf(f)}` });
      }
      // filtered DİP AL / TEPE SAT signals (and their blocked ✗ marks) are permanently hidden (user's choice)
      const L = g.last;
      if (L.power !== null && !seven) {
        const lastBar = bars.length - 1;
        const at = L.dir === -1 ? g.powerDown[lastBar] : g.powerUp[lastBar];
        if (at !== null) {
          const state = L.rising ? 'artıyor' : L.falling ? 'azalıyor' : 'yatay';
          const side = L.dir === 1 ? 'Yükseliş' : L.dir === -1 ? 'Düşüş' : 'Nötr';
          const izin = L.filtUp && L.filtDn ? 'her ikisi' : L.filtUp ? 'AL' : L.filtDn ? 'SAT' : 'yok';
          shapes.push({ kind: 'segment', from: lastBar, to: lastBar + 1, fromPrice: at, toPrice: at, color: L.dir === -1 ? p.down : p.up,
            label: `${side} · güç ${L.power.toFixed(0)} (${state}) · izin ${izin} · ADX ${L.adx?.toFixed(0) ?? '?'}`, labelAt: 'end', above: L.dir !== -1 });
        }
      }
    }

    // RSI 3 copy (19.12, user's request): only the trend line (zigzag) and the AL / SAT labels; alarm in tgf3-alarm.ts
    if (on('tgf3')) {
      const g3 = trendPowerFilter(bars, { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}), rsiLen: 3 });
      if (g3.lines.length) shapes.push({ kind: 'zig', color: '#ffb347', points: tgfZikzak(g3.lines.slice(-25)), tip: { i: bars.length - 1, p: closes[bars.length - 1] }, tags: [] });
      for (const f of g3.trendFlips) shapes.push({ kind: 'tag', at: f.i, price: f.dir === 1 ? bars[f.i].low : bars[f.i].high, dir: f.dir, label: (f.dir === 1 ? '▲ AL' : '▼ SAT') + ' 3', hot: f === g3.trendFlips.at(-1), white: true });
    }

    if (on('ewr')) {
      const ew = elliottRadar(bars);
      const last = bars.length - 1;
      const zz = ew.pivots.filter((v) => v.i >= 0);
      for (let k = 1; k < zz.length; k++) {
        shapes.push({ kind: 'segment', from: zz[k - 1].i, to: zz[k].i, fromPrice: zz[k - 1].p, toPrice: zz[k].p, color: alpha(p.ink, 0.35) });
      }
      const cc = ew.dir === 1 ? p.up : p.down;
      for (let k = 1; k < ew.points.length; k++) {
        const a = ew.points[k - 1], b = ew.points[k];
        shapes.push({ kind: 'segment', from: a.i, to: b.i, fromPrice: a.p, toPrice: b.p, color: cc });
        const high = b.p > a.p;
        markers.push({ time: time(b.i), position: high ? 'aboveBar' : 'belowBar', color: cc, shape: 'square', size: 0.6, text: ew.labels[k - 1] });
      }
      const from = ew.points.length ? ew.points[ew.points.length - 1].i : last;
      for (const pr of ew.projections) shapes.push({ kind: 'segment', from, to: last + 6, fromPrice: pr.price, toPrice: pr.price, color: alpha(p.amber, 0.85), dashed: true, label: pr.label, labelAt: 'end', above: true });
      if (ew.invalidation !== null) shapes.push({ kind: 'segment', from, to: last + 6, fromPrice: ew.invalidation, toPrice: ew.invalidation, color: p.down, dashed: true, label: `Geçersizlik ${px(ew.invalidation)}`, labelAt: 'end', above: false });
      if (ew.w5Max !== null) shapes.push({ kind: 'segment', from, to: last + 6, fromPrice: ew.w5Max, toPrice: ew.w5Max, color: p.down, dashed: true, label: `W5 max ${px(ew.w5Max)}`, labelAt: 'end', above: true });
      // status line at the top-left of the price, like the dashboard of the Pine version
      const hi = Math.max(...bars.slice(-120).map((b) => b.high));
      const arrow = ew.dir === 1 ? ' ▲' : ew.dir === -1 ? ' ▼' : '';
      const head = `EW Radar: ${EW_NAMES[ew.type]}${arrow}${ew.type !== 'NONE' ? ` · uyum ${ew.score.toFixed(0)}` : ''} · alt: ${ew.alt}`;
      const startI = Math.max(0, bars.length - 120);
      shapes.push({ kind: 'segment', from: startI, to: startI, fromPrice: hi, toPrice: hi, color: ew.type === 'NONE' ? p.ink : cc, label: head, labelAt: 'start', above: false });
      ewInfo = ew.type !== 'NONE' ? ew.ratios : `${ew.valid} kurala uygun · ${ew.belowFit} Fib uyumu altında`;
      ewInfoAt = { i: startI, p: hi };
    }

    // pivot labels of Wave Navigator, drawn by the Pro version too (18.12, user missed them there)
    const pivotLabels = (pivots: WnPivot[]) => {
      for (const v of pivotEtiket(pivots, px)) shapes.push({ kind: 'pivot', at: v.i, price: v.dir > 0 ? bars[v.i].high : bars[v.i].low, dir: v.dir, text: v.text });
    };
    if (on('wnav')) {
      const wn = waveNavigator(bars);
      const last = bars.length - 1;
      for (let k = 1; k < wn.pivots.length; k++) {
        const a = wn.pivots[k - 1], b = wn.pivots[k];
        shapes.push({ kind: 'segment', from: a.i, to: b.i, fromPrice: a.p, toPrice: b.p, color: alpha(b.dir > 0 ? '#2979FF' : '#FF6B00', 0.45) });
      }
      pivotLabels(wn.pivots);
      wn.shown.forEach((pt, rank) => {
        const five = pt.count === 6;
        const corr = pt.type === 'CORRECTION' || pt.type.endsWith('FLAT');
        const base = corr ? '#FF9800' : pt.type.endsWith('DIAGONAL') ? '#9C27B0' : pt.dir === 'UP' ? '#2979FF' : '#FF6B00';
        const col = alpha(base, rank === 0 ? 0.9 : 0.45);
        const names = five ? ['0', '1', '2', '3', '4', '5'] : ['0', 'A', 'B', 'C'];
        const pts = wn.pivots.slice(pt.start, pt.start + pt.count);
        const flat = pt.type.endsWith('FLAT') ? ` [${pt.type === 'REGULAR_FLAT' ? 'R' : pt.type === 'EXPANDED_FLAT' ? 'E' : 'Rn'}]` : '';
        pts.forEach((v, k) => {
          if (k) shapes.push({ kind: 'segment', from: pts[k - 1].i, to: v.i, fromPrice: pts[k - 1].p, toPrice: v.p, color: col });
          markers.push({ time: time(v.i), position: v.dir > 0 ? 'aboveBar' : 'belowBar', color: col, shape: 'circle', size: 0.3,
            text: names[k] + (rank ? '*' : '') + (k === names.length - 1 ? flat : '') });
        });
        if (pt.type.endsWith('DIAGONAL') && pts.length === 6) {
          const ext = (a: typeof pts[0], b: typeof pts[0]) => b.p + ((b.p - a.p) / Math.max(1, b.i - a.i)) * 15;
          const x = pts[5].i + 15;
          shapes.push({ kind: 'segment', from: pts[1].i, to: x, fromPrice: pts[1].p, toPrice: ext(pts[1], pts[5]), color: alpha(base, 0.6), dashed: true,
            label: rank === 0 ? `${WN_NAMES[pt.type]} %${pt.confidence.toFixed(0)}` : undefined, labelAt: 'end', above: pts[5].dir > 0 });
          shapes.push({ kind: 'segment', from: pts[0].i, to: x, fromPrice: pts[0].p, toPrice: pts[4].p + ((pts[4].p - pts[0].p) / Math.max(1, pts[4].i - pts[0].i)) * (x - pts[4].i), color: alpha(base, 0.6), dashed: true });
        }
      });
      const best = wn.shown[0];
      if (best) {
        const from = wn.pivots[best.start + best.count - (best.type === 'CORRECTION' ? 2 : 1)].i;
        const base = best.type === 'CORRECTION' ? '#FF9800' : best.dir === 'UP' ? '#2979FF' : '#FF6B00';
        for (const t of wn.targets) shapes.push({ kind: 'segment', from, to: last + 30, fromPrice: t.price, toPrice: t.price, color: alpha(base, t.ideal ? 0.9 : 0.45), dashed: !t.ideal,
          label: `${t.label}: ${px(t.price)}`, labelAt: 'end', above: true });
      }
      const top = wn.patterns[0];
      const lo = Math.min(...bars.slice(-120).map((b) => b.low));
      const startI = Math.max(0, bars.length - 120);
      const head = top
        ? `Wave Navigator: ${WN_NAMES[top.type]} ${top.dir === 'UP' ? '▲' : '▼'} · güven %${top.confidence.toFixed(0)} · ${top.valid ? '✓ geçerli' : '✗ geçersiz'}${top.violations.length ? ' · ' + top.violations.slice(0, 2).join(', ') : ''}`
        : `Wave Navigator: formasyon yok · ${wn.pivots.length} pivot`;
      shapes.push({ kind: 'segment', from: startI, to: startI, fromPrice: lo, toPrice: lo, color: p.ink, label: head, labelAt: 'start', above: true });
    }

    if (on('lqt')) {
      // the same levels as the Likidite view: two nearest above and below the last close;
      // upper labels at the right end, lower ones at the left: clear of the trend status label on
      // the last candle and of the older signal labels on the left
      const levels = liquidityLevels(bars);
      const last = bars.length - 1;
      const from = Math.max(0, last - 100);
      const pick = [...levels.filter((l) => l.side === 'up').slice(0, 2), ...levels.filter((l) => l.side === 'down').slice(0, 2)];
      pick.forEach((l, k) => {
        const first = k === 0 || k === Math.min(2, levels.filter((x) => x.side === 'up').length);
        const color = alpha(l.side === 'up' ? p.up : p.down, l.strength >= 2 ? 0.95 : 0.6);
        shapes.push({ kind: 'segment', from, to: last + 8, fromPrice: l.price, toPrice: l.price, color, dashed: !first,
          label: `${l.side === 'up' ? '▲' : '▼'} Lik. ${px(l.price)} · ${l.kind} · ${l.distance > 0 ? '+' : ''}${l.distance.toFixed(2)}%`, labelAt: l.side === 'up' ? 'end' : 'start', above: l.side === 'up' });
      });
    }

    if (!on('vprof')) profileCard.read = null;
    if (on('vprof')) {
      const vp = volumeProfile(bars);
      if (vp) {
        const last = bars.length - 1, start = Math.max(0, bars.length - 200);
        const right = last + 8, width = 45;
        // the histogram grows leftwards from just past the last candle (that much of the future is on
        // screen); three strokes per bin give it body
        for (const b of vp.bins) {
          if (b.vol <= 0) continue;
          const len = Math.max(1, Math.round((b.vol / vp.max) * width));
          const inVa = b.mid >= vp.val && b.mid <= vp.vah;
          const color = b.mid === vp.poc ? alpha(p.amber, 0.9) : inVa ? alpha(p.violet, 0.55) : alpha(p.ink, 0.22);
          const h = b.hi - b.lo;
          for (const y of [b.lo + h * 0.25, b.mid, b.hi - h * 0.25]) shapes.push({ kind: 'segment', from: right - len, to: right, fromPrice: y, toPrice: y, color });
        }
        // the reading goes to an HTML card on the chart (a label here drowned among the others)
        profileCard.read = { ...profileRead(vp, bars.map((b) => b.close)), poc: vp.poc, vah: vp.vah, val: vp.val };
        shapes.push({ kind: 'segment', from: start, to: right, fromPrice: vp.poc, toPrice: vp.poc, color: p.amber, label: `POC ${vp.poc.toPrecision(6)} · en çok işlem`, labelAt: 'end', above: true });
        shapes.push({ kind: 'segment', from: start, to: right, fromPrice: vp.vah, toPrice: vp.vah, color: alpha(p.violet, 0.8), dashed: true, label: 'Değer alanı üstü (VAH)', labelAt: 'end', above: true });
        shapes.push({ kind: 'segment', from: start, to: right, fromPrice: vp.val, toPrice: vp.val, color: alpha(p.violet, 0.8), dashed: true, label: 'Değer alanı altı (VAL)', labelAt: 'end', above: false });
      }
    }

    if (on('fibo')) {
      const f = autoFib(bars);
      if (f) {
        const last = bars.length - 1;
        const close = bars[last].close;
        // the swing itself, then one line per level from its start to just past the last candle
        shapes.push({ kind: 'segment', from: f.from, to: f.to, fromPrice: f.start, toPrice: f.end, color: alpha(p.amber, 0.5), dashed: true });
        shapes.push({ kind: 'zone', from: f.to, top: Math.max(...f.golden), bottom: Math.min(...f.golden), color: p.amber, label: 'Altın bölge 0.618–0.786' });
        for (const l of f.levels) {
          const ext = l.kind === 'extend';
          const key = l.ratio === 0.5 || l.ratio === 0.618 || l.ratio === 1.618;
          const dist = ((l.price - close) / close) * 100;
          shapes.push({ kind: 'segment', from: f.to, to: last + 10, fromPrice: l.price, toPrice: l.price,
            color: alpha(ext ? p.violet : p.amber, key ? 0.95 : 0.55), dashed: ext,
            label: `${ext ? `${f.dir > 0 ? '▲' : '▼'} 🎯 Hedef` : 'Fib'} ${l.ratio} · ${px(l.price)} · ${dist > 0 ? '+' : ''}${dist.toFixed(2)}%`, labelAt: 'end', above: true });
        }
        // MACD check of the swing's direction (user's 3 ideas, 16.12):
        // 1) MACD line above/below zero and above/below its signal = "uyumlu", else "zayıf"
        // 2) price pulled back into 0.5–0.618 and the histogram turning the swing's way = entry marker
        // 3) target arrows bold when MACD agrees, faint when it does not
        const m = macd(closes);
        const ml = m.line[last] ?? 0, ms = m.signal[last] ?? 0;
        const h0 = m.hist[last] ?? 0, h1 = m.hist[last - 1] ?? 0;
        const agree = f.dir > 0 ? ml > 0 && ml > ms : ml < 0 && ml < ms;
        shapes.push({ kind: 'segment', from: f.to, to: f.to + 1, fromPrice: f.end, toPrice: f.end, color: agree ? p.up : p.down,
          label: agree ? `MACD uyumlu ✓ (${f.dir > 0 ? 'yükseliş' : 'düşüş'})` : 'MACD zayıf ✗ (yön teyit etmiyor)', labelAt: 'end', above: f.dir > 0 });
        const l50 = f.levels.find((l) => l.ratio === 0.5)!.price, l618 = f.levels.find((l) => l.ratio === 0.618)!.price;
        const inZone = close >= Math.min(l50, l618) && close <= Math.max(l50, l618);
        const turning = f.dir > 0 ? h0 > h1 : h0 < h1;
        if (inZone && turning) {
          markers.push(f.dir > 0
            ? { time: time(last), position: 'belowBar', color: p.up, shape: 'arrowUp', text: 'Fib giriş · MACD dönüyor' }
            : { time: time(last), position: 'aboveBar', color: p.down, shape: 'arrowDown', text: 'Fib giriş · MACD dönüyor' });
        }
        // arrows from the last close to the first two targets (1.272 and 1.618), in the swing's direction
        const arrow = f.dir > 0 ? '➚' : '➘';
        f.levels.filter((l) => l.kind === 'extend').slice(0, 2).forEach((l, k) => {
          shapes.push({ kind: 'segment', from: last, to: last + 6 + k * 4, fromPrice: close, toPrice: l.price,
            color: alpha(p.violet, agree ? (k === 1 ? 0.95 : 0.8) : 0.3), label: `${arrow} ${l.ratio}${agree ? '' : ' (zayıf)'}`, labelAt: 'end', above: f.dir > 0 });
        });
      }
    }

    if (on('fvg')) {
      for (const z of fairValueGaps(bars)) shapes.push({ kind: 'zone', from: z.from, top: z.top, bottom: z.bottom, color: z.bull ? p.up : p.down });
    }
    if (on('ob') || on('ms')) {
      const { breaks, blocks } = structure(bars);
      if (on('ob')) {
        for (const b of blocks) shapes.push({ kind: 'zone', from: b.from, top: b.top, bottom: b.bottom, color: b.bull ? p.accent : p.violet, label: 'OB' });
      }
      if (on('ms')) {
        for (const s of breaks) shapes.push({ kind: 'segment', ...s, color: s.bull ? p.up : p.down, above: s.bull });
      }
    }
    if (on('div')) {
      for (const s of divergences(bars)) shapes.push({ kind: 'segment', ...s, color: s.bull ? p.up : p.down, labelAt: 'end', above: !s.bull });
    }

    if (on('rsip')) {
      const z = rsiPro(bars), N = bars.length - 1;
      this.set('rsip', z.rsi);
      const rs = this.lines.get('rsip') as ISeriesApi<'Line'> | undefined, last = z.rsi[N];
      if (rs && last !== null) rs.applyOptions({ priceLineVisible: false, color: last >= 50 ? '#2bff9e' : '#ff5c80', lineVisible: false });
      this.rsiCizim?.set(z);
      // the same on the price: the two candles of each running or lately broken line, the breaks, the divergences
      const shown = [...z.lines.filter((l) => l.live), ...z.breaks.slice(-2).map((b) => b.line)];
      for (const l of shown) {
        const at = (i: number) => (l.top ? bars[i].high : bars[i].low), k = (at(l.i2) - at(l.i1)) / (l.i2 - l.i1), to = l.live ? N + 6 : l.end;
        shapes.push({ kind: 'segment', from: l.i1, to, fromPrice: at(l.i1), toPrice: at(l.i1) + k * (to - l.i1), color: l.top ? '#ff5c80' : '#2bff9e', strong: l.live, dashed: !l.live, label: l.live ? `RSI ${l.top ? 'düşen' : 'yükselen'} çizgi` : undefined, labelAt: 'start', above: l.top });
      }
      const newest = z.breaks.at(-1);
      for (const b of z.breaks.slice(-8)) {
        const c = b.dir > 0 ? '#2bff9e' : '#ff5c80';
        if (b === newest && N - b.i <= 60) shapes.push({ kind: 'neon', at: b.i, price: b.dir > 0 ? bars[b.i].low : bars[b.i].high, label: `${b.dir > 0 ? '▲' : '▼'} RSI kırılımı`, color: c, above: b.dir < 0 });
        else markers.push({ time: time(b.i), position: b.dir > 0 ? 'belowBar' : 'aboveBar', color: c, shape: b.dir > 0 ? 'arrowUp' : 'arrowDown', size: 1, text: 'RSI kırılım' });
      }
      for (const d of z.divs) shapes.push({ kind: 'segment', from: d.from, to: d.to, fromPrice: d.fromPrice, toPrice: d.toPrice, color: d.bull ? '#38bdf8' : '#ff9f1c', dashed: true, strong: true, label: d.bull ? 'Boğa uyumsuzluğu' : 'Ayı uyumsuzluğu', labelAt: 'end', above: !d.bull });
    }
    if (on('macdp')) {
      const z = macdPro(bars), N = bars.length - 1, newest = z.crosses.at(-1);
      this.set('macdp', z.line);
      (this.lines.get('macdp') as ISeriesApi<'Line'> | undefined)?.applyOptions({ color: (z.hist[N] ?? 0) >= 0 ? '#2bff9e' : '#ff5c80' });
      this.macdCizim?.set(z);
      for (const c of z.crosses.slice(-8)) {
        const color = c.dir > 0 ? '#2bff9e' : '#ff5c80';
        if (c === newest && N - c.i <= 40) shapes.push({ kind: 'neon', at: c.i, price: c.dir > 0 ? bars[c.i].low : bars[c.i].high, label: `${c.dir > 0 ? '▲' : '▼'} MACD kesişimi`, color, above: c.dir < 0 });
        else markers.push({ time: time(c.i), position: c.dir > 0 ? 'belowBar' : 'aboveBar', color, shape: 'circle', size: 0.8, text: 'MACD' });
      }
      // a swing pair RSI Pro already joins is not drawn twice on the price
      const drawn = on('rsip') ? new Set(rsiPro(bars).divs.map((d) => `${d.from}|${d.to}`)) : null;
      for (const d of z.divs) if (!drawn?.has(`${d.from}|${d.to}`)) shapes.push({ kind: 'segment', from: d.from, to: d.to, fromPrice: d.fromPrice, toPrice: d.toPrice, color: d.bull ? '#38bdf8' : '#ff9f1c', dashed: true, strong: true, label: d.bull ? 'MACD boğa uyums.' : 'MACD ayı uyums.', labelAt: 'end', above: !d.bull });
    }
    if (on('tvi')) {
      // green while the index rises, red while it falls
      const v = tradeVolumeIndex(bars);
      this.lines.get('tvi')?.setData(this.bars.map((b, i) => {
        const time = b.time as UTCTimestamp;
        if (v[i] === null) return { time };
        const falling = i > 0 && v[i - 1] !== null && v[i]! < v[i - 1]!;
        return { time, value: v[i]!, color: falling ? this.palette.down : this.palette.up };
      }));
    }
    if (on('rsi')) this.set('rsi', rsi(closes, 14));
    if (on('rsit')) {
      const t = rsiTrend(bars);
      // teyit (user's request): TGF's own RSI-14 trend lines (green/red) must point the same way
      const tg = trendPowerFilter(bars, { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) });
      const ok = (i: number, d: 1 | -1) => Math.sign(Number(tg.dir[i] ?? 0)) === d;
      this.set('rsit', t.rsi);
      // the live lines, red falling (resistance), green rising (support) — same colours as TGF's
      this.set('rsitRes', lineValues(t.res, bars.length));
      this.set('rsitSup', lineValues(t.sup, bars.length));
      const rl = this.lines.get('rsit') as ISeriesApi<'Line'> | undefined;
      if (rl) {
        // RSI pane: break arrows + Dow labels on the RSI peaks/troughs (YT/AT yükselen/alçalan tepe, YD/AD dip)
        const rm: SeriesMarker<Time>[] = t.signals.slice(-12).map((g) => ({
          time: time(g.i), position: g.dir === 1 ? 'belowBar' : 'aboveBar', color: g.dir === 1 ? p.up : p.down,
          shape: g.dir === 1 ? 'arrowUp' : 'arrowDown', text: `RSI kırılım ${g.dir === 1 ? 'AL' : 'SAT'} ${ok(g.i, g.dir) ? '· TGF ✓' : '· TGF ✗ zayıf'}`,
        }));
        rm.sort((x, y) => (x.time as number) - (y.time as number));
        createOrUpdateMarkers(rl, rm);
      }
      // the RSI lines mirrored on the price (16.12): the same two bars, joined at their highs (red) / lows (green)
      const mirror = (l: typeof t.res, top: boolean) => {
        if (!l) return;
        const y1 = top ? bars[l.i1].high : bars[l.i1].low, y2 = top ? bars[l.i2].high : bars[l.i2].low;
        const to = bars.length - 1 + 6, k = (y2 - y1) / (l.i2 - l.i1);
        shapes.push({ kind: 'segment', from: l.i1, to, fromPrice: y1, toPrice: y1 + k * (to - l.i1), color: alpha(top ? p.down : p.up, 0.8), dashed: true,
          label: top ? 'RSI direnç (fiyatta)' : 'RSI destek (fiyatta)', labelAt: 'end', above: top });
      };
      mirror(t.res, true);
      mirror(t.sup, false);
      // on the price: every signal's arrow, and the full plan of the last one
      for (const g of t.signals.slice(-12)) markers.push({ time: time(g.i), position: g.dir === 1 ? 'belowBar' : 'aboveBar', color: ok(g.i, g.dir) ? (g.dir === 1 ? p.up : p.down) : alpha(p.ink, 0.45), shape: g.dir === 1 ? 'arrowUp' : 'arrowDown', text: `RSI ${g.dir === 1 ? 'AL' : 'SAT'}${ok(g.i, g.dir) ? ' ✓' : ' ✗'}` });
      const g = t.signals.at(-1);
      if (g && bars.length - 1 - g.i <= 60) {
        const end = bars.length - 1 + 6, c = g.dir === 1 ? p.up : p.down;
        const pct = (v: number) => `${(((v - g.entry) / g.entry) * 100).toFixed(2)}%`;
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.entry, toPrice: g.entry, color: alpha(p.ink, 0.7), label: `RSI ${g.dir === 1 ? 'AL' : 'SAT'} giriş ${g.entry.toPrecision(6)} · ${g.status} · ${ok(g.i, g.dir) ? 'TGF uyumlu ✓' : 'TGF ters ✗ (zayıf)'}`, labelAt: 'start', above: g.dir === 1 });
        shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: g.stop, toPrice: g.stop, color: p.down, dashed: true, label: `Stop ${g.stop.toPrecision(6)} (${pct(g.stop)})`, labelAt: 'start', above: g.dir !== 1 });
        g.targets.forEach((tg, n) => shapes.push({ kind: 'segment', from: g.i, to: end, fromPrice: tg, toPrice: tg, color: alpha(c, 0.55 + n * 0.15), dashed: n > 0, label: `🎯 H${n + 1} ${n + 1}R ${tg.toPrecision(6)} (${pct(tg)})`, labelAt: 'start', above: g.dir === 1 }));
      }
    }
    if (on('ichi')) {
      const ic = ichimoku(bars), N = bars.length, D = 26;
      this.set('ichiTenkan', ic.tenkan); this.set('ichiKijun', ic.kijun);
      // cloud: Senkou A/B computed at bar j, drawn at j + 26 (last 26 projected into the future); one band per colour run
      const from = Math.max(52, N - 260);
      for (let j = from; j < N - 1; j++) {
        const a0 = ic.spanA[j], b0 = ic.spanB[j], a1 = ic.spanA[j + 1], b1 = ic.spanB[j + 1];
        if (a0 === null || b0 === null || a1 === null || b1 === null) continue;
        shapes.push({ kind: 'band', from: j + D, to: j + 1 + D, top: [Math.max(a0, b0), Math.max(a1, b1)], bottom: [Math.min(a0, b0), Math.min(a1, b1)], color: a0 >= b0 ? p.up : p.down, strength: 0, glow: false });
      }
      const rule = ichiDefaults(bars), trades = ichiTrades(bars, rule);
      for (const t of trades.slice(-12)) {
        markers.push({ time: time(t.i), position: t.dir === 1 ? 'belowBar' : 'aboveBar', color: t.dir === 1 ? p.up : p.down, shape: t.dir === 1 ? 'arrowUp' : 'arrowDown', size: t.score >= 4 ? 1.6 : 1.1, text: `☁ Ichimoku ${t.dir === 1 ? 'AL' : 'SAT'} ${'★'.repeat(Math.min(5, t.score))}${t.r !== null ? ` · ${t.r >= 0 ? '+' : ''}${t.r.toFixed(1)}R` : ' · açık'}` });
        if (t.exitAt !== null) markers.push({ time: time(t.exitAt), position: t.dir === 1 ? 'aboveBar' : 'belowBar', color: alpha(p.ink, 0.8), shape: 'circle', size: 0.6, text: `☁ çıkış · ${t.why}` });
      }
      // trend + higher timeframe + plan
      const hs = htfSide(bars, htfFor(bars)), side = ic.side[N - 1], h = hs[N - 1];
      const word = (s: number) => (s === 1 ? 'YUKARI (bulut üstü)' : s === -1 ? 'AŞAĞI (bulut altı)' : 'YATAY (bulut içi)');
      const last = trades.at(-1);
      const tk = ic.tenkan[N - 1], kj = ic.kijun[N - 1], fa = ic.spanA[N - 1], fb = ic.spanB[N - 1];
      const notes: string[] = [`Trend ${word(side)}`, `kural: ${rule.entry === 'kumo' ? 'bulut kırılımı' : rule.regime ? 'TK + trendli rejim' : rule.htf ? 'TK + üst TF bulutu' : 'TK kesişimi'}`, `üst TF ${h === 1 ? '▲' : h === -1 ? '▼' : '–'}`];
      if (tk !== null && kj !== null) notes.push(tk > kj ? 'Tenkan > Kijun' : 'Tenkan < Kijun');
      if (fa !== null && fb !== null) notes.push(`gelecek bulut ${fa >= fb ? 'yeşil' : 'kırmızı'}`);
      if (side !== 0 && h !== 0 && side !== h) notes.push('⚠ üst TF ters');
      markers.push({ time: time(N - 1), position: 'aboveBar', color: side === 1 ? p.up : side === -1 ? p.down : p.amber, shape: 'square', size: 0.5, text: `☁ ${notes.join(' · ')}` });
      if (last && last.exitAt === null) {
        const end = N - 1 + 10, pr = (x: number) => x.toPrecision(6), d = last.dir;
        shapes.push({ kind: 'segment', from: last.i, to: end, fromPrice: last.entry, toPrice: last.entry, color: alpha(p.amber, 0.95), label: `☁ ${d === 1 ? 'AL' : 'SAT'} giriş ${pr(last.entry)} · ${last.score}/5 ★ · ${last.checks.join(', ') || 'ek onay yok'}`, labelAt: 'end', above: d === 1 });
        shapes.push({ kind: 'segment', from: last.i, to: end, fromPrice: last.stop, toPrice: last.stop, color: p.down, dashed: true, label: `☁ stop ${pr(last.stop)} (Kijun ∓0,25 ATR)`, labelAt: 'end', above: d !== 1 });
        last.targets.forEach((tp, k) => shapes.push({ kind: 'segment', from: last.i, to: end, fromPrice: tp, toPrice: tp, color: p.up, dashed: true, label: `☁ H${k + 1} ${pr(tp)} (${k ? '2,5' : '1,5'}R)`, labelAt: 'end', above: d === 1 }));
        if (last.liqTarget !== null) shapes.push({ kind: 'segment', from: last.i, to: end, fromPrice: last.liqTarget, toPrice: last.liqTarget, color: p.violet, dashed: true, label: `☁ likidite hedefi ${pr(last.liqTarget)}`, labelAt: 'end', above: d === 1 });
      }
    }
    if (on('wpro')) {
      const w = wavePro(bars), N = bars.length, pr = (x: number) => x.toPrecision(6), cs = w.last;
      if (!on('wnav')) pivotLabels(w.pivots.slice(-WN.pivotsToKeep));
      for (let k = 1; k < w.pivots.length; k++) { const a0 = w.pivots[k - 1], b0 = w.pivots[k]; if (b0.i < N - 500) continue; shapes.push({ kind: 'segment', from: a0.i, to: b0.i, fromPrice: a0.p, toPrice: b0.p, color: alpha(p.ink, 0.25) }); }
      if (cs) {
        const five = cs.pivots.length === 6, names = five ? ['0', '1', '2', '3', '4', '5'] : ['0', 'A', 'B', 'C'];
        const ok = cs.broken === null, col = ok ? (cs.pattern.type === 'IMPULSE' ? (cs.pattern.dir === 'UP' ? p.up : p.down) : p.amber) : alpha(p.ink, 0.5);
        cs.pivots.forEach((v, k) => {
          if (k) shapes.push({ kind: 'segment', from: cs.pivots[k - 1].i, to: v.i, fromPrice: cs.pivots[k - 1].p, toPrice: v.p, color: col });
          markers.push({ time: time(v.i), position: v.dir > 0 ? 'aboveBar' : 'belowBar', color: col, shape: 'circle', size: 0.6, text: names[k] });
        });
        // completed count: its own C/W5 projections are already behind; the plan is the trade below
        shapes.push({ kind: 'segment', from: cs.pivots[0].i, to: N + 9, fromPrice: cs.invalid, toPrice: cs.invalid, color: p.down, dashed: true, label: `✕ geçersizlik ${pr(cs.invalid)}`, labelAt: 'end', above: false });
        const h = w.htf === 1 ? '▲ yükseliş' : w.htf === -1 ? '▼ düşüş' : '– karışık';
        markers.push({ time: time(N - 1), position: 'aboveBar', color: ok ? col : p.amber, shape: 'square', size: 0.5,
          text: `〰 ${WN_NAMES[cs.pattern.type]} ${cs.pattern.dir === 'UP' ? '▲' : '▼'} · güven ${cs.pattern.confidence.toFixed(0)} · ${ok ? 'sayım tamamlandı, geçerli' : 'sayım BOZULDU'} · alt dalga ${cs.sub ? '✓' : '✗'} · üst TF ${h}${cs.pattern.violations.length ? ' · ⚠ ' + cs.pattern.violations.join(', ') : ''}` });
      }
      for (const t of w.trades.slice(-10)) {
        markers.push({ time: time(t.i), position: t.dir === 1 ? 'belowBar' : 'aboveBar', color: t.dir === 1 ? p.up : p.down, shape: t.dir === 1 ? 'arrowUp' : 'arrowDown', size: 1.2, text: `〰 ${t.setup === 'abc' ? 'ABC sonu' : 'itki sonu'} ${t.dir === 1 ? 'AL' : 'SAT'}${t.r !== null ? ` · ${t.r >= 0 ? '+' : ''}${t.r.toFixed(1)}R` : ' · açık'}` });
      }
      const lt = w.trades.at(-1);
      if (lt && lt.exitAt === null) {
        shapes.push({ kind: 'segment', from: lt.i, to: N + 9, fromPrice: lt.entry, toPrice: lt.entry, color: p.amber, label: `〰 giriş ${pr(lt.entry)}`, labelAt: 'end', above: lt.dir === 1 });
        shapes.push({ kind: 'segment', from: lt.i, to: N + 9, fromPrice: lt.stop, toPrice: lt.stop, color: p.down, dashed: true, label: `〰 stop ${pr(lt.stop)}`, labelAt: 'end', above: lt.dir !== 1 });
        shapes.push({ kind: 'segment', from: lt.i, to: N + 9, fromPrice: lt.target, toPrice: lt.target, color: p.up, dashed: true, label: `〰 hedef ${pr(lt.target)} (2R)`, labelAt: 'end', above: lt.dir === 1 });
      }
    }
    if (on('ichiu') && bars.length > 80) {
      const sec = Math.min(bars[1].time - bars[0].time, bars[2].time - bars[1].time), tf = ({ 300: '5m', 900: '15m', 1800: '30m', 3600: '1h', 7200: '2h', 14400: '4h', 86400: '1d' } as Record<number, string>)[sec] ?? '';
      const u = ichiUfuk(bars, tf), n = bars.length - 1;
      if (u) {
        const color = u.dir > 0 ? '#2bff9e' : u.dir < 0 ? '#ff3d68' : '#ffd54a';
        shapes.push({ kind: 'segment', from: n + 26, to: n + 26, fromPrice: u.low, toPrice: u.high, color });
        shapes.push({ kind: 'band', from: n + 22, to: n + 26, top: [u.top, u.top], bottom: [u.bottom, u.bottom], color: '#9b7bff', strength: 0.5, glow: true });
      }
    }
    if (on('balina')) {
      const all = balinalar(bars).filter((d) => d.i >= bars.length - 400), top = all.at(-1);
      for (const d of all) {
        const color = d.dir > 0 ? '#38bdf8' : '#f472b6', hot = d === top && bars.length - 1 - d.i <= 30;
        markers.push({ time: time(d.i), position: d.dir > 0 ? 'belowBar' : 'aboveBar', color, shape: 'circle', size: hot ? 2 : 1.2, text: `🐋 ${money(d.net)}${d.absorbed ? ' · karşılandı' : ''}` });
      }
    }
    if (on('donus')) {
      const all = ucluDonus(bars).filter((d) => d.i >= bars.length - 400), top = all.filter((d) => d.count === 3).at(-1);
      for (const d of all) {
        const color = d.dir > 0 ? '#2bff9e' : '#ff3d68';
        if (d === top && bars.length - 1 - d.i <= 30) shapes.push({ kind: 'neon', at: d.i, price: d.dir > 0 ? bars[d.i].low : bars[d.i].high, label: ucluTitle(d), color, above: d.dir < 0 });
        else markers.push({ time: time(d.i), position: d.dir > 0 ? 'belowBar' : 'aboveBar', color: alpha(color, d.count === 3 ? 1 : 0.45), shape: d.dir > 0 ? 'arrowUp' : 'arrowDown', size: d.count === 3 ? 1.2 : 0.5, text: d.count === 3 ? '🔱 3/3' : '' });
      }
    }
    if (on('evre')) {
      const e = trendEvre(bars);
      if (e) {
        const n = bars.length - 1, to = n + 8, c = e.channel, at = (i: number) => c.mid + c.slope * (i - n), color = e.phase === 'end' ? '#ff9f1c' : e.dir > 0 ? '#2bff9e' : '#ff3d68';
        shapes.push({ kind: 'band', from: c.from, to, top: [at(c.from) + c.half, at(to) + c.half], bottom: [at(c.from) - c.half, at(to) - c.half], color, strength: 0.6, glow: true });
        shapes.push({ kind: 'segment', from: c.from, to, fromPrice: at(c.from), toPrice: at(to), color: alpha(color, 0.7), dashed: true });
        const spot = Math.max(c.from, n - 75);
        shapes.push({ kind: 'zig', points: zikzak(e.zigzag), tip: { i: n, p: bars[n].close }, tags: [
          { at: spot, price: at(spot) + c.half, label: `Kanal tavanı · şimdi ${px(c.mid + c.half)}`, color: '#ffd54a', above: true },
          { at: spot, price: at(spot) - c.half, label: `Kanal tabanı · şimdi ${px(c.mid - c.half)}`, color: '#ffd54a', above: false },
        ] });
        const mid = Math.max(c.from, n - 45);
        shapes.push({ kind: 'neon', at: mid, price: at(mid) + e.dir * c.half, label: `${evreTitle(e)} · ${e.age} mum${e.reasons.length ? ` · ${e.reasons.slice(0, 2).join(', ')}` : ''}`, color, above: e.dir > 0 });
      }
    }
    if (on('para')) {
      const s = paraAkisi(bars).signals.filter((q) => q.i >= bars.length - 400);
      for (const q of s) {
        const color = q.dir > 0 ? '#22d3ee' : '#ff9f1c', hot = bars.length - 1 - q.i <= 12;
        shapes.push({ kind: 'segment', from: q.from, to: q.i, fromPrice: bars[q.from].close, toPrice: bars[q.i].close, color, dashed: !hot });
        markers.push({ time: time(q.i), position: q.dir > 0 ? 'belowBar' : 'aboveBar', color, shape: 'circle', size: hot ? 2 : 1, text: q.dir > 0 ? (hot ? '💵 para giriyor, fiyat düşüyor' : '💵 girdi') : hot ? '💸 para çıkıyor, fiyat yükseliyor' : '💸 çıktı' });
      }
    }
    if (on('smcp')) {
      // user request 17.12: only HH and LL, joined by lines (HL / LH hidden)
      const s = smcCalc(bars), N = bars.length, all = s.points.filter((q) => q.i >= Math.max(0, N - 400)).sort((x, y) => x.i - y.i);
      // 17.12 (user, 2nd version): all swing points HH, HL, LH, LL joined in time order; rising leg green, falling leg red, solid
      const pts = all;
      for (let k = 1; k < pts.length; k++) shapes.push({ kind: 'segment', from: pts[k - 1].i, to: pts[k].i, fromPrice: pts[k - 1].price, toPrice: pts[k].price, color: pts[k].price >= pts[k - 1].price ? p.up : p.down });
      for (const q of pts) {
        const top = q.tag === 'HH' || q.tag === 'LH' || q.tag === 'H';
        markers.push({ time: time(q.i), position: top ? 'aboveBar' : 'belowBar', color: q.tag === 'HH' || q.tag === 'HL' ? p.up : q.tag === 'LH' || q.tag === 'LL' ? p.down : alpha(p.ink, 0.7), shape: top ? 'arrowDown' : 'arrowUp', size: 1, text: q.tag });
      }
      const lastH = all.filter((q) => ['H', 'HH', 'LH'].includes(q.tag)).at(-1)?.tag, lastL = all.filter((q) => ['L', 'HL', 'LL'].includes(q.tag)).at(-1)?.tag;
      const tr = lastH === 'HH' && lastL === 'HL' ? 'YUKARI' : lastH === 'LH' && lastL === 'LL' ? 'AŞAĞI' : 'KARIŞIK';
      // Dow guide (user 17.12): what came last and what to wait for next; key levels drawn dashed
      const H = all.filter((q) => ['H', 'HH', 'LH'].includes(q.tag)).at(-1), Lq = all.filter((q) => ['L', 'HL', 'LL'].includes(q.tag)).at(-1), lastP = all.at(-1);
      let guide = '';
      if (H && Lq && lastP) {
        const hp = H.price.toPrecision(6), lp = Lq.price.toPrecision(6), up = lastP === H;
        if (tr === 'YUKARI') guide = up ? `Dow ▲ yükseliş sürüyor: HH geldi → düzeltmede HL bekle (${lp} üstünde kalmalı); ${lp} altı kapanış yapıyı bozar` : `Dow ▲ HL geldi → ${hp} aşılırsa yeni HH = yükseliş devam (alış tarafı); ${lp} altı yapıyı bozar`;
        else if (tr === 'AŞAĞI') guide = up ? `Dow ▼ LH geldi → ${lp} kırılırsa yeni LL = düşüş devam (satış tarafı); ${hp} üstü yapıyı bozar` : `Dow ▼ düşüş sürüyor: LL geldi → tepkide LH bekle (${hp} altında kalmalı); ${hp} üstü kapanış yapıyı bozar`;
        else if (H.tag === 'HH' && Lq.tag === 'LL') guide = up ? `Dow ⚠ dönüş işareti: düşüşten sonra ilk HH → onay için HL bekle (${lp} üstünde), sonra yeni HH` : `Dow ⚠ yükselişten sonra ilk LL → onay için LH bekle (${hp} altında), sonra yeni LL`;
        else if (H.tag === 'LH' && Lq.tag === 'HL') guide = `Dow ⏸ sıkışma (LH + HL): ${hp} üstü yukarı, ${lp} altı aşağı yön verir`;
        else guide = `Dow – yapı henüz oluşmadı: ${hp} üstü ya da ${lp} altı kapanışı bekle`;
        shapes.push({ kind: 'segment', from: H.i, to: N + 9, fromPrice: H.price, toPrice: H.price, color: alpha(p.up, 0.7), dashed: true, label: `son tepe ${H.tag} ${hp}`, labelAt: 'end', above: true });
        shapes.push({ kind: 'segment', from: Lq.i, to: N + 9, fromPrice: Lq.price, toPrice: Lq.price, color: alpha(p.down, 0.7), dashed: true, label: `son dip ${Lq.tag} ${lp}`, labelAt: 'end', above: false });
      }
      markers.push({ time: time(N - 1), position: 'aboveBar', color: tr === 'YUKARI' ? p.up : tr === 'AŞAĞI' ? p.down : p.amber, shape: 'square', size: 0.5, text: `Yapı ${tr}${guide ? ' · ' + guide : ''}` });
    }
    if (on('smc')) {
      const s = smcCalc(bars), N = bars.length, from = Math.max(0, N - 300), pr = (x: number) => x.toPrecision(6);
      for (const e of s.events) if (e.i >= from && (!e.internal || e.i >= N - 120))
        shapes.push({ kind: 'segment', from: e.from, to: e.i, fromPrice: e.level, toPrice: e.level, color: e.internal ? alpha(p.ink, 0.45) : e.dir === 1 ? p.up : p.down, dashed: true, label: `${e.internal ? 'iç ' : ''}${e.kind}`, labelAt: 'end', above: e.dir === 1 });
      for (const z of s.obs.filter((z) => z.to === null).slice(-5)) shapes.push({ kind: 'zone', from: z.from, top: z.top, bottom: z.bottom, color: z.dir === 1 ? p.up : p.down, label: `OB ${z.dir === 1 ? 'alış' : 'satış'}` });
      for (const z of s.fvgs.filter((z) => z.to === null).slice(-8)) shapes.push({ kind: 'zone', from: z.from, top: z.top, bottom: z.bottom, color: p.violet, label: 'FVG' });
      for (const q of s.eq.filter((q) => q.b >= from)) shapes.push({ kind: 'segment', from: q.a, to: q.b, fromPrice: q.pa, toPrice: q.pb, color: q.high ? p.down : p.up, dashed: true, label: q.high ? 'EQH' : 'EQL', labelAt: 'end', above: q.high });
      for (const w of s.sweeps.filter((w) => w.i >= from)) markers.push({ time: time(w.i), position: w.dir === 1 ? 'belowBar' : 'aboveBar', color: w.dir === 1 ? p.up : p.down, shape: 'circle', size: 0.6, text: '✦ Sweep' });
      for (const q of s.points.filter((q) => q.i >= from)) markers.push({ time: time(q.i), position: q.tag.includes('H') && !q.tag.endsWith('L') ? 'aboveBar' : 'belowBar', color: alpha(p.ink, 0.7), shape: 'circle', size: 0.1, text: q.tag });
      const hi = s.lastHi, lo = s.lastLo, tr = s.swTrend[N - 1];
      if (hi && lo && hi.p > lo.p) {
        const L = Math.min(hi.i, lo.i), R = N - 1 + 10, m = (hi.p + lo.p) / 2, rg = hi.p - lo.p;
        shapes.push({ kind: 'band', from: L, to: R, top: [hi.p, hi.p], bottom: [m, m], color: p.down, strength: 0.08, glow: false });
        shapes.push({ kind: 'band', from: L, to: R, top: [m, m], bottom: [lo.p, lo.p], color: p.up, strength: 0.08, glow: false });
        shapes.push({ kind: 'segment', from: L, to: R, fromPrice: m, toPrice: m, color: alpha(p.ink, 0.5), dashed: true, label: 'EQ (denge)', labelAt: 'end', above: true });
        const oh = tr >= 0 ? lo.p + 0.79 * rg : hi.p - 0.62 * rg, ol = tr >= 0 ? lo.p + 0.62 * rg : hi.p - 0.79 * rg;
        shapes.push({ kind: 'band', from: L, to: R, top: [oh, oh], bottom: [ol, ol], color: p.amber, strength: 0.25, glow: false });
      }
      if (s.htfHi !== null) shapes.push({ kind: 'segment', from: Math.max(0, N - 50), to: N + 9, fromPrice: s.htfHi, toPrice: s.htfHi, color: p.down, label: `Üst TF tepe ${pr(s.htfHi)}`, labelAt: 'end', above: true });
      if (s.htfLo !== null) shapes.push({ kind: 'segment', from: Math.max(0, N - 50), to: N + 9, fromPrice: s.htfLo, toPrice: s.htfLo, color: p.up, label: `Üst TF dip ${pr(s.htfLo)}`, labelAt: 'end', above: false });
      const trades = smcTrades(bars, 'ob', s);
      for (const t of trades.slice(-12)) {
        markers.push({ time: time(t.i), position: t.dir === 1 ? 'belowBar' : 'aboveBar', color: t.dir === 1 ? p.up : p.down, shape: t.dir === 1 ? 'arrowUp' : 'arrowDown', size: 1.3, text: `SMC OB ${t.dir === 1 ? 'AL' : 'SAT'}${t.r !== null ? ` · ${t.r >= 0 ? '+' : ''}${t.r.toFixed(1)}R` : ' · açık'}` });
        if (t.exitAt !== null) markers.push({ time: time(t.exitAt), position: t.dir === 1 ? 'aboveBar' : 'belowBar', color: alpha(p.ink, 0.8), shape: 'circle', size: 0.6, text: `SMC çıkış · ${t.why}` });
      }
      const last = trades.at(-1);
      if (last && last.exitAt === null) {
        const end = N - 1 + 10;
        shapes.push({ kind: 'segment', from: last.i, to: end, fromPrice: last.entry, toPrice: last.entry, color: alpha(p.amber, 0.95), label: `SMC ${last.dir === 1 ? 'AL' : 'SAT'} giriş ${pr(last.entry)} (OB geri testi)`, labelAt: 'end', above: last.dir === 1 });
        shapes.push({ kind: 'segment', from: last.i, to: end, fromPrice: last.stop, toPrice: last.stop, color: p.down, dashed: true, label: `SMC stop ${pr(last.stop)}`, labelAt: 'end', above: last.dir !== 1 });
        shapes.push({ kind: 'segment', from: last.i, to: end, fromPrice: last.target, toPrice: last.target, color: p.up, dashed: true, label: `SMC hedef ${pr(last.target)} (2,5R)`, labelAt: 'end', above: last.dir === 1 });
      }
      const word = (t: number) => (t === 1 ? 'yükseliş' : t === -1 ? 'düşüş' : 'nötr'), c = bars[N - 1].close;
      const zone = hi && lo && hi.p > lo.p ? (c > (hi.p + lo.p) / 2 ? 'Premium' : 'Discount') : '–';
      markers.push({ time: time(N - 1), position: 'belowBar', color: tr === 1 ? p.up : tr === -1 ? p.down : p.amber, shape: 'square', size: 0.5, text: `SMC · ana ${word(tr)} · iç ${word(s.inTrend[N - 1])} · ${zone} · OB ${s.obs.filter((z) => z.to === null && z.dir === 1).length}/${s.obs.filter((z) => z.to === null && z.dir === -1).length} · FVG ${s.fvgs.filter((z) => z.to === null && z.dir === 1).length}/${s.fvgs.filter((z) => z.to === null && z.dir === -1).length}` });
    }
    if (on('qzt')) {
      const z = qzToolkit(bars);
      const tcol = (i: number) => (z.trailDir[i] === 1 ? p.accent : p.down);
      this.lines.get('qztTrail')?.setData(bars.map((b, i) => (z.trailStop[i] === null ? { time: b.time as UTCTimestamp } : { time: b.time as UTCTimestamp, value: z.trailStop[i]!, color: tcol(i) })));
      this.lines.get('qztBand')?.setData(bars.map((b, i) => (z.trailBand[i] === null ? { time: b.time as UTCTimestamp } : { time: b.time as UTCTimestamp, value: z.trailBand[i]!, color: alpha(tcol(i), 0.6) })));
      this.set('qztUpIn', z.zone.upIn); this.set('qztUpOut', z.zone.upOut); this.set('qztDnIn', z.zone.dnIn); this.set('qztDnOut', z.zone.dnOut);
      for (const t of z.trades.slice(-15)) {
        markers.push({ time: time(t.i), position: t.dir === 1 ? 'belowBar' : 'aboveBar', color: t.dir === 1 ? p.up : p.down, shape: t.dir === 1 ? 'arrowUp' : 'arrowDown', size: t.grade >= 3 ? 1.6 : 1, text: `QZT ${t.dir === 1 ? 'AL' : 'SAT'} ${t.grade}${t.r !== null ? ` · ${t.r >= 0 ? '+' : ''}${t.r.toFixed(1)}R` : ' · açık'}` });
        if (t.exitAt !== null && t.why !== 'ters sinyal') markers.push({ time: time(t.exitAt), position: t.dir === 1 ? 'aboveBar' : 'belowBar', color: t.dir === 1 ? '#5c8df6' : '#ff8c42', shape: 'circle', size: 0.6, text: `✕ ${t.why}` });
      }
      const lastT = z.trades.at(-1);
      if (lastT && lastT.exitAt === null) {
        const end = bars.length - 1 + 8;
        shapes.push({ kind: 'segment', from: lastT.i, to: end, fromPrice: lastT.entry, toPrice: lastT.entry, color: alpha(p.amber, 0.9), label: `QZT ${lastT.dir === 1 ? 'AL' : 'SAT'} giriş ${lastT.entry.toPrecision(6)} · not ${lastT.grade} · çıkış sinyalle`, labelAt: 'end', above: lastT.dir === 1 });
        shapes.push({ kind: 'segment', from: lastT.i, to: end, fromPrice: lastT.stop, toPrice: lastT.stop, color: p.down, dashed: true, label: `QZT motor stopu ${lastT.stop.toPrecision(6)}`, labelAt: 'end', above: lastT.dir !== 1 });
      }
      const q = z.panel;
      markers.push({ time: time(bars.length - 1), position: 'belowBar', color: p.accent, shape: 'square', size: 0.4, text: `QZT panel · Pulse ${q.pulse === 1 ? '▲' : '▼'} · Trend gücü %${q.trend.toFixed(0)} ${q.trend > 30 ? 'güçlü' : 'zayıf'} · Volatilite ${q.vol < 30 ? 'sakin' : q.vol < 80 ? 'aktif' : 'vahşi'} ${q.volUp ? '↑' : '↓'} · Sıkışma %${q.squeeze.toFixed(0)} · Alıcı ${q.buy === null ? '–' : '%' + q.buy.toFixed(0)}` });
    }
    if (on('qz')) {
      // QZ Dalga + Akış (17.12, user's QuantZee port): wave/signal/flow, turns and divergences, agreement score
      const q = qzWave(bars);
      this.set('qzWave', q.wave);
      this.set('qzSignal', q.signal);
      this.setColored('qzFlow', q.flow, 0.3);
      // Agreement bands (17.12): top strip bright green when wave+flow agree bullish, bottom strip red when bearish, faint otherwise
      const band = (key: string, v: number, c: string, on: (a: number) => boolean) => this.lines.get(key)?.setData(this.bars.map((b, i) => ({ time: b.time as UTCTimestamp, value: v, color: alpha(c, on(q.agree[i]) ? 0.9 : 0.12) })));
      band('qzTop', 105, p.up, (a) => a === 1);
      band('qzBot', -105, p.down, (a) => a === -1);
      const ql = this.lines.get('qzWave') as ISeriesApi<'Line'> | undefined;
      if (ql) {
        const qm: SeriesMarker<Time>[] = [];
        for (const t of q.turns.slice(-15)) qm.push({ time: time(t.i), position: t.dir === 1 ? 'belowBar' : 'aboveBar', color: t.dir === 1 ? p.up : p.down, shape: t.dir === 1 ? 'arrowUp' : 'arrowDown', text: t.dir === 1 ? 'dönüş ▲' : 'dönüş ▼' });
        for (const d of q.divs.slice(-8)) qm.push({ time: time(d.b), position: d.bull ? 'belowBar' : 'aboveBar', color: d.bull ? p.violet : p.orange, shape: 'circle', size: 0.6, text: d.bull ? 'boğa uyums.' : 'ayı uyums.' });
        const s = q.score.at(-1) ?? 0, ag = q.agree.at(-1) ?? 0;
        qm.push({ time: time(bars.length - 1), position: 'aboveBar', color: s > 0 ? p.up : s < 0 ? p.down : p.ink, shape: 'square', size: 0.5, text: `Uyum ${s > 0 ? '+' : ''}${s}/4 · ${ag === 1 ? 'boğa' : ag === -1 ? 'ayı' : 'karışık'}` });
        qm.sort((a, b) => (a.time as number) - (b.time as number));
        createOrUpdateMarkers(ql, qm);
      }
      // on the price (17.12): EMA200 drawn in the agreement colour (green bull / red bear / grey mixed), and the
      // agreement on higher timeframes built from these candles (e.g. on 1h: 4h and 1d)
      {
        const e2 = ema(closes, 200), from = Math.max(200, bars.length - 400);
        for (let k = from + 1; k < bars.length; k++) {
          const a0 = e2[k - 1], a1 = e2[k];
          if (a0 == null || a1 == null) continue;
          const g = q.agree[k];
          shapes.push({ kind: 'segment', from: k - 1, to: k, fromPrice: a0, toPrice: a1, color: g === 1 ? p.up : g === -1 ? p.down : alpha(p.ink, 0.35), label: k === bars.length - 1 ? `EMA200 · QZ uyum ${g === 1 ? 'boğa' : g === -1 ? 'ayı' : 'karışık'} · fiyat EMA200 ${closes[k] > a1 ? 'üstünde' : 'altında'}` : undefined, labelAt: 'end', above: true });
        }
        const step = bars.length > 1 ? (bars[1].time as number) - (bars[0].time as number) : 0;
        const tfs: [string, number][] = [['15dk', 900], ['1s', 3600], ['4s', 14400], ['1g', 86400]];
        const parts: string[] = [];
        for (const [name, sec] of tfs) {
          if (sec < step) continue;
          let src = bars;
          if (sec > step) {
            const agg: typeof bars = [];
            for (const b of bars) {
              const t = Math.floor((b.time as number) / sec) * sec, last = agg.at(-1);
              if (last && last.time === t) { last.high = Math.max(last.high, b.high); last.low = Math.min(last.low, b.low); last.close = b.close; last.volume += b.volume; }
              else agg.push({ time: t, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume });
            }
            src = agg;
          }
          if (src.length < 40) continue;
          const ag = qzWave(src).agree.at(-1);
          parts.push(`${name} ${ag === 1 ? '▲' : ag === -1 ? '▼' : '–'}`);
        }
        if (parts.length) markers.push({ time: time(bars.length - 1), position: 'aboveBar', color: p.accent, shape: 'square', size: 0.4, text: `QZ zaman uyumu: ${parts.join(' · ')}` });
      }
      // QZ uyum stratejisi on the price: band starts → entry arrow, exit circle with R
      for (const t of qzTrades(bars, q).slice(-12)) {
        markers.push({ time: time(t.i), position: t.dir === 1 ? 'belowBar' : 'aboveBar', color: t.dir === 1 ? p.up : p.down, shape: t.dir === 1 ? 'arrowUp' : 'arrowDown', size: 1.2, text: `QZ uyum ${t.dir === 1 ? 'AL' : 'SAT'}${t.trend ? ' ✓EMA200' : ''}` });
        if (t.exitAt !== null) markers.push({ time: time(t.exitAt), position: t.dir === 1 ? 'aboveBar' : 'belowBar', color: alpha(p.ink, 0.8), shape: 'circle', size: 0.6, text: `QZ çıkış · ${t.why}${t.r !== null ? ` ${t.r >= 0 ? '+' : ''}${t.r.toFixed(1)}R` : ''}` });
        else {
          const end = bars.length - 1 + 8;
          shapes.push({ kind: 'segment', from: t.i, to: end, fromPrice: t.entry, toPrice: t.entry, color: alpha(p.accent, 0.9), label: `QZ uyum ${t.dir === 1 ? 'AL' : 'SAT'} giriş ${t.entry.toPrecision(6)} · açık · çıkış: bant bitince`, labelAt: 'end', above: t.dir === 1 });
          shapes.push({ kind: 'segment', from: t.i, to: end, fromPrice: t.stop, toPrice: t.stop, color: p.down, dashed: true, label: `QZ stop ${t.stop.toPrecision(6)}`, labelAt: 'end', above: t.dir !== 1 });
        }
      }
      for (const t of q.turns.slice(-10)) markers.push({ time: time(t.i), position: t.dir === 1 ? 'belowBar' : 'aboveBar', color: t.dir === 1 ? p.up : p.down, shape: t.dir === 1 ? 'arrowUp' : 'arrowDown', text: `QZ dönüş ${t.dir === 1 ? '▲' : '▼'}` });
    }
    if (on('dow')) {
      // Dow Teorisi as its own study (16.12): RSI 14 peaks/troughs in its own pane, trades on the price
      const t = rsiTrend(bars);
      this.set('dowRsi', t.rsi);
      const dl = this.lines.get('dowRsi') as ISeriesApi<'Line'> | undefined;
      if (dl) {
        const rm: SeriesMarker<Time>[] = [];
        for (const v of t.pivots.slice(-20)) rm.push({
          time: time(v.i), position: v.kind === 'T' ? 'aboveBar' : 'belowBar', color: v.higher ? p.up : p.down, shape: 'circle', size: 0.4,
          text: v.kind === 'T' ? (v.higher ? 'YT' : 'AT') : (v.higher ? 'YD' : 'AD'),
        });
        createOrUpdateMarkers(dl, rm);
      }
      // the RSI peaks/troughs also on the price candles
      for (const v of t.pivots.slice(-12)) markers.push({ time: time(v.i), position: v.kind === 'T' ? 'aboveBar' : 'belowBar', color: v.higher ? p.up : p.down, shape: 'circle', size: 0.4, text: v.kind === 'T' ? (v.higher ? 'YT' : 'AT') : (v.higher ? 'YD' : 'AD') });
      // Dow trades on the price: entry arrow, exit cross, and the open trade's full plan
      for (const d of t.dowSignals.slice(-8)) {
        markers.push({ time: time(d.i), position: d.dir === 1 ? 'belowBar' : 'aboveBar', color: d.dir === 1 ? p.up : p.down, shape: 'square', size: 0.8, text: `Dow ${d.dir === 1 ? 'AL' : 'SAT'}` });
        if (d.exitAt !== null) markers.push({ time: time(d.exitAt), position: d.dir === 1 ? 'aboveBar' : 'belowBar', color: alpha(p.ink, 0.8), shape: 'circle', size: 0.6, text: `Dow çıkış · ${d.status}` });
      }
      const dw = t.dowSignals.at(-1);
      if (dw && dw.exitAt === null) {
        const end = bars.length - 1 + 9, c = dw.dir === 1 ? p.up : p.down;
        const pct = (v: number) => `${(((v - dw.entry) / dw.entry) * 100).toFixed(2)}%`;
        shapes.push({ kind: 'segment', from: dw.i, to: end, fromPrice: dw.entry, toPrice: dw.entry, color: alpha(p.amber, 0.9), label: `Dow ${dw.dir === 1 ? 'AL' : 'SAT'} giriş ${dw.entry.toPrecision(6)} · ${dw.status} · çıkış: Dow yapısı bozulunca`, labelAt: 'end', above: dw.dir === 1 });
        shapes.push({ kind: 'segment', from: dw.i, to: end, fromPrice: dw.stop, toPrice: dw.stop, color: p.down, dashed: true, label: `Dow stop ${dw.stop.toPrecision(6)} (${pct(dw.stop)})`, labelAt: 'end', above: dw.dir !== 1 });
        dw.targets.forEach((tg, n) => shapes.push({ kind: 'segment', from: dw.i, to: end, fromPrice: tg, toPrice: tg, color: alpha(c, 0.55 + n * 0.15), dashed: true, label: `Dow H${n + 1} ${tg.toPrecision(6)} (${pct(tg)})`, labelAt: 'end', above: dw.dir === 1 }));
      }
    }
    if (on('macd')) {
      const m = macd(closes);
      this.set('macd', m.line);
      this.set('macdSignal', m.signal);
      this.setColored('macdHist', m.hist, 0.5);
      // with Oto Fibonacci on, the same MACD check also shows in this pane (user's choice, 16.12)
      const ml = this.lines.get('macd') as ISeriesApi<'Line'> | undefined;
      if (ml) {
        const f = on('fibo') ? autoFib(bars) : null;
        const pm: SeriesMarker<Time>[] = [];
        if (f) {
          const last = bars.length - 1, close = bars[last].close;
          const a = m.line[last] ?? 0, sg = m.signal[last] ?? 0, h0 = m.hist[last] ?? 0, h1 = m.hist[last - 1] ?? 0;
          const agree = f.dir > 0 ? a > 0 && a > sg : a < 0 && a < sg;
          const l50 = f.levels.find((l) => l.ratio === 0.5)!.price, l618 = f.levels.find((l) => l.ratio === 0.618)!.price;
          const entry = close >= Math.min(l50, l618) && close <= Math.max(l50, l618) && (f.dir > 0 ? h0 > h1 : h0 < h1);
          // where the swing started, then the verdict (and the entry) on the last candle
          pm.push({ time: time(f.to), position: f.dir > 0 ? 'aboveBar' : 'belowBar', color: alpha(p.amber, 0.9), shape: 'circle', size: 0.6, text: `Fib ${f.dir > 0 ? 'yükseliş' : 'düşüş'}` });
          pm.push(entry
            ? { time: time(last), position: f.dir > 0 ? 'belowBar' : 'aboveBar', color: f.dir > 0 ? p.up : p.down, shape: f.dir > 0 ? 'arrowUp' : 'arrowDown', text: 'Fib giriş · histogram dönüyor' }
            : { time: time(last), position: f.dir > 0 ? 'aboveBar' : 'belowBar', color: agree ? p.up : p.down, shape: 'circle', size: 0.7, text: agree ? 'Fib ✓ uyumlu' : 'Fib ✗ zayıf' });
        }
        createOrUpdateMarkers(ml, pm);
      }
    }
    if (on('hw')) {
      const h = hyperWave(bars);
      this.set('hwWave', h.wave);
      this.set('hwSignal', h.signal);
      this.setColored('hwFlow', h.flow, 0.3);
      const wave = this.lines.get('hwWave') as ISeriesApi<'Line'> | undefined;
      if (wave) {
        createOrUpdateMarkers(
          wave,
          h.turns.map((t) => ({
            time: time(t.i),
            position: t.dir === 1 ? 'belowBar' : 'aboveBar',
            color: alpha(t.dir === 1 ? p.up : p.down, t.strong ? 1 : 0.5),
            shape: 'circle',
            size: 0.6,
          })),
        );
      }
    }

    const strategies: Array<[StudyId, string, (b: Bar[]) => StrategyResult, string, string]> = [
      ['setups', 'Pulse Setups', (b) => setupsStrategy(b, flowOn(b, this.positioning), this.scaleOut), 'Long', 'Short'],
      ['rsi2', 'RSI-2', rsi2Strategy, 'Long', 'Short'],
      ['squeeze', 'Squeeze', squeezeStrategy, 'Break', 'Break'],
    ];
    for (const [id, name, run, longText, shortText] of strategies) {
      if (!on(id)) continue;
      const result = run(bars);
      backtests.push({ id, name, result });
      if (id === 'setups' && result.open) {
        // the open trade as two bands: what is risked and what is aimed for
        const o = result.open;
        shapes.push({ kind: 'zone', from: o.entryIndex, top: Math.max(o.entry, o.target), bottom: Math.min(o.entry, o.target), color: p.up });
        shapes.push({ kind: 'zone', from: o.entryIndex, top: Math.max(o.entry, o.stop), bottom: Math.min(o.entry, o.stop), color: p.down });
      }
      const all = result.open ? [...result.trades, result.open] : result.trades;
      for (const t of all.slice(-30)) {
        markers.push(
          t.dir === 1
            ? { time: time(t.entryIndex), position: 'belowBar', color: p.accent, shape: 'arrowUp', text: longText }
            : { time: time(t.entryIndex), position: 'aboveBar', color: p.violet, shape: 'arrowDown', text: shortText },
        );
      }
      // entry, target and stop of the last few trades; only the latest one is labelled
      const recent = all.slice(-3);
      recent.forEach((t, k) => {
        const last = k === recent.length - 1;
        const a = last ? 0.95 : 0.4;
        const span = { from: t.entryIndex, to: t.exitIndex };
        shapes.push({ kind: 'segment', ...span, fromPrice: t.entry, toPrice: t.entry, color: alpha(p.ink, 0.7), dashed: true });
        shapes.push({ kind: 'segment', ...span, fromPrice: t.target, toPrice: t.target, color: alpha(p.up, a), label: last ? `TP ${px(t.target)}` : undefined, labelAt: 'end', above: t.dir === 1 });
        shapes.push({ kind: 'segment', ...span, fromPrice: t.stop, toPrice: t.stop, color: alpha(p.down, a), label: last ? `SL ${px(t.stop)}` : undefined, labelAt: 'end', above: t.dir !== 1 });
      });
    }

    if (ewInfo && ewInfoAt) {
      const span = Math.max(...bars.slice(-120).map((b) => b.high)) - Math.min(...bars.slice(-120).map((b) => b.low));
      const y = ewInfoAt.p - span * 0.045;
      shapes.push({ kind: 'segment', from: ewInfoAt.i, to: ewInfoAt.i, fromPrice: y, toPrice: y, color: p.ink, label: ewInfo, labelAt: 'start', above: false });
    }
    markers.sort((a, b) => (a.time as number) - (b.time as number));
    this.markers.setMarkers(markers);
    this.shapes.set(shapes);
    this.onBacktest(backtests);
  }
}

// markers on an oscillator line live as long as that series does
const lineMarkers = new WeakMap<ISeriesApi<'Line'>, ISeriesMarkersPluginApi<Time>>();
function createOrUpdateMarkers(series: ISeriesApi<'Line'>, markers: SeriesMarker<Time>[]) {
  let plugin = lineMarkers.get(series);
  if (!plugin) {
    plugin = createSeriesMarkers(series, []);
    lineMarkers.set(series, plugin);
  }
  plugin.setMarkers(markers);
}
