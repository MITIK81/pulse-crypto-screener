import { describe, expect, it } from 'vitest';
import { coinOf, pickId } from './web-mood';

describe('coin on the web', () => {
  it('finds the coin behind a Binance symbol', () => { expect(coinOf('1000PEPEUSDT')).toBe('PEPE'); expect(coinOf('ETHUSDT')).toBe('ETH'); });
  it('takes the largest coin of that ticker, and none when the ticker is missing', () => {
    const list = [{ id: 'fake', symbol: 'sui', market_cap_rank: 2100 }, { id: 'sui', symbol: 'SUI', market_cap_rank: 14 }, { id: 'x', symbol: 'SUIP', market_cap_rank: 3 }];
    expect(pickId(list, 'SUI')).toBe('sui');
    expect(pickId(list, 'ABC')).toBeNull();
  });
});
