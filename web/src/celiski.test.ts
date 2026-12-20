import { expect, it, vi } from 'vitest';
import { celiski, celOku } from './celiski';

vi.mock('./storage', () => ({ load: (_k: string, d: unknown) => d, save: () => {} }));
const { celDue } = await import('./celiski-menu');
const { alarmKind, alarmTarget } = await import('./alarm-log');

const make = (n: number, step: (i: number) => [number, number]) => {
  let p = 100;
  return Array.from({ length: n }, (_, i) => { const [d, volume] = step(i), open = p; p += d; return { time: i * 3600, open, close: p, high: Math.max(open, p) + 0.2, low: Math.min(open, p) - 0.2, volume }; });
};
const flat = (i: number): [number, number] => [i % 2 ? 0.1 : -0.1, 100];

it('price up while the volume sits on the falling candles', () => {
  const c = celiski(make(100, (i) => (i < 88 ? flat(i) : i % 3 ? [0.6, 60] : [-0.3, 900])));
  expect(c?.dir).toBe(-1);
  expect(c?.list.map((l) => l.kind)).toContain('obv');
});

it('price falls on thin volume', () => {
  const c = celiski(make(100, (i) => (i < 88 ? flat(i) : [-0.4, 30])));
  expect(c?.dir).toBe(1);
  expect(c?.list.map((l) => l.kind)).toEqual(['hacim']);
});

it('silent when volume and price agree, or nothing moves', () => {
  expect(celiski(make(100, (i) => (i < 88 ? flat(i) : [0.5, 150])))).toBeNull();
  expect(celiski(make(100, flat))).toBeNull();
  expect(celiski(make(20, flat))).toBeNull();
});

it('reads OBV and volume in words, also when they agree with the price', () => {
  const up = celOku(make(100, (i) => (i < 88 ? flat(i) : [0.5, 150])))!;
  expect(up[1]).toContain('yükseliyor');
  expect(up[1]).toContain('fiyatla uyumlu');
  expect(up[2]).toContain('güçlü');
  expect(celOku(make(20, flat))).toBeNull();
});

it('the alarm rings when OBV or volume begins to disagree, once per 12 candles, and leaves money flow to its own alarm', () => {
  const c = (since: number, kind: 'obv' | 'para') => ({ dir: 1 as const, since, start: 0, price: 0, list: [{ kind, text: '' }] });
  expect(celDue(c(0, 'obv'), 36000, 3600, undefined)).toBe(true);
  expect(celDue(c(1, 'obv'), 36000, 3600, undefined)).toBe(false);
  expect(celDue(c(0, 'para'), 36000, 3600, undefined)).toBe(false);
  expect(celDue(c(0, 'obv'), 36000, 3600, 32400)).toBe(false);
  expect(celDue(c(0, 'obv'), 100000, 3600, 36000)).toBe(true);
  expect(celDue(null, 0, 3600, undefined)).toBe(false);
  expect(alarmKind('📦 Hacim-fiyat çelişkisi ▲: BTC 1s')).toBe('cel');
  expect(alarmTarget('📦 Hacim-fiyat çelişkisi ▲: BTC 1s')).toEqual({ symbol: 'BTCUSDT', tf: '1h' });
});
