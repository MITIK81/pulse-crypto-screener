// Ana trend çubuğu: a blinking strip under the top bar with BTCUSDT.P's main trend, the anchor
// every scanner here follows. Per timeframe the trend is EMA50 against EMA200 on closed Binance
// candles; the main trend is 4h and 1d together: both up = YUKARI, both down = AŞAĞI, else
// KARARSIZ. Refreshed every 5 minutes; the chips show 15m and 1h as the short-term picture.

import { domHtml } from './dominance';
import { candles } from './api';
import { load, save } from './storage';
import { btcTrend } from './wave3';

const TFS = [['15m', '15dk'], ['1h', '1s'], ['4h', '4s'], ['1d', '1g']] as const;

export function mainTrend(h4: number, d1: number): 1 | -1 | 0 {
  return h4 > 0 && d1 > 0 ? 1 : h4 < 0 && d1 < 0 ? -1 : 0;
}

/** The last BTC main trend, for the daily summary. */
export const trendState: { main: number; dirs: Record<string, number>; at: number } = { main: 0, dirs: {}, at: 0 };

export class TrendBar {
  private readonly el = document.getElementById('trendbar')!;
  private readonly selected: () => string | null;
  private symbol: string | null = null;
  private btc: Record<string, number> = {};
  private coin: Record<string, number> = {};

  constructor(selected: () => string | null = () => null) {
    this.selected = selected;
    // the open pair changes from many places (screener, tape, alarms): follow it here
    setInterval(() => {
      const now = this.selected();
      if (now !== this.symbol) { this.symbol = now; void this.updateCoin(); }
    }, 1_000);
    this.el.addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('.tb-blink')) return;
      save('trendBlink', !load('trendBlink', true));
      this.el.classList.toggle('still', !load('trendBlink', true));
    });
    this.el.classList.toggle('still', !load('trendBlink', true));
    setTimeout(() => void this.update(), 5_000);
    setInterval(() => void this.update(), 5 * 60_000);
  }

  private async trendOf(symbol: string): Promise<Record<string, number>> {
    const dirs: Record<string, number> = {};
    await Promise.all(TFS.map(async ([tf]) => {
      try { dirs[tf] = btcTrend((await candles(symbol, tf, 300)).slice(0, -1)); } catch { dirs[tf] = 0; }
    }));
    return dirs;
  }

  async update() {
    this.btc = await this.trendOf('BTCUSDT');
    await this.updateCoin();
  }

  private async updateCoin() {
    const sym = this.symbol;
    this.coin = sym && sym !== 'BTCUSDT' ? await this.trendOf(sym) : {};
    if (sym !== this.symbol) return;
    this.paint();
  }

  private paint() {
    const dirs = this.btc;
    if (!('4h' in dirs)) return;
    const main = mainTrend(dirs['4h'], dirs['1d']);
    Object.assign(trendState, { main, dirs: { ...dirs }, at: Date.now() });
    const short = dirs['15m'] === dirs['1h'] ? dirs['1h'] : 0;
    const word = main > 0 ? '▲ BTC ANA TREND YUKARI' : main < 0 ? '▼ BTC ANA TREND AŞAĞI' : '◆ BTC ANA TREND KARARSIZ';
    const advice = main > 0
      ? (short < 0 ? 'kısa vadede geri çekilme var · AL yönüne öncelik' : 'AL yönündeki sinyallere öncelik')
      : main < 0
        ? (short > 0 ? 'kısa vadede tepki yükselişi var · SAT yönüne öncelik' : 'SAT yönündeki sinyallere öncelik')
        : '4s ile günlük ayrışıyor · küçük pozisyon, seçici ol';
    this.el.className = `trendbar ${main > 0 ? 'up' : main < 0 ? 'down' : 'flat'}${load('trendBlink', true) ? '' : ' still'}`;
    const chip = (label: string, d: number) => `<span class="tb-chip ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${label} ${d > 0 ? '▲' : d < 0 ? '▼' : '–'}</span>`;
    let coinHtml = '';
    if (this.symbol && this.symbol !== 'BTCUSDT' && '4h' in this.coin) {
      const c = mainTrend(this.coin['4h'], this.coin['1d']);
      const name = this.symbol.replace(/USDT$/, '');
      const fit = c === 0 || main === 0 ? 'karışık' : c === main ? 'BTC ile uyumlu' : 'BTC’ye ters';
      const fitCls = fit === 'BTC ile uyumlu' ? 'ok' : fit === 'BTC’ye ters' ? 'bad' : '';
      coinHtml = `<span class="tb-coin ${c > 0 ? 'up' : c < 0 ? 'down' : ''}"><b>${name}: ${c > 0 ? '▲ YUKARI' : c < 0 ? '▼ AŞAĞI' : '◆ KARARSIZ'}</b> <span class="tb-fit ${fitCls}">${fit}</span> ${TFS.map(([tf, l]) => chip(l, this.coin[tf])).join('')}</span>`;
    }
    const time = new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
    this.el.innerHTML = `<b class="tb-main">${word}</b><span class="tb-chips">${TFS.map(([tf, l]) => chip(l, dirs[tf])).join('')}</span><span class="tb-advice">${advice}</span>${coinHtml}${domHtml()}<span class="tb-time">${time}</span><button type="button" class="tb-blink" title="Yanıp sönmeyi aç/kapat">✦</button>`;
  }
}
