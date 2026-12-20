// Offline-only backtest of the RSI plan on real Gate.io 1h candles aggregated to 2h / 4h. Runs only with RSI_PLAN_SIM=1.
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { Bar } from './indicators';
import { PLAN, rsiPlanTrades } from './rsi-plan';

const OUT = process.env.RSI_PLAN_OUT ?? 'rsi-plan-sim.json';
const STABLE = /^(USDC|FDUSD|TUSD|USDE|DAI|USDD|USDP|BUSD|PYUSD)_/;
const H = 3600;

async function gate(path: string) {
  const r = await fetch(`https://api.gateio.ws/api/v4/futures/usdt/${path}`);
  if (!r.ok) throw new Error(`gate ${r.status}`);
  return r.json();
}

async function hourly(contract: string, months: number): Promise<Bar[]> {
  const now = Math.floor(Date.now() / 1000), start = now - months * 30 * 24 * H;
  const rows = new Map<number, Bar>();
  for (let to = now; to > start; to -= 1990 * H) {
    const from = Math.max(start, to - 1990 * H);
    const part = await gate(`candlesticks?contract=${contract}&interval=1h&from=${from}&to=${to}`);
    for (const c of part as Array<Record<string, string | number>>) {
      const t = Number(c.t);
      rows.set(t, { time: t, open: +c.o, high: +c.h, low: +c.l, close: +c.c, volume: Number(c.v) });
    }
  }
  return [...rows.values()].sort((a, b) => a.time - b.time);
}

/** Groups 1h candles into complete buckets of `tf` seconds. */
function aggregate(h: Bar[], tf: number): Bar[] {
  const out: Bar[] = [];
  let cur: Bar | null = null, count = 0;
  for (const b of h) {
    const start = Math.floor(b.time / tf) * tf;
    if (!cur || cur.time !== start) {
      if (cur && count === tf / H) out.push(cur);
      cur = { time: start, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }; count = 1;
    } else {
      cur.high = Math.max(cur.high, b.high); cur.low = Math.min(cur.low, b.low); cur.close = b.close; cur.volume += b.volume; count++;
    }
  }
  if (cur && count === tf / H) out.push(cur);
  return out;
}

const stats = (xs: number[]) => {
  const n = xs.length, wins = xs.filter((x) => x > 0).length;
  const sum = xs.reduce((a, b) => a + b, 0);
  return { n, win: n ? +(100 * wins / n).toFixed(1) : 0, avgR: n ? +(sum / n).toFixed(3) : 0, totalR: +sum.toFixed(1) };
};

it.skipIf(!process.env.RSI_PLAN_SIM)('backtests the RSI plan on real data', async () => {
  const tick = (await gate('tickers')) as Array<{ contract: string; volume_24h_quote: string }>;
  const coins = tick
    .filter((t) => t.contract.endsWith('_USDT') && !STABLE.test(t.contract) && !(process.env.RSI_PLAN_EXCLUDE && new RegExp(process.env.RSI_PLAN_EXCLUDE).test(t.contract)))
    .sort((a, b) => Number(b.volume_24h_quote) - Number(a.volume_24h_quote))
    .slice(0, Number(process.env.RSI_PLAN_COINS ?? 30))
    .map((t) => t.contract);

  const filtered: number[] = [], free: number[] = [], perCoin: Record<string, number> = {};
  const gross: number[] = [];
  for (const c of coins) {
    try {
      const h = await hourly(c, Number(process.env.RSI_PLAN_MONTHS ?? 12));
      const b2 = aggregate(h, PLAN.alt), b4 = aggregate(h, PLAN.up);
      const t1 = rsiPlanTrades(b2, b4, true), t0 = rsiPlanTrades(b2, b4, false);
      filtered.push(...t1.map((t) => t.netR));
      free.push(...t0.map((t) => t.netR));
      gross.push(...t1.map((t) => t.netR + (PLAN.cost * t.entry) / t.r));
      perCoin[c] = t1.length ? +(t1.reduce((a, t) => a + t.netR, 0) / t1.length).toFixed(3) : 0;
    } catch {
      perCoin[c] = NaN;
    }
  }
  const result = {
    coins: coins.length, months: Number(process.env.RSI_PLAN_MONTHS ?? 12),
    filtreli: stats(filtered), yonsuz: stats(free), maliyetsiz: stats(gross), coinOrtalamasi: perCoin,
  };
  writeFileSync(OUT, JSON.stringify(result, null, 2));
  expect(result.coins).toBeGreaterThan(0);
}, 900_000);
