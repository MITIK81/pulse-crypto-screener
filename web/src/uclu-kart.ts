// "3 Zaman · durum" card (18.12, user's request): the rule of the 3 Zaman page (mtf-view.ts) on the main chart. The largest
// timeframe gives the side, the middle one the timing, the smallest the entry, each by Trend Gücü on closed candles.

import { candles } from './api';
import { price, TF_LABEL, TF_SEC } from './forecast';
import { TGF, trendPowerFilter, type Bar } from './indicators';
import { mtfPlan } from './mtf-alarm';
import { load } from './storage';

export interface UcluRow { tf: string; dir: number; ago: number }
export function ucluKarar(rows: UcluRow[]): { word: string; why: string; tone: 'up' | 'down' | 'flat' } {
  const [y, z, g] = rows;
  if (!y?.dir || !z?.dir || !g?.dir) return { word: 'BEKLE', why: 'Zaman dilimlerinin birinde yön yok.', tone: 'flat' };
  const side = y.dir > 0 ? 'AL' : 'SAT', n = (r: UcluRow) => TF_LABEL[r.tf];
  if (z.dir !== y.dir) return { word: '⏳ BEKLE', why: `${n(z)} ana yönün tersine gidiyor.`, tone: 'flat' };
  if (g.dir !== y.dir) return { word: `⏳ ${side} için HAZIRLAN`, why: `${n(g)} de aynı yöne dönerse tetik oluşur.`, tone: 'flat' };
  if (g.ago <= 3) return { word: `✅ ${side} TETİĞİ`, why: `Üçü aynı yönde, ${n(g)} ${g.ago} mum önce döndü.`, tone: y.dir > 0 ? 'up' : 'down' };
  return { word: `${side} yönü, GEÇ olabilir`, why: `Üçü aynı yönde ama ${n(g)} dönüşü ${g.ago} mum önceydi.`, tone: y.dir > 0 ? 'up' : 'down' };
}

const ROLE = ['Yön', 'Zamanlama', 'Giriş'];
export async function ucluHtml(symbol: string): Promise<string> {
  const tfs = [...load<string[]>('mtf.tfs', ['1h', '15m', '5m'])].sort((a, b) => TF_SEC[b] - TF_SEC[a]).slice(0, 3), cfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) };
  const all = await Promise.all(tfs.map(async (tf) => ((await candles(symbol, tf, 1000, true)) as Bar[]).filter((b) => b.time + TF_SEC[tf] <= Date.now() / 1000)));
  const rows = all.map((bars, k) => { const g = trendPowerFilter(bars, cfg), f = g.trendFlips.at(-1); return { tf: tfs[k], dir: g.dir.at(-1) ?? 0, ago: f ? bars.length - 1 - f.i : 999 }; });
  const r = ucluKarar(rows), dir = rows[0].dir as 1 | -1, plan = r.tone !== 'flat' ? mtfPlan(all[2], dir) : null;
  return `<div class="uf-flash ${r.tone}">${symbol.replace(/USDT$/, '')}<b>${r.word}</b></div><p>${r.why}</p>
    <table>${rows.map((x, k) => `<tr><th>${ROLE[k]} · ${TF_LABEL[x.tf]}</th><td class="${x.dir > 0 ? 'up' : 'down'}">${x.dir > 0 ? '▲ Pozitif' : x.dir < 0 ? '▼ Negatif' : '◆ Yok'}</td><td>${x.ago < 999 ? `${x.ago} mum` : '–'}</td></tr>`).join('')}</table>
    ${plan ? `<p>Fiyat ${price(plan.entry)} · stop ${price(plan.stop)} · hedef ${price(plan.target)} (2R)</p>` : ''}
    <small>Trend Gücü yönüne göre kural; kârlılığı ölçülmedi. Yatırım tavsiyesi değildir.</small>`;
}
