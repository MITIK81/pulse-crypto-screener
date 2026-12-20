import { base, hms, usd } from './format';
import { t } from './i18n';
import type { Market } from './market';
import { RULES } from './screener';
import { adviseLiq, LIQ_RULE } from './liq-advice';

const WINDOW_MS = 5 * 60_000;
const VISIBLE = 14;

const $ = (id: string) => document.getElementById(id)!;

export class LiquidationsPanel {
  private readonly market: Market;
  private readonly selected: () => string | null;

  constructor(market: Market, selected: () => string | null = () => null) {
    this.market = market;
    this.selected = selected;
    market.snapshot.on(() => this.render(new Set()));
    market.newLiquidations.on((items) => this.render(new Set(items)));
    // the 5 minute totals have to decay even when nothing new arrives
    setInterval(() => this.renderTotals(), 5_000);
  }

  private render(fresh: Set<object>) {
    const items = this.market.liquidations.slice(0, VISIBLE);
    const max = Math.max(1, ...items.map((l) => l.price * l.quantity));
    $('liqs').innerHTML = items
      .map((l) => {
        const value = l.price * l.quantity;
        const side = l.side === 'LONG' ? 'long' : 'short';
        return `<li class="liq-row ${side}${fresh.has(l) ? ' enter' : ''}">
          <time>${hms(l.time)}</time><span class="s">${base(l.symbol)}</span>
          <span class="${l.side === 'LONG' ? 'down' : 'up'}">${l.side === 'LONG' ? t('Long') : t('Short')}</span>
          <span class="v"><i style="width:${Math.max(2, Math.round((value / max) * 36))}px"></i><span class="${value >= RULES.bigLiquidations ? 'strong' : 'dim'}">${usd(value)}</span></span>
        </li>`;
      })
      .join('');
    if (!items.length) $('liqs').innerHTML = `<li class="empty-note">${t('No liquidations yet.')}</li>`;
    this.renderTotals();
  }

  private renderTotals() {
    const since = Date.now() - WINDOW_MS;
    let longs = 0;
    let shorts = 0;
    for (const l of this.market.liquidations) {
      if (l.time < since) continue;
      if (l.side === 'LONG') longs += l.price * l.quantity;
      else shorts += l.price * l.quantity;
    }
    $('liq-l').textContent = t('Longs {v}', { v: usd(longs) });
    $('liq-s').textContent = t('Shorts {v}', { v: usd(shorts) });
    $('liq-lb').style.flexGrow = String(longs || 1);
    $('liq-sb').style.flexGrow = String(shorts || 1);
    this.renderAdvice(since, longs, shorts);
  }

  /** Likidasyon kartı: the market as a whole (BTC's 5 minute move) and the open pair. */
  private renderAdvice(since: number, longs: number, shorts: number) {
    let el = document.getElementById('liq-card');
    if (!el) {
      el = document.createElement('div');
      el.id = 'liq-card';
      el.className = 'liq-card';
      el.title = 'Tıkla: küçült / büyüt';
      el.addEventListener('click', () => el!.classList.toggle('mini'));
      $('liqs').before(el);
    }
    const market = adviseLiq(longs, shorts, this.market.rows.get('BTCUSDT')?.ch5m ?? null, LIQ_RULE.calmMarket);
    let sym: string | null = null;
    try { sym = this.selected(); } catch { sym = null; }
    let coin = '';
    if (sym) {
      let l = 0, s = 0;
      for (const q of this.market.liquidations) {
        if (q.time < since || q.symbol !== sym) continue;
        if (q.side === 'LONG') l += q.price * q.quantity; else s += q.price * q.quantity;
      }
      const a = adviseLiq(l, s, this.market.rows.get(sym)?.ch5m ?? null, LIQ_RULE.calmCoin);
      coin = `<div class="lc-row"><span class="lc-k">${base(sym)}</span><b class="lc-v ${a.tone}">${a.title}</b><div class="lc-t">${a.text}</div></div>`;
    }
    el.innerHTML = `<div class="lc-row"><span class="lc-k">Piyasa</span><b class="lc-v ${market.tone}">${market.title}</b><div class="lc-t">${market.text}</div></div>${coin}<div class="lc-foot">son 5 dk · tavsiye değildir</div>`;
  }
}
