// Walk-forward: settings chosen on 12 months, judged on the next 3 months they never saw. Net of 0.14 % cost; funding left out.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const [,, veri, kod] = process.argv;
const { rangeFilter, ott, emaSerit, donchian, gunIndeksi, emaOf, T4_RULE } = await import(pathToFileURL(kod));
const H = 48, COST = 0.0014, files = fs.readdirSync(veri);
const bar = (r) => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4], volume: r[5] });
const to4 = (h) => { const o = []; for (const b of h) { const t = b.time - (b.time % 14400), l = o.at(-1); if (l?.time === t) { l.high = Math.max(l.high, b.high); l.low = Math.min(l.low, b.low); l.close = b.close; l.volume += b.volume; l.n++; } else o.push({ ...b, time: t, n: 1 }); } return o.filter((b) => b.n === 4); };
/** result in R of entering at the close of candle i: stop 1 R, target 2 R, at most 48 candles, stop first when both */
function sonuc(b, i, s, atr) {
  if (i + H >= b.length) return null;
  const c = b[i].close, R = 1.5 * atr[i]; let r = null;
  for (let j = i + 1; j <= i + H; j++) { if (s > 0 ? b[j].low <= c - R : b[j].high >= c + R) { r = -1; break; } if (s > 0 ? b[j].high >= c + 2 * R : b[j].low <= c - 2 * R) { r = 2; break; } }
  return (r ?? (s * (b[i + H].close - c)) / R) - (COST * c) / R;
}
const IZGARA = {
  '1h': { 'Range Filter': [50, 100, 200].flatMap((n) => [2, 3, 4].map((k) => [`${n}/${k}`, (b) => rangeFilter(b, n, k), n === 100 && k === 3])), 'EMA 8/21/55': [['sabit', emaSerit, true]] },
  '4h': { OTT: [2, 5, 10].flatMap((n) => [0.7, 1.4, 2.8].map((k) => [`${n}/${k}`, (b) => ott(b, n, k), n === 2 && k === 1.4])) },
};
const ay = (t) => new Date(t * 1000).toISOString().slice(0, 7), T = (y, m) => Date.UTC(y, m, 1) / 1000, avg = (z) => z.reduce((a, b) => a + b, 0) / z.length;
const folds = []; for (let q = 0; ; q++) { const a = T(2024, q * 3), z = T(2024, q * 3 + 3); if (a >= T(2026, 11)) break; folds.push([T(2023, q * 3), a, Math.min(z, T(2026, 11))]); }
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** 95 % range, whole months drawn together because the coins move together */
function aralik(z, f) { const g = Object.values(Object.groupBy(z, (x) => x.ay)), o = []; for (let k = 0; k < 2000; k++) { let s = 0, n = 0; for (let j = 0; j < g.length; j++) for (const x of g[(rnd() * g.length) | 0]) { s += f(x); n++; } o.push(s / n); } o.sort((a, b) => a - b); return `${o[50].toFixed(2)}…${o[1949].toFixed(2)}`; }
const D = files.map((f) => { const d = JSON.parse(fs.readFileSync(`${veri}/${f}`)); return { s: f.slice(0, -9), h: d.h.map(bar), g: d.g.map(bar) }; });
for (const tf of ['1h', '4h']) {
  const sig = {}, sec = tf === '1h' ? 3600 : 14400;
  for (const { s, h, g } of D) {
    const b = tf === '1h' ? h : to4(h), c = b.map((x) => x.close), e5 = emaOf(c, 50), e2 = emaOf(c, 200), gi = gunIndeksi(b, g), dc = donchian(g);
    const atr = emaOf(b.map((k, i) => (i ? Math.max(k.high - k.low, Math.abs(k.high - b[i - 1].close), Math.abs(k.low - b[i - 1].close)) : k.high - k.low)), 14, 1 / 14);
    // every candle entered in the filter's direction: the exact expectation of random timing, per coin and month
    const base = [{}, {}], uy = (i) => (e5[i] > e2[i] ? 1 : -1), gun = (i) => (gi[i] >= 0 && dc.olcek[gi[i]] >= 5 ? (dc.yon[gi[i]] ? 1 : -1) : 0), R = new Map(), son = (i, d) => { const k = i * d; if (!R.has(k)) R.set(k, sonuc(b, i, d, atr)); return R.get(k); };
    for (let i = 250; i < b.length; i++) { const d = uy(i), r = son(i, d); if (r === null) continue; for (const f of gun(i) === d ? [0, 1] : [0]) { const q = (base[f][ay(b[i].time)] ??= [0, 0]); q[0] += r; q[1]++; } }
    for (const [ad, L] of Object.entries(IZGARA[tf])) for (const [p, fn] of L) for (const x of fn(b).donusler) {
      const r = x.uyum ? son(x.i, x.dir) : null; if (r === null) continue;
      const m = ay(b[x.i].time), f = gun(x.i) === x.dir, o = { t: b[x.i].time, r, ay: m, s, dir: x.dir, cift: f, b0: base[0][m][0] / base[0][m][1], b1: f ? base[1][m][0] / base[1][m][1] : 0 };
      ((sig[ad] ??= {})[p] ??= []).push(o);
    }
  }
  for (const [ad, P] of Object.entries(sig)) for (const cift of [false, true]) {
    const al = (p, a, z) => P[p].filter((x) => x.t >= a && x.t < z && (!cift || x.cift)), bz = (x) => (cift ? x.b1 : x.b0), fab = IZGARA[tf][ad].find((x) => x[2])[0], wf = [], sabit = [], sec_ = [], ic = [];
    for (const [a, t, z] of folds) {
      // the last 48 candles of the training year are dropped: their results reach into the test
      const en = Object.keys(P).map((p) => { const y = al(p, a, t - H * sec); return [p, y.length >= 30 ? avg(y.map((x) => x.r)) : -9]; }).sort((x, y) => y[1] - x[1])[0];
      sec_.push(en[0]); ic.push(en[1]); wf.push(...al(en[0], t, z)); sabit.push(...al(fab, t, z));
    }
    const yaz = (n, z) => { const y = Object.groupBy(z, (x) => x.ay.slice(0, 4)); console.log(`  ${n.padEnd(16)} ${String(z.length).padStart(5)} islem  kazanan %${((100 * z.filter((x) => x.r > 0).length) / z.length).toFixed(0)}  ort ${avg(z.map((x) => x.r)).toFixed(3)}R [${aralik(z, (x) => x.r)}]  rastgele ${avg(z.map(bz)).toFixed(3)}R  fark ${avg(z.map((x) => x.r - bz(x))).toFixed(3)} [${aralik(z, (x) => x.r - bz(x))}]  yil ${Object.entries(y).map(([k, v]) => `${k}:${avg(v.map((x) => x.r)).toFixed(2)}`).join(' ')}  AL ${avg(z.filter((x) => x.dir > 0).map((x) => x.r)).toFixed(2)} SAT ${avg(z.filter((x) => x.dir < 0).map((x) => x.r)).toFixed(2)}`); };
    console.log(`\n${tf} ${ad}${cift ? ' + gunluk Donchian yonu' : ''}`);
    yaz('bugunku ayar', sabit);
    if (Object.keys(P).length > 1) { yaz('walk-forward', wf); console.log(`  egitimde beklenen ${avg(ic).toFixed(3)}R · secilen: ${sec_.join(' ')}`); }
  }
}
// Donchian daily score rule against holding, by calendar year; yesterday's direction earns today's move, 0.07 % per change
console.log('\nGUNLUK DONCHIAN sepet');
const gunler = {}; for (const { g } of D) { const d = donchian(g); for (let i = 361; i < g.length; i++) { const x = g[i].close / g[i - 1].close - 1, p = d.yon[i - 1], o = d.yon[i - 2]; (gunler[g[i].time] ??= []).push([p * x - 0.0007 * Math.abs(p - o), x, p]); } }
const K = Object.keys(gunler).map(Number).sort((a, b) => a - b), st = (z) => { let e = 1, pk = 1, dd = 0; for (const x of z) { e *= 1 + x; pk = Math.max(pk, e); dd = Math.min(dd, e / pk - 1); } return `${(100 * (e - 1)).toFixed(0)}% (en derin ${(100 * dd).toFixed(0)}%)`; };
for (const [y, t] of [...Object.entries(Object.groupBy(K, (t) => new Date(t * 1000).getUTCFullYear())), ['hepsi', K]]) console.log(`  ${y}  kural ${st(t.map((k) => avg(gunler[k].map((x) => x[0]))))}  al-tut ${st(t.map((k) => avg(gunler[k].map((x) => x[1]))))}  piyasada %${(100 * avg(t.map((k) => avg(gunler[k].map((x) => x[2]))))).toFixed(0)}`);
console.log('  coin bazinda 2021+:'); for (const { s, g } of D) { const d = donchian(g), a = [], h = []; for (let i = 361; i < g.length; i++) { const x = g[i].close / g[i - 1].close - 1, p = d.yon[i - 1]; a.push(p * x - 0.0007 * Math.abs(p - d.yon[i - 2])); h.push(x); } console.log(`   ${s.padEnd(5)} kural ${st(a)}  al-tut ${st(h)}`); }
