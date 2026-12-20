import { describe, expect, it } from 'vitest';
import { speech } from './daily-summary';

describe('günün özeti', () => {
  it('reads trend, breadth, movers, setups and waves', () => {
    const s = speech({ trend: -1, dirs: {}, up: 30, total: 100, gainers: [['FRAXUSDT', 89.4]], losers: [['EDENUSDT', -65.2]], setups: [{ symbol: 'LTCUSDT', tf: '1h', dir: 1 }], waves: [] });
    expect(s).toContain('ana trendi aşağı');
    expect(s).toContain("yüzde 30'i");
    expect(s).toContain('FRAX, yüzde 89');
    expect(s).toContain('EDEN, yüzde 65');
    expect(s).toContain('1 açık setup');
    expect(s).toContain('dalga adayı yok');
    expect(s).toContain('yatırım tavsiyesi değildir');
  });
});
