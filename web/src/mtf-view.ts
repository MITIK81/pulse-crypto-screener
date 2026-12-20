// "3 Zaman" (17.12, user request): the selected pair on three big charts side by side, default 5m · 1h · 4h,
// each with its own timeframe buttons and the same indicators as the main chart (Studies engine reused).
import { createChart, CandlestickSeries, type IChartApi, type ISeriesApi } from 'lightweight-charts';
import { Hacim3d } from './hacim3d';
import { followBg } from './chart-bg';
import { candles } from './api';
import { gorunen } from './gizli';
import { Studies, type StudyId, STUDIES } from './studies';
import { load, save } from './storage';
import { chartTime } from './format';
import type { CandleDto } from './types';
import { trendPowerFilter, TGF } from './indicators';
import { forecast, ForecastLayer, forecastOn, TF_SEC, type Forecast } from './forecast';
import { alarmCoins, toggleAlarmCoin } from './mtf-alarm';

const TFS = ['5m', '15m', '30m', '1h', '4h', '1d'];
const LABEL: Record<string, string> = { '5m': '5dk', '15m': '15dk', '30m': '30dk', '1h': '1s', '4h': '4s', '1d': '1g' };
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

class Pane {
  private bars: CandleDto[] = []; private barsOf = ''; private barsTf = '';
  dir = 0; flipAgo = 99; role: HTMLElement; coin: HTMLElement; chart: IChartApi; series: ISeriesApi<'Candlestick'>; studies: Studies; odds = new ForecastLayer(); tf: string; req = 0; root: HTMLElement; onTf: (tf: string) => void;
  constructor(root: HTMLElement, tf: string, onTf: (tf: string) => void) {
    this.tf = tf; this.root = root; this.onTf = onTf;
    const bar = document.createElement('div'); bar.className = 'mt-bar';
    for (const t of TFS) { const b = document.createElement('button'); b.textContent = LABEL[t]; b.dataset.tf = t; b.addEventListener('click', () => { this.tf = t; this.mark(); this.onTf(t); }); bar.append(b); }
    this.role = document.createElement('span'); this.role.className = 'mt-role'; bar.prepend(this.role);
    this.coin = document.createElement('span'); this.coin.className = 'mt-coinname'; bar.prepend(this.coin);
    const box = document.createElement('div'); box.className = 'mt-chart';
    root.append(bar, box);
    const up = css('--up'), down = css('--down');
    this.chart = createChart(box, {
      autoSize: true,
      layout: { background: { color: css('--bg-1') }, textColor: css('--ink-3'), fontSize: 11, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: css('--rule-soft') } },
      rightPriceScale: { borderVisible: false },
      localization: chartTime.localization as never,
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 6, tickMarkFormatter: chartTime.tickMarkFormatter as never },
    });
    followBg(this.chart);
    this.series = this.chart.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false });
    this.series.attachPrimitive(this.odds);
    this.studies = new Studies(this.chart, this.series, () => {});
    box.style.position = 'relative';
    new Hacim3d(this.chart, box, { small: true, bars: () => this.bars, sec: () => TF_SEC[this.barsTf] ?? 3600, key: () => `${this.barsOf}|${this.barsTf}` });
    this.mark();
  }
  mark() { this.root.querySelectorAll<HTMLButtonElement>('.mt-bar button').forEach((b) => b.classList.toggle('on', b.dataset.tf === this.tf)); }
  async load(symbol: string, ids: StudyId[], fit: boolean, done?: () => void) {
    const id = ++this.req;
    this.coin.textContent = symbol.replace(/USDT$/, '');
    let data: CandleDto[] = [];
    try { data = await candles(symbol, this.tf, 1000, true); } catch { data = []; }
    if (id !== this.req) return;
    // first try can fail while the feed is still choosing its exchange: try again shortly
    if (!data.length) { setTimeout(() => { if (id === this.req) void this.load(symbol, ids, fit, done); }, 4000); return; }
    const bars = data.map((c) => ({ ...c }));
    this.bars = bars; this.barsOf = symbol; this.barsTf = this.tf;
    this.series.setData(bars.map((c) => ({ time: c.time as never, open: c.open, high: c.high, low: c.low, close: c.close })));
    this.studies.setEnabled(ids);
    this.studies.setBars(bars as never);
    // the forecast of this timeframe alone: three arrows on three narrow charts would hide the candles
    const f: Forecast | null = forecastOn() ? forecast(bars.slice(0, -1), this.tf) : null;
    this.odds.set(f ? [f] : [], { index: bars.length - 1, price: bars[bars.length - 1].close, seconds: TF_SEC[this.tf] });
    this.chart.timeScale().applyOptions({ rightOffset: f ? 22 : 6 });
    if (fit) this.chart.timeScale().scrollToRealTime();
    // Trend Gücü direction on the last closed candle, and how many candles ago it last flipped
    const closed = bars.slice(0, -1) as never[];
    const g = trendPowerFilter(closed, { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) });
    const d = g.dir; this.dir = d.at(-1) ?? 0;
    let k = d.length - 1; while (k > 0 && d[k - 1] === d[k]) k--; this.flipAgo = d.length - 1 - k;
    done?.();
  }
}

export class MtfView {
  private panes: Pane[] = [];
  private active = false; private symbol = 'BTCUSDT'; private timer = 0;
  private head = document.getElementById('mt-head')!;
  private arm = document.getElementById('mt-arm') as HTMLButtonElement;
  private plan = document.getElementById('mt-plan')!;
  constructor(pick: (s: string) => void) {
    document.querySelectorAll<HTMLButtonElement>('.mt-coin').forEach((b) => b.addEventListener('click', () => { pick(b.dataset.sym!); this.setSymbol(b.dataset.sym!); }));
    this.arm.addEventListener('click', () => {
      const r = toggleAlarmCoin(this.symbol);
      if (r === null) this.arm.textContent = '⚠ En fazla 10 coin — önce birini çıkar';
      else this.paintArm();
    });
    const tfs = load<string[]>('mtf.tfs', ['1h', '15m', '5m']);
    document.querySelectorAll<HTMLButtonElement>('.mt-preset[data-set]').forEach((b) => b.addEventListener('click', () => {
      const set = b.dataset.set!.split(',');
      this.panes.forEach((p, k) => { p.tf = set[k]; p.mark(); });
      save('mtf.tfs', set); this.refresh(true);
    }));
    const wrap = document.getElementById('mt-panes')!;
    tfs.slice(0, 3).forEach((tf, k) => {
      const el = document.createElement('div'); el.className = 'mt-pane'; wrap.append(el);
      const pane = new Pane(el, tf, () => { save('mtf.tfs', this.panes.map((p) => p.tf)); this.refresh(true); });
      this.panes[k] = pane;
    });
  }
  private ids(): StudyId[] { return gorunen(load<StudyId[]>('studies', ['ema'])).filter((id) => STUDIES.some((s) => s.id === id)); }
  setSymbol(s: string) { if (s === this.symbol) return; this.symbol = s; if (this.active) this.refresh(true); }
  setActive(on: boolean) {
    if (on === this.active) return;
    this.active = on; clearInterval(this.timer);
    if (on) { this.refresh(true); this.timer = window.setInterval(() => this.refresh(false), 30_000); }
  }
  /** roles follow the timeframe, not the position: largest = YÖN, middle = ZAMANLAMA, smallest = GİRİŞ */
  private byRole() { return [...this.panes].sort((a, b) => TFS.indexOf(b.tf) - TFS.indexOf(a.tf)); }
  /** Gün içi kuralı (17.12): 1. grafik yönü, 2. geri çekilmeyi, 3. girişi verir — Trend Gücü yönleriyle */
  private verdict() {
    const [y, z, g] = this.byRole(), a = (d: number) => (d > 0 ? '▲' : d < 0 ? '▼' : '–');
    this.panes.forEach((p) => { p.role.dataset.dir = String(p.dir); p.role.textContent = `${p.role.textContent!.split(' ')[0]} ${a(p.dir)}`; });
    if (!y.dir || !z.dir || !g.dir) { this.plan.textContent = 'Hesaplanıyor…'; return; }
    const side = y.dir > 0 ? 'AL' : 'SAT', ext = y.dir > 0 ? 'dibin altı' : 'tepenin üstü';
    let t: string, cls: string;
    if (z.dir !== y.dir) { t = `⏳ BEKLE — ${LABEL[y.tf]} yön ${a(y.dir)}, ${LABEL[z.tf]} geri çekiliyor (${a(z.dir)}). ${LABEL[z.tf]} tekrar ${a(y.dir)} dönünce ve ${LABEL[g.tf]} da ${a(y.dir)} iken ${side} düşünülür.`; cls = 'wait'; }
    else if (g.dir !== y.dir) { t = `⏳ HAZIRLAN — ${LABEL[y.tf]} ve ${LABEL[z.tf]} ${a(y.dir)}; ${LABEL[g.tf]} küçük geri çekilmede (${a(g.dir)}). ${LABEL[g.tf]} ${a(y.dir)} dönünce ${side} tetiği.`; cls = 'ready'; }
    else if (g.flipAgo <= 3) { t = `✅ ${side} TETİĞİ — üçü de ${a(y.dir)}, ${LABEL[g.tf]} ${g.flipAgo} mum önce döndü. Stop: ${LABEL[g.tf]} son ${ext}, hedef en az 2R.`; cls = 'go'; }
    else { t = `↗ Üçü de ${a(y.dir)} ama ${LABEL[g.tf]} dönüşü ${g.flipAgo} mum önceydi — geç kalınmış olabilir; ${LABEL[g.tf]}'da yeni geri çekilme bekle.`; cls = 'late'; }
    this.plan.textContent = t + ' · kural tabanlı, yatırım tavsiyesi değil'; this.plan.dataset.cls = cls;
  }
  private paintArm() {
    const on = alarmCoins().includes(this.symbol), c = this.symbol.replace(/USDT$/, '');
    this.arm.textContent = on ? `🔔 ${c} alarmda (${alarmCoins().length}/10) — çıkar` : `＋ ${c} için alarm kur`;
    this.arm.classList.toggle('on', on);
  }
  private refresh(fit: boolean) {
    this.paintArm();
    window.dispatchEvent(new CustomEvent('mtf-symbol', { detail: this.symbol }));
    document.querySelectorAll<HTMLElement>('.mt-coin').forEach((b) => b.classList.toggle('on', b.dataset.sym === this.symbol));
    this.head.textContent = `${this.symbol} · soldan sağa: yön → zamanlama → giriş (Trend Gücü yönü)`;
    const ids = this.ids();
    const names = ['YÖN', 'ZAMANLAMA', 'GİRİŞ'];
    this.byRole().forEach((p, k) => { p.role.textContent = names[k]; });
    for (const p of this.panes) void p.load(this.symbol, ids, fit, () => this.verdict());
  }
}
