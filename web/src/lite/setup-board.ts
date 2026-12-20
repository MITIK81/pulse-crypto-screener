// The Setups tab without a server. The server kept a journal of every Pulse Setup it opened;
// here the same journal is rebuilt from the candles: Pulse Setups runs over the 30 most traded
// pairs on 15m, 1h and 4h, and every trade it opened in the last 7 days is listed with how it
// ended. Results are the strategy's own (after fees, in R). Rebuilt at most every 5 minutes;
// all requests go through api.ts, so they share its cache and Binance weight budget.

import { candles, positioning } from '../api';
import { SETUP, setupsStrategy, type Trade } from '../indicators';
import type { Market } from '../market';
import { load } from '../storage';
import { flowOn } from '../studies';
import type { SetupBoard, SetupStats, SetupTrade } from '../types';

const TFS: Array<[string, number]> = [['15m', 15 * 60_000], ['1h', 3_600_000], ['4h', 4 * 3_600_000]];
const PAIRS = 30;
const DAYS = 7;
const TTL = 5 * 60_000;

/** Set by main.ts: the market the board reads its pair list from. */
export const boardRef: { market: Market | null } = { market: null };

let cache: { at: number; board: SetupBoard } | null = null;
let building: Promise<SetupBoard> | null = null;

/** One strategy trade as a journal row. A full stop counts as LOST, the target as WON. */
export function toJournal(t: Trade, symbol: string, tf: string, tfMs: number, times: number[], id: number): SetupTrade {
  const open = times[t.entryIndex] + tfMs; // entered on the close of the signal bar
  const status: SetupTrade['status'] = t.open ? 'OPEN' : t.r >= SETUP.rr * 0.8 ? 'WON' : t.r <= -0.8 ? 'LOST' : 'TIMEOUT';
  const exitPrice = t.open ? null : t.entry + t.r * Math.abs(t.entry - t.stop) * t.dir;
  return {
    id, symbol, timeframe: tf, direction: t.dir, entry: t.entry, stop: t.stop, target: t.target,
    openedAt: new Date(open).toISOString(),
    expiresAt: new Date(open + SETUP.maxBars * tfMs).toISOString(),
    status,
    closedAt: t.open ? null : new Date(times[t.exitIndex] + tfMs).toISOString(),
    exitPrice,
    resultR: t.open ? null : t.r,
  };
}

export function summarize(closed: SetupTrade[]): SetupStats[] {
  return TFS.map(([tf]) => {
    const list = closed.filter((t) => t.timeframe === tf);
    return { timeframe: tf, trades: list.length, wins: list.filter((t) => (t.resultR ?? 0) > 0).length, netR: list.reduce((s, t) => s + (t.resultR ?? 0), 0) };
  });
}

async function build(market: Market): Promise<SetupBoard> {
  const since = Date.now() - DAYS * 86_400_000;
  const symbols = [...market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, PAIRS).map((r) => r.symbol);
  const jobs = symbols.flatMap((symbol) => TFS.map(([tf, ms]) => ({ symbol, tf, ms })));
  const rows: SetupTrade[] = [];
  let id = 1;
  const next = async (): Promise<void> => {
    const job = jobs.shift();
    if (!job) return;
    try {
      const [all, flow] = await Promise.all([candles(job.symbol, job.tf, 1000), positioning(job.symbol, job.tf)]);
      const bars = all.slice(0, -1);
      const result = setupsStrategy(bars, flowOn(bars, flow), load('planScale', false));
      const times = bars.map((b) => Number(b.time) * 1000);
      const trades = [...result.trades, ...(result.open ? [result.open] : [])];
      for (const t of trades) {
        const row = toJournal(t, job.symbol, job.tf, job.ms, times, id++);
        if (Date.parse(row.openedAt) >= since) rows.push(row);
      }
    } catch {
      // a pair that did not load is left out of this round
    }
    return next();
  };
  await Promise.all([next(), next(), next(), next()]);
  const open = rows.filter((r) => r.status === 'OPEN').sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));
  const closed = rows.filter((r) => r.status !== 'OPEN').sort((a, b) => Date.parse(b.closedAt!) - Date.parse(a.closedAt!));
  return { open, closed, stats: summarize(closed), since: new Date(since).toISOString() };
}

/** On a fresh page the pair list arrives a few seconds after the tab asks: wait for it (up to a minute). */
async function marketReady(): Promise<Market | null> {
  for (let i = 0; i < 60; i++) {
    const m = boardRef.market;
    if (m && [...m.rows.values()].filter((r) => r.price > 0).length >= 20) return m;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}

export async function localSetupBoard(): Promise<SetupBoard> {
  const market = await marketReady();
  if (!market) throw new Error('pair list not loaded');
  if (cache && Date.now() - cache.at < TTL) return Promise.resolve(cache.board);
  building ??= build(market).then((board) => {
    cache = { at: Date.now(), board };
    building = null;
    return board;
  }, (e) => { building = null; throw e; });
  return building;
}

/** The last built board without building one, for the daily summary. */
export function cachedBoard(): SetupBoard | null {
  return cache?.board ?? null;
}
