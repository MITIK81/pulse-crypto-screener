// BTC dominansı göstergesi (17.12, user's request): a small badge in the trend bar with BTC's share of the
// whole crypto market (CoinGecko /global) and its direction, plus a market mode in plain words. Rising
// dominance = money leaving altcoins → altcoin LONG signals get a warning (the alarms and the tape read
// `domWarn()`); it never hides a signal, it is a helper, not a rule.

import { btcDominance, type Dominance } from './liqmap';
import type { Market } from './market';

let current: Dominance | null = null;

export const dominance = () => current;

/** Warning text for an altcoin long while dominance rises, otherwise ''. */
export function domWarn(symbol: string, dir: number): string {
  if (!current || dir <= 0 || symbol === 'BTCUSDT') return '';
  if (current.trend > 0) return '⚠ BTC dominansı yükseliyor: altcoin long için temkin';
  if (current.trend < 0) return '✅ BTC dominansı düşüyor: altcoinlere para akıyor, long destekleniyor';
  return '';
}

export function domHtml(): string {
  if (!current) return '<span class="tb-dom" id="tb-dom">Dominans …</span>';
  const d = current;
  const [arrow, mode, cls] = d.trend > 0 ? ['▲', 'Bitcoin dönemi · altcoinde temkin', 'warn'] : d.trend < 0 ? ['▼', 'altcoinlere para akıyor', 'good'] : ['–', 'nötr', 'flat'];
  return `<span class="tb-dom ${cls}" id="tb-dom" title="BTC'nin tüm kripto piyasa değeri içindeki payı (CoinGecko). Yön: BTC'nin 24 saatlik değişimi, toplam piyasanın 24 saatlik değişiminden ±0,3 puan farklıysa yükseliyor/düşüyor sayılır (yaklaşık hesap).">BTC.D %${d.btc.toFixed(1)} ${arrow} <i>${mode}</i></span>`;
}

export function startDominance(market: Market) {
  const tick = async () => {
    const v = await btcDominance(market.rows.get('BTCUSDT')?.ch24h ?? null);
    if (v) current = v;
    const el = document.getElementById('tb-dom');
    if (el) el.outerHTML = domHtml();
  };
  setTimeout(() => void tick(), 20_000);
  setInterval(() => void tick(), 10 * 60_000);
}
