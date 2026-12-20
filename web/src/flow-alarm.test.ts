import { describe, expect, it } from 'vitest';
import { classifyFlow } from './flow-alarm';

describe('fonlama/OI', () => {
  it('reads price against open interest', () => {
    expect(classifyFlow(2, -3)).toBe('weakUp');
    expect(classifyFlow(-2, -3)).toBe('weakDown');
    expect(classifyFlow(2, 5)).toBe('strongUp');
    expect(classifyFlow(-2, 5)).toBe('strongDown');
    expect(classifyFlow(1, -5)).toBeNull();
    expect(classifyFlow(2, 1)).toBeNull();
  });
});
