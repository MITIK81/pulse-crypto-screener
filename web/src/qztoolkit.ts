// QZ Quant Toolkit (17.12): port of the user's licensed "QuantZee AI Adaptive Quant Toolkit v2.5" (personal use only,
// never shared), default settings: Classic engine (SuperTrend factors 6–10 step 0.5, k-means of their score, grade 1–4),
// Pulse Gate (EMA34 → WMA5, 3 confirm bars, 0.2 ATR buffer), Quant Trail Fast (ATR10 × 6), Stretch Zones (±1.7/2.4/3.1σ),
// momentum waves + divergences, exits (divergence / wave flip / trail flip / cloud turn / engine stop). Closed candles only.
import type { Bar } from './indicators';

type L = (number | null)[];
const n = (bars: Bar[]) => bars.length;
function emaL(src: L, len: number): L {
  const k = 2 / (len + 1), out: L = [];
  let v: number | null = null;
  for (const x of src) { if (x === null) { out.push(v); continue; } v = v === null ? x : v + k * (x - v); out.push(v); }
  return out;
}
function smaL(src: L, len: number): L {
  const out: L = [];
  for (let i = 0; i < src.length; i++) {
    if (i < len - 1) { out.push(null); continue; }
    let s = 0, ok = true;
    for (let j = i - len + 1; j <= i; j++) { const x = src[j]; if (x === null) { ok = false; break; } s += x; }
    out.push(ok ? s / len : null);
  }
  return out;
}
function wmaL(src: L, len: number): L {
  const out: L = [], d = (len * (len + 1)) / 2;
  for (let i = 0; i < src.length; i++) {
    if (i < len - 1) { out.push(null); continue; }
    let s = 0, ok = true;
    for (let j = 0; j < len; j++) { const x = src[i - j]; if (x === null) { ok = false; break; } s += x * (len - j); }
    out.push(ok ? s / d : null);
  }
  return out;
}
function atrL(bars: Bar[], len: number): L {
  const out: L = [];
  let v: number | null = null, sum = 0;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i], pc = i ? bars[i - 1].close : b.close;
    const tr = i ? Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc)) : b.high - b.low;
    if (i < len) { sum += tr; if (i === len - 1) v = sum / len; out.push(v); continue; }
    v = (v! * (len - 1) + tr) / len;
    out.push(v);
  }
  return out;
}
function pct(a: number[], p: number) {
  const s = [...a].sort((x, y) => x - y), r = (p / 100) * (s.length - 1), lo = Math.floor(r);
  return lo + 1 < s.length ? s[lo] + (s[lo + 1] - s[lo]) * (r - lo) : s[lo];
}
function wave(bars: Bar[], len: number, smooth: number): L {
  const c = bars.map((b) => b.close), e = emaL(c, len);
  const dev: L = c.map((x, i) => (e[i] === null ? null : x - e[i]!));
  const sc = emaL(dev.map((d) => (d === null ? null : Math.abs(d))), len * 3);
  return emaL(dev.map((d, i) => { if (d === null || !sc[i]) return d === null ? null : 0; const x = d / (2 * sc[i]!); return x / Math.sqrt(1 + x * x); }), smooth);
}

export type QztExit = 'uyumsuzluk' | 'dalga dönüşü' | 'trail dönüşü' | 'bulut dönüşü' | 'motor stopu' | 'ters sinyal' | 'açık';
export interface QztTrade { i: number; dir: 1 | -1; entry: number; stop: number; grade: number; exitAt: number | null; exit: number | null; why: QztExit; r: number | null }
export interface Qzt {
  engStop: L; engDir: number[]; trailStop: L; trailDir: number[]; trailBand: L;
  zone: { upIn: L; upMid: L; upOut: L; dnIn: L; dnMid: L; dnOut: L };
  pulseDir: number[]; tone: number[]; trades: QztTrade[];
  exits: { i: number; side: 1 | -1; why: QztExit }[];
  panel: { pulse: number; trend: number; vol: number; volUp: boolean; squeeze: number; buy: number | null; factor: number | null };
}

export function qzToolkit(bars: Bar[]): Qzt {
  const N = n(bars), c = bars.map((b) => b.close), hl2 = bars.map((b) => (b.high + b.low) / 2), hlc3 = bars.map((b) => (b.high + b.low + b.close) / 3);
  const engAtr = atrL(bars, 10);
  // ---- Classic engine
  const facs: number[] = [];
  for (let f = 6; f <= 10 + 1e-9; f += 0.5) facs.push(f);
  const F = facs.length, up = new Array<number>(F), lo = new Array<number>(F), ln = new Array<number | null>(F).fill(null), sc = new Array<number>(F).fill(0), side = new Array<number>(F).fill(0);
  const yard = emaL(c.map((x, i) => (i ? Math.abs(x - c[i - 1]) : null)), 10), alphaS = 2 / 11;
  let started = false, facNow: number | null = null, eff: number | null = null, clUp: number | null = null, clDn: number | null = null, clDir = -1;
  const engStop: L = [], engDir: number[] = [], grade: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = engAtr[i];
    if (a === null || i === 0) { engStop.push(null); engDir.push(clDir); grade.push(4); continue; }
    if (!started) { for (let j = 0; j < F; j++) { up[j] = hl2[i]; lo[j] = hl2[i]; } started = true; }
    const pc = c[i - 1], move = c[i] - pc;
    for (let j = 0; j < F; j++) {
      const s = c[i] > up[j] ? 1 : c[i] < lo[j] ? -1 : side[j];
      let u = hl2[i] + facs[j] * a, d = hl2[i] - facs[j] * a;
      if (pc < up[j]) u = Math.min(u, up[j]);
      if (pc > lo[j]) d = Math.max(d, lo[j]);
      const lean = ln[j] === null ? 0 : pc > ln[j]! ? 1 : pc < ln[j]! ? -1 : 0;
      sc[j] += alphaS * (move * lean - sc[j]);
      side[j] = s; up[j] = u; lo[j] = d; ln[j] = s === 1 ? d : u;
    }
    // k-means (3 groups) on scores, top group mean factor
    let g = [pct(sc, 25), pct(sc, 50), pct(sc, 75)] as (number | null)[], topS: number | null = null, topF: number | null = null;
    for (let pass = 0; pass <= 250; pass++) {
      const s = [0, 0, 0], cn = [0, 0, 0];
      let tf = 0;
      for (let j = 0; j < F; j++) {
        const v = sc[j], dd = g.map((x) => (x === null ? 1e300 : Math.abs(v - x)));
        const k = dd[2] < dd[0] && dd[2] < dd[1] ? 2 : dd[1] < dd[0] ? 1 : 0;
        s[k] += v; cn[k]++; if (k === 2) tf += facs[j];
      }
      const m = s.map((x, k) => (cn[k] ? x / cn[k] : null));
      topS = m[2]; topF = cn[2] ? tf / cn[2] : null;
      const done = m.every((x, k) => x === g[k]);
      g = m;
      if (done) break;
    }
    facNow = topF ?? facNow;
    eff = yard[i] ? Math.max(topS ?? 0, 0) / yard[i]! : eff;
    if (facNow === null) { engStop.push(null); engDir.push(clDir); grade.push(4); continue; }
    let u = hl2[i] + facNow * a, d = hl2[i] - facNow * a;
    if (clUp !== null && pc < clUp) u = Math.min(u, clUp);
    if (clDn !== null && pc > clDn) d = Math.max(d, clDn);
    clUp = u; clDn = d;
    if (c[i] > clUp) clDir = 1; else if (c[i] < clDn) clDir = -1;
    engStop.push(clDir === 1 ? clDn : clUp); engDir.push(clDir);
    grade.push(eff === null ? 4 : eff * 10 < 2 ? 1 : eff * 10 < 4 ? 2 : eff * 10 < 5 ? 3 : 4);
  }
  // ---- Pulse line
  const pl = wmaL(emaL(c, 34), 5), atr14 = atrL(bars, 14), pulseDir: number[] = [];
  let pd = 1;
  for (let i = 0; i < N; i++) {
    let r = 0, f = 0;
    for (let j = i - 2; j <= i; j++) if (j > 0 && pl[j] !== null && pl[j - 1] !== null) { if (pl[j]! > pl[j - 1]!) r++; if (pl[j]! < pl[j - 1]!) f++; }
    const gap = (atr14[i] ?? 0) * 0.2;
    if (pl[i] !== null) { if (r >= 3 && c[i] > pl[i]! + gap) pd = 1; else if (f >= 3 && c[i] < pl[i]! - gap) pd = -1; }
    pulseDir.push(pd);
  }
  // ---- Quant Trail (Fast, ATR10 × 6)
  const tA = atrL(bars, 10), padBase = smaL(tA.map((x) => (x === null ? null : x * 6)), 8), trailStop: L = [], trailDir: number[] = [], trailBand: L = [];
  let ts: number | null = null, tdir = 1;
  for (let i = 0; i < N; i++) {
    const w = tA[i] === null ? null : tA[i]! * 6;
    if (w !== null) {
      if (ts === null) ts = c[i] - w;
      else if (tdir === 1) { ts = Math.max(ts, c[i] - w); if (c[i] < ts) { tdir = -1; ts = c[i] + w; } }
      else { ts = Math.min(ts, c[i] + w); if (c[i] > ts) { tdir = 1; ts = c[i] - w; } }
    }
    trailStop.push(ts); trailDir.push(tdir);
    trailBand.push(ts === null || padBase[i] === null ? null : ts + tdir * 0.2 * padBase[i]!);
  }
  // ---- Stretch zones
  const zm = emaL(wmaL(hlc3, 100), 8), sq = smaL(c.map((x, i) => (zm[i] === null ? null : (x - zm[i]!) ** 2)), 100);
  const zl = (k: number): L => zm.map((m, i) => (m === null || sq[i] === null ? null : m + k * Math.sqrt(sq[i]!)));
  const zone = { upIn: zl(1.7), upMid: zl(2.4), upOut: zl(3.1), dnIn: zl(-1.7), dnMid: zl(-2.4), dnOut: zl(-3.1) };
  // ---- Cloud mid
  const e21 = emaL(hlc3, 21), e55 = emaL(hlc3, 55), e100 = emaL(hlc3, 100);
  const cm = e21.map((x, i) => (x === null || e55[i] === null || e100[i] === null ? null : ((x + e55[i]!) / 2 + e100[i]!) / 2));
  // ---- MACD bar tone (3-tone)
  const m12 = emaL(c, 12), m26 = emaL(c, 26), ml = m12.map((x, i) => (x === null || m26[i] === null ? null : x - m26[i]!)), ms = emaL(ml, 9);
  const mh = ml.map((x, i) => (x === null || ms[i] === null ? null : x - ms[i]!)), tone: number[] = [];
  for (let i = 0; i < N; i++) {
    const L0 = ml[i], H0 = mh[i], H1 = mh[i - 1] ?? null;
    tone.push(L0 === null || H0 === null ? 0 : L0 > 0 && H0 > 0 ? 2 : L0 < 0 && H0 < 0 ? -2 : H1 !== null && H0 > 0 && H0 > H1 && H1 > 0 ? 1 : H1 !== null && H0 < 0 && H0 < H1 && H1 < 0 ? -1 : 0);
  }
  // ---- Momentum waves + divergences
  const wf = wave(bars, 8, 3), wn = wave(bars, 16, 5), wsl = wave(bars, 32, 8), kern: L = [];
  const wts = Array.from({ length: 19 }, (_, k) => Math.exp(-0.5 * (k / 6) ** 2));
  for (let i = 0; i < N; i++) { let a = 0, b = 0; for (let k = 0; k <= 18 && i - k >= 0; k++) { const v = wn[i - k]; if (v !== null) { a += v * wts[k]; b += wts[k]; } } kern.push(b ? a / b : null); }
  let hiO: number | null = null, hiP: number | null = null, loO: number | null = null, loP: number | null = null;
  let tO: number | null = null, tP: number | null = null, tB = 0, bO: number | null = null, bP: number | null = null, bB = 0;
  const divTop: boolean[] = [], divBot: boolean[] = [], flipTop: boolean[] = [], flipBot: boolean[] = [];
  for (let i = 0; i < N; i++) {
    const F0 = wf[i], N0 = wn[i], F1 = wf[i - 1] ?? null, N1 = wn[i - 1] ?? null;
    const upS = F0 !== null && N0 !== null && F1 !== null && N1 !== null && F0 > N0 && F1 <= N1;
    const dnS = F0 !== null && N0 !== null && F1 !== null && N1 !== null && F0 < N0 && F1 >= N1;
    if (upS) { hiO = N0; hiP = bars[i].high; } else if (F0 !== null && N0 !== null && F0 > N0) { hiO = Math.max(hiO ?? N0, N0); hiP = Math.max(hiP ?? bars[i].high, bars[i].high); }
    if (dnS) { loO = N0; loP = bars[i].low; } else if (F0 !== null && N0 !== null && F0 < N0) { loO = Math.min(loO ?? N0, N0); loP = Math.min(loP ?? bars[i].low, bars[i].low); }
    let bear = false, bull = false;
    if (dnS) { bear = N0! > 0 && tO !== null && i - tB <= 30 && hiP! >= tP! && hiO! < tO; tO = hiO; tP = hiP; tB = i; }
    if (upS) { bull = N0! < 0 && bO !== null && i - bB <= 30 && loP! <= bP! && loO! > bO; bO = loO; bP = loP; bB = i; }
    divTop.push(bear && kern[i] !== null && wsl[i] !== null && kern[i]! < wsl[i]!);
    divBot.push(bull && kern[i] !== null && wsl[i] !== null && kern[i]! > wsl[i]!);
    flipTop.push(dnS && N0! > 0); flipBot.push(upS && N0! < 0);
  }
  // ---- Entries (Follow the Flip + Pulse Gate) and exits
  const trades: QztTrade[] = [], exits: Qzt['exits'] = [];
  let open: QztTrade | null = null, sideNow = 0;
  const a30 = atrL(bars, 30);
  for (let i = 1; i < N; i++) {
    const turnBull = engDir[i] === 1 && engDir[i - 1] === -1 && engStop[i - 1] !== null, turnBear = engDir[i] === -1 && engDir[i - 1] === 1 && engStop[i - 1] !== null;
    const long = turnBull && pulseDir[i] === 1, short = turnBear && pulseDir[i] === -1;
    if (sideNow !== 0) {
      const L1 = sideNow === 1;
      const why: QztExit | null =
        (L1 ? divTop[i] : divBot[i]) ? 'uyumsuzluk'
        : (L1 ? flipTop[i] : flipBot[i]) ? 'dalga dönüşü'
        : (L1 ? trailDir[i] === -1 && trailDir[i - 1] === 1 : trailDir[i] === 1 && trailDir[i - 1] === -1) ? 'trail dönüşü'
        : cm[i] !== null && cm[i - 1] !== null && cm[i - 2] != null && (L1 ? cm[i]! < cm[i - 1]! && cm[i - 1]! >= cm[i - 2]! : cm[i]! > cm[i - 1]! && cm[i - 1]! <= cm[i - 2]!) ? 'bulut dönüşü'
        : engStop[i] !== null && engStop[i - 1] !== null && (L1 ? c[i] < engStop[i]! && c[i - 1] >= engStop[i - 1]! : c[i] > engStop[i]! && c[i - 1] <= engStop[i - 1]!) ? 'motor stopu'
        : null;
      if (why) {
        exits.push({ i, side: sideNow as 1 | -1, why });
        if (open && open.exitAt === null) { open.exitAt = i; open.exit = c[i]; open.why = why; }
      }
    }
    if (long || short) {
      const dir = long ? 1 : -1;
      if (open && open.exitAt === null) { open.exitAt = i; open.exit = c[i]; open.why = 'ters sinyal'; }
      let stop = engStop[i]!;
      const minD = (a30[i] ?? engAtr[i] ?? 0) * 0.5;
      if ((c[i] - stop) * dir < minD) stop = c[i] - dir * minD;
      open = { i, dir, entry: c[i], stop, grade: grade[i], exitAt: null, exit: null, why: 'açık', r: null };
      trades.push(open);
      sideNow = dir;
    }
  }
  for (const t of trades) if (t.exit !== null) { const risk = Math.abs(t.entry - t.stop); t.r = risk > 0 ? ((t.exit - t.entry) * t.dir - t.entry * 0.0014) / risk : null; }
  // ---- Panel
  const last = N - 1;
  let pdm = 0, mdm = 0, trS = 0, spr: number | null = null;
  const ks = 2 / 22;
  for (let i = 1; i < N; i++) {
    const r = bars[i].high - bars[i - 1].high, f = bars[i - 1].low - bars[i].low, b = bars[i], pc = bars[i - 1].close;
    const tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
    pdm += ((r > f && r > 0 ? r : 0) - pdm) / 14; mdm += ((f > r && f > 0 ? f : 0) - mdm) / 14; trS += (tr - trS) / 14;
    const s = trS > 0 ? (100 * (pdm - mdm)) / trS : 0;
    spr = spr === null ? s : spr + ks * (s - spr);
  }
  const trend = Math.abs(Math.max(-40, Math.min(40, spr ?? 0))) * 2.5;
  const ap = atr14.map((x, i) => (x === null ? null : x / c[i]));
  const rank = (i: number) => { const v = ap[i]; if (v === null || i < 100) return 50; let k = 0; for (let j = i - 100; j < i; j++) if (ap[j] !== null && ap[j]! <= v) k++; return k; };
  const vol = rank(last), volAvg = [...Array(8)].reduce((s, _, k) => s + rank(last - k), 0) / 8;
  let mean = 0; for (let j = last - 19; j <= last; j++) mean += c[j] / 20;
  let vv = 0; for (let j = last - 19; j <= last; j++) vv += (c[j] - mean) ** 2 / 20;
  const kc = 3 * (atrL(bars, 45)[last] ?? 0), bb = 4 * Math.sqrt(vv);
  const squeeze = kc > 0 ? Math.max(0, Math.min(100, (100 * (1.5 - bb / kc)) / 0.625)) : 0;
  let bv = 0, tv = 0;
  for (let j = Math.max(0, last - 19); j <= last; j++) { const b = bars[j], clv = b.high > b.low ? (b.close - b.low) / (b.high - b.low) : 0.5; bv += clv * b.volume; tv += b.volume; }
  return { engStop, engDir, trailStop, trailDir, trailBand, zone, pulseDir, tone, trades, exits, panel: { pulse: pulseDir[last] ?? 1, trend, vol, volUp: volAvg <= vol, squeeze, buy: tv > 0 ? (100 * bv) / tv : null, factor: facNow } };
}
