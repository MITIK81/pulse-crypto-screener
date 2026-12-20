// Wave Navigator v2.0.1 (WavesUnchained), ported from the Pine v6 source with default inputs:
// ATR(14)×2 ZigZag on SMA(hl2, 3), min 10 bars per swing, 21 pivots kept, impulse / zigzag /
// diagonal / flat detection over the last 6 windows, weighted confidence, best 2 patterns shown
// when valid and ≥ 60, or ≥ 75 whatever their validity. Patterns are re-detected only when a
// pivot is confirmed, exactly like the script, so the result does not repaint.

import { atr, rsi, sma, type Bar } from './indicators';

export type WnType = 'IMPULSE' | 'CORRECTION' | 'LEADING_DIAGONAL' | 'ENDING_DIAGONAL' | 'REGULAR_FLAT' | 'EXPANDED_FLAT' | 'RUNNING_FLAT';

export interface WnPivot { i: number; p: number; dir: 1 | -1 }

export interface WnPattern {
  type: WnType;
  start: number; // index into pivots
  count: number;
  valid: boolean;
  dir: 'UP' | 'DOWN';
  violations: string[];
  confidence: number;
  structure: number;
  retracement: number;
  extension: number;
  momentum: number;
}

export interface WnLevel { price: number; label: string; ideal: boolean }

export interface WaveNav {
  pivots: WnPivot[];
  patterns: WnPattern[]; // sorted by confidence, best first
  shown: WnPattern[]; // what the script draws (top 2 that pass the display rule)
  targets: WnLevel[]; // projection of the best shown pattern
}

export const WN = {
  atrLen: 14, atrMult: 2, minSwingBars: 10, smoothLen: 3, pivotsToKeep: 21,
  windows: 6, fibTol: 0.1, minScore: 60, top: 2, momLen: 14,
};

const inFib = (a: number, t: number, tol = WN.fibTol) => a >= t * (1 - tol) && a <= t * (1 + tol);

export function waveNavigator(bars: Bar[]): WaveNav {
  const n = bars.length;
  const src = sma(bars.map((b) => (b.high + b.low) / 2), Math.max(1, WN.smoothLen));
  const thr = atr(bars, WN.atrLen);
  const mom = rsi(bars.map((b) => b.close), WN.momLen);
  const piv: WnPivot[] = [];
  let patterns: WnPattern[] = [];

  let lastExt = NaN, lastIdx = 0, dir = 0;
  for (let i = 0; i < n; i++) {
    const s = src[i];
    if (s === null) continue;
    if (Number.isNaN(lastExt)) { lastExt = s; lastIdx = i; dir = 0; }
    let updated = false;
    if (dir >= 0 && s > lastExt) { lastExt = s; lastIdx = i; dir = 1; updated = true; }
    if (dir <= 0 && s < lastExt) { lastExt = s; lastIdx = i; dir = -1; updated = true; }
    const t = thr[i];
    const confirmed = t !== null && Math.abs(s - lastExt) >= WN.atrMult * t && i - lastIdx >= WN.minSwingBars && dir !== 0;
    if (confirmed && !updated) {
      piv.push({ i: lastIdx, p: lastExt, dir: dir as 1 | -1 });
      if (piv.length > WN.pivotsToKeep) piv.shift();
      lastExt = s; lastIdx = i; dir = -dir;
      patterns = detect(piv, bars, mom);
    }
  }

  patterns.sort((a, b) => b.confidence - a.confidence);
  const shown = patterns.slice(0, WN.top).filter((p) => (p.valid && p.confidence >= WN.minScore) || p.confidence >= 75);
  // one slot per family, as in the script's drawing pools
  return { pivots: piv, patterns, shown, targets: shown.length ? targets(shown[0], piv) : [] };
}

function alternates(piv: WnPivot[], s: number, c: number) {
  if (piv.length < s + c) return false;
  for (let k = s; k < s + c - 1; k++) if (piv[k].dir * piv[k + 1].dir >= 0) return false;
  return true;
}

export function detect(piv: WnPivot[], bars: Bar[], mom: Array<number | null>): WnPattern[] {
  const out: WnPattern[] = [];
  const pc = piv.length;
  const P = (k: number) => piv[k].p;
  const weigh = (c: WnPattern, overlap: number, time: number) =>
    c.structure * 0.35 + c.retracement * 0.25 + overlap * 0.15 + c.extension * 0.08 + time * 0.07 + c.momentum * 0.1;

  // ---- 5-wave windows: impulse and diagonals ----
  if (pc >= 6) {
    const latest = pc - 6;
    for (let s = latest; s >= Math.max(0, latest - (WN.windows - 1)); s--) {
      const [p0, p1, p2, p3, p4, p5] = [0, 1, 2, 3, 4, 5].map((k) => P(s + k));
      const [x0, x1, x2, x3, x4, x5] = [0, 1, 2, 3, 4, 5].map((k) => piv[s + k].i);
      const d = piv[s + 1].dir > 0 ? 'UP' : 'DOWN';
      const alt = alternates(piv, s, 6);
      const noOverlap = piv[s + 1].dir > 0 ? !(p4 < p1) : !(p4 > p1);
      const w1 = Math.abs(p1 - p0), w2 = Math.abs(p2 - p1), w3 = Math.abs(p3 - p2), w4 = Math.abs(p4 - p3), w5 = Math.abs(p5 - p4);
      const v: string[] = [];
      if (!alt) v.push('Sıra bozuk');
      if (!noOverlap) v.push('1/4 çakışma');
      let structure = (alt ? 50 : 0) + (noOverlap ? 50 : 0);
      const w3ok = w3 >= w1 || w3 >= w5;
      if (!w3ok) { v.push('3. dalga en kısa'); structure *= 0.5; }
      const r2 = w1 > 0 ? w2 / w1 : 0, r4 = w3 > 0 ? w4 / w3 : 0;
      const s2 = inFib(r2, 0.5) ? 100 : inFib(r2, 0.382) || inFib(r2, 0.618) ? 80 : r2 >= 0.25 && r2 <= 0.75 ? 50 : 20;
      const s4 = inFib(r4, 0.382) ? 100 : inFib(r4, 0.236) || inFib(r4, 0.5) ? 80 : r4 >= 0.15 && r4 <= 0.65 ? 50 : 20;
      if (r2 < 0.3 || r2 > 0.75) v.push(`W2 %${(r2 * 100).toFixed(0)}`);
      if (r4 < 0.15 || r4 > 0.65) v.push(`W4 %${(r4 * 100).toFixed(0)}`);
      const e3 = w1 > 0 ? w3 / w1 : 0, e5 = w1 > 0 ? w5 / w1 : 0;
      const s3 = inFib(e3, 1.618) ? 100 : inFib(e3, 2.618) ? 90 : inFib(e3, 1) ? 70 : e3 >= 1 ? 60 : 30;
      const s5 = inFib(e5, 0.618) || inFib(e5, 1) ? 100 : inFib(e5, 1.618) ? 80 : e5 >= 0.4 && e5 <= 1.8 ? 60 : 30;
      const t1 = x1 - x0, t3 = x3 - x2, t5 = x5 - x4;
      const longest = t3 >= t1 && t3 >= t5;
      const time = longest && t3 >= t1 * 1.2 ? 100 : longest ? 80 : t3 >= t1 * 0.8 ? 60 : 40;
      if (!longest) v.push('3. dalga en uzun süre değil');
      // RSI at wave-1 and wave-3 ends, then volume at those bars (70 / 30)
      const m1 = mom[x1], m3 = mom[x3];
      let ms = 70;
      if (m1 !== null && m3 !== null) {
        ms = d === 'UP' ? (m3 > m1 && m3 > 60 ? 100 : m3 > m1 ? 80 : 50) : (m3 < m1 && m3 < 40 ? 100 : m3 < m1 ? 80 : 50);
      }
      let vs = 70;
      if (t1 > 0 && t3 > 0) {
        const v1 = bars[x1]?.volume ?? 0, v3 = bars[x3]?.volume ?? 0;
        vs = v1 > 0 && v3 > v1 * 1.2 ? 100 : v3 > v1 ? 80 : v3 > v1 * 0.8 ? 60 : 40;
      }
      const c: WnPattern = { type: 'IMPULSE', start: s, count: 6, valid: alt && noOverlap && w3ok, dir: d, violations: v,
        confidence: 0, structure, retracement: (s2 + s4) / 2, extension: (s3 + s5) / 2, momentum: ms * 0.7 + vs * 0.3 };
      c.confidence = weigh(c, noOverlap ? 100 : 0, time);
      out.push(c);

      // diagonals: deep 2 and 4 (66-85 %), shortening waves
      const deep = r2 >= 0.66 && r2 <= 0.85 && r4 >= 0.66 && r4 <= 0.85;
      const r2in = r2 >= 0.7 && r2 <= 0.79 && r4 >= 0.7 && r4 <= 0.79 ? 100 : 80;
      if (deep && w5 < w3 && w3 < w1 * 1.8) {
        const conf = (r2in + (w5 < w3 * 0.9 && w3 < w1 * 1.2 ? 100 : 75)) / 2;
        out.push({ type: 'LEADING_DIAGONAL', start: s, count: 6, valid: alt, dir: d, violations: alt ? [] : ['Sıra bozuk'], confidence: conf, structure: 100, retracement: 100, extension: 0, momentum: 70 });
      }
      if (deep && w5 < w3 && w3 < w1) {
        const conf = (r2in + (w5 < w3 * 0.85 && w3 < w1 * 0.85 ? 100 : 75)) / 2;
        out.push({ type: 'ENDING_DIAGONAL', start: s, count: 6, valid: alt, dir: d, violations: alt ? [] : ['Sıra bozuk'], confidence: conf, structure: 100, retracement: 100, extension: 0, momentum: 70 });
      }
    }
  }

  // ---- 3-wave windows: zigzag and flats ----
  if (pc >= 4) {
    const latest = pc - 4;
    for (let s = latest; s >= Math.max(0, latest - (WN.windows - 1)); s--) {
      const [p0, p1, p2, p3] = [0, 1, 2, 3].map((k) => P(s + k));
      const d = piv[s + 1].dir > 0 ? 'UP' : 'DOWN';
      const alt = alternates(piv, s, 4);
      const a = Math.abs(p1 - p0), b = Math.abs(p2 - p1), cw = Math.abs(p3 - p2);
      const rb = a > 0 ? b / a : 0, rc = a > 0 ? cw / a : 0;
      const v: string[] = alt ? [] : ['Sıra bozuk'];
      const sb = inFib(rb, 0.5) ? 100 : inFib(rb, 0.618) ? 90 : rb >= 0.38 && rb <= 0.79 ? 70 : rb >= 0.2 && rb <= 0.9 ? 40 : 10;
      const sc = inFib(rc, 1) ? 100 : inFib(rc, 1.618) ? 95 : inFib(rc, 1.272) ? 90 : inFib(rc, 0.9) ? 75 : rc >= 0.8 && rc <= 1.8 ? 60 : 30;
      if (rb < 0.3 || rb > 0.85) v.push(`B %${(rb * 100).toFixed(0)}`);
      if (rc < 0.7 || rc > 2) v.push(`C=${rc.toFixed(2)}×A`);
      const c: WnPattern = { type: 'CORRECTION', start: s, count: 4, valid: alt, dir: d, violations: v, confidence: 0,
        structure: alt ? 100 : 30, retracement: sb, extension: sc, momentum: 70 };
      c.confidence = weigh(c, 100, 70);
      out.push(c);

      if (rb >= 0.9 && rb <= 1.38) {
        let type: WnType, conf: number;
        const fv: string[] = alt ? [] : ['Sıra bozuk'];
        if (rb >= 1) {
          if (cw > b) {
            type = 'EXPANDED_FLAT';
            conf = ((rc >= 1.272 && rc <= 1.618 ? 100 : 85) + (rb >= 1.05 && rb <= 1.25 ? 100 : 85)) / 2;
            if (rc > 1.618) { conf *= 0.8; fv.push(`C A'nın %${(rc * 100).toFixed(0)}'i (uzun)`); }
          } else {
            type = 'RUNNING_FLAT';
            conf = ((rb >= 1.1 && rb <= 1.25 ? 100 : 85) + (rc >= 0.9 && rc <= 1.05 ? 100 : 85)) / 2;
            if (rc < 0.618) { conf *= 0.8; fv.push(`C A'nın %${(rc * 100).toFixed(0)}'i (kısa)`); }
          }
        } else {
          type = 'REGULAR_FLAT';
          conf = ((rb >= 0.95 && rb <= 1.05 ? 100 : 85) + (rc >= 0.9 && rc <= 1.1 ? 100 : 85)) / 2;
          if (rc < 0.9 || rc > 1.618) conf *= 0.8;
          if (rc < 0.9 || rc > 1.1) fv.push(`C A'nın %${(rc * 100).toFixed(0)}'i`);
        }
        out.push({ type, start: s, count: 4, valid: alt, dir: d, violations: fv, confidence: conf, structure: 100, retracement: 100, extension: 0, momentum: 70 });
      }
    }
  }
  return out;
}

export function targets(p: WnPattern, piv: WnPivot[]): WnLevel[] {
  const P = (k: number) => piv[p.start + k].p;
  if (p.type === 'IMPULSE') {
    const [p0, p1, p2, p3, p4] = [0, 1, 2, 3, 4].map(P);
    const s = p.dir === 'UP' ? 1 : -1;
    const w1 = Math.abs(p1 - p0), r = w1 > 0 ? Math.abs(p3 - p2) / w1 : NaN;
    const [a, b, c, sc] = r > 1.618 ? [0.382, 0.618, 1, 'W3 uzamış → kısa W5'] : r >= 1 ? [0.618, 1, 1.618, 'W3 normal → normal W5'] : [1, 1.618, 2.618, 'W3 kısa → uzamış W5'];
    return [
      { price: p4 + s * w1 * (a as number), label: 'W5 min', ideal: false },
      { price: p4 + s * w1 * (b as number), label: `🎯 W5 hedef [${sc}]`, ideal: true },
      { price: p4 + s * w1 * (c as number), label: 'W5 max', ideal: false },
    ];
  }
  if (p.type === 'CORRECTION') {
    const [p0, pA, pB] = [0, 1, 2].map(P);
    const a = Math.abs(pA - p0), s = pA < p0 ? -1 : 1;
    return [
      { price: pB + s * a * 0.618, label: 'C min [0.618×A]', ideal: false },
      { price: pB + s * a, label: '🎯 C hedef [1.0×A]', ideal: true },
      { price: pB + s * a * 1.618, label: 'C max [1.618×A]', ideal: false },
    ];
  }
  return [];
}

/** The label of every pivot: its name, the size of the swing that led to it and how many bars it took. */
export function pivotEtiket(pivots: WnPivot[], px: (v: number) => string): Array<{ i: number; dir: 1 | -1; text: string }> {
  return pivots.map((v, k) => {
    const prev = pivots[k - 1];
    return { i: v.i, dir: v.dir, text: `Pivot ${v.dir > 0 ? 'High' : 'Low'}${prev ? ` ${px(Math.abs(v.p - prev.p))} | ${v.i - prev.i}b` : ''}` };
  });
}

export const WN_NAMES: Record<WnType, string> = {
  IMPULSE: 'İtki', CORRECTION: 'Zigzag düzeltme', LEADING_DIAGONAL: 'Öncü diyagonal', ENDING_DIAGONAL: 'Bitiş diyagonali',
  REGULAR_FLAT: 'Normal yassı', EXPANDED_FLAT: 'Genişleyen yassı', RUNNING_FLAT: 'Koşan yassı',
};
