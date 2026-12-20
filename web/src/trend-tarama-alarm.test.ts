import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Market } from './market';

const H2 = 7200;
const path = [...Array.from({ length: 60 }, (_, i) => 200 - i), ...Array.from({ length: 60 }, (_, i) => 141 + i * 1.5)];
const bar = (i: number) => ({ time: i * H2, open: path[i], high: path[i] + 0.5, low: path[i] - 0.5, close: path[i], volume: 1 });
const mocks = vi.hoisted(() => ({ candles: vi.fn(), card: vi.fn(), store: new Map<string, unknown>() }));
vi.mock('./api', () => ({ candles: mocks.candles }));
vi.mock('./trend-fx', () => ({ trendCard: mocks.card }));
vi.mock('./custom-sound', () => ({ mountSoundPicker: () => {}, playCustom: async () => true }));
vi.mock('./storage', () => ({
  load: (k: string, d: unknown) => (mocks.store.has(k) ? mocks.store.get(k) : d),
  save: (k: string, v: unknown) => void mocks.store.set(k, v),
}));

/** Just enough of an element for the view: it listens, has text, and finds more of itself. */
const el = (): unknown => ({ addEventListener: () => {}, setAttribute: () => {}, querySelector: () => el(), hidden: true, textContent: '', innerHTML: '', value: '' });

// the candle the AL label appears on
let flip = 0;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { querySelector: () => el(), addEventListener: () => {}, dispatchEvent: () => true, documentElement: { dataset: {} } });
  vi.stubGlobal('window', {});
  mocks.store.clear();
  mocks.card.mockClear();
  const { latestLabel } = await import('./trend-tarama');
  flip = path.findIndex((_, i) => i > 60 && latestLabel(path.slice(0, i + 1).map((_, k) => bar(k)) as never)?.dir === 1);
  // the exchange also sends the candle that is still open
  mocks.candles.mockImplementation(async (_s: string, tf: string) =>
    tf === '2h' ? path.map((_, i) => bar(i)).filter((b) => b.time <= Date.now() / 1000) : []);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const start = async (candle: number) => {
  vi.setSystemTime(candle * H2 * 1000 + 5000);
  const { TrendTaramaView } = await import('./trend-tarama');
  new TrendTaramaView({ rows: new Map([['BTCUSDT', { symbol: 'BTCUSDT', price: 1, vol24h: 1 }]]) } as unknown as Market, () => {});
  await vi.advanceTimersByTimeAsync(5 * 60_000);
};

it('rings once, only after the candle of the label has closed', async () => {
  await start(flip);
  // the label is already on the open candle: silent
  expect(mocks.card).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(H2 * 1000);
  expect(mocks.card).toHaveBeenCalledTimes(1);
  expect(mocks.card.mock.calls[0][0][0]).toMatchObject({ title: 'BTC', tf: '2 saat', dir: 1 });
  await vi.advanceTimersByTimeAsync(H2 * 1000);
  expect(mocks.card).toHaveBeenCalledTimes(1);
});

it('learns silently on the very first scan', async () => {
  await start(flip + 1);
  expect(mocks.card).not.toHaveBeenCalled();
});

it('does not trust a cached copy of a candle that was still open', async () => {
  await start(flip - 1);
  // the cache keeps serving the series as it was before the close
  const stale = path.slice(0, flip + 1).map((_, i) => bar(i));
  mocks.candles.mockImplementation(async (_s: string, tf: string) => (tf === '2h' ? stale : []));
  vi.setSystemTime((flip + 1) * H2 * 1000 + 5000);
  await vi.advanceTimersByTimeAsync(3 * 60_000);
  expect(mocks.card).not.toHaveBeenCalled();
});

it('stays silent while the alarm is off', async () => {
  mocks.store.set('tt.alarm', false);
  await start(flip);
  await vi.advanceTimersByTimeAsync(H2 * 1000);
  expect(mocks.card).not.toHaveBeenCalled();
});
