import { afterEach, describe, expect, it, vi } from 'vitest';
import { alarmKind, alarmTarget } from './alarm-log';
import { alarmStudies } from './alarm-open';
import type { Bar } from './indicators';
import { PivotAlarm, pivotTablo, pivotText, pivotTitle, taranan, yeniPivot } from './pivot-alarm';
import { waveNavigator, WN } from './wavenav';
import { zigzag } from './wavepro';

const feed = vi.hoisted(() => ({ bars: [] as unknown[] }));
vi.mock('./api', () => ({ candles: async (s: string, tf: string) => (s === 'SOLUSDT' && tf === '1h' ? feed.bars : []) }));

let seed = 5, p = 100;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const bars = Array.from({ length: 900 }, (_, i) => { const open = p; p *= 1 + (rnd() - 0.5) * 0.012 + Math.sin(i / 14) * 0.006; return { time: i * 3600, open, close: p, high: Math.max(open, p) * 1.002, low: Math.min(open, p) * 0.998, volume: 1 } as Bar; });
const all = zigzag(bars);

describe('pivot alarm', () => {
  it('reads the very labels of the chart', () => {
    expect(all.length).toBeGreaterThan(6);
    expect(waveNavigator(bars).pivots.map((v) => [v.i, v.dir])).toEqual(all.slice(-WN.pivotsToKeep).map((v) => [v.i, v.dir]));
  });
  it('rings on the candle the label becomes known, once for each label', () => {
    const rung = bars.flatMap((_, n) => { const v = yeniPivot(bars.slice(0, n + 1)); return v ? [[n - v.ago, v.dir]] : []; });
    expect(rung).toEqual(all.map((v) => [v.i, v.dir]));
    expect(new Set(rung.map((r) => r[1])).size).toBe(2);
  });
  it('is known to the alarm log and opens its own chart', () => {
    for (const dir of [1, -1] as const) {
      const v = yeniPivot(bars.slice(0, all.find((x) => x.dir === dir)!.at + 1))!, t = pivotTitle(v, 'SOLUSDT', '1h'), id = alarmKind(t);
      expect(id).toBe(dir > 0 ? 'pvh' : 'pvl'); expect(alarmTarget(t)).toEqual({ symbol: 'SOLUSDT', tf: '1h' }); expect(alarmStudies(id)).toEqual(['wpro']);
      expect(pivotText(v)).toContain(`${v.ago} mum önce`);
    }
  });

  it('lights exactly the charts it scans', () => {
    expect(Object.fromEntries(taranan('SOLUSDT'))).toEqual({ SOLUSDT: ['15m', '30m', '1h', '2h', '4h', '1d'], BTCUSDT: ['1h', '4h', '1d'], ETHUSDT: ['1h', '4h', '1d'] });
    const html = pivotTablo('XRPUSDT', new Map([['XRPUSDT|1h', { dir: -1 as const, ago: 14, price: 2 }]]), 1);
    expect([...html.matchAll(/data-pv="([^"]+)"/g)].map((m) => m[1])).toEqual(taranan('XRPUSDT').flatMap(([s, t]) => t.map((x) => `${s}|${x}`)));
    expect(html).toContain('15 grafik taranıyor'); expect(html).toContain('🔻 Dip'); expect(html).toContain('14 mum önce');
  });

  describe('on the page', () => {
    afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
    const run = async (off: string | null, late = 0) => {
      const cards: { innerHTML: string; className: string }[] = [], store = new Map<string, string>(off ? [[`pulse.${off}`, 'false']] : []);
      const v = all.find((x) => x.dir === -1)!, cut = bars.slice(0, v.at + 1);
      feed.bars = [...cut, { ...cut.at(-1)!, time: cut.length * 3600 }];
      vi.useFakeTimers(); vi.setSystemTime((cut.length * 3600 + 60 + late) * 1000);
      vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, x: string) => void store.set(k, x), removeItem: (k: string) => void store.delete(k) });
      vi.stubGlobal('window', {});
      vi.stubGlobal('document', { addEventListener() {}, getElementById: () => ({ prepend: (c: never) => cards.push(c) }), createElement: () => ({ dataset: {}, setAttribute() {} }) });
      const a = new PivotAlarm(() => 'SOLUSDT');
      await a.scan(); await a.scan();
      return cards;
    };
    it('shows one card, however often it looks', async () => { const c = await run(null); expect(c).toHaveLength(1); expect(c[0].innerHTML).toContain('🔻 Pivot Low: SOL 1s'); expect(c[0].className).toBe('toast up'); });
    it('is silent when its own switch is off, not the other one', async () => { expect(await run('pivotLowAlarm')).toHaveLength(0); expect(await run('pivotHighAlarm')).toHaveLength(1); });
    it('does not ring for old news', async () => expect(await run(null, 3000)).toHaveLength(0));
  });
});
