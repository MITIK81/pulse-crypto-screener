// Gann kutusu "📏 Ölç" (17.12): top 20 coins × 1h/4h/1d, 1000 closed candles; for each finished box, how often price
// reached 1.618 / 2 / 3 / 3.5 of the box after the break (before closing back beyond 0, within 3.5× the box width).

import { candles } from './api';
import type { Market } from './market';
import { gannBoxes, gannReach, GANN_HIT } from './gannbox';
import { load, save } from './storage';
import { TRADFI } from './btc-signal';

const TFS = ['1h', '4h', '1d'];
const LABEL: Record<string, string> = { '1h': '1s', '4h': '4s', '1d': '1g' };
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD|XAU|XAG|PAXG)USDT$/;
interface Row { n: number; hit: number[] }

export const gannResultHtml = () => {
  const r = load<{ rows: Record<string, Row> } | null>('gann.last', null);
  if (!r) return '<small>Henüz ölçülmedi.</small>';
  return `<table class="lqsw-tab"><tr><th>TF</th><th>Kutu</th>${GANN_HIT.map((k) => `<th>${k}</th>`).join('')}</tr>${Object.entries(r.rows).map(([k, s]) => `<tr><td>${k}</td><td>${s.n}</td>${s.hit.map((h) => `<td>${s.n ? ((h / s.n) * 100).toFixed(0) : 0}%</td>`).join('')}</tr>`).join('')}</table><small>Kırılımdan sonra fiyatın o seviyeye ulaşma oranı (0'ın ötesinde kapanmadan, kutu genişliğinin 3,5 katı süre içinde). 20 coin · 1000 kapanmış mum.</small>`;
};

export function initGannMeasure(market: Market) {
  let busy = false;
  document.addEventListener('click', async (e) => {
    if (!(e.target as HTMLElement).closest('.gann-measure') || busy) return;
    busy = true;
    const out = document.getElementById('gann-result');
    const coins = [...market.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, 20).map((r) => r.symbol);
    const rows: Record<string, Row> = {};
    try {
      for (const tf of TFS) {
        const row = (rows[LABEL[tf]] = { n: 0, hit: GANN_HIT.map(() => 0) });
        for (const [k, s] of coins.entries()) {
          if (out) out.innerHTML = `<small>Ölçülüyor… ${LABEL[tf]} ${k + 1}/${coins.length}</small>`;
          try {
            const bars = (await candles(s, tf, 1000)).slice(0, -1);
            for (const g of gannBoxes(bars)) { const r = gannReach(g, bars); if (r === null) continue; row.n++; GANN_HIT.forEach((h, j) => { if (r >= h) row.hit[j]++; }); }
          } catch { /* skip */ }
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      save('gann.last', { at: Date.now(), rows });
    } finally { busy = false; if (out) out.innerHTML = gannResultHtml(); }
  });
}
