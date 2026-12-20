// Oto Fibonacci: finds the main swing of the last FIB.look candles (its highest high and lowest
// low) and lays Fibonacci retracement and extension levels over it. An up swing (low first, then
// high) is measured down from the high, with extensions above it; a down swing the other way.
// Levels move only when a new high or low takes over the swing.

export const FIB = {
  look: 150,
  retrace: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1],
  extend: [1.272, 1.618, 2, 2.618],
  /** the "golden zone" between these two retracements */
  golden: [0.618, 0.786] as const,
};

export interface FibLevel { ratio: number; price: number; kind: 'retrace' | 'extend' }
export interface FibResult { dir: 1 | -1; from: number; to: number; start: number; end: number; levels: FibLevel[]; golden: [number, number] }

export function autoFib(bars: Array<{ high: number; low: number }>, look = FIB.look): FibResult | null {
  if (bars.length < 20) return null;
  const first = Math.max(0, bars.length - look);
  let hi = first, lo = first;
  for (let i = first; i < bars.length; i++) {
    if (bars[i].high >= bars[hi].high) hi = i;
    if (bars[i].low <= bars[lo].low) lo = i;
  }
  const high = bars[hi].high, low = bars[lo].low, range = high - low;
  if (!(range > 0) || hi === lo) return null;
  const dir: 1 | -1 = lo < hi ? 1 : -1;
  // up: 0 at the high, 1 at the low, extensions above the high; down: mirrored
  const at = (r: number, ext: boolean) => (dir === 1 ? (ext ? low + range * r : high - range * r) : ext ? high - range * r : low + range * r);
  const levels: FibLevel[] = [
    ...FIB.retrace.map((r) => ({ ratio: r, price: at(r, false), kind: 'retrace' as const })),
    ...FIB.extend.map((r) => ({ ratio: r, price: at(r, true), kind: 'extend' as const })),
  ];
  return { dir, from: dir === 1 ? lo : hi, to: dir === 1 ? hi : lo, start: dir === 1 ? low : high, end: dir === 1 ? high : low, levels, golden: [at(FIB.golden[0], false), at(FIB.golden[1], false)] };
}
