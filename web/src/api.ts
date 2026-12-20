import { connect, type Market } from './market';
import type { CandleDto, Liquidation, OutcomeStats, Positioning, SetupBoard, Signal, SymbolMetrics, TapeItem, TelegramLinks, VenueGap, Wall } from './types';

/**
 * Built as the standalone demo: no Pulse server, the page talks to the exchanges itself. Set at
 * build time, so the normal build drops the demo's code entirely.
 */
export const STANDALONE = import.meta.env.VITE_STANDALONE === '1';

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

// ---------- Binance request guard ----------
// Many scanners (3. Dalga, Setup/AL-SAT/EW/çoklu onay alarms, Karne) ask for the same candles.
// All of them go through here: at most 3 requests at a time, spaced out, the same candles shared
// for a short while, and on 418/429 (Binance's rate-limit ban) every request waits it out.
let active = 0;
let lastStart = 0;
let pausedUntil = 0;
const queue: Array<() => void> = [];
// Binance allows 2400 weight a minute per IP; the live feed (depth, open interest, history) uses
// roughly 600 of it, so the scanners together get at most WEIGHT_BUDGET a minute.
const WEIGHT_BUDGET = 900;
const spent: Array<{ at: number; w: number }> = [];
const usedWeight = () => {
  const cut = Date.now() - 60_000;
  while (spent.length && spent[0].at < cut) spent.shift();
  return spent.reduce((a, x) => a + x.w, 0);
};
const klineWeight = (limit: number) => (limit < 100 ? 1 : limit < 500 ? 2 : limit <= 1000 ? 5 : 10);
const pump = () => {
  while (active < 2 && queue.length) {
    active++;
    queue.shift()!();
  }
};
export function binancePaused(): number { return Math.max(0, pausedUntil - Date.now()); }
async function guarded<T>(task: () => Promise<T>, weight = 1): Promise<T> {
  await new Promise<void>((resolve) => { queue.push(resolve); pump(); });
  try {
    for (;;) {
      let wait = Math.max(pausedUntil - Date.now(), lastStart + 250 - Date.now());
      if (wait <= 0 && usedWeight() + weight > WEIGHT_BUDGET) wait = Math.max(500, spent[0].at + 60_000 - Date.now());
      if (wait <= 0) break;
      await new Promise((r) => setTimeout(r, wait));
    }
    lastStart = Date.now();
    spent.push({ at: lastStart, w: weight });
    try {
      return await task();
    } catch (e) {
      const m = /HTTP (418|429)/.exec(String(e));
      if (m) pausedUntil = Date.now() + (m[1] === '418' ? 15 * 60_000 : 2 * 60_000);
      throw e;
    }
  } finally {
    active--;
    pump();
  }
}
const TTL: Record<string, number> = { '1m': 20_000, '5m': 30_000, '15m': 60_000 };
const candleCache = new Map<string, { at: number; data: CandleDto[] }>();
const candleFlight = new Map<string, Promise<CandleDto[]>>();

// Candle store (17.12, user: "verileri program içinde tutup tekrar istek atmasın"): candles live in memory and in
// IndexedDB, so a reload reuses them; once a series is known only the newest candles are fetched and merged.
const SEC: Record<string, number> = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14400, '1d': 86400 };
const IDB = 'fettah-candles';
let idb: Promise<IDBDatabase | null> | null = null;
function store(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  idb ??= new Promise((res) => {
    const r = indexedDB.open(IDB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('c');
    r.onsuccess = () => res(r.result);
    r.onerror = () => res(null);
  });
  return idb;
}
const stored = new Map<string, Promise<{ at: number; data: CandleDto[] } | undefined>>();
function readStored(key: string) {
  let p = stored.get(key);
  if (!p) {
    p = store().then((db) => (db ? new Promise((res) => {
      const r = db.transaction('c').objectStore('c').get(key);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(undefined);
    }) : undefined));
    stored.set(key, p);
  }
  return p;
}
const dirty = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | 0 = 0;
function persist(key: string) {
  dirty.add(key);
  if (flushTimer) return;
  flushTimer = setTimeout(async () => {
    flushTimer = 0;
    const db = await store(); if (!db) return;
    const tx = db.transaction('c', 'readwrite'), os = tx.objectStore('c');
    for (const k of dirty) { const v = candleCache.get(k); if (v) os.put({ at: v.at, data: v.data.slice(-1500) }, k); }
    dirty.clear();
  }, 3000);
}
function merge(old: CandleDto[], fresh: CandleDto[]): CandleDto[] {
  if (!fresh.length) return old;
  const first = fresh[0].time, out = old.filter((c) => c.time < first);
  return [...out, ...fresh].slice(-1500);
}

/** Chart history, oldest first. Shared between callers for a short while (see TTL). */
export async function candles(symbol: string, interval: string, limit: number, needBuy = false): Promise<CandleDto[]> {
  if (!STANDALONE) return rawCandles(symbol, interval, limit);
  const key = `${symbol}|${interval}`;
  const ttl = TTL[interval] ?? 120_000;
  let hit = candleCache.get(key);
  if (!hit) { const s = await readStored(key); if (s && s.data?.length) { hit = s; candleCache.set(key, s); } }
  // series kept since before 18.12 lack the buyers' share: whoever needs it has the series downloaded afresh once
  const old = needBuy && hit && hit.data.length > 1 && hit.data[Math.max(0, hit.data.length - Math.min(limit, 400))].buy === undefined && (await import('./lite/gate')).source.name !== 'gate';
  if (!old && hit && Date.now() - hit.at < ttl && hit.data.length >= limit) return hit.data.slice(-limit);
  // known series: fetch only the candles since the last one we have (plus the last one, which may have changed)
  const sec = SEC[interval], last = hit?.data.at(-1);
  const missing = last && sec ? Math.ceil((Date.now() / 1000 - (last.time as number)) / sec) + 2 : Infinity;
  const topUp = !old && hit && hit.data.length >= limit && missing <= 99;
  // 15m/1h/4h are what the scanners use: one 1000-candle download serves all of them
  const fetchLimit = topUp ? Math.max(5, missing) : ['15m', '1h', '4h'].includes(interval) && limit <= 1000 ? 1000 : limit;
  const flightKey = `${key}|${fetchLimit}`;
  let p = candleFlight.get(flightKey);
  if (!p) {
    p = guarded(() => rawCandles(symbol, interval, fetchLimit), klineWeight(fetchLimit)).finally(() => candleFlight.delete(flightKey));
    candleFlight.set(flightKey, p);
  }
  const got = await p;
  const prev = candleCache.get(key);
  const data = topUp && prev ? merge(prev.data, got) : got;
  if (!prev || data.length >= prev.data.length || Date.now() - prev.at >= ttl) { candleCache.set(key, { at: Date.now(), data }); persist(key); }
  if (candleCache.size > 600) candleCache.delete(candleCache.keys().next().value!);
  if (data.length > limit) return data.slice(-limit);
  return data;
}

/** Long history for back-tests (17.12): pages of 1500 closed-or-not candles back in time via endTime, through the guarded queue. */
export async function historyCandles(symbol: string, interval: string, total: number): Promise<CandleDto[]> {
  const gate = await import('./lite/gate');
  if (gate.source.name !== 'gate') {
    try { return await binanceHistory(symbol, interval, total); } catch { /* Binance REST out of reach: Gate below */ }
  }
  {
    // Binance out of reach: same history from Gate.io futures
    let out: CandleDto[] = [], to = Math.floor(Date.now() / 1000);
    while (out.length < total) {
      const page = await guarded(() => gate.gateHistoryPage(symbol, interval, to, Math.min(1999, total - out.length)), 5);
      if (!page.length) break;
      out = [...page.map((c) => ({ time: c.openTime / 1000, open: c.open, high: c.high, low: c.low, close: c.close, volume: Math.round(c.quoteVolume) })), ...out];
      to = page[0].openTime / 1000 - 1;
      if (page.length < 50) break;
    }
    return out.slice(-total);
  }
}

async function binanceHistory(symbol: string, interval: string, total: number): Promise<CandleDto[]> {
  const { BINANCE_REST, klineToCandle } = await import('./lite/feed');
  type K = Parameters<typeof klineToCandle>[0];
  let out: CandleDto[] = [], end: number | null = null;
  while (out.length < total) {
    const lim = Math.min(1500, total - out.length);
    const url: string = `${BINANCE_REST}/fapi/v1/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${lim}${end !== null ? `&endTime=${end}` : ''}`;
    const kl: K[] = await guarded<K[]>(() => getJson<K[]>(url), klineWeight(lim));
    if (!kl.length) break;
    const cs: CandleDto[] = kl.map((k: K) => { const c = klineToCandle(k); return { time: c.openTime / 1000, open: c.open, high: c.high, low: c.low, close: c.close, volume: Math.round(c.quoteVolume) }; });
    out = [...cs, ...out];
    end = cs[0].time * 1000 - 1;
    if (kl.length < lim) break;
  }
  return out;
}

/** uncached: the live chart polls its last candles with it (16.12, canlı hacim) */
export async function rawCandles(symbol: string, interval: string, limit: number): Promise<CandleDto[]> {
  if (!STANDALONE) return getJson(`/api/candles?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${limit}`);
  // Binance USDT-M Futures only, no other exchange as a fallback
  const { BINANCE_REST, klineToCandle } = await import('./lite/feed');
  const gate = await import('./lite/gate');
  if (gate.source.name === 'gate') {
    // Binance is out of reach for now and the feed runs on Gate.io: chart history from there too
    const cs = await gate.gateCandles(symbol, interval, limit);
    return cs.map((c) => ({ time: c.openTime / 1000, open: c.open, high: c.high, low: c.low, close: c.close, volume: Math.round(c.quoteVolume) }));
  }
  {
    const klines = await getJson<Parameters<typeof klineToCandle>[0][]>(
      `${BINANCE_REST}/fapi/v1/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${limit}`,
    );
    return klines.map((k) => {
      const c = klineToCandle(k);
      return { time: c.openTime / 1000, open: c.open, high: c.high, low: c.low, close: c.close, volume: Math.round(c.quoteVolume), buy: Math.round(Number((k as unknown[])[10])) };
    });
  }
}

/** The exchange publishes these statistics from 5 minutes up; a 1-minute chart uses the finest. */
const STATISTIC_PERIOD: Record<string, string> = { '1m': '5m', '5m': '5m', '15m': '15m', '1h': '1h', '4h': '4h', '1d': '1d' };

/** Open interest, long/short ratios and funding over time, for the panes under the chart. */
const posCache = new Map<string, { at: number; data: Positioning }>();
export async function positioning(symbol: string, interval: string, limit = 500): Promise<Positioning> {
  const period = STATISTIC_PERIOD[interval] ?? '5m';
  if (!STANDALONE) return getJson(`/api/positioning?symbol=${encodeURIComponent(symbol)}&period=${period}&limit=${limit}`);
  const key = `${symbol}|${period}|${limit}`;
  const hit = posCache.get(key);
  if (hit && Date.now() - hit.at < 120_000) return hit.data;
  const data = await guarded(async () => (await import('./lite/positioning')).positioningFromBinance(symbol, period, limit), 6);
  posCache.set(key, { at: Date.now(), data });
  if (posCache.size > 400) posCache.delete(posCache.keys().next().value!);
  return data;
}

/** Binance against Bybit, pair by pair. */
export async function compare(market: Market): Promise<VenueGap[]> {
  if (!STANDALONE) return getJson('/api/compare');
  return (await import('./lite/compare')).compareWithBybit(market);
}

/** Stored signals, newest first. The demo has no server to store them. */
export async function signalHistory(limit: number): Promise<Signal[]> {
  return STANDALONE ? (await import('./lite/signal-log')).signalLogRef.log?.recent(limit) ?? [] : getJson(`/api/signals?limit=${limit}`);
}

export async function setupBoard(): Promise<SetupBoard> {
  return STANDALONE ? (await import('./lite/setup-board')).localSetupBoard() : getJson('/api/setups');
}

/** The bot and the channel the site may link to; the demo has neither. */
export async function telegramLinks(): Promise<TelegramLinks> {
  return STANDALONE ? { bot: '', channel: '' } : getJson('/api/links');
}

export async function signalStats(days: number): Promise<OutcomeStats[]> {
  return STANDALONE ? (await import('./lite/signal-log')).signalLogRef.log?.stats(days) ?? [] : getJson(`/api/signals/stats?days=${days}`);
}

/**
 * Starts the market feed: the backend's stream, or in the demo the browser's own connection to
 * Binance. Resolves once the feed is running; rejects when the demo cannot reach the exchange.
 */
export async function startFeed(market: Market, keepInBackground?: () => boolean): Promise<void> {
  if (STANDALONE) {
    const { BrowserFeed } = await import('./lite/feed');
    await new BrowserFeed(market).start();
    return;
  }
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  connect(market, `${scheme}://${location.host}/ws/market`, keepInBackground);
}

/** What GET /api/summary answers: the landing's share of the stream (dev.pulse.api.SummaryController). */
export interface Summary {
  ts: number;
  rows: Array<Pick<SymbolMetrics, 'symbol' | 'price' | 'ch5m' | 'ch24h' | 'vol24h'>>;
  liquidations: Liquidation[];
  walls: { ts: number; walls: Wall[]; coverage: Record<string, number> };
  signals: Signal[];
  tape: TapeItem[];
  /** Two hours of the pairs the events name, for the phone feed's cards. */
  sparklines: Record<string, number[]>;
}

/** How often the landing asks; the server rebuilds the answer at most every 2 seconds. */
export const SUMMARY_MS = 5_000;

/** A summary fed to the market as the stream messages it stands for. */
export function applySummary(market: Market, summary: Summary) {
  const rows = summary.rows.map((row): SymbolMetrics => ({
    ch1m: null, ch15m: null, ch1h: null, high24h: null, low24h: null, surge: null, natr: null,
    funding: null, nextFunding: null, oi: null, oiCh15m: null, liq5m: 0, ...row,
  }));
  market.apply({ type: 'snapshot', ts: summary.ts, rows, liquidations: summary.liquidations });
  market.apply({ type: 'walls', ...summary.walls });
  market.apply({ type: 'signals', items: summary.signals });
  // a signal already shown gets its outcome once the hour has passed
  market.apply({ type: 'outcomes', items: summary.signals });
  market.apply({ type: 'tape', items: summary.tape });
  if (summary.sparklines && Object.keys(summary.sparklines).length) market.apply({ type: 'sparklines', series: summary.sparklines });
}

/**
 * A poll of /api/summary while the tab is visible, instead of the full stream: the landing, and
 * the phone's live feed, need a fraction of it (loadtest/REPORT.md: the stream is ~40 KB/s, on a
 * phone's mobile data that is 140 MB an hour). `ready` settles after the first answer; `stop`
 * ends the polling, for when the full terminal takes over with the stream.
 */
export function pollSummary(market: Market): { ready: Promise<void>; stop(): void } {
  let stopped = false;
  const poll = async () => {
    if (stopped) return;
    try {
      const summary = await getJson<Summary>('/api/summary');
      // an answer that arrives after the stream took over must not roll its fresher data back
      if (stopped) return;
      applySummary(market, summary);
      market.setConnection('live');
    } catch {
      if (!stopped) market.setConnection('reconnecting');
    }
  };
  const timer = setInterval(() => {
    if (!document.hidden) void poll();
  }, SUMMARY_MS);
  // back from another tab: catch up now instead of at the next tick
  const onVisible = () => {
    if (!document.hidden) void poll();
  };
  document.addEventListener('visibilitychange', onVisible);
  return {
    ready: poll(),
    stop() {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}

/** The landing's feed: the summary on the server, the demo's own feed without one. */
export async function startSummary(market: Market): Promise<void> {
  if (STANDALONE) return startFeed(market);
  await pollSummary(market).ready;
}

/**
 * Polls the Binance against Bybit comparison. It is not part of the stream: funding spreads move
 * slowly. The demo downloads Bybit's whole ticker list each time, so it asks less often.
 */
export function watchVenues(market: Market) {
  const poll = async (force = false) => {
    // a background tab keeps what it has; the first load happens either way
    if (document.hidden && !force) return;
    try {
      market.setGaps(await compare(market));
    } catch {
      // the previous comparison stays on screen until the next poll works
    }
  };
  // the demo joins with rows it has to load first
  setTimeout(() => void poll(true), STANDALONE ? 6_000 : 0);
  setInterval(() => void poll(), STANDALONE ? 60_000 : 10_000);
  document.addEventListener('visibilitychange', () => void poll());
}
