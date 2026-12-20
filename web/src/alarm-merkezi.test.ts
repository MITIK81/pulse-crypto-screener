import { afterEach, describe, expect, it, vi } from 'vitest';
import { alarmAcik, alarmCevir } from './alarm-merkezi';
import { ALARMS } from './alarm-log';

describe('alarm switches', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('turns every alarm off and on again, with or without its own button on the page', () => {
    const store = new Map<string, string>(); let button = false;
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    const keys = [...new Set(ALARMS.flatMap((a) => a.key ?? []))];
    for (button of [false, true]) for (const key of keys) {
      vi.stubGlobal('document', { querySelector: () => (button ? { click: () => store.set(`pulse.${key}`, String(!alarmAcik(key))) } : null) });
      const on = alarmAcik(key);
      alarmCevir(key); expect(alarmAcik(key), key).toBe(!on);
      alarmCevir(key); expect(alarmAcik(key), key).toBe(on);
    }
  });
});
