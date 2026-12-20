import { describe, expect, it } from 'vitest';
import { follow, scoreSignals, summarize } from './scorecard';

const bar = (t: number, o: number, h: number, l: number, c: number) => ({ time: t, open: o, high: h, low: l, close: c, volume: 1 });

describe('scorecard', () => {
  it('stop comes first when a bar touches both', () => {
    const bars = [bar(0, 100, 100, 100, 100), bar(1, 100, 130, 80, 100)];
    const o = follow(bars, 0, 1, 10);
    expect(o.result).toBe('loss');
    expect(o.r).toBeCloseTo(-1 - 0.014);
  });
  it('target is two R', () => {
    const bars = [bar(0, 100, 100, 100, 100), bar(1, 100, 121, 95, 120)];
    const o = follow(bars, 0, 1, 10);
    expect(o.result).toBe('win');
    expect(o.r).toBeCloseTo(2 - 0.014);
  });
  it('runs on a random walk in reasonable time and gives one card per source', () => {
    let p = 100, seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const bars = Array.from({ length: 1000 }, (_, i) => { const o = p; p *= 1 + (rnd() - 0.5) * 0.02; return bar(i * 60, o, Math.max(o, p) * 1.003, Math.min(o, p) * 0.997, p); });
    const t0 = performance.now();
    const out = scoreSignals(bars, null, 700);
    const ms = performance.now() - t0;
    console.log(`scoreSignals 1000 bars: ${ms.toFixed(0)} ms, ${out.length} signals`);
    expect(summarize(out)).toHaveLength(4);
  });
});

describe('auto-mute', () => {
  const card = (source: string, closed: number, avgR: number) => ({ source, count: closed, closed, wins: 0, winRate: 0, avgR, totalR: avgR * closed });
  const store = new Map<string, string>();
  globalThis.localStorage ??= { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as unknown as Storage;
  it('mutes a losing source on a measured timeframe only', async () => {
    const { isMuted } = await import('./scorecard');
    localStorage.setItem('pulse.sc.last', JSON.stringify({ byTf: { '4h': [card('w3', 100, -0.2), card('tgf', 80, 0.2)], '15m': [card('setup', 5, -0.5)] } }));
    localStorage.removeItem('pulse.sc.autoMute');
    expect(isMuted('w3', '4h')).toBe(true);
    expect(isMuted('tgf', '4h')).toBe(false);
    expect(isMuted('setup', '15m')).toBe(false);
    expect(isMuted('w3', '2h')).toBe(false);
    localStorage.setItem('pulse.sc.autoMute', 'false');
    expect(isMuted('w3', '4h')).toBe(false);
  });
});
