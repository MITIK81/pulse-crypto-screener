import { expect, it } from 'vitest';
import { alarmKind, alarmTarget } from './alarm-log';
import { alarmStudies } from './alarm-open';
import { darvas, DARVAS, dowYonu } from './darvas';
import { dvDefault, dvDurum } from './darvas-menu';
import type { Bar } from './indicators';

// a rise, a rest of eight candles, a break, a higher rest, a fall through it
const path = [...Array.from({ length: 70 }, (_, i) => 100 + i * 0.5), 134, 133, 132.5, 133, 133.5, 133, 133.2, 133.4, 137, 139, 138, 137.5, 137.2, 137.6, 137.9, 138, 130, 126, 125];
const make = (p: number[]): Bar[] => p.map((c, i) => { const o = p[i - 1] ?? c; return { time: i * 3600, open: o, high: Math.max(o, c) + 0.2, low: Math.min(o, c) - 0.2, close: c, volume: i === 78 ? 9 : 1 }; });
const bars = make(path), d = darvas(bars);

it('boxes the rest, buys the break and trails the stop under the next box', () => {
  const t = d.islemler.find((x) => x.dir === 1)!, k = d.kirilim.find((x) => x.dir === 1)!;
  expect(k.kutu.end).toBe('kirildi');
  expect(bars[k.i].close).toBeGreaterThan(k.kutu.top);
  expect(t.entry).toBe(bars[t.i + 1].open);
  expect(t.stop).toBe(k.kutu.bottom);
  expect(t.trail).toBeGreaterThan(t.stop);
  expect(t.hacim).toBe(true);
  expect(t.exit).not.toBeNull();
  expect(t.r!).toBeGreaterThan(-1); // the climbed stop lost less than the first risk
});
it('does the same upside down for SAT', () => {
  const m = darvas(bars.map((b) => ({ ...b, open: 300 - b.open, high: 300 - b.low, low: 300 - b.high, close: 300 - b.close })));
  expect(m.islemler.filter((x) => x.dir === -1).map((x) => x.i)).toEqual(d.islemler.filter((x) => x.dir === 1).map((x) => x.i));
});
it('does not repaint: a shorter history gives the same breaks', () => {
  for (const n of [75, 79, 85]) expect(darvas(bars.slice(0, n)).kirilim.map((k) => k.i)).toEqual(d.kirilim.filter((k) => k.i < n).map((k) => k.i));
});
it('is fresh only on the candle of the break, and the filter can keep it out', () => {
  const i = d.kirilim.find((x) => x.dir === 1 && x.islem)!.i;
  expect(dvDurum(bars.slice(0, i + 1), DARVAS)!.yeni?.dir).toBe(1);
  expect(dvDurum(bars.slice(0, i + 2), DARVAS)!.yeni).toBeNull();
  expect(dvDurum(bars.slice(0, i + 1), { ...DARVAS, gate: dowYonu })!.yeni).toBeNull();
});
it('starts with the daily AL bell alone and its card opens its own chart', () => {
  expect(dvDefault()).toEqual(['al|1d']);
  const title = '📦 Darvas ▲ AL: BTC 1g';
  expect(alarmKind(title)).toBe('darvas');
  expect(alarmTarget(title)).toEqual({ symbol: 'BTCUSDT', tf: '1d' });
  expect(alarmStudies('darvas')).toEqual(['darvas']);
});
