import { describe, expect, it } from 'vitest';
import { evreText, trendEvre } from './evre';
import type { Bar } from './indicators';

/** falls for 160 candles, then climbs; `drop` candles of sharp fall at the end */
function path(climb: number, drop = 0): Bar[] {
  let c = 100;
  return Array.from({ length: 160 + climb + drop }, (_, i) => {
    const o = c, way = i < 160 ? -0.3 : i < 160 + climb ? 0.6 : -2.2;
    c += way + Math.sin(i / 2.5) * 0.7;
    return { time: i * 3600, open: o, high: Math.max(o, c) + 0.15, low: Math.min(o, c) - 0.15, close: c, volume: 1000 };
  });
}

describe('phase of the trend', () => {
  it('follows the trend that runs, with a rising channel', () => {
    const e = trendEvre(path(90))!;
    expect(e.dir).toBe(1);
    expect(e.channel.slope).toBeGreaterThan(0);
    expect(e.zigzag.length).toBeGreaterThan(3);
  });
  it('names the broken channel as a reason', () => {
    const e = trendEvre(path(90, 3))!;
    if (e.dir > 0) expect(e.reasons.join()).toContain('kanalın altında');
    expect(evreText(e)).toContain('trendi');
  });
  it('calls it a start only while the trend is young, an end only with two reasons', () => {
    for (let k = 10; k <= 90; k += 5) {
      const e = trendEvre(path(k));
      if (e) expect(e.phase).toBe(e.reasons.length >= 2 ? 'end' : e.age <= 10 ? 'start' : 'run');
    }
  });
  it('needs enough candles', () => expect(trendEvre(path(1).slice(0, 80))).toBeNull());
});

it('Trend Gücü lines become one unbroken zigzag', async () => {
  const { tgfZikzak } = await import('./evre'), { trendPowerFilter } = await import('./indicators');
  const bars = Array.from({ length: 300 }, (_, i) => { const c = 100 + 10 * Math.sin(i / 12); return { time: i, open: c, high: c + 0.2, low: c - 0.2, close: c, volume: 1 }; });
  const lines = trendPowerFilter(bars).lines, z = tgfZikzak(lines);
  expect(lines.length).toBeGreaterThan(3);
  expect(z).toHaveLength(lines.length + 1);
  lines.forEach((l, k) => { expect([z[k].i, z[k].p]).toEqual([l.from, l.fromPrice]); expect(z[k].hi).toBe(!z[k + 1].hi); });
  expect(tgfZikzak([])).toEqual([]);
});
