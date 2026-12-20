import { expect, it } from 'vitest';
import { alarmKind, alarmTarget } from './alarm-log';
import { alarmStudies } from './alarm-open';
import { RR_OLCUM } from './rr-olcum';
import { rrDefault, rrFresh } from './rr-menu';
import { rrSistem } from './rr-sistem';

const wave = Array.from({ length: 900 }, (_, i) => { const f = (k: number) => 100 + 14 * Math.sin(k / 40) + 3 * Math.sin(k / 5) + k * 0.01, o = f(i - 1), c = f(i); return { time: i * 3600, open: o, high: Math.max(o, c) + 0.4, low: Math.min(o, c) - 0.4, close: c, volume: 1 }; });

it('rings on the candle before the entry and on no other', () => {
  const k = rrSistem(wave).find((x) => x.n > 2)!, t = k.trades[1], at = (n: number) => rrFresh(rrSistem(wave.slice(0, n))).some((x) => x.id === k.kind.id);
  expect(at(t.i)).toBe(true);
  expect(at(t.i + 1)).toBe(false);
});
it('only what stayed ahead in every period starts with its bell on', () => {
  const list = rrDefault();
  expect(list).toContain('S8|4h');
  for (const x of list) { const [id, tf] = x.split('|'); expect(RR_OLCUM[tf][id].firm).toBe(true); }
});
it('its card is known to Alarm Merkezi and opens its own chart', () => {
  const title = '📊 R:R ▼ SAT MA 9/18 kesişimi: BTC 4s';
  expect(alarmKind(title)).toBe('rrs');
  expect(alarmTarget(title)).toEqual({ symbol: 'BTCUSDT', tf: '4h' });
  expect(alarmStudies('rrs')).toEqual(['rrs']);
});
