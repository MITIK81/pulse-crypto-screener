// QZ uyum stratejisi "📏 Ölç" (17.12): BTC/ETH/SOL + top 20 × 15m/1h/4h/1d, 1000 closed candles; all trades and only
// those on the EMA200 side, average R after cost.
import { candles } from './api';
import type { Market } from './market';
import { qzTrades } from './qzwave';
import { qzToolkit } from './qztoolkit';
import { load, save } from './storage';
import { TRADFI } from './btc-signal';

const TFS = ['15m', '1h', '4h', '1d'];
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s', '1d': '1g' };
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD|XAU|XAG|PAXG)USDT$/;
interface Row { n: number; win: number; sum: number; tn: number; twin: number; tsum: number }

export const qzResultHtml = () => {
  const r = load<{ rows: Record<string, Row> } | null>('qz.last', null);
  if (!r) return '<small>Henüz ölçülmedi.</small>';
  const c = (s: number, n: number) => { const v = n ? s / n : 0; return `<td class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '+' : ''}${v.toFixed(2)}R</td>`; };
  return `<table class="lqsw-tab"><tr><th>TF</th><th>İşlem</th><th>Kârlı</th><th>Ort.</th><th>EMA200 yönünde</th><th>Kârlı</th><th>Ort.</th></tr>${Object.entries(r.rows).map(([k, s]) => `<tr><td>${k}</td><td>${s.n}</td><td>${s.n ? Math.round((s.win / s.n) * 100) : 0}%</td>${c(s.sum, s.n)}<td>${s.tn}</td><td>${s.tn ? Math.round((s.twin / s.tn) * 100) : 0}%</td>${c(s.tsum, s.tn)}</tr>`).join('')}</table><small>Giriş: uyum bandı başlayınca kapanış · çıkış: bant bitince / ters uyumsuzluk / stop (10 mum ucu ∓0,25 ATR) · maliyet %0,14 · BTC/ETH/SOL + ilk 20 coin, 1000 mum.</small>`;
};

export function initQzMeasure(market: Market) {
  let busy = false;
  document.addEventListener('click', async (e) => {
    if (!(e.target as HTMLElement).closest('.qz-measure') || busy) return;
    busy = true;
    const out = document.getElementById('qz-result');
    const top = [...market.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, 20).map((r) => r.symbol);
    const coins = [...new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', ...top])];
    const rows: Record<string, Row> = {};
    try {
      for (const tf of TFS) {
        const row = (rows[LABEL[tf]] = { n: 0, win: 0, sum: 0, tn: 0, twin: 0, tsum: 0 });
        for (const [k, s] of coins.entries()) {
          if (out) out.innerHTML = `<small>Ölçülüyor… ${LABEL[tf]} ${k + 1}/${coins.length}</small>`;
          try {
            const bars = (await candles(s, tf, 1000)).slice(0, -1);
            for (const t of qzTrades(bars)) {
              if (t.r === null || t.i < 250) continue;
              row.n++; row.sum += t.r; if (t.r > 0) row.win++;
              if (t.trend) { row.tn++; row.tsum += t.r; if (t.r > 0) row.twin++; }
            }
          } catch { /* skip */ }
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      save('qz.last', { at: Date.now(), rows });
    } finally { busy = false; if (out) out.innerHTML = qzResultHtml(); }
  });
}

// ---- QZ Quant Toolkit Ölç (17.12): all signals and grade 3–4 only; exit = first exit signal or opposite signal
interface TRow { n: number; win: number; sum: number; gn: number; gwin: number; gsum: number }
export const qztResultHtml = () => {
  const r = load<{ rows: Record<string, TRow> } | null>('qzt.last', null);
  if (!r) return '<small>Henüz ölçülmedi.</small>';
  const c = (s: number, k: number) => { const v = k ? s / k : 0; return `<td class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '+' : ''}${v.toFixed(2)}R</td>`; };
  return `<table class="lqsw-tab"><tr><th>TF</th><th>İşlem</th><th>Kârlı</th><th>Ort.</th><th>Not 3–4</th><th>Kârlı</th><th>Ort.</th></tr>${Object.entries(r.rows).map(([k, s]) => `<tr><td>${k}</td><td>${s.n}</td><td>${s.n ? Math.round((s.win / s.n) * 100) : 0}%</td>${c(s.sum, s.n)}<td>${s.gn}</td><td>${s.gn ? Math.round((s.gwin / s.gn) * 100) : 0}%</td>${c(s.gsum, s.gn)}</tr>`).join('')}</table><small>Giriş: motor dönüşü + Pulse aynı yönde (kapanış) · çıkış: ilk çıkış sinyali ya da ters sinyal · 1R = girişte motor stopuna uzaklık · maliyet %0,14 · BTC/ETH/SOL + ilk 20 coin, 1000 mum.</small>`;
};

export function initQztMeasure(market: Market) {
  let busy = false;
  document.addEventListener('click', async (e) => {
    if (!(e.target as HTMLElement).closest('.qzt-measure') || busy) return;
    busy = true;
    const out = document.getElementById('qzt-result');
    const top = [...market.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, 20).map((r) => r.symbol);
    const coins = [...new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', ...top])];
    const rows: Record<string, TRow> = {};
    try {
      for (const tf of TFS) {
        const row = (rows[LABEL[tf]] = { n: 0, win: 0, sum: 0, gn: 0, gwin: 0, gsum: 0 });
        for (const [k, s] of coins.entries()) {
          if (out) out.innerHTML = `<small>Ölçülüyor… ${LABEL[tf]} ${k + 1}/${coins.length}</small>`;
          try {
            const bars = (await candles(s, tf, 1000)).slice(0, -1);
            for (const t of qzToolkit(bars).trades) {
              if (t.r === null || t.i < 250) continue;
              row.n++; row.sum += t.r; if (t.r > 0) row.win++;
              if (t.grade >= 3) { row.gn++; row.gsum += t.r; if (t.r > 0) row.gwin++; }
            }
          } catch { /* skip */ }
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      save('qzt.last', { at: Date.now(), rows });
    } finally { busy = false; if (out) out.innerHTML = qztResultHtml(); }
  });
}

// ---- QZ uyum stratejisi · uzun ölçüm (17.12): 1s/4s/1g × 3000 candles, BTC/ETH/SOL + top 40, results split into three
// equal time slices (old / middle / new) so one lucky period cannot carry the result. EMA200-side trades only + all.
import { historyCandles } from './api';
interface Slice { n: number; win: number; sum: number }
interface LRow { all: Slice; trend: Slice; parts: Slice[] }
const sl = (): Slice => ({ n: 0, win: 0, sum: 0 });
const addS = (s: Slice, r: number) => { s.n++; s.sum += r; if (r > 0) s.win++; };
export const qzLongHtml = () => {
  const r = load<{ rows: Record<string, LRow>; coins: number } | null>('qz.long', null);
  if (!r) return '';
  const v = (s: Slice) => { const a = s.n ? s.sum / s.n : 0; return `<td class="${a >= 0 ? 'up' : 'down'}">${a >= 0 ? '+' : ''}${a.toFixed(2)}R <small>(${s.n}, %${s.n ? Math.round((s.win / s.n) * 100) : 0})</small></td>`; };
  return `<b>Uzun ölçüm</b> (${r.coins} coin, 3000 mum)<table class="lqsw-tab"><tr><th>TF</th><th>Hepsi</th><th>EMA200 yönünde</th><th>Eski ⅓</th><th>Orta ⅓</th><th>Yeni ⅓</th></tr>${Object.entries(r.rows).map(([k, s]) => `<tr><td>${k}</td>${v(s.all)}${v(s.trend)}${s.parts.map(v).join('')}</tr>`).join('')}</table><small>Dönem sütunları yalnız EMA200 yönündeki işlemler. Parantez: işlem sayısı, kârlı oranı. 3 dönemin hepsi artıdaysa sonuç daha güvenilir.</small>`;
};
export function initQzLong(market: Market) {
  let busy = false;
  document.addEventListener('click', async (e) => {
    if (!(e.target as HTMLElement).closest('.qz-long') || busy) return;
    busy = true;
    const out = document.getElementById('qz-long-result');
    const top = [...market.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, 40).map((r) => r.symbol);
    const coins = [...new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', ...top])];
    const rows: Record<string, LRow> = {};
    try {
      for (const tf of ['1h', '4h', '1d']) {
        const row = (rows[LABEL[tf]] = { all: sl(), trend: sl(), parts: [sl(), sl(), sl()] });
        for (const [k, s] of coins.entries()) {
          if (out) out.innerHTML = `<small>Uzun ölçüm… ${LABEL[tf]} ${k + 1}/${coins.length}</small>`;
          try {
            const bars = (await historyCandles(s, tf, 3000)).slice(0, -1);
            const N = bars.length;
            if (N < 600) continue;
            for (const t of qzTrades(bars)) {
              if (t.r === null || t.i < 250) continue;
              addS(row.all, t.r);
              if (!t.trend) continue;
              addS(row.trend, t.r);
              addS(row.parts[Math.min(2, Math.floor(((t.i - 250) / (N - 250)) * 3))], t.r);
            }
          } catch { /* skip */ }
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      save('qz.long', { at: Date.now(), rows, coins: coins.length });
    } finally { busy = false; if (out) out.innerHTML = qzLongHtml(); }
  });
}
