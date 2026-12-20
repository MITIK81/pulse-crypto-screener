import { describe, expect, it } from 'vitest';
import { domWarn } from './dominance';

describe('domWarn', () => {
  it('is empty before data arrives', () => expect(domWarn('ETHUSDT', 1)).toBe(''));
});
