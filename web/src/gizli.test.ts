import { expect, it, vi } from 'vitest';

const kept: Record<string, unknown> = {};
vi.mock('./storage', () => ({ load: (k: string, d: unknown) => kept[k] ?? d, save: (k: string, v: unknown) => { kept[k] = v; } }));
const { gizle, gorunen } = await import('./gizli');

it('a hidden indicator is not drawn until it is shown again, and the choice is kept', () => {
  gizle('zikzak', true);
  gizle('zikzak', true);
  expect(gorunen(['ema', 'zikzak'])).toEqual(['ema']);
  expect(kept['studies.gizli']).toEqual(['zikzak']);
  gizle('zikzak', false);
  expect(gorunen(['ema', 'zikzak'])).toEqual(['ema', 'zikzak']);
});
