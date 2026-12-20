// "📏 Ölç" for RSI Tarama and Üçlü Tarama (19.12, user's request): replays the alarm rules on past candles.
// Entry = close of the signal candle, the walk starts on the next one; a candle touching both stop and target
// counts as the stop; what is still open after maxBars closes at that candle; costs (0.14 %) are taken off in R.
// A signal uses only candles closed by then (olcum.test.ts cuts the series to check it).

import { candles, historyCandles } from './api';
import { TRADFI } from './btc-signal';
import { TGF, atr, ema, rsi, sma, trendPowerFilter, type Bar } from './indicators';
import type { Market } from './market';
import { mtfPlan } from './mtf-alarm';
import { load, save } from './storage';
import { closedBars } from './trend-tarama';

const COST = 0.0014;
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD|XAU|XAG|PAXG)USDT$/;

export interface Sinyal { i: number; dir: 1 | -1; entry: number; stop: number; target: number }

/** R of one trade after costs; null = not finished within the data, or no room to the stop. */
export function sonucR(s: Sinyal, bars: Bar[], maxBars: number): number | null {
  const risk = (s.entry - s.stop) * s.dir;
  if (!(risk > 0)) return null;
  const cost = (s.entry * COST) / risk, end = s.i + maxBars;
  for (let j = s.i + 1; j <= end && j < bars.length; j++) {
    const b = bars[j];
    if (s.dir === 1 ? b.low <= s.stop : b.high >= s.stop) return -1 - cost;
    if (s.dir === 1 ? b.high >= s.target : b.low <= s.target) return ((s.target - s.entry) * s.dir) / risk - cost;
  }
  return end < bars.length ? ((bars[end].close - s.entry) * s.dir) / risk - cost : null;
}

/** For each bar the index of the last higher-timeframe bar already closed when this one closes (-1 = none). */
export function kapanmis(bars: Bar[], sec: number, ust: Bar[], ustSec: number): number[] {
  let j = -1;
  return bars.map((b) => {
    while (j + 1 < ust.length && Number(ust[j + 1].time) + ustSec <= Number(b.time) + sec) j++;
    return j;
  });
}

/** RSI 14 leaving an extreme in the direction of BTC's EMA50/200 on the same timeframe. The alarm gives no stop or
 *  target, so the Karne rule is used: stop 1.5 ATR, target 2R. */
export function rsiCikis(bars: Bar[], btc: Bar[], sec: number): Sinyal[] {
  const c = bars.map((b) => b.close), r = rsi(c, 14), a = atr(bars, 14);
  const bc = btc.map((b) => b.close), f = ema(bc, 50), s = ema(bc, 200), at = kapanmis(bars, sec, btc, sec);
  const out: Sinyal[] = [];
  for (let i = 1; i < bars.length; i++) {
    const p = r[i - 1], n = r[i], k = at[i];
    if (p === null || n === null || !a[i] || k < 0 || f[k] === null || s[k] === null) continue;
    const dir = p <= 30 && n > 30 ? 1 : p >= 70 && n < 70 ? -1 : 0;
    if (!dir || dir !== (f[k]! > s[k]! ? 1 : -1)) continue;
    const risk = 1.5 * a[i]!;
    out.push({ i, dir, entry: c[i], stop: c[i] - dir * risk, target: c[i] + dir * 2 * risk });
  }
  return out;
}

/** RSI-2 pullback as rsiRead() signals it: the candle the condition starts on, stop 2.2 ATR, target 1.4 ATR. */
export function rsi2Giris(bars: Bar[]): Sinyal[] {
  const c = bars.map((b) => b.close), r = rsi(c, 2), t = sma(c, 200), a = atr(bars, 14);
  const cond = (i: number) => (r[i] === null || t[i] === null ? 0 : c[i] > t[i]! && r[i]! < 10 ? 1 : c[i] < t[i]! && r[i]! > 90 ? -1 : 0);
  const out: Sinyal[] = [];
  for (let i = 200; i < bars.length; i++) {
    const dir = cond(i);
    if (dir && cond(i - 1) !== dir && a[i]) out.push({ i, dir, entry: c[i], stop: c[i] - dir * 2.2 * a[i]!, target: c[i] + dir * 1.4 * a[i]! });
  }
  return out;
}

/** Üçlü Tarama's trigger: 5m Trend Gücü turns on this candle while 15m and 1h (closed candles) already point there. */
export function ucluTetik(h: Bar[], m: Bar[], e: Bar[], cfg = TGF): Sinyal[] {
  const hd = trendPowerFilter(h, cfg).dir, md = trendPowerFilter(m, cfg).dir, ed = trendPowerFilter(e, cfg).dir;
  const ha = kapanmis(e, 300, h, 3600), ma = kapanmis(e, 300, m, 900);
  const out: Sinyal[] = [];
  for (let i = 10; i < e.length; i++) {
    const d = ed[i];
    if (!d || ed[i - 1] === d || hd[ha[i]] !== d || md[ma[i]] !== d) continue;
    const dir = d as 1 | -1;
    out.push({ i, dir, ...mtfPlan(e.slice(i - 9, i + 1), dir) });
  }
  return out;
}

export interface Satir { n: number; win: number; sum: number; al: [number, number]; sat: [number, number]; ilk: [number, number]; son: [number, number] }
export const bosSatir = (): Satir => ({ n: 0, win: 0, sum: 0, al: [0, 0], sat: [0, 0], ilk: [0, 0], son: [0, 0] });
/** Adds a coin's trades; "ilk / son" = older and newer half of the measured candles. */
export function ekle(row: Satir, sig: Sinyal[], bars: Bar[], maxBars: number, from = 0) {
  const mid = (from + bars.length) / 2;
  for (const s of sig) {
    if (s.i < from) continue;
    const r = sonucR(s, bars, maxBars);
    if (r === null) continue;
    row.n++; row.sum += r; if (r > 0) row.win++;
    for (const x of [s.dir === 1 ? row.al : row.sat, s.i < mid ? row.ilk : row.son]) { x[0]++; x[1] += r; }
  }
}

interface Kayit { at: number; coins: number; failed: number; rows: Array<[string, Satir]> }
export type OlcumId = 'rsi' | 'uclu';
const durum: Record<OlcumId, string> = { rsi: '', uclu: '' };
let busy = false;

const avg = ([n, sum]: [number, number]) => (n ? `<td class="${sum >= 0 ? 'up' : 'down'}">${sum >= 0 ? '+' : ''}${(sum / n).toFixed(2)}R</td>` : '<td>–</td>');
const KURAL: Record<OlcumId, string> = {
  rsi: 'Giriş: sinyal mumunun kapanışı. Bölgeden çıkış: BTC aynı yönde, stop 1,5 ATR, hedef 2R, en fazla 48 mum (alarm stop ve hedef vermediği için Karne kuralı). RSI-2: stop 2,2 ATR, hedef 1,4 ATR, en fazla 24 mum. Her zaman diliminde son 1000 mum.',
  uclu: 'Giriş: 5 dakikalık tetik mumunun kapanışı, stop son 10 mumun ucu, hedef 2R, en fazla 288 mum (1 gün). Yaklaşık son 20 gün.',
};

/** The button, the progress line and the last result; the page puts it into its own markup. */
export function olcumHtml(id: OlcumId): string {
  const k = load<Kayit | null>(`olcum.${id}`, null);
  const table = k ? `<table class="lqsw-tab"><tr><th>Kural</th><th>İşlem</th><th>Kârlı</th><th>Ortalama</th><th>AL</th><th>SAT</th><th>Eski yarı</th><th>Yeni yarı</th></tr>${k.rows.map(([ad, s]) => `<tr><td>${ad}${s.n < 50 ? ' <small>(az işlem)</small>' : ''}</td><td>${s.n}</td><td>${s.n ? `%${Math.round((s.win / s.n) * 100)}` : '–'}</td>${avg([s.n, s.sum])}${avg(s.al)}${avg(s.sat)}${avg(s.ilk)}${avg(s.son)}</tr>`).join('')}</table><small>${new Date(k.at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${k.coins} coin${k.failed ? `, ${k.failed} seri alınamadı` : ''} · masraf %0,14 düşüldü · 1R = stopta kaybedilen tutar. ${KURAL[id]} Geçmiş sonuç geleceği garanti etmez.</small>` : '<small>Henüz ölçülmedi. Düğmeye basınca geçmiş mumlarda dener; birkaç dakika sürebilir.</small>';
  return `<div class="olcum" data-olcum="${id}"><button type="button" class="olcum-btn"${busy ? ' disabled' : ''}>📏 Ölç</button> <span class="olcum-durum" role="status">${durum[id]}</span>${table}</div>`;
}

const paint = (id: OlcumId) => document.querySelectorAll(`.olcum[data-olcum="${id}"]`).forEach((el) => { el.outerHTML = olcumHtml(id); });

const RSI_TF: Array<[string, string, number]> = [['15m', '15dk', 900], ['1h', '1s', 3600], ['4h', '4s', 14_400], ['1d', '1g', 86_400]];

async function olc(id: OlcumId, coins: string[]) {
  const rows: Array<[string, Satir]> = [];
  let failed = 0;
  const say = (t: string) => { durum[id] = t; document.querySelectorAll(`.olcum[data-olcum="${id}"] .olcum-durum`).forEach((el) => { el.textContent = t; }); };
  if (id === 'rsi') {
    for (const [tf, ad, sec] of RSI_TF) {
      const cikis = bosSatir(), r2 = bosSatir();
      const btc = closedBars(await candles('BTCUSDT', tf, 1000), sec);
      for (const [k, s] of coins.entries()) {
        say(`Ölçülüyor… ${ad} ${k + 1}/${coins.length}`);
        try {
          const bars = closedBars(await candles(s, tf, 1000), sec);
          ekle(cikis, rsiCikis(bars, btc, sec), bars, 48, 200);
          ekle(r2, rsi2Giris(bars), bars, 24, 200);
        } catch { failed++; }
        await new Promise((r) => setTimeout(r, 0));
      }
      rows.push([`Bölgeden çıkış · ${ad}`, cikis], [`RSI-2 · ${ad}`, r2]);
    }
    rows.sort((a, b) => Number(a[0].startsWith('RSI-2')) - Number(b[0].startsWith('RSI-2')));
  } else {
    const row = bosSatir(), cfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) };
    for (const [k, s] of coins.entries()) {
      say(`Ölçülüyor… ${k + 1}/${coins.length}`);
      try {
        // 1h and 15m start earlier than 5m, so their direction is already known on the first measured candle
        const h = closedBars(await historyCandles(s, '1h', 1500), 3600);
        const m = closedBars(await historyCandles(s, '15m', 3000), 900);
        const e = closedBars(await historyCandles(s, '5m', 6000), 300);
        ekle(row, ucluTetik(h, m, e, cfg), e, 288, 200);
      } catch { failed++; }
      await new Promise((r) => setTimeout(r, 0));
    }
    rows.push(['1s + 15dk + 5dk tetiği', row]);
  }
  if (!rows.some(([, r]) => r.n)) throw new Error('no trades');
  save(`olcum.${id}`, { at: Date.now(), coins: coins.length, failed, rows } satisfies Kayit);
}

export function initOlcum(market: Market) {
  document.addEventListener('click', async (e) => {
    const box = (e.target as HTMLElement).closest('.olcum-btn')?.closest<HTMLElement>('.olcum');
    if (!box || busy) return;
    const id = box.dataset.olcum as OlcumId;
    const top = [...market.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, 20).map((r) => r.symbol);
    if (!top.length) { durum[id] = 'Coin listesi henüz gelmedi, birazdan yeniden deneyin.'; paint(id); return; }
    busy = true; durum[id] = 'Ölçülüyor…'; paint('rsi'); paint('uclu');
    try { await olc(id, [...new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', ...top])]); durum[id] = 'Bitti.'; }
    catch { durum[id] = 'Ölçülemedi: veri alınamadı. Önceki sonuç duruyor.'; }
    finally { busy = false; paint('rsi'); paint('uclu'); }
  });
}
