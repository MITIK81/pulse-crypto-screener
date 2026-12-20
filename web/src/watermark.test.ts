import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isOn, strength, watermarkRow } from './watermark';

describe('watermark', () => {
  const store = new Map<string, string>();
  beforeEach(() => { store.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) }); });
  afterEach(() => vi.unstubAllGlobals());

  it('is on and faint until the user says otherwise', () => {
    expect(isOn()).toBe(true);
    expect(strength()).toBe(12);
    expect(watermarkRow()).toContain('filigranı: Açık');
  });
  it('remembers off and keeps the strength in range', () => {
    store.set('pulse.watermark', 'false');
    expect(isOn()).toBe(false);
    expect(watermarkRow()).toContain('filigranı: Kapalı');
    store.set('pulse.watermarkPower', '900');
    expect(strength()).toBe(40);
    store.set('pulse.watermarkPower', '"x"');
    expect(strength()).toBe(12);
  });
});
