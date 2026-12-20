import { describe, expect, it } from 'vitest';
import type { Bar } from './indicators';
import { above, readUpper, upperHtml } from './ust-zaman';

const wave = (turn: number): Bar[] => { let c = 100; return Array.from({ length: 260 }, (_, i) => { const o = c; c *= 1 + (i < turn ? -0.004 : 0.006) + Math.sin(i / 2) * 0.006; return { time: i * 3600, open: o, high: Math.max(o, c) * 1.002, low: Math.min(o, c) * 0.998, close: c, volume: 1000 }; }); };

describe('timeframes above the chart', () => {
  it('lists the own one first and every one above', () => { expect(above('15m')).toEqual(['15m', '30m', '1h', '2h', '4h', '1d']); expect(above('2h')).toEqual(['2h', '4h', '1d']); expect(above('1d')).toEqual(['1d']); });
  it('reads the side of the trend', () => { expect(readUpper(wave(60), '4h')?.dir).toBe(1); expect(readUpper(wave(20).slice(0, 30), '4h')).toBeNull(); });
  it('warns only about a fresh turn above the chart', () => {
    const r = { dir: -1, power: 40, money: 1 as const };
    expect(upperHtml([{ ...r, tf: '4h', ago: 2 }], { '4h': '4s' }, '1h')).toContain('4s trendi yeni negatife döndü');
    expect(upperHtml([{ ...r, tf: '4h', ago: 9 }], { '4h': '4s' }, '1h')).not.toContain('yeni negatife');
    expect(upperHtml([{ ...r, tf: '1h', ago: 2 }], { '1h': '1s' }, '1h')).not.toContain('yeni negatife');
  });
});
