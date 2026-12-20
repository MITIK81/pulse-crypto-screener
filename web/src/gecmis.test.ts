import { expect, it } from 'vitest';
import { gecmis } from './gecmis';

it('counts only events whose outcome is known, each in its own direction', () => {
  const bars = Array.from({ length: 40 }, (_, i) => ({ time: i, open: 100 + i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 1 }));
  expect(gecmis(bars, [{ i: 0, dir: 1 }, { i: 5, dir: -1 }, { i: 35, dir: 1 }])).toMatchObject({ n: 2, good: 1 });
  expect(gecmis(bars, [{ i: 0, dir: 1 }, { i: 5, dir: -1 }], -1)).toMatchObject({ n: 1, good: 0 });
  expect(gecmis(bars, [{ i: 35, dir: 1 }])).toBeNull();
});
