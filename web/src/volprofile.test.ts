import { describe, expect, it } from 'vitest';
import { volumeProfile } from './volprofile';

describe('hacim profili', () => {
  it('POC sits where most volume traded and the value area holds it', () => {
    const bars = Array.from({ length: 60 }, (_, i) => (i % 3 === 0
      ? { high: 110, low: 90, volume: 10 }
      : { high: 101, low: 99, volume: 100 }));
    const p = volumeProfile(bars, 200, 20)!;
    expect(p.poc).toBeGreaterThan(98);
    expect(p.poc).toBeLessThan(102);
    expect(p.val).toBeLessThanOrEqual(p.poc);
    expect(p.vah).toBeGreaterThanOrEqual(p.poc);
    const total = p.bins.reduce((s, b) => s + b.vol, 0);
    expect(total).toBeCloseTo(20 * 10 + 40 * 100);
  });
  it('too few candles: nothing', () => {
    expect(volumeProfile([{ high: 1, low: 0, volume: 1 }])).toBeNull();
  });
});

import { profileRead } from './volprofile';
describe('profil okuması', () => {
  const p = { bins: [], poc: 100, vah: 105, val: 95, max: 1, thin: [] };
  it('AL / SAT / BEKLE', () => {
    expect(profileRead(p, [106, 107, 108]).verdict).toBe('AL');
    expect(profileRead(p, [94, 93, 92]).verdict).toBe('SAT');
    expect(profileRead(p, [100, 104, 106]).verdict).toBe('BEKLE');
    expect(profileRead(p, [99, 100, 101]).why).toContain('içinde');
  });
});
