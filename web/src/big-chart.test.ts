import { describe, expect, it } from 'vitest';
import { inMiddle } from './big-chart';

describe('double click on the chart', () => {
  const chart = { w: 1200 };
  it('counts on the price pane', () => expect(inMiddle({ w: 1130, h: 500 }, chart)).toBe(true));
  it('leaves the price scale alone', () => expect(inMiddle({ w: 66, h: 500 }, chart)).toBe(false));
  it('leaves the time scale alone', () => expect(inMiddle({ w: 1130, h: 28 }, chart)).toBe(false));
});
