import { describe, expect, it } from 'vitest';
import type { Bar } from './indicators';
import { onUyarilar } from './on-uyari';

const path = (n: number): Bar[] => {
  let c = 100;
  return Array.from({ length: n }, (_, i) => {
    const o = c;
    c += (i < 50 ? -0.5 : i < 110 ? 0.5 : -0.5) + Math.sin(i / 2) * 0.6;
    return { time: i * 3600, open: o, high: Math.max(o, c) + 0.1, low: Math.min(o, c) - 0.1, close: c, volume: 1000 };
  });
};

describe('early warning of a new trend', () => {
  it('comes before the turn and knows later whether it turned', () => {
    const all = path(160), w = onUyarilar(all).filter((x) => x.turned);
    expect(w.length).toBeGreaterThan(0);
    for (const x of w) expect(onUyarilar(all.slice(0, x.i + 1)).at(-1)).toMatchObject({ i: x.i, dir: x.dir, turned: null });
  });
});
