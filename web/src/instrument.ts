import { positioning } from './api';
import { binancePos } from './binance-satir';
import { age, base, countdown, eatTime, pct, px, tone, usd } from './format';
import { t } from './i18n';
import type { Market } from './market';
import { RULES } from './screener';
import type { Positioning, SymbolMetrics, Wall } from './types';

const $ = (id: string) => document.getElementById(id)!;

/** A wall this close to the price is worth a chip in the instrument header. */
const NEAR_WALL = 0.5;

/** Highlight chips: the same thresholds as the screener presets, applied to one pair. */
function highlights(r: SymbolMetrics, wall: Wall | null): Array<[string, string]> {
  const chips: Array<[string, string]> = [];
  if (r.ch5m !== null && Math.abs(r.ch5m) >= RULES.move5m) {
    chips.push([tone(r.ch5m), `${r.ch5m > 0 ? t('Pump') : t('Dump')} ${pct(r.ch5m, 1)}`]);
  }
  if ((r.surge ?? 0) >= RULES.surge) chips.push(['hot', t('Volume {v}×', { v: r.surge!.toFixed(1) })]);
  if ((r.oiCh15m ?? 0) >= RULES.oiRise) chips.push(['up', `OI ${pct(r.oiCh15m, 1)}`]);
  if (r.funding !== null && Math.abs(r.funding) >= RULES.funding) chips.push(['hot', t('Funding {v}', { v: pct(r.funding, 3) })]);
  if (r.liq5m >= RULES.bigLiquidations) chips.push(['down', t('Liquidations {v}', { v: usd(r.liq5m) })]);
  if (wall && Math.abs(wall.distance) <= NEAR_WALL) {
    chips.push(['hot', `${wall.side === 'BID' ? t('Bid wall') : t('Ask wall')} ${pct(wall.distance, 2)}`]);
  }
  return chips;
}

export class InstrumentPanel {
  private symbol = '';

  private readonly market: Market;
  private readonly timeframe: () => string;
  private positions: { symbol: string; data: Positioning } | null = null;
  private venueHtml = '';
  private soon = 0;

  constructor(market: Market, timeframe: () => string) {
    this.market = market;
    this.timeframe = timeframe;
    setInterval(() => this.renderVenue(), 2_000);
    setInterval(() => void this.loadPositions(), 60_000);
    market.delta.on((changes) => {
      const mine = changes.find(([, next]) => next.symbol === this.symbol);
      if (mine) this.fill(mine[1]);
    });
    market.wallsUpdated.on(() => this.renderLadder());
    market.gapsUpdated.on(() => {
      const row = market.rows.get(this.symbol);
      if (row) this.fill(row);
    });
    setInterval(() => {
      const row = market.rows.get(this.symbol);
      if (row) $('ins-fund-t').textContent = countdown(row.nextFunding);
    }, 30_000);
  }

  show(symbol: string) {
    this.symbol = symbol;
    const row = this.market.rows.get(symbol);
    if (row) this.fill(row);
    this.renderLadder();
    this.renderVenue();
    clearTimeout(this.soon);
    this.soon = window.setTimeout(() => void this.loadPositions(), 1_500);
  }

  /** Binance's own further figures (18.12, the user wanted no Bybit up here): mark price, long/short, buyers/sellers. */
  private renderVenue() {
    const el = $('venue');
    const row = this.market.rows.get(this.symbol);
    el.hidden = !row;
    if (!row) return;
    const mark = this.market.marks.get(this.symbol);
    const gap = mark ? (mark / row.price - 1) * 100 : null;
    const p = this.positions?.symbol === this.symbol ? this.positions.data : null;
    const ratio = (v: number | undefined) => {
      if (!v) return '–';
      const share = (v / (1 + v)) * 100;
      return `${v.toFixed(2)} <span class="${share >= 52 ? 'up' : share <= 48 ? 'down' : 'mute'}">%${share.toFixed(0)}</span>`;
    };
    const html = `
      <div title="Binance'in likidasyon ve K/Z hesabında kullandığı fiyat; yanındaki yüzde son fiyattan farkı"><dt>Binance mark fiyatı</dt><dd>${mark ? `${px(mark)} <span class="${tone(gap, 0.03)}">${pct(gap, 3)}</span>` : '–'}</dd></div>
      <div title="Binance'te long hesapların short hesaplara oranı; yüzde, long olan hesapların payı"><dt>Binance long/short</dt><dd>${ratio(p?.longShortAccounts.at(-1)?.value)}</dd></div>
      <div title="Binance'te en büyük hesapların long/short oranı, pozisyon büyüklüğüne göre; yüzde, long payı"><dt>Binance büyük hesaplar</dt><dd>${ratio(p?.longShortTop.at(-1)?.value)}</dd></div>
      <div title="Binance'te piyasa emriyle alımın satıma oranı, son dönem; yüzde, alıcıların payı"><dt>Binance alıcı/satıcı</dt><dd>${ratio(p?.takerBuySell.at(-1)?.value)}</dd></div>`;
    if (html !== this.venueHtml) el.innerHTML = this.venueHtml = html;
  }

  /** The same request as the chart's, so that its answer is shared and the exchange is asked once. */
  private async loadPositions() {
    const symbol = this.symbol;
    if (!symbol || document.hidden) return;
    try {
      const data = await positioning(symbol, this.timeframe());
      if (symbol === this.symbol) { this.positions = { symbol, data }; Object.assign(binancePos, { symbol, data }); }
    } catch { /* the boxes keep what they have */ }
    this.renderVenue();
  }

  /** Walls of the selected pair as a small book: asks on top, bids below, bars to scale. */
  private renderLadder() {
    const ladder = $('ladder');
    const meta = $('book-meta');
    const coverage = this.market.coverage.get(this.symbol);
    if (coverage === undefined && this.market.coverage.size === 0) {
      meta.textContent = t('syncing');
      ladder.innerHTML = `<p class="empty-note">${t('Order books are syncing after startup. Walls appear within a minute.')}</p>`;
      return;
    }
    if (coverage === undefined) {
      meta.textContent = t('not tracked');
      ladder.innerHTML = `<p class="empty-note">${t('Live order books are kept for the 60 most traded pairs. This one is outside that list right now.')}</p>`;
      return;
    }
    meta.textContent = coverage < 5 ? t('book known within ±{n}%', { n: coverage }) : t('walls within 5%');
    const walls = [...this.market.wallsFor(this.symbol)].sort((a, b) => b.price - a.price);
    if (!walls.length) {
      ladder.innerHTML = `<p class="empty-note">${t('No walls within 5% of the price right now.')}</p>`;
      return;
    }
    const max = Math.max(...walls.map((w) => w.size));
    const nearest = this.market.nearestWall(this.symbol);
    ladder.innerHTML = walls
      .map((w) => {
        const side = w.side === 'BID' ? 'bid' : 'ask';
        const title = t('standing {age}, eaten in {eat}', { age: age(w.age), eat: eatTime(w.eatMinutes) });
        return `<div class="rung ${side}${w === nearest ? ' near' : ''}" title="${title}">
          <span class="${side === 'bid' ? 'up' : 'down'}">${side === 'bid' ? t('Bid') : t('Ask')}</span>
          <span class="bar" style="width:${((w.size / max) * 100).toFixed(1)}%"></span>
          <span>${px(w.price)}</span>
          <span class="dim">${usd(w.size)}</span>
          <span class="dist">${pct(w.distance, 2)}</span>
        </div>`;
      })
      .join('');
  }

  private fill(r: SymbolMetrics) {
    $('ins-sym').textContent = base(r.symbol);
    $('ins-name').textContent = t('{symbol}, Binance perpetual', { symbol: r.symbol });
    $('ins-price').textContent = px(r.price);
    const change = $('ins-chg');
    change.textContent = `${pct(r.ch24h)} ${t('24h')}`;
    change.className = `ins-chg ${tone(r.ch24h)}`;

    $('ins-moves').innerHTML = (
      [
        [t('5m'), r.ch5m],
        [t('15m'), r.ch15m],
        [t('1h'), r.ch1h],
      ] as Array<[string, number | null]>
    )
      .map(([label, value]) => `<span><em>${label}</em><b class="${tone(value)}">${pct(value)}</b></span>`)
      .join('');

    $('tags').innerHTML = highlights(r, this.market.nearestWall(r.symbol))
      .map(([cls, label]) => `<span class="tag ${cls}">${label}</span>`)
      .join('');

    $('rng-lo').textContent = px(r.low24h);
    $('rng-hi').textContent = px(r.high24h);
    const span = (r.high24h ?? 0) - (r.low24h ?? 0);
    const position = span > 0 ? ((r.price - r.low24h!) / span) * 100 : 50;
    $('rng-mark').style.left = `${Math.min(100, Math.max(0, position))}%`;

    const funding = $('ins-fund');
    const hours = this.market.gaps.get(r.symbol)?.homeHours;
    funding.textContent = pct(r.funding, 4) + (hours && r.funding !== null ? ` ${t('/{n}h', { n: hours })}` : '');
    funding.className = r.funding !== null && Math.abs(r.funding) >= RULES.funding ? 'hot' : '';
    $('ins-fund-t').textContent = countdown(r.nextFunding);

    $('ins-oi').textContent = usd(r.oi);
    const oi = $('ins-oi15');
    oi.textContent = r.oiCh15m === null ? t('warming up') : `${pct(r.oiCh15m, 1)} ${t('15m')}`;
    oi.className = `sub ${tone(r.oiCh15m, 0.1)}`;

    $('ins-vol').textContent = usd(r.vol24h);
    const surge = $('ins-volx');
    surge.textContent = r.surge === null ? t('warming up') : t('{v}× the hourly pace', { v: r.surge.toFixed(1) });
    surge.className = `sub${(r.surge ?? 0) >= RULES.surge ? ' hot' : ''}`;
  }
}
