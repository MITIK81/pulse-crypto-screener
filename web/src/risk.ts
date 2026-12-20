// Risk uyarıları (16.12, user's request): what in the live market data speaks against a trade idea.
// Each warning has a weight; their sum gives a level. Funding is in percent per period (0.03 = 0.03%),
// price changes and NATR in percent, like the screener. There is no news feed in Pulse: no news check.

import type { SymbolMetrics } from './types';

export interface RiskWarning { key: string; weight: 1 | 2 | 3; text: string }
export interface RiskResult { level: 'Düşük' | 'Orta' | 'Yüksek'; points: number; warnings: RiskWarning[] }

export const RISK = {
  funding: 0.03, fundingHigh: 0.08, fundingSoonMin: 30,
  oiFast: 5, move24h: 15, move5m: 2, natr: 3, liq: 250_000, minVol: 20_000_000, stopNatr: 0.5,
};

const usdK = (v: number) => `${String.fromCharCode(36)}${(v / 1000).toFixed(0)}K`;
const usdM = (v: number) => `${String.fromCharCode(36)}${(v / 1e6).toFixed(1)}M`;
const sign = (v: number) => (v > 0 ? '+' : '');

/** dir: 1 for a long idea, -1 for a short. stopPct: distance to the stop in percent of the price, if known. */
export function riskFor(dir: 1 | -1, r: SymbolMetrics, stopPct: number | null = null, now = Date.now()): RiskResult {
  const w: RiskWarning[] = [];
  const add = (key: string, weight: 1 | 2 | 3, text: string) => w.push({ key, weight, text });
  const f = r.funding;
  if (f !== null) {
    // the side that pays funding is the crowded one
    const against = f * dir;
    const side = dir > 0 ? 'long' : 'short';
    if (against >= RISK.fundingHigh) add('fund', 3, `Fonlama çok yüksek ${sign(f)}${f.toFixed(3)}%: ${side} tarafı kalabalık, fonlamayı sen ödersin`);
    else if (against >= RISK.funding) add('fund', 2, `Fonlama yüksek ${sign(f)}${f.toFixed(3)}%: ${side} tarafı kalabalık`);
    else if (-against >= RISK.fundingHigh) add('squeeze', 1, 'Fonlama ters yönde çok yüksek: karşı taraf kalabalık, sıkışma (squeeze) hareketi olabilir');
  }
  if (r.nextFunding && r.nextFunding > now && r.nextFunding - now <= RISK.fundingSoonMin * 60_000) {
    add('fundSoon', 1, `Fonlama ${Math.max(1, Math.round((r.nextFunding - now) / 60_000))} dk sonra: o saatte fiyat sertleşebilir`);
  }
  if (r.oiCh15m !== null && Math.abs(r.oiCh15m) >= RISK.oiFast) {
    add('oi', 2, `Açık pozisyon 15 dk'da ${sign(r.oiCh15m)}${r.oiCh15m.toFixed(1)}%: kaldıraç hızla ${r.oiCh15m > 0 ? 'artıyor' : 'boşalıyor'}`);
  }
  if (r.ch24h !== null && r.ch24h * dir >= RISK.move24h) add('late', 2, `24 saatte ${sign(r.ch24h)}${r.ch24h.toFixed(1)}%: hareket çok gitmiş, geç kalınmış olabilir`);
  if (r.ch24h !== null && -r.ch24h * dir >= RISK.move24h) add('knife', 2, `24 saatte ${sign(r.ch24h)}${r.ch24h.toFixed(1)}%: güçlü ters hareketin içinde`);
  if (r.ch5m !== null && Math.abs(r.ch5m) >= RISK.move5m) add('spike', 2, `Son 5 dk'da ${sign(r.ch5m)}${r.ch5m.toFixed(2)}%: ani sert hareket`);
  if (r.natr !== null && r.natr >= RISK.natr) add('vol', 1, `Oynaklık yüksek (NATR ${r.natr.toFixed(2)}%)`);
  if (r.natr !== null && stopPct !== null && stopPct < r.natr * RISK.stopNatr) add('tight', 2, `Stop çok yakın (%${stopPct.toFixed(2)}): olağan oynaklıkta bile tetiklenebilir`);
  if (r.liq5m >= RISK.liq) add('liq', 2, `Son 5 dk'da ${usdK(r.liq5m)} likidasyon`);
  if (r.vol24h < RISK.minVol) add('thin', 1, `24s hacim düşük (${usdM(r.vol24h)}): kayma (slipaj) olabilir`);
  const points = w.reduce((s, x) => s + x.weight, 0);
  return { level: points >= 4 ? 'Yüksek' : points >= 2 ? 'Orta' : 'Düşük', points, warnings: w.sort((a, b) => b.weight - a.weight) };
}
