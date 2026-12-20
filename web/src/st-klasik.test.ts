import { expect, it } from 'vitest';
import { alarmKind, alarmTarget } from './alarm-log';
import { alarmStudies } from './alarm-open';
import { stKlasik, stTrades } from './st-klasik';
import { stDefault, stDurum } from './st-menu';

const bars = Array.from({ length: 400 }, (_, i) => { const f = (k: number) => 100 + 14 * Math.sin(k / 25) + 2 * Math.sin(k / 4), o = f(i - 1), c = f(i); return { time: i * 3600, open: o, high: Math.max(o, c) + 0.4, low: Math.min(o, c) - 0.4, close: c, volume: 1 }; });
const s = stKlasik(bars);

it('turns where a close passes the line of the candle before, and keeps the line on the right side', () => {
  expect(s.flips.length).toBeGreaterThan(4);
  for (const f of s.flips) {
    expect((bars[f.i].close - s.line[f.i - 1]!) * f.dir).toBeGreaterThan(0);
    expect((bars[f.i].close - s.line[f.i]!) * f.dir).toBeGreaterThan(0);
  }
  // the line of a side never loosens while that side is in charge
  for (let i = 30; i < bars.length; i++) if (s.dir[i] === s.dir[i - 1]) expect((s.line[i]! - s.line[i - 1]!) * s.dir[i]).toBeGreaterThanOrEqual(-1e-9);
});
it('does not repaint: later candles change nothing', () => {
  expect(stKlasik(bars.slice(0, 250)).line).toEqual(s.line.slice(0, 250));
  expect(stTrades(bars, s).length).toBe(s.flips.length - 1);
});
it('is fresh only on the candle of the turn', () => {
  const i = s.flips[3].i, o = { len: 10, mult: 3, rma: true, fill: true, labels: true };
  expect(stDurum(bars.slice(0, i + 1), o)!.fresh).toBe(true);
  expect(stDurum(bars.slice(0, i + 2), o)!.fresh).toBe(false);
});
it('starts with the daily AL bell alone and its card opens its own chart', () => {
  expect(stDefault()).toEqual(['al|1d']);
  const title = '📈 Supertrend ▲ AL: BTC 1g';
  expect(alarmKind(title)).toBe('st');
  expect(alarmTarget(title)).toEqual({ symbol: 'BTCUSDT', tf: '1d' });
  expect(alarmStudies('st')).toEqual(['st']);
});
