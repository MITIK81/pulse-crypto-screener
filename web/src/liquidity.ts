// "Likidite" view: where resting orders and stops probably sit around each busy pair, and the
// nearest of those levels above and below price as targets.
// Sources: untaken swing highs/lows (stops of the other side rest past them; equal highs/lows
// count as stronger), estimated liquidation prices of positions opened at the last swing
// (25x/50x/100x, a rough model, not exchange data) and the order book walls Pulse tracks.

import { candles } from './api';
import { atr, type Bar } from './indicators';
import type { Market } from './market';
import { load, save } from './storage';

export interface LiqLevel {
  price: number;
  side: 'up' | 'down';
  kind: string;
  /** equal highs/lows in the cluster, or 1; walls and liquidations get their own weight */
  strength: number;
  /** percent from the current price, signed */
  distance: number;
}

const LEVERAGE = [25, 50, 100];

/** Untaken swing levels and estimated liquidations around the last close. Exported for tests. */
export function liquidityLevels(bars: Bar[], piv = 3): LiqLevel[] {
  if (bars.length < 30) return [];
  const price = bars[bars.length - 1].close;
  const a = atr(bars, 14);
  const tol = (a[a.length - 1] ?? price * 0.005) * 0.25;
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = piv; i < bars.length - piv; i++) {
    let hi = true, lo = true;
    for (let k = i - piv; k <= i + piv; k++) {
      if (k === i) continue;
      // a flat top counts once: ties lose only to the bars before
      if (k < i ? bars[k].high >= bars[i].high : bars[k].high > bars[i].high) hi = false;
      if (k < i ? bars[k].low <= bars[i].low : bars[k].low < bars[i].low) lo = false;
    }
    // still waiting: nothing after it has traded through
    if (hi && !bars.slice(i + 1).some((b) => b.high > bars[i].high)) highs.push(bars[i].high);
    if (lo && !bars.slice(i + 1).some((b) => b.low < bars[i].low)) lows.push(bars[i].low);
  }
  const cluster = (levels: number[], side: 'up' | 'down', name: string): LiqLevel[] => {
    const sorted = [...levels].sort((x, y) => x - y);
    const out: LiqLevel[] = [];
    for (const p of sorted) {
      const last = out[out.length - 1];
      if (last && Math.abs(p - last.price) <= tol) {
        last.strength++;
        last.price = side === 'up' ? Math.max(last.price, p) : Math.min(last.price, p);
      } else out.push({ price: p, side, kind: name, strength: 1, distance: 0 });
    }
    return out.map((l) => ({ ...l, kind: l.strength > 1 ? `Eşit ${side === 'up' ? 'tepe' : 'dip'} ×${l.strength}` : name }));
  };
  const levels = [...cluster(highs, 'up', 'Tepe'), ...cluster(lows, 'down', 'Dip')];

  // positions opened at the last swing low (longs) and high (shorts) of the recent window
  const recent = bars.slice(-60);
  const swingLow = Math.min(...recent.map((b) => b.low));
  const swingHigh = Math.max(...recent.map((b) => b.high));
  for (const lev of LEVERAGE) {
    levels.push({ price: swingLow * (1 - 1 / lev), side: 'down', kind: `Long lik. ${lev}x`, strength: 2, distance: 0 });
    levels.push({ price: swingHigh * (1 + 1 / lev), side: 'up', kind: `Short lik. ${lev}x`, strength: 2, distance: 0 });
  }
  return levels
    .filter((l) => (l.side === 'up' ? l.price > price : l.price < price))
    .map((l) => ({ ...l, distance: Math.round(((l.price / price - 1) * 100) * 100) / 100 }))
    .sort((x, y) => Math.abs(x.distance) - Math.abs(y.distance));
}

interface Row {
  symbol: string;
  price: number;
  up: LiqLevel[];
  down: LiqLevel[];
}

const TFS = ['15m', '1h', '4h'] as const;
const TF_LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s' };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));

export class LiquidityBoard {
  private readonly market: Market;
  private readonly open: (symbol: string, tf: string) => void;
  private readonly body = document.getElementById('lq-body')!;
  private readonly meta = document.getElementById('lq-meta')!;
  private readonly tfBar = document.getElementById('lq-tfs')!;
  private readonly countSel = document.getElementById('lq-count') as HTMLSelectElement;
  private readonly runBtn = document.getElementById('lq-run') as HTMLButtonElement;
  private rows: Row[] = [];
  private tf: string = load('lq.tf', '1h');
  private running = false;
  private lastRun = 0;
  private timer = 0;

  constructor(market: Market, open: (symbol: string, tf: string) => void) {
    this.market = market;
    this.open = open;
    this.countSel.value = String(load('lq.count', 40));
    this.countSel.addEventListener('change', () => { save('lq.count', Number(this.countSel.value)); void this.scan(); });
    this.runBtn.addEventListener('click', () => void this.scan());
    this.tfBar.innerHTML = TFS.map((tf) => `<button type="button" data-tf="${tf}">${TF_LABEL[tf]}</button>`).join('');
    this.tfBar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tf]');
      if (!b || b.dataset.tf === this.tf) return;
      this.tf = b.dataset.tf!;
      save('lq.tf', this.tf);
      void this.scan();
    });
    this.body.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('tr[data-sym]');
      if (row) this.open(row.dataset.sym!, this.tf);
    });
    this.market.wallsUpdated.on(() => this.lastRun && this.render());
    this.render();
  }

  setActive(on: boolean) {
    clearInterval(this.timer);
    if (!on) return;
    if (Date.now() - this.lastRun > 2 * 60_000) void this.scan();
    this.timer = window.setInterval(() => void this.scan(), 2 * 60_000);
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
      setTimeout(() => void this.scan(), 3_000);
      return;
    }
    this.running = true;
    this.runBtn.disabled = true;
    const rows: Row[] = [];
    for (let from = 0; from < symbols.length; from += 6) {
      await Promise.all(symbols.slice(from, from + 6).map(async (symbol) => {
        try {
          const bars = await candles(symbol, this.tf, 300);
          const levels = liquidityLevels(bars);
          rows.push({ symbol, price: bars[bars.length - 1].close, up: levels.filter((l) => l.side === 'up'), down: levels.filter((l) => l.side === 'down') });
        } catch {
          // left out of this round
        }
      }));
      this.meta.textContent = `Taranıyor… ${Math.min(from + 6, symbols.length)}/${symbols.length}`;
      await sleep(250);
    }
    const order = new Map(symbols.map((s, i) => [s, i]));
    this.rows = rows.sort((a, b) => order.get(a.symbol)! - order.get(b.symbol)!);
    this.lastRun = Date.now();
    this.running = false;
    this.runBtn.disabled = false;
    this.render();
  }

  private cell(l: LiqLevel | undefined) {
    if (!l) return '<td class="lq-c">—</td>';
    const strong = l.strength >= 2 ? ' strong' : '';
    return `<td class="lq-c${strong}"><b>${fmt(l.price)}</b><span class="lq-d ${l.side}">${l.distance > 0 ? '+' : ''}${l.distance.toFixed(2)}%</span><small>${l.kind}</small></td>`;
  }

  private render() {
    this.tfBar.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tf === this.tf)));
    if (!this.rows.length) {
      this.body.innerHTML = `<tr><td colspan="7" class="w3-empty">${this.running ? 'Taranıyor…' : 'Tarama başlıyor…'}</td></tr>`;
      return;
    }
    const time = new Date(this.lastRun).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    this.meta.textContent = `${this.rows.length} coin · ${TF_LABEL[this.tf]} grafik · son tarama ${time}`;
    this.body.innerHTML = this.rows.map((r) => {
      // a live order book wall, when Pulse is watching this pair's book
      const walls = this.market.wallsFor(r.symbol);
      const ask = walls.filter((w) => w.side === 'ASK').sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance))[0];
      const bid = walls.filter((w) => w.side === 'BID').sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance))[0];
      const wall = [ask && `▲ ${fmt(ask.price)} (+${ask.distance.toFixed(2)}%)`, bid && `▼ ${fmt(bid.price)} (${bid.distance.toFixed(2)}%)`].filter(Boolean).join('<br>') || '—';
      // the nearer of the two first targets is where price is most likely drawn next
      const next = r.up[0] && r.down[0] ? (Math.abs(r.up[0].distance) <= Math.abs(r.down[0].distance) ? r.up[0] : r.down[0]) : r.up[0] ?? r.down[0];
      return `<tr data-sym="${r.symbol}">
        <td class="w3-sym">${r.symbol.replace(/USDT$/, '')}<small class="lq-p">${fmt(r.price)}</small></td>
        <td class="lq-next">${next ? `<span class="lq-d ${next.side}">${next.side === 'up' ? '▲' : '▼'} ${fmt(next.price)}</span>` : '—'}</td>
        ${this.cell(r.up[0])}${this.cell(r.up[1])}${this.cell(r.down[0])}${this.cell(r.down[1])}
        <td class="lq-wall">${wall}</td>
      </tr>`;
    }).join('');
  }
}
