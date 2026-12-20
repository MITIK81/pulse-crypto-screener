// "Ölç" for the Lik. süpürme · Model 3 indicator: top-volume coins × 15m/1h/4h, 1000 closed candles each, through
// api.ts candles() (guarded queue), then liqsweep.measure. Result is kept in pulse.lqsw.last.

import { candles } from './api';
import { measure, type SweepStats } from './liqsweep';
import type { Market } from './market';
import { load, save } from './storage';

const TFS = ['15m', '1h', '4h'] as const;
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s' };
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD|XAU|XAG|PAXG)USDT$/;
interface Saved { at: number; coins: number; rows: Record<string, SweepStats> }

export const sweepResultHtml = () => {
  const r = load<Saved | null>('lqsw.last', null);
  if (!r) return '<small>Henüz ölçülmedi.</small>';
  const line = (k: string, s: SweepStats) => `<tr><td>${k}</td><td>${s.n}</td><td>${(s.win * 100).toFixed(0)}%</td><td>${s.stops}</td><td>${s.h1}/${s.h2}/${s.h3}</td><td class="${s.avgR >= 0 ? 'up' : 'down'}">${s.avgR >= 0 ? '+' : ''}${s.avgR.toFixed(2)}R</td></tr>`;
  return `<table class="lqsw-tab"><tr><th>TF</th><th>İşlem</th><th>Kârlı</th><th>Stop</th><th>H1/H2/H3</th><th>Ort.</th></tr>${Object.entries(r.rows).map(([k, s]) => line(k, s)).join('')}</table><small>${r.coins} coin · 1000 kapanmış mum · maliyet %0,14 düşülü · üçte bir H1/H2/H3'te kapanır, H1'den sonra stop girişe · ${new Date(r.at).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small>`;
};

export function initSweepMeasure(market: Market) {
  let busy = false;
  document.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.lqsw-measure');
    if (!btn || busy) return;
    busy = true;
    const out = document.getElementById('lqsw-result');
    const coins = [...market.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, 20).map((r) => r.symbol);
    const rows: Record<string, SweepStats> = {};
    const all: Array<Awaited<ReturnType<typeof candles>>> = [];
    try {
      for (const tf of TFS) {
        const sets = [];
        for (const [n, s] of coins.entries()) {
          if (out) out.innerHTML = `<small>Ölçülüyor… ${LABEL[tf]} ${n + 1}/${coins.length}</small>`;
          try { sets.push((await candles(s, tf, 1000)).slice(0, -1)); } catch { /* skip coin */ }
          await new Promise((r) => setTimeout(r, 0));
        }
        rows[LABEL[tf]] = measure(sets);
        all.push(...sets);
      }
      rows['Hepsi'] = measure(all);
      save('lqsw.last', { at: Date.now(), coins: coins.length, rows });
    } finally {
      busy = false;
      if (out) out.innerHTML = sweepResultHtml();
    }
  });
}
