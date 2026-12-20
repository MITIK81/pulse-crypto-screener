import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Market } from './market';

const SEC: Record<string, number> = { '1h': 3600, '15m': 900, '5m': 300 };
const UP = [...Array.from({ length: 60 }, (_, i) => 200 - i), ...Array.from({ length: 60 }, (_, i) => 141 + i * 1.5)];
const DOWN = UP.map((c) => 400 - c);
const mocks = vi.hoisted(() => ({ candles: vi.fn(), card: vi.fn(), store: new Map<string, unknown>() }));
vi.mock('./api', () => ({ candles: mocks.candles }));
vi.mock('./trend-fx', () => ({ trendCard: mocks.card }));
vi.mock('./custom-sound', () => ({ mountSoundPicker: () => {}, playCustom: async () => true }));
vi.mock('./storage', () => ({
  load: (k: string, d: unknown) => (mocks.store.has(k) ? mocks.store.get(k) : d),
  save: (k: string, v: unknown) => void mocks.store.set(k, v),
}));
const el = (): unknown => ({ addEventListener: () => {}, setAttribute: () => {}, querySelector: () => el(), hidden: true, textContent: '', innerHTML: '', value: '' });
const bar = (c: number, time: number) => ({ time, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 1 });

const T0 = 1_800_000_000 - (1_800_000_000 % 3600);
let m15 = UP, flip = 0;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { querySelector: () => el(), addEventListener: () => {}, dispatchEvent: () => true, documentElement: { dataset: {} } });
  vi.stubGlobal('window', {});
  mocks.store.clear();
  mocks.card.mockClear();
  mocks.candles.mockClear();
  m15 = UP;
  const { leg } = await import('./uclu-tarama');
  flip = UP.findIndex((_, i) => i > 60 && leg(UP.slice(0, i + 1).map((c, k) => bar(c, k)) as never).dir === 1);
  // 1h and 15m have long turned; 5m turns on the candle that opens at T0 + 600
  mocks.candles.mockImplementation(async (_s: string, tf: string) => {
    const now = Math.floor(Date.now() / 1000 / SEC[tf]) * SEC[tf];
    if (tf === '5m') return UP.map((c, i) => bar(c, T0 + 600 + (i - flip) * 300)).filter((b) => b.time <= now);
    const p = tf === '15m' ? m15 : UP;
    return p.map((c, i) => bar(c, now - (p.length - 1 - i) * SEC[tf]));
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const start = async () => {
  vi.setSystemTime(T0 * 1000 + 5000);
  const { UcluTaramaView } = await import('./uclu-tarama');
  new UcluTaramaView({ rows: new Map([['BTCUSDT', { symbol: 'BTCUSDT', price: 1, vol24h: 1 }]]) } as unknown as Market, () => {});
  await vi.advanceTimersByTimeAsync(8 * 60_000);
};

describe('Üçlü Tarama', () => {
  it('names the states as the 3 Zaman strip does', async () => {
    const { utState } = await import('./uclu-tarama');
    expect(utState(1, -1, null)).toBe('bekle');
    expect(utState(1, 1, { dir: -1, ago: 0 })).toBe('hazir');
    expect(utState(-1, -1, { dir: -1, ago: 3 })).toBe('tetik');
    expect(utState(1, 1, { dir: 1, ago: 4 })).toBe('gec');
  });
  it('rings once when 5m closes turned the way of 1h and 15m', async () => {
    await start();
    expect(mocks.card).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(9 * 60_000);
    expect(mocks.card).toHaveBeenCalledTimes(1);
    const c = mocks.card.mock.calls[0][0][0];
    expect(c).toMatchObject({ title: 'BTC', dir: 1, theme: 'uclu', price: UP[flip].toFixed(2) });
    expect(Number(c.stop)).toBeLessThan(Number(c.price));
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    expect(mocks.card).toHaveBeenCalledTimes(1);
  });
  it('stays silent, and leaves 5m unasked, while 15m disagrees', async () => {
    m15 = DOWN;
    await start();
    await vi.advanceTimersByTimeAsync(9 * 60_000);
    expect(mocks.card).not.toHaveBeenCalled();
    expect(mocks.candles.mock.calls.some((c) => c[1] === '5m')).toBe(false);
  });
});
