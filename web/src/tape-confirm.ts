// Akış için üçlü teyit (17.12, user's request): the 1m/5m tape is only a candidate list. Each directional
// item (pump, dump, OI, liquidations) is checked once per symbol+direction (3 min cache): BTC 1h trend,
// the symbol's 1h trend (EMA50/200) and the last closed 5m candle's volume > 1.5x its 20-candle average.
// Rows that pass get ★★★, the rest are dimmed or hidden by the user's filter (`pulse.tapeFilter`).

import { candles } from './api';
import { htfTrend, volumeOk } from './confirm';
import { load, save } from './storage';
import type { TapeItem, TapeKind } from './types';
import { btcTrend } from './wave3';
import { EW_NAMES, atr, elliottRadar } from './indicators';
import { px } from './format';
import { domWarn } from './dominance';

export type TapeFilter = 'all' | 'mark' | 'only';
export const FILTER_LABEL: Record<TapeFilter, string> = { all: 'Filtre: kapalı', mark: 'Filtre: ★★★ işaretle', only: 'Filtre: yalnız ★★★' };
const NEXT: Record<TapeFilter, TapeFilter> = { all: 'mark', mark: 'only', only: 'all' };

export const tapeFilter = (): TapeFilter => load<TapeFilter>('tapeFilter', 'mark');
export function cycleFilter(): TapeFilter { const f = NEXT[tapeFilter()]; save('tapeFilter', f); return f; }

export const DIR: Partial<Record<TapeKind, 1 | -1>> = {
  PUMP_1M: 1, PUMP_5M: 1, OI_UP: 1, LIQ_SHORTS: 1, DUMP_1M: -1, DUMP_5M: -1, OI_DOWN: -1, LIQ_LONGS: -1,
};

export interface Plan { entry: number; stop: number; targets: number[] }
export interface Verdict { all: boolean; text: string; wave: string; plan: Plan | null }
const cache = new Map<string, { at: number; v: Verdict | null }>(); // null = checking
let btc = { at: 0, dir: 0 };

async function btc1h(): Promise<number> {
  if (Date.now() - btc.at < 10 * 60_000) return btc.dir;
  btc = { at: Date.now(), dir: btcTrend((await candles('BTCUSDT', '1h', 300)).slice(0, -1)) };
  return btc.dir;
}

/** The cached verdict, or undefined while it is not known yet (a check is then started once). */
export function verdict(t: TapeItem, onReady: (v?: Verdict, t?: TapeItem) => void): Verdict | undefined {
  const dir = DIR[t.kind];
  if (!dir || Date.now() - t.time > 15 * 60_000) return undefined;
  const key = `${t.symbol}|${dir}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 3 * 60_000) return hit.v ?? undefined;
  cache.set(key, { at: Date.now(), v: null });
  void (async () => {
    try {
      const [b, h, bars, h1] = await Promise.all([btc1h(), htfTrend(t.symbol, '5m'), candles(t.symbol, '5m', 30), candles(t.symbol, '1h', 300)]);
      // which Elliott wave the 1h chart is in (same radar as the grid)
      let wave = '';
      try {
        const ew = elliottRadar(h1.slice(0, -1));
        if (ew.type !== 'NONE') wave = `${EW_NAMES[ew.type]}${ew.dir === 1 ? ' ▲' : ew.dir === -1 ? ' ▼' : ''}`;
      } catch { /* too little data */ }
      const vol = volumeOk(bars.slice(0, -1));
      const ok = (x: boolean) => (x ? '✓' : '✗');
      const v: Omit<Verdict, 'plan'> = { all: b === dir && h === dir && vol, text: `BTC 1s ${ok(b === dir)} · Üst TF 1s ${ok(h === dir)} · Hacim ${ok(vol)}${wave ? ` · 1s dalga: ${wave}` : ''}${domWarn(t.symbol, dir) ? ` · ${domWarn(t.symbol, dir)}` : ''}`, wave };
      const full = { ...v, plan: plan(dir, bars.slice(0, -1), h1.slice(0, -1)) };
      cache.set(key, { at: Date.now(), v: full });
      onReady(full, t);
      return;
    } catch {
      cache.delete(key);
    }
    onReady();
  })();
  return undefined;
}

/**
 * Plan for a row: entry = last closed 5m close; stop beyond the 12-candle 5m swing by 0.25 ATR(5m),
 * at least 0.5 ATR(1h) away so a 5m wick does not stop it at once; targets 1R / 2R / 3R.
 */
export function plan(dir: number, m5: Parameters<typeof atr>[0], h1: Parameters<typeof atr>[0]): Plan | null {
  if (m5.length < 15 || h1.length < 15) return null;
  const entry = m5.at(-1)!.close;
  const a5 = atr(m5).at(-1) ?? 0;
  const a1 = atr(h1).at(-1) ?? 0;
  const last = m5.slice(-12);
  const swing = dir > 0 ? Math.min(...last.map((b) => b.low)) - 0.25 * a5 : Math.max(...last.map((b) => b.high)) + 0.25 * a5;
  const risk = Math.max(Math.abs(entry - swing), 0.5 * a1);
  if (!(risk > 0)) return null;
  return { entry, stop: entry - dir * risk, targets: [1, 2, 3].map((r) => entry + dir * r * risk) };
}

export const planText = (p: Plan) => `Giriş ${px(p.entry)} · Stop ${px(p.stop)} · H1 ${px(p.targets[0])} · H2 ${px(p.targets[1])} · H3 ${px(p.targets[2])}`;
