// "Formasyon Avcısı" (17.12, user's request): candle patterns on high-volume candles (yutan boğa/ayı, çekiç, kayan
// yıldız, doji dönüşü, sabah/akşam yıldızı), chart patterns (ikili dip/tepe, yükselen/alçalan kama, OBO/TOBO) and
// harmonics (Gartley, Bat, Butterfly, Crab). Each gives AL/SAT with entry (close), stop, 3 targets and a ★ score.
// No look-ahead: a pivot is used only from its confirmation bar (pivot + K). Outcome with rsitrend.fare.

import { atr, ema, rsi, type Bar } from './indicators';
import { fare, type RtSignal } from './rsitrend';

export type PatKind = 'mum' | 'ikili' | 'kama' | 'obo' | 'harmonik' | 'bayrak';
export interface Seg { a: number; pa: number; b: number; pb: number; label?: string }
export interface PatSignal extends RtSignal { kind: PatKind; name: string; score: number; vol: number; draw: Seg[] }

const K = 3;
interface Piv { i: number; p: number; hi: boolean }

/** swing highs/lows (K bars each side), alternating, the more extreme kept when two of a kind follow */
export function pivots(bars: Bar[], k = K): Piv[] {
  const out: Piv[] = [];
  for (const q of rawPivots(bars, k)) addPivot(out, q);
  return out;
}

/** one more confirmed swing for an alternating list: a more extreme one of the same kind replaces the last */
function addPivot(out: Piv[], q: Piv) {
  const last = out.at(-1);
  if (last && last.hi === q.hi) { if (q.hi ? q.p > last.p : q.p < last.p) out[out.length - 1] = q; }
  else out.push(q);
}

function rawPivots(bars: Bar[], k: number): Piv[] {
  const raw: Piv[] = [];
  for (let j = k; j < bars.length - k; j++) {
    let hi = true, lo = true;
    for (let m = j - k; m <= j + k; m++) {
      if (m === j) continue;
      if (bars[m].high > bars[j].high || (m > j && bars[m].high === bars[j].high)) hi = false;
      if (bars[m].low < bars[j].low || (m > j && bars[m].low === bars[j].low)) lo = false;
    }
    if (hi) raw.push({ i: j, p: bars[j].high, hi: true });
    if (lo) raw.push({ i: j, p: bars[j].low, hi: false });
  }
  return raw;
}

const HARM: Array<{ name: string; b: [number, number]; d: [number, number]; xStop: boolean }> = [
  { name: 'Gartley', b: [0.55, 0.68], d: [0.74, 0.83], xStop: true },
  { name: 'Bat', b: [0.38, 0.52], d: [0.85, 0.92], xStop: true },
  { name: 'Butterfly', b: [0.74, 0.83], d: [1.24, 1.65], xStop: false },
  { name: 'Crab', b: [0.38, 0.65], d: [1.55, 1.7], xStop: false },
];

export function patterns(bars: Bar[], look = 300): PatSignal[] {
  const n = bars.length;
  if (n < 60) return [];
  const close = bars.map((b) => b.close);
  const a = atr(bars, 14), e20 = ema(close, 20), r = rsi(close, 14), e50 = ema(close, 50), e200 = ema(close, 200);
  const trend = (i: number) => (e50[i] == null || e200[i] == null ? 0 : e50[i]! > e200[i]! ? 1 : -1);
  const vol = bars.map((b) => b.volume);
  const vx = (i: number) => { let s = 0; for (let m = i - 20; m < i; m++) s += vol[m]; return s > 0 ? vol[i] / (s / 20) : 0; };
  const down = (i: number) => close[i] < close[i - 5] && (e20[i] === null || close[i] < e20[i]!);
  const up = (i: number) => close[i] > close[i - 5] && (e20[i] === null || close[i] > e20[i]!);
  const rsiX = (i: number, dir: number) => [i, i - 1, i - 2].some((m) => r[m] !== null && (dir === 1 ? r[m]! <= 35 : r[m]! >= 65));
  // swings are added as they confirm: a later, more extreme one must not erase what was known before it (18.12)
  const raw = rawPivots(bars, K), P: Piv[] = [];
  const out: PatSignal[] = [];
  const last: Record<string, number> = {};
  const done = new Set<string>();

  const add = (i: number, dir: 1 | -1, kind: PatKind, name: string, stop: number, extra: number[], score: number, draw: Seg[] = []) => {
    const entry = close[i], R = (entry - stop) * dir;
    if (!(R > 0) || (last[name] !== undefined && i - last[name] < 4)) return;
    const cand = [entry + dir * R, ...extra, entry + dir * 2 * R, entry + dir * 3 * R].filter((t) => (t - entry) * dir >= 0.8 * R).sort((x, y) => (x - y) * dir);
    const t: number[] = [];
    for (const c of cand) if (!t.length || (c - t.at(-1)!) * dir > 0.3 * R) t.push(c);
    const s: PatSignal = { i, dir, entry, stop, targets: t.slice(0, 3), status: 'açık', kind, name, score: Math.min(3, score), vol: vx(i), draw };
    fare(s, bars, Math.min(n - 1, i + 48));
    out.push(s);
    last[name] = i;
  };

  let m = 0;
  for (let i = Math.max(30, n - look); i < n; i++) {
    const at = a[i];
    if (!at) continue;
    while (m < raw.length && raw[m].i + K <= i) addPivot(P, raw[m++]);
    const conf = P.slice(-8);
    const b = bars[i], p = bars[i - 1], v = vx(i);
    const body = Math.abs(b.close - b.open), rng = b.high - b.low, pb = Math.abs(p.close - p.open);

    // --- candle patterns: only on high-volume candles (≥1.5× the 20-candle average) ---
    if (v >= 1.5 && rng > 0) {
      const sc = (dir: number) => 1 + (rsiX(i, dir) ? 1 : 0) + (v >= 2.5 ? 1 : 0);
      if (down(i - 1) && p.close < p.open && b.close > b.open && b.close >= p.open && b.open <= p.close && body > pb) add(i, 1, 'mum', 'Yutan boğa', Math.min(b.low, p.low) - 0.25 * at, [], sc(1));
      else if (up(i - 1) && p.close > p.open && b.close < b.open && b.close <= p.open && b.open >= p.close && body > pb) add(i, -1, 'mum', 'Yutan ayı', Math.max(b.high, p.high) + 0.25 * at, [], sc(-1));
      else if (down(i - 1) && Math.min(b.open, b.close) - b.low >= 0.6 * rng && body <= 0.3 * rng && b.high - Math.max(b.open, b.close) <= 0.15 * rng) add(i, 1, 'mum', 'Çekiç', b.low - 0.25 * at, [], sc(1));
      else if (up(i - 1) && b.high - Math.max(b.open, b.close) >= 0.6 * rng && body <= 0.3 * rng && Math.min(b.open, b.close) - b.low <= 0.15 * rng) add(i, -1, 'mum', 'Kayan yıldız', b.high + 0.25 * at, [], sc(-1));
      else {
        const d = bars[i - 1], dr = d.high - d.low;
        if (dr > 0.5 * at && Math.abs(d.close - d.open) <= 0.1 * dr) {
          if (down(i - 2) && b.close > d.high) add(i, 1, 'mum', 'Doji dönüşü', d.low - 0.25 * at, [], sc(1));
          else if (up(i - 2) && b.close < d.low) add(i, -1, 'mum', 'Doji dönüşü', d.high + 0.25 * at, [], sc(-1));
        } else {
          const x = bars[i - 2], xb = Math.abs(x.close - x.open), yb = Math.abs(p.close - p.open);
          const lo3 = Math.min(x.low, p.low, b.low), hi3 = Math.max(x.high, p.high, b.high);
          if (down(i - 2) && x.close < x.open && xb >= 0.6 * at && yb <= 0.3 * at && b.close > b.open && b.close > (x.open + x.close) / 2) add(i, 1, 'mum', 'Sabah yıldızı', lo3 - 0.25 * at, [], sc(1));
          else if (up(i - 2) && x.close > x.open && xb >= 0.6 * at && yb <= 0.3 * at && b.close < b.open && b.close < (x.open + x.close) / 2) add(i, -1, 'mum', 'Akşam yıldızı', hi3 + 0.25 * at, [], sc(-1));
        }
      }
    }
    // --- bayrak / flama (17.12): a pole ≥3 ATR in ≤8 candles, then 4-15 quiet candles holding ≥50% of it, close out on volume ---
    if (v >= 1.2) {
      for (let L = 4; L <= 15; L++) {
        const c0 = i - L, pe = c0 - 1;
        if (pe < 10) break;
        const cons = bars.slice(c0, i);
        const hi = Math.max(...cons.map((q) => q.high)), lo = Math.min(...cons.map((q) => q.low));
        let done1 = false;
        for (const dir of [1, -1] as const) {
          let ps = -1;
          for (let j = pe - 1; j >= pe - 8; j--) if ((close[pe] - close[j]) * dir >= 3 * at) { ps = j; break; }
          if (ps < 0) continue;
          const pole = Math.abs(close[pe] - close[ps]);
          if (hi - lo > 0.5 * pole) continue;
          if (dir === 1 ? lo < close[pe] - 0.5 * pole || !(close[i] > hi) || close[i - 1] > hi : hi > close[pe] + 0.5 * pole || !(close[i] < lo) || close[i - 1] < lo) continue;
          const half = Math.floor(L / 2), r1 = cons.slice(0, half), r2 = cons.slice(half);
          const rg = (q: typeof cons) => Math.max(...q.map((x) => x.high)) - Math.min(...q.map((x) => x.low));
          const name = rg(r2) < 0.7 * rg(r1) ? 'Flama' : 'Bayrak';
          add(i, dir, 'bayrak', `${name} ${dir === 1 ? 'boğa' : 'ayı'}`, dir === 1 ? lo - 0.25 * at : hi + 0.25 * at, [close[i] + dir * pole], 1 + (v >= 1.5 ? 1 : 0) + (trend(i) === dir ? 1 : 0),
            [{ a: ps, pa: close[ps], b: pe, pb: close[pe], label: 'direk' }, { a: c0, pa: hi, b: i, pb: hi }, { a: c0, pa: lo, b: i, pb: lo }]);
          done1 = true; break;
        }
        if (done1) break;
      }
    }
    if (conf.length < 3) continue;
    const cs = (vv: number) => 1 + (vv >= 1.5 ? 1 : 0) + (vv >= 2.5 ? 1 : 0);

    // --- ikili dip / ikili tepe: neckline close-through, volume ≥1.2× ---
    {
      const [x, y, z] = conf.slice(-3);
      if (z && i - z.i <= 30 && z.i - x.i >= 6 && Math.abs(x.p - z.p) <= 0.6 * at && v >= 1.2) {
        const key = `ikili${z.i}`;
        const ext = bars.slice(z.i + 1, i + 1);
        if (!z.hi && y.hi && y.p - Math.max(x.p, z.p) >= 1.5 * at && close[i] > y.p && close[i - 1] <= y.p && !done.has(key) && ext.every((q) => q.low >= Math.min(x.p, z.p) - 0.25 * at)) {
          const h = y.p - Math.min(x.p, z.p); done.add(key);
          add(i, 1, 'ikili', 'İkili dip', Math.min(x.p, z.p) - 0.25 * at, [y.p + h, y.p + 1.618 * h], cs(v), [{ a: x.i, pa: x.p, b: y.i, pb: y.p }, { a: y.i, pa: y.p, b: z.i, pb: z.p }, { a: x.i, pa: y.p, b: i, pb: y.p, label: 'boyun' }]);
        } else if (z.hi && !y.hi && Math.min(x.p, z.p) - y.p >= 1.5 * at && close[i] < y.p && close[i - 1] >= y.p && !done.has(key) && ext.every((q) => q.high <= Math.max(x.p, z.p) + 0.25 * at)) {
          const h = Math.max(x.p, z.p) - y.p; done.add(key);
          add(i, -1, 'ikili', 'İkili tepe', Math.max(x.p, z.p) + 0.25 * at, [y.p - h, y.p - 1.618 * h], cs(v), [{ a: x.i, pa: x.p, b: y.i, pb: y.p }, { a: y.i, pa: y.p, b: z.i, pb: z.p }, { a: x.i, pa: y.p, b: i, pb: y.p, label: 'boyun' }]);
        }
      }
    }

    // --- OBO / TOBO: head beyond both shoulders, shoulders within 1 ATR, neckline through the two troughs/peaks ---
    if (conf.length >= 5 && v >= 1.2) {
      const [s1, n1, hd, n2, s2] = conf.slice(-5);
      if (i - s2.i <= 30 && !done.has(`obo${s2.i}`)) {
        const neck = (j: number) => n1.p + ((n2.p - n1.p) / (n2.i - n1.i)) * (j - n1.i);
        if (s1.hi && hd.p > s1.p + 0.5 * at && hd.p > s2.p + 0.5 * at && Math.abs(s1.p - s2.p) <= at && close[i] < neck(i) && close[i - 1] >= neck(i - 1)) {
          done.add(`obo${s2.i}`); const h = hd.p - neck(hd.i);
          add(i, -1, 'obo', 'OBO', s2.p + 0.25 * at, [close[i] - h], cs(v), [{ a: s1.i, pa: s1.p, b: n1.i, pb: n1.p }, { a: n1.i, pa: n1.p, b: hd.i, pb: hd.p }, { a: hd.i, pa: hd.p, b: n2.i, pb: n2.p }, { a: n2.i, pa: n2.p, b: s2.i, pb: s2.p }, { a: n1.i, pa: n1.p, b: i, pb: neck(i), label: 'boyun' }]);
        } else if (!s1.hi && hd.p < s1.p - 0.5 * at && hd.p < s2.p - 0.5 * at && Math.abs(s1.p - s2.p) <= at && close[i] > neck(i) && close[i - 1] <= neck(i - 1)) {
          done.add(`obo${s2.i}`); const h = neck(hd.i) - hd.p;
          add(i, 1, 'obo', 'TOBO', s2.p - 0.25 * at, [close[i] + h], cs(v), [{ a: s1.i, pa: s1.p, b: n1.i, pb: n1.p }, { a: n1.i, pa: n1.p, b: hd.i, pb: hd.p }, { a: hd.i, pa: hd.p, b: n2.i, pb: n2.p }, { a: n2.i, pa: n2.p, b: s2.i, pb: s2.p }, { a: n1.i, pa: n1.p, b: i, pb: neck(i), label: 'boyun' }]);
        }
      }
    }

    // --- kama: two highs and two lows, both lines the same way and converging; close through the line ---
    if (conf.length >= 4 && v >= 1.2) {
      const hs = conf.filter((q) => q.hi).slice(-2), ls = conf.filter((q) => !q.hi).slice(-2);
      if (hs.length === 2 && ls.length === 2) {
        const [h1, h2] = hs, [l1, l2] = ls;
        const start = Math.min(h1.i, l1.i), endP = Math.max(h2.i, l2.i);
        const sh = (h2.p - h1.p) / (h2.i - h1.i), sl = (l2.p - l1.p) / (l2.i - l1.i);
        const H = (j: number) => h2.p + sh * (j - h2.i), L = (j: number) => l2.p + sl * (j - l2.i);
        const key = `kama${h1.i}-${l1.i}`;
        if (i - endP <= 25 && i - start <= 90 && !done.has(key) && H(i) > L(i)) {
          const draw = (end: number) => [{ a: h1.i, pa: h1.p, b: end, pb: H(end) }, { a: l1.i, pa: l1.p, b: end, pb: L(end) }];
          const recentHi = Math.max(...bars.slice(endP, i + 1).map((q) => q.high)), recentLo = Math.min(...bars.slice(endP, i + 1).map((q) => q.low));
          if (sh > 0 && sl > 0 && sl > sh && close[i] < L(i) && close[i - 1] >= L(i - 1)) {
            done.add(key); add(i, -1, 'kama', 'Yükselen kama', recentHi + 0.25 * at, [l1.p], cs(v), draw(i));
            // filtered variant (17.12): the wedge breaks the way the EMA50/200 trend already points, volume ≥1.5×
            if (trend(i) === -1 && v >= 1.5) add(i, -1, 'kama', 'Yükselen kama (trend+hacim)', recentHi + 0.25 * at, [l1.p], cs(v) + 1, draw(i));
          } else if (sh < 0 && sl < 0 && sh < sl && close[i] > H(i) && close[i - 1] <= H(i - 1)) {
            done.add(key); add(i, 1, 'kama', 'Alçalan kama', recentLo - 0.25 * at, [h1.p], cs(v), draw(i));
            if (trend(i) === 1 && v >= 1.5) add(i, 1, 'kama', 'Alçalan kama (trend+hacim)', recentLo - 0.25 * at, [h1.p], cs(v) + 1, draw(i));
          }
        }
      }
    }

    // --- harmonics: X A B C D, the bar D is confirmed ---
    if (conf.length >= 5 && conf.at(-1)!.i + K === i) {
      const [X, A, B, C, D] = conf.slice(-5);
      const xa = Math.abs(A.p - X.p), ab = Math.abs(B.p - A.p), bc = Math.abs(C.p - B.p);
      if (xa > 2 * at && ab > 0) {
        const rb = ab / xa, rc = bc / ab, rd = Math.abs(A.p - D.p) / xa;
        const dir: 1 | -1 = D.hi ? -1 : 1;
        for (const h of HARM) {
          if (rb < h.b[0] || rb > h.b[1] || rc < 0.38 || rc > 0.886 || rd < h.d[0] || rd > h.d[1]) continue;
          const ad = Math.abs(A.p - D.p);
          const stop = h.xStop ? X.p - dir * 0.25 * at : D.p - dir * Math.max(0.5 * at, 0.13 * xa);
          add(i, dir, 'harmonik', `${h.name}`, dir === 1 ? Math.min(stop, D.p - 0.25 * at) : Math.max(stop, D.p + 0.25 * at), [D.p + dir * 0.382 * ad, D.p + dir * 0.618 * ad, C.p], 1 + (rsiX(D.i, dir) ? 1 : 0) + (v >= 1.5 ? 1 : 0),
            [{ a: X.i, pa: X.p, b: A.i, pb: A.p, label: 'X' }, { a: A.i, pa: A.p, b: B.i, pb: B.p, label: 'A' }, { a: B.i, pa: B.p, b: C.i, pb: C.p, label: 'B' }, { a: C.i, pa: C.p, b: D.i, pb: D.p, label: 'C' }]);
          break;
        }
      }
    }
  }
  return out;
}
