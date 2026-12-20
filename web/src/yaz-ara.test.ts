import { expect, it, vi } from 'vitest';

vi.mock('./views', () => ({ currentView: () => 'screener' }));
const { keyMeaning } = await import('./yaz-ara');
const { coinQuery } = await import('./palette');
const key = (k: string, more = {}) => keyMeaning({ key: k, altKey: false, ctrlKey: false, metaKey: false, ...more });

it('a letter starts a search, Alt + letter is the old shortcut, the rest is left alone', () => {
  expect(['b', 'S', 'ı', 'İ'].map((k) => key(k))).toEqual(['search', 'search', 'search', 'search']);
  expect(key('b', { altKey: true })).toBe('shortcut');
  expect([key('1'), key('Enter'), key('/'), key('k', { ctrlKey: true }), key('b', { repeat: true })]).toEqual([null, null, null, null, null]);
});

it('finds a coin by its ticker, its pair or its full name', () => {
  expect(coinQuery('btc')).toEqual(['BTC']);
  expect(coinQuery('SOL/USDT')).toEqual(['SOL']);
  expect(coinQuery('bitcoin')).toEqual(['BITCOIN', 'BTC', 'BCH']);
  expect(coinQuery('ripple')).toEqual(['RIPPLE', 'XRP']);
  expect(coinQuery('rıpple')).toEqual(['RIPPLE', 'XRP']);
});
