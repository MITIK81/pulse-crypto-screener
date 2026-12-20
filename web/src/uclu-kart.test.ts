import { expect, it } from 'vitest';
import { ucluKarar } from './uclu-kart';

const r = (...d: Array<[number, number]>) => d.map(([dir, ago], k) => ({ tf: ['1h', '15m', '5m'][k], dir, ago }));
it('follows the rule of the 3 Zaman page', () => {
  expect(ucluKarar(r([1, 9], [-1, 5], [1, 1])).word).toContain('BEKLE');
  expect(ucluKarar(r([1, 9], [1, 5], [-1, 1])).word).toContain('AL için HAZIRLAN');
  expect(ucluKarar(r([-1, 9], [-1, 5], [-1, 2]))).toMatchObject({ word: '✅ SAT TETİĞİ', tone: 'down' });
  expect(ucluKarar(r([1, 9], [1, 5], [1, 20])).word).toContain('GEÇ');
  expect(ucluKarar(r([1, 9], [0, 5], [1, 2])).word).toBe('BEKLE');
});
