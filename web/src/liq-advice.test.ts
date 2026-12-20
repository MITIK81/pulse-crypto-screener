import { describe, expect, it } from 'vitest';
import { adviseLiq } from './liq-advice';

describe('likidasyon kartı', () => {
  it('little liquidation is calm', () => expect(adviseLiq(30_000, 20_000, -0.1, 100_000).tone).toBe('calm'));
  it('long flush while price still falls says wait for a bottom', () => expect(adviseLiq(900_000, 50_000, -1, 100_000).title).toContain('dip'));
  it('long flush with price holding prepares a long', () => expect(adviseLiq(900_000, 50_000, 0.1, 100_000).tone).toBe('up'));
  it('short squeeze while price rises says wait for a top', () => expect(adviseLiq(50_000, 900_000, 1, 100_000).title).toContain('tepe'));
  it('short flush with price stalling prepares a short', () => expect(adviseLiq(50_000, 900_000, -0.1, 100_000).tone).toBe('down'));
  it('both sides is two-way', () => expect(adviseLiq(500_000, 500_000, 0, 100_000).title).toContain('iki taraf'));
});
