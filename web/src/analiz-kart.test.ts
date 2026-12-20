import { expect, it } from 'vitest';
import { analizMetni, resim, seviyeler } from './analiz-kart';
import { forecast } from './forecast';
import { ichiUfuk } from './ichi-ufuk';

const bars = Array.from({ length: 400 }, (_, i) => {
  const c = 100 + Math.sin(i / 9) * 6 + i * 0.02, o = 100 + Math.sin((i - 1) / 9) * 6 + (i - 1) * 0.02;
  return { time: i * 3600, open: o, high: Math.max(o, c) + 0.4, low: Math.min(o, c) - 0.4, close: c, volume: 1000 + (i % 7) * 50 };
});

it('draws every candle and the room ahead inside the picture', () => {
  const f = forecast(bars, '1h')!, u = ichiUfuk(bars, '1h')!, s = seviyeler(bars), svg = resim(bars, f, u, s);
  expect(svg).not.toContain('NaN');
  expect(svg.match(/<rect /g)).toHaveLength(45);
  for (const m of svg.matchAll(/ y="(-?[\d.]+)"/g)) { expect(+m[1]).toBeGreaterThanOrEqual(0); expect(+m[1]).toBeLessThanOrEqual(178); }
  const now = bars[399].close;
  if (s.above !== null) expect(s.above).toBeGreaterThan(now);
  if (s.below !== null) expect(s.below).toBeLessThan(now);
});

it('gives both ways, their chances and the measured share', () => {
  const f = { ...forecast(bars, '1h')!, up: 42, dir: -1 as const, hit: 48 }, text = analizMetni('BTC', f, null, { above: null, below: 99 }, 'not', null);
  expect(text).toContain('%42');
  expect(text).toContain('%58');
  expect(text).toContain('%48 tuttu');
  expect(text).not.toContain('Güncel');
});
