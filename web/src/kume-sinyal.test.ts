import { expect, it, vi } from 'vitest';
import type { Bar } from './indicators';

vi.mock('./storage', () => ({ load: (_k: string, d: unknown) => d, save: () => {} }));
const { kumeSinyal } = await import('./kume-sinyal');
const { liqMap, topClusters } = await import('./liqmap');
const { kumeTablo } = await import('./kume-menu');
const { alarmKind, alarmTarget } = await import('./alarm-log');

const base: Bar[] = Array.from({ length: 300 }, (_, i) => { const c = 100 + 3 * Math.sin(i / 9); return { time: i * 3600, open: c, high: c + 0.3, low: c - 0.3, close: c, volume: i % 40 === 0 ? 9000 : 100 }; });
const prev = base[base.length - 1].close;
const at = (low: number, high: number, close: number): Bar[] => [...base, { time: 300 * 3600, open: prev, high, low, close, volume: 100 }];
const near = (side: 'long' | 'short') => topClusters(liqMap(base, 120, 1)!, side).find((c) => Math.abs(c.price - prev) > 0.6)!.price;

it('AL after a trip to the long cluster below and a close back above, SAT at the short cluster above', () => {
  const long = near('long'), short = near('short');
  expect(kumeSinyal(at(long - 0.01, prev + 0.1, prev))).toMatchObject({ dir: 1, entry: prev });
  expect(kumeSinyal(at(prev - 0.1, short + 0.01, prev))).toMatchObject({ dir: -1, entry: prev });
  expect(kumeSinyal(at(prev - 0.1, short + 0.01, prev))!.stop).toBeGreaterThan(short);
});

it('no signal while the price has not turned back, or never reached a cluster', () => {
  const low = Math.min(...topClusters(liqMap(base, 120, 1)!, 'long').map((c) => c.price));
  expect(kumeSinyal(at(low - 1, prev + 0.1, low - 0.9))).toBeNull();
  expect(kumeSinyal(at(prev - 0.1, prev + 0.1, prev))).toBeNull();
  expect(kumeSinyal(base.slice(0, 100))).toBeNull();
});

it('names the nearest cluster, and the alarm opens its coin and timeframe', () => {
  const k = (price: number, side: 1 | -1) => ({ price, side, usd: 1, dist: price - 100, ranges: 1, chance: null, n: 0, heat: 1 });
  expect(kumeTablo({ tf: '1h', now: 100, dir: 1, ups: [k(104, 1)], downs: [k(98, -1)], target: null, other: null }, String)).toContain('En yakın küme <b>98</b>');
  expect(alarmKind('🔥 Likidasyon kümesi AL ▲: SOL 4s')).toBe('kume');
  expect(alarmTarget('🔥 Likidasyon kümesi AL ▲: SOL 4s')).toEqual({ symbol: 'SOLUSDT', tf: '4h' });
});
