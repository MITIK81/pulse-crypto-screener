// "MACD uyumsuzluk trade" (17.12, user's request): MACD 12/26/9 divergences filtered by the trend.
// Price swing lows/highs (pivot 5/5, used only from pivot+5). Bull: lower price low, higher MACD line at it, 5-60 candles
// apart; bear mirrored. Trend filter: the dynamic main channel (regchan, 300-500) on candles up to the signal must point
// the same way (R² ≥ 0.25, not sideways). Entry: first MACD/signal cross in the divergence direction within 10 candles
// of confirmation (or at confirmation if already crossed). Stop: swing ∓ 1 ATR. Targets: channel mid, 2R, the far band.

import { atr, macd, rsi, type Bar } from './indicators';
import { channel } from './regchan';
import { fare, type RtSignal } from './rsitrend';

export interface MdSignal extends RtSignal { bull: boolean; a: number; b: number; pa: number; pb: number; chan: number; rsiAt: number; rsiZone: boolean; rsiDiv: boolean; grade: 'güçlü' | 'orta' | 'zayıf' }
const K = 5;

export function macdDivs(bars: Bar[], look = 300): MdSignal[] {
  const n = bars.length;
  if (n < 120) return [];
  const close = bars.map((b) => b.close);
  const { line, signal } = macd(close);
  const a = atr(bars, 14);
  const r = rsi(close, 14);
  const lows: number[] = [], highs: number[] = [];
  for (let j = K; j < n - K; j++) {
    let lo = true, hi = true;
    for (let m = j - K; m <= j + K; m++) {
      if (m === j) continue;
      if (bars[m].low < bars[j].low || (m > j && bars[m].low === bars[j].low)) lo = false;
      if (bars[m].high > bars[j].high || (m > j && bars[m].high === bars[j].high)) hi = false;
    }
    if (lo) lows.push(j);
    if (hi) highs.push(j);
  }
  const out: MdSignal[] = [];
  const from = Math.max(60, n - look);
  for (const [list, bull] of [[lows, true], [highs, false]] as const) {
    for (let k = 1; k < list.length; k++) {
      const p1 = list[k - 1], p2 = list[k], conf = p2 + K;
      if (conf < from || conf >= n || p2 - p1 < 5 || p2 - p1 > 60) continue;
      const m1 = line[p1], m2 = line[p2];
      if (m1 == null || m2 == null) continue;
      const priceOk = bull ? bars[p2].low < bars[p1].low : bars[p2].high > bars[p1].high;
      const macdOk = bull ? m2 > m1 : m2 < m1;
      if (!priceOk || !macdOk) continue;
      // trigger: MACD on the divergence's side of its signal line
      let i = -1;
      for (let q = conf; q < Math.min(n, conf + 10); q++) {
        const l = line[q], s = signal[q];
        if (l == null || s == null) continue;
        if (bull ? l > s : l < s) { i = q; break; }
      }
      if (i < 0) continue;
      // invalid if price already broke the swing before entry
      const swing = bull ? bars[p2].low : bars[p2].high;
      if (bars.slice(p2 + 1, i + 1).some((b) => (bull ? b.low < swing : b.high > swing))) continue;
      const ch = channel(bars.slice(0, i + 1), 300, 500);
      const dir: 1 | -1 = bull ? 1 : -1;
      if (!ch || ch.dir !== dir) continue;
      const at = a[i] ?? 0, entry = close[i], stop = swing - dir * at, R = (entry - stop) * dir;
      if (!(R > 0)) continue;
      const far = ch.mid + dir * 2 * ch.sd;
      const cand = [ch.mid, entry + dir * 2 * R, far, entry + dir * R, entry + dir * 3 * R].filter((t) => (t - entry) * dir >= 0.8 * R).sort((x, y) => (x - y) * dir);
      const t: number[] = [];
      for (const c of cand) if (!t.length || (c - t.at(-1)!) * dir > 0.3 * R) t.push(c);
      // RSI (17.12): extreme zone at the 2nd swing (≤35 / ≥65) and/or RSI divergence on the same two swings
      const r1 = r[p1] ?? 50, r2 = r[p2] ?? 50;
      const rsiZone = bull ? Math.min(r2, ...r.slice(p2 - 3, p2 + 4).map((v) => v ?? 50)) <= 35 : Math.max(r2, ...r.slice(p2 - 3, p2 + 4).map((v) => v ?? 50)) >= 65;
      const rsiDiv = bull ? r2 > r1 : r2 < r1;
      const grade = rsiZone && rsiDiv ? 'güçlü' : rsiZone || rsiDiv ? 'orta' : 'zayıf';
      const sig: MdSignal = { i, dir, entry, stop, targets: t.slice(0, 3), status: 'açık', bull, a: p1, b: p2, pa: bull ? bars[p1].low : bars[p1].high, pb: swing, chan: ch.len, rsiAt: r2, rsiZone, rsiDiv, grade };
      fare(sig, bars, Math.min(n - 1, i + 48));
      out.push(sig);
    }
  }
  return out.sort((x, y) => x.i - y.i);
}
