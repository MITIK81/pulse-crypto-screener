// The Sinyaller tab without a server: every signal the tape raises is kept in this browser
// (localStorage, last 30 days, at most 3000), and the price is sampled 5 minutes, 15 minutes and
// an hour later from the live feed. A horizon that passes while Pulse is closed stays unmeasured
// ("–"), exactly as the server version shows a gap when it was not running.

import type { Market } from '../market';
import { load, save } from '../storage';
import type { OutcomeStats, Signal, SignalType, TapeItem } from '../types';

const KEY = 'sig.log';
const KEEP_MS = 30 * 86_400_000;
const MAX = 3000;
/** The same pair, kind and direction within this window is one event, not several. */
const SAME_MS = 5 * 60_000;
/** A horizon is measured if Pulse sees the price within this long after it. */
const GRACE_MS = 3 * 60_000;
const HORIZONS: Array<[keyof Pick<Signal, 'ret5m' | 'ret15m' | 'ret1h'>, number, string]> = [
  ['ret5m', 5 * 60_000, '5m'],
  ['ret15m', 15 * 60_000, '15m'],
  ['ret1h', 60 * 60_000, '1h'],
];

const LABELS: Record<string, string> = {
  'PUMP|1': 'Pump (yükseliş)',
  'DUMP|-1': 'Dump (düşüş)',
  'VOLUME|0': 'Hacim patlaması',
  'OPEN_INTEREST|1': 'OI artışı',
  'OPEN_INTEREST|-1': 'OI düşüşü',
  'LIQUIDATIONS|-1': 'Long likidasyonu',
  'LIQUIDATIONS|1': 'Short likidasyonu',
};

/** Tape kind → signal type and the way it points. */
export function fromTape(item: TapeItem, id: number): Signal | null {
  const map: Record<string, [SignalType, number]> = {
    PUMP_1M: ['PUMP', 1], PUMP_5M: ['PUMP', 1], DUMP_1M: ['DUMP', -1], DUMP_5M: ['DUMP', -1],
    VOLUME: ['VOLUME', 0], OI_UP: ['OPEN_INTEREST', 1], OI_DOWN: ['OPEN_INTEREST', -1],
    LIQ_LONGS: ['LIQUIDATIONS', -1], LIQ_SHORTS: ['LIQUIDATIONS', 1],
  };
  const m = map[item.kind];
  if (!m) return null;
  return {
    id, type: m[0], direction: m[1], symbol: item.symbol, time: item.time, price: item.price,
    value: Math.abs(item.value), title: `${item.symbol} ${item.kind}`, detail: '', ret5m: null, ret15m: null, ret1h: null,
  };
}

/** Average move and share of higher prices per signal kind, over the last `days`. */
export function outcomeStats(signals: Signal[], days: number, now = Date.now()): OutcomeStats[] {
  const since = now - days * 86_400_000;
  const groups = new Map<string, Signal[]>();
  for (const s of signals) {
    if (s.time < since) continue;
    const k = `${s.type}|${s.direction}`;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  return [...groups.entries()].map(([k, list]) => ({
    type: list[0].type,
    direction: list[0].direction,
    label: LABELS[k] ?? k,
    horizons: HORIZONS.map(([field, , horizon]) => {
      const values = list.map((s) => s[field]).filter((v): v is number => v !== null);
      return {
        horizon,
        n: values.length,
        avg: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
        upShare: values.length ? values.filter((v) => v > 0).length / values.length : null,
      };
    }),
  }));
}

/** The running log, for api.ts to answer the Sinyaller tab from. */
export const signalLogRef: { log: SignalLog | null } = { log: null };

export class SignalLog {
  private signals: Signal[];
  private readonly market: Market;

  constructor(market: Market) {
    this.market = market;
    signalLogRef.log = this;
    this.signals = load<Signal[]>(KEY, []).filter((s) => s.time > Date.now() - KEEP_MS);
    market.newTape.on((items) => this.add(items));
    setInterval(() => this.measure(), 20_000);
    // the stored history goes to the tab as soon as the page is up
    setTimeout(() => market.apply({ type: 'signals', items: this.recent() }), 0);
  }

  recent(limit = 100) {
    return this.signals.slice(0, limit);
  }

  stats(days: number) {
    return outcomeStats(this.signals, days);
  }

  private add(items: TapeItem[]) {
    const fresh: Signal[] = [];
    for (const item of items) {
      const s = fromTape(item, item.time * 10 + Math.floor(Math.random() * 10));
      if (!s) continue;
      const dup = this.signals.some((o) => o.symbol === s.symbol && o.type === s.type && o.direction === s.direction && Math.abs(o.time - s.time) < SAME_MS);
      if (dup) continue;
      this.signals.unshift(s);
      fresh.push(s);
    }
    if (!fresh.length) return;
    this.signals = this.signals.slice(0, MAX);
    save(KEY, this.signals);
    this.market.apply({ type: 'signals', items: fresh });
  }

  private measure() {
    const now = Date.now();
    const done: Signal[] = [];
    for (const s of this.signals) {
      if (s.time < now - HORIZONS[2][1] - GRACE_MS) break; // newest first: the rest are older
      let changed = false;
      for (const [field, ms] of HORIZONS) {
        if (s[field] !== null || now < s.time + ms || now > s.time + ms + GRACE_MS) continue;
        const price = this.market.rows.get(s.symbol)?.price;
        if (!price || !s.price) continue;
        s[field] = ((price - s.price) / s.price) * 100;
        changed = true;
      }
      if (changed) done.push(s);
    }
    if (!done.length) return;
    save(KEY, this.signals);
    this.market.apply({ type: 'outcomes', items: done.map((s) => ({ ...s })) });
  }
}
