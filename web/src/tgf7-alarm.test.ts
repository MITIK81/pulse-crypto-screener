import { expect, it } from 'vitest';
import { TGF, trendPowerFilter } from './indicators';
import { sonEtiketler } from './tgf7-alarm';
import { alarmKind, alarmTarget } from './alarm-log';

const bars = Array.from({ length: 400 }, (_, i) => { const c = 100 + 12 * Math.sin(i / 9) + 5 * Math.sin(i / 23), o = 100 + 12 * Math.sin((i - 1) / 9) + 5 * Math.sin((i - 1) / 23); return { time: i * 86_400, open: o, high: Math.max(o, c) + 0.3, low: Math.min(o, c) - 0.3, close: c, volume: 1 }; });

it('rings on the candle of a label and on no other', () => {
  const f = trendPowerFilter(bars, { ...TGF, rsiLen: 7 }).trendFlips.at(-1)!;
  expect(sonEtiketler(bars.slice(0, f.i + 1)).find((e) => e.label === (f.dir > 0 ? 'AL' : 'SAT'))).toMatchObject({ dir: f.dir, time: bars[f.i].time });
  expect(sonEtiketler(bars.slice(0, f.i + 2)).filter((e) => e.label === 'AL' || e.label === 'SAT')).toHaveLength(0);
});

it('its card is known to Alarm Merkezi', () => {
  expect(alarmKind('RSI 7 ▲ AL: BTC 1g')).toBe('tgf7');
  expect(alarmTarget('RSI 7 ▲ AL: BTC 1g')).toEqual({ symbol: 'BTCUSDT', tf: '1d' });
  expect(alarmTarget('RSI 7 ▼ TEPE SAT: BTC 2s')).toEqual({ symbol: 'BTCUSDT', tf: '2h' });
});
