// Hacim ayak izi / footprint (16.12, user's request). Every trade of the pair on screen is heard live
// (Binance aggTrade stream, or Gate.io futures.trades while Pulse runs on Gate) and binned per candle
// and per price row into buyer-initiated and seller-initiated USDT. Candle data has none of this, so
// only candles from the moment the chart opened fill in; changing pair or interval starts afresh.

export interface Trade { t: number; price: number; usdt: number; buy: boolean }
export interface FpRow { price: number; buy: number; sell: number }
export interface FpCandle { time: number; rows: Map<number, FpRow>; buy: number; sell: number; partial: boolean }

/** a round row height giving about `rows` rows over a typical candle range */
export function rowStep(avgRange: number, rows = 10): number {
  const raw = avgRange / rows;
  if (!(raw > 0)) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const m = raw / pow;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * pow;
}

/** adds one trade to its candle (interval in seconds) and price row */
export function addTrade(candles: Map<number, FpCandle>, tr: Trade, interval: number, step: number, partial = false) {
  const time = Math.floor(tr.t / 1000 / interval) * interval;
  let c = candles.get(time);
  if (!c) candles.set(time, (c = { time, rows: new Map(), buy: 0, sell: 0, partial }));
  const price = Math.floor(tr.price / step) * step;
  let r = c.rows.get(price);
  if (!r) c.rows.set(price, (r = { price, buy: 0, sell: 0 }));
  if (tr.buy) { r.buy += tr.usdt; c.buy += tr.usdt; } else { r.sell += tr.usdt; c.sell += tr.usdt; }
}

/** buy imbalance: a row's buys ≥ 3× the sells one row below (diagonal, as footprints read it); and the reverse */
export function imbalances(c: FpCandle, step: number, ratio = 3) {
  const out = new Map<number, 'buy' | 'sell'>();
  for (const r of c.rows.values()) {
    const below = c.rows.get(Math.round((r.price - step) / step) * step);
    const above = c.rows.get(Math.round((r.price + step) / step) * step);
    if (r.buy > 0 && r.buy >= ratio * Math.max(below?.sell ?? 0, 1)) out.set(r.price, 'buy');
    else if (r.sell > 0 && r.sell >= ratio * Math.max(above?.buy ?? 0, 1)) out.set(r.price, 'sell');
  }
  return out;
}

export class FootprintFeed {
  readonly candles = new Map<number, FpCandle>();
  readonly started = Date.now();
  /** the last large single trades; `large` is what counts as large for this pair, in USDT */
  readonly big: Trade[] = [];
  large = Infinity;
  private ws: WebSocket | null = null;
  private closed = false;
  status = 'bağlanıyor…';
  readonly symbol: string;
  readonly interval: number;
  readonly step: number;

  constructor(symbol: string, interval: number, step: number) {
    this.symbol = symbol;
    this.interval = interval;
    this.step = step;
    void this.open();
  }

  private add(tr: Trade) {
    if (tr.usdt >= this.large) { this.big.push(tr); if (this.big.length > 40) this.big.shift(); }
    // a candle that opened before the chart did is missing its first trades
    addTrade(this.candles, tr, this.interval, this.step, Math.floor(tr.t / 1000 / this.interval) * this.interval * 1000 < this.started);
    // keep the last 30 candles
    if (this.candles.size > 30) this.candles.delete(Math.min(...this.candles.keys()));
  }

  private async open() {
    const gate = await import('./lite/gate');
    if (this.closed) return;
    if (gate.source.name === 'gate') {
      const contract = this.symbol.replace(/USDT$/, '_USDT');
      let mult = 1;
      try {
        const r = await fetch(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${contract}`);
        mult = Number((await r.json()).quanto_multiplier) || 1;
      } catch { /* sizes stay in contracts */ }
      if (this.closed) return;
      const ws = this.ws = new WebSocket('wss://fx-ws.gateio.ws/v4/ws/usdt');
      ws.onopen = () => { this.status = 'Gate.io işlemleri dinleniyor'; ws.send(JSON.stringify({ time: Math.floor(Date.now() / 1000), channel: 'futures.trades', event: 'subscribe', payload: [contract] })); };
      ws.onmessage = (e) => {
        const m = JSON.parse(String(e.data));
        if (m.channel !== 'futures.trades' || m.event !== 'update') return;
        for (const t of m.result as Array<{ size: number; price: string; create_time_ms: number }>) {
          const price = Number(t.price);
          this.add({ t: t.create_time_ms, price, usdt: Math.abs(t.size) * mult * price, buy: t.size > 0 });
        }
      };
    } else {
      const ws = this.ws = new WebSocket(`wss://fstream.binance.com/ws/${this.symbol.toLowerCase()}@aggTrade`);
      ws.onopen = () => { this.status = 'Binance işlemleri dinleniyor'; };
      ws.onmessage = (e) => {
        const m = JSON.parse(String(e.data)) as { p: string; q: string; m: boolean; T: number };
        const price = Number(m.p);
        // m = the buyer was the maker, so the aggressor sold
        this.add({ t: m.T, price, usdt: Number(m.q) * price, buy: !m.m });
      };
    }
    if (this.ws) {
      this.ws.onclose = () => { if (!this.closed) { this.status = 'bağlantı koptu, yeniden deneniyor…'; setTimeout(() => void this.open(), 5_000); } };
      this.ws.onerror = () => { this.status = 'bağlantı hatası'; };
    }
  }

  close() {
    this.closed = true;
    this.ws?.close();
  }
}
