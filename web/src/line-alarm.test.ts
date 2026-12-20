import { describe, expect, it } from 'vitest';
import { alarmKind, alarmTarget } from './alarm-log';
import { lineLevel, reached } from './line-alarm';

describe('an alarm on a drawn line', () => {
  const line = [{ t: 1000, p: 100 }, { t: 2000, p: 110 }];
  it('follows the slope, also past the second point', () => {
    expect(lineLevel(line, 1500)).toBe(105);
    expect(lineLevel(line, 3000)).toBe(120);
  });
  it('does not mind which end was drawn first', () => expect(lineLevel([...line].reverse(), 3000)).toBe(120));
  it('has no price before it begins, upright, or under zero', () => {
    expect(lineLevel(line, 900)).toBeNull();
    expect(lineLevel([{ t: 5, p: 1 }, { t: 5, p: 2 }], 6)).toBeNull();
    expect(lineLevel([{ t: 0, p: 10 }, { t: 10, p: 1 }], 20)).toBeNull();
  });
  it('is the same price all along for a level', () => expect(lineLevel([{ t: 1000, p: 42 }], 1)).toBe(42));
  it('is reached from either side', () => {
    expect(reached(1, 101, 100)).toBe(false);
    expect(reached(1, 100, 100)).toBe(true);
    expect(reached(-1, 99, 100)).toBe(false);
    expect(reached(-1, 101, 100)).toBe(true);
  });
  it('has its own place in Alarm Merkezi', () => {
    const text = '✏ Çizgi alarmı: BTC 30dk · fiyat trend çizgisi üzerine geldi';
    expect(alarmKind(text)).toBe('cizgi');
    expect(alarmTarget(text, ['BTCUSDT', 'BTCUSDT|30m'])).toEqual({ symbol: 'BTCUSDT', tf: '30m' });
  });
});
