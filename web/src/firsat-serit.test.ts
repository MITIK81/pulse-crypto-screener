import { describe, expect, it } from 'vitest';
import { alarmKind, alarmTarget } from './alarm-log';
import { canliTeyit, firsatDurum } from './firsat-canli';
import { sirala, type Aday } from './firsat-serit';
import type { Firsat } from './gunun-firsati';
import type { Wall } from './types';

const f = (dir: 1 | -1 = 1): Firsat => ({ dir, time: 1, entry: 100, risk: 2, stop: 100 - dir * 2, h1: 100 + dir * 2, target: 100 + dir * 4, tetik: ['CHoCH'], yakin: ['CHoCH', 'Ichimoku'], oy: { lehte: 7, karsi: 2 }, yon: 4 });
const bar = (high: number, low: number) => ({ time: 2, open: 100, high, low, close: 100, volume: 1 });
const aday = (symbol: string, tf: Aday['tf'], dir: 1 | -1): Aday => ({ symbol, tf, f: f(dir), after: [], bars: [], also: [] });

describe('günün fırsatları', () => {
  it('says whether the entry is still near, gone or over, for both directions', () => {
    expect(firsatDurum(f(), [], 100.5)).toBe('taze');
    expect(firsatDurum(f(), [], 101.5)).toBe('kaçtı');
    expect(firsatDurum(f(), [bar(101, 97)], 100)).toBe('bitti');
    expect(firsatDurum(f(-1), [], 98.5)).toBe('kaçtı');
    expect(firsatDurum(f(-1), [bar(102.5, 99)], 100)).toBe('bitti');
  });
  it('one line per coin, the same direction on another timeframe is a note', () => {
    const list = sirala([aday('AUSDT', '1h', -1), aday('AUSDT', '1d', -1), aday('BUSDT', '1h', 1)]);
    expect(list.map((a) => a.symbol).sort()).toEqual(['AUSDT', 'BUSDT']);
    expect(list.find((a) => a.symbol === 'AUSDT')!.also).toHaveLength(1);
  });
  it('a wall on the way counts against, crowded funding too', () => {
    const wall = { side: 'ASK', price: 101 } as Wall;
    const live = canliTeyit(f(), { price: 100, walls: [wall], buyers: 0.6, funding: 0.08, oi15: null, bars: [] }, String);
    expect(live.find((c) => c.text.startsWith('Duvar'))!.ok).toBe(-1);
    expect(live.find((c) => c.text.startsWith('Fonlama'))!.ok).toBe(-1);
    expect(live.find((c) => c.text.startsWith('Son 1 saat'))!.ok).toBe(1);
    const short = canliTeyit(f(-1), { price: 100, walls: [wall], buyers: 0.6, funding: 0.08, oi15: null, bars: [] }, String);
    expect(short.find((c) => c.text.startsWith('Duvar'))!.ok).toBe(1);
    expect(short.find((c) => c.text.startsWith('Son 1 saat'))!.ok).toBe(-1);
  });
  it('its alarm is filed as its own kind and opens the right chart', () => {
    const title = '🎯 Günün fırsatı AL ▲: BTC 4s';
    expect(alarmKind(title)).toBe('gf');
    expect(alarmTarget(title)).toMatchObject({ symbol: 'BTCUSDT', tf: '4h' });
  });
});
