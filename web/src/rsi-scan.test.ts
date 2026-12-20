import { describe, expect, it } from 'vitest';
import { rsiRead } from './rsi-scan';

const bars = (closes: number[]) => closes.map((c, i) => ({ time: i * 3600, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 1 }));

describe('rsiRead', () => {
  it('long fall is oversold', () => expect(rsiRead(bars(Array.from({ length: 60 }, (_, i) => 200 - i)))?.zone).toBe('satım'));
  it('bounce after a fall exits oversold', () => {
    const c = Array.from({ length: 60 }, (_, i) => 200 - i * 0.5);
    let r = rsiRead(bars(c));
    for (let k = 0; k < 6 && r && r.exit !== 1; k++) { c.push(c.at(-1)! + 1.5); r = rsiRead(bars(c)); }
    expect(r?.exit).toBe(1);
  });
});
