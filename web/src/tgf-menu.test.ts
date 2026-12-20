import { expect, it, vi } from 'vitest';

vi.mock('./storage', () => ({ load: (_k: string, d: unknown) => d, save: () => {} }));
const { tgfSymbols } = await import('./tgf-menu');
const { alarmKind, alarmTarget } = await import('./alarm-log');
const { alarmStudies } = await import('./alarm-open');
const { crossTitle } = await import('./macd-pro');

it('scans the coins that were chosen, the one on the chart always first', () => {
  const busy = ['BTCUSDT', 'XRPUSDT', 'ADAUSDT'];
  expect(tgfSymbols('open', 'ZECUSDT', busy, false)).toEqual(['ZECUSDT']);
  expect(tgfSymbols('main', 'BTCUSDT', busy, false)).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
  expect(tgfSymbols('top', 'ZECUSDT', busy, false)).toEqual(['ZECUSDT', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT']);
  expect(tgfSymbols('top', 'ZECUSDT', busy, true)).toEqual(['ZECUSDT']);
});

it('the MACD crossing is logged under its own name and opens its own indicator', () => {
  const title = `${crossTitle({ i: 1, dir: -1, deep: true })}: SOL 4s`;
  expect(alarmKind(title)).toBe('mkes');
  expect(alarmTarget(title)).toEqual({ symbol: 'SOLUSDT', tf: '4h' });
  expect(alarmStudies('mkes')).toEqual(['macdp']);
});
