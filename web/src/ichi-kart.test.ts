import { expect, it } from 'vitest';
import { ufukHtml } from './ichi-kart';
import { ichiUfuk } from './ichi-ufuk';

it('shows the range, the cloud and the measured share, and no way when the signs differ', () => {
  const bars = Array.from({ length: 200 }, (_, i) => ({ time: i * 3600, open: 100 + i, high: 101.5 + i, low: 99.5 + i, close: 101 + i, volume: 1 }));
  const u = ichiUfuk(bars, '1h')!;
  expect(u.dir).toBe(1);
  expect(u.low).toBeLessThan(300);
  expect(u.high).toBeGreaterThan(300);
  expect(u.top).toBeLessThan(300);
  expect(ufukHtml('BTC', [{ tf: '1h', u, close: 300, at: 0 }])).toContain(`geçmişte %${u.hit} tuttu`);
  expect(ufukHtml('BTC', [{ tf: '1h', u: { ...u, dir: 0, hit: null }, close: 300, at: 0 }])).toContain('yön yok');
  expect(ichiUfuk(bars.slice(0, 60), '1h')).toBeNull();
});
