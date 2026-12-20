// Heikin Ashi candles (18.12, user's request): a smoothed way of drawing the same market. Only the picture changes: the
// studies, alarms, ruler and countdown keep working on the real candles.

interface Ohlc { open: number; high: number; low: number; close: number }

/** One candle, from the real one and the Heikin Ashi candle before it. */
export function heikinNext<T extends Ohlc>(bar: T, before: Ohlc | undefined): T {
  const close = (bar.open + bar.high + bar.low + bar.close) / 4;
  const open = before ? (before.open + before.close) / 2 : (bar.open + bar.close) / 2;
  return { ...bar, open, close, high: Math.max(bar.high, open, close), low: Math.min(bar.low, open, close) };
}

export function heikin<T extends Ohlc>(bars: T[]): T[] {
  const out: T[] = [];
  for (const bar of bars) out.push(heikinNext(bar, out.at(-1)));
  return out;
}
