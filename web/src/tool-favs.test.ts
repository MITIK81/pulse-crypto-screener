import { describe, expect, it } from 'vitest';
import { clampPlace } from './tool-favs';

describe('the favourites bar', () => {
  const area = { w: 800, h: 400 }, bar = { w: 120, h: 32 };
  it('stays where it was put', () => expect(clampPlace({ x: 300, y: 60 }, area, bar)).toEqual({ x: 300, y: 60 }));
  it('comes back inside a smaller chart', () => expect(clampPlace({ x: 2000, y: 900 }, area, bar)).toEqual({ x: 676, y: 364 }));
  it('does not cover the toolbar', () => expect(clampPlace({ x: -50, y: -50 }, area, bar)).toEqual({ x: 42, y: 4 }));
});
