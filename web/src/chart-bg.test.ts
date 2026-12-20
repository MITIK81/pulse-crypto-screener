import { describe, expect, it } from 'vitest';
import { bgCss, isLight, PRESETS, keyOf } from './chart-bg';

describe('chart background', () => {
  it('turns each shape into CSS', () => {
    expect(bgCss({ shape: 'duz', colors: ['#102030', '#ffffff'] })).toBe('#102030');
    expect(bgCss({ shape: 'dikey', colors: ['#102030', '#000000'] })).toBe('linear-gradient(180deg, #102030, #000000)');
    expect(bgCss({ shape: 'daire', colors: ['#102030', '#000000'] })).toContain('radial-gradient');
    expect(bgCss({ shape: 'karisik', colors: ['#000000', '#111111', '#222222'] }).match(/radial-gradient/g)).toHaveLength(2);
  });
  it('darkens with the slider and knows a light background', () => {
    expect(bgCss({ shape: 'duz', colors: ['#ffffff'], dim: 50 })).toBe('#808080');
    expect(isLight({ shape: 'duz', colors: ['#f5f7fa'] })).toBe(true);
    expect(isLight({ shape: 'duz', colors: ['#f5f7fa'], dim: 80 })).toBe(false);
  });
  it('keeps every preset valid and, white aside, dark enough for the candles', () => {
    const all = PRESETS.flatMap(([, l]) => l);
    expect(new Set(all.map(([n]) => n)).size).toBe(all.length);
    for (const [name, b] of all) {
      expect(b.colors.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
      expect(isLight(b)).toBe(name === 'Beyaz');
    }
  });
});

describe('button colour from the background', () => {
  it('takes the hue of the liveliest colour and leaves greys to the theme', () => {
    expect(keyOf({ shape: 'dikey', colors: ['#05070f', '#0b4034'] })).toBe('hsl(166 58% 45%)');
    expect(keyOf({ shape: 'duz', colors: ['#15171c'] })).toBeNull();
  });
});
