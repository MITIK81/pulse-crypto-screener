// "Üst zaman dilimleri" of the comment card (18.12, user's request): for the open coin, on the chart's timeframe and the
// ones above it, whether the trend is positive or negative, when it last turned, and whether money and price disagree.

import { TGF, trendPowerFilter, type Bar } from './indicators';
import { PHASE, trendEvre, type Phase } from './evre';
import { geriTest, geriTitle } from './geri-test';
import { onTitle, onUyarilar } from './on-uyari';
import { trendKirilim, kirilimTitle } from './kirilim';
import { paraAkisi } from './para-akisi';
import { load } from './storage';
import { ucluDonus, ucluTitle } from './uclu-donus';

const ALL = ['5m', '15m', '30m', '1h', '2h', '4h', '1d'], SEC: Record<string, number> = { '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14_400, '1d': 86_400 };
/** The chart's own timeframe and all above it. */
export const above = (tf: string) => [tf, ...ALL.filter((t) => SEC[t] > (SEC[tf] ?? 0))];

export interface UpperRead { tf: string; dir: number; power: number | null; /** closed candles since the trend turned */ ago: number | null; phase?: Phase; reasons?: string[]; /** early warning, break of the line, retest */ notes?: string[]; money: -1 | 0 | 1 }

export function readUpper(closed: Bar[], tf: string): UpperRead | null {
  if (closed.length < 60) return null;
  const cfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) }, g = trendPowerFilter(closed, cfg), turn = g.trendFlips.at(-1), n = closed.length - 1;
  const soon = onUyarilar(closed, cfg, g).at(-1), cut = trendKirilim(closed, cfg, g), back = geriTest(closed, cfg, g).at(-1);
  const three = ucluDonus(closed).filter((d) => d.count === 3).at(-1);
  const notes = [
    three && n - three.i <= 10 ? `${ucluTitle(three)} (${n - three.i} mum önce)` : '',
    soon && soon.turned === null ? onTitle(soon.dir) : '',
    cut.broken && cut.breaks.length ? kirilimTitle(cut.breaks[cut.breaks.length - 1].dir) : '',
    back && back.touch !== null && back.stage !== 'bozuldu' && n - (back.done ?? n) <= 10 ? geriTitle(back) : '',
  ].filter(Boolean);
  const e = trendEvre(closed);
  return { tf, notes, phase: e?.phase, reasons: e?.reasons, dir: g.dir.at(-1) ?? 0, power: g.last.power, ago: turn ? closed.length - 1 - turn.i : null, money: paraAkisi(closed).last?.div ?? 0 };
}

export function upperHtml(list: UpperRead[], label: Record<string, string>, own: string): string {
  if (!list.length) return '';
  const fresh = list.filter((r) => r.tf !== own && r.dir && r.ago !== null && r.ago <= 3);
  const rows = list.map((r) => {
    const side = r.dir > 0 ? 'up' : r.dir < 0 ? 'down' : '', word = r.dir > 0 ? '▲ Pozitif' : r.dir < 0 ? '▼ Negatif' : '◆ Yatay';
    const turn = r.ago === null ? '–' : r.ago === 0 ? 'şimdi döndü' : `${r.ago} mum önce döndü`;
    const money = r.money > 0 ? '💵 para giriyor, fiyat düşüyor' : r.money < 0 ? '💸 para çıkıyor, fiyat yükseliyor' : 'para uyumlu';
    return `<tr class="${r.tf === own ? 'own' : ''}"><th>${label[r.tf] ?? r.tf}</th><td class="${side}">${word}</td><td>${turn}</td><td>${money}</td></tr>${r.phase ? `<tr class="cy-phase ${r.phase}"><td></td><td colspan="3">${PHASE[r.phase]}${r.reasons?.length ? `: ${r.reasons.join(', ')}` : ''}</td></tr>` : ''}${r.notes?.length ? `<tr class="cy-phase start"><td></td><td colspan="3">${r.notes.join(' · ')}</td></tr>` : ''}`;
  }).join('');
  const alert = fresh.map((r) => `<div class="cy-alert ${r.dir > 0 ? 'in' : 'out'}"><b>⚠ ${label[r.tf]} trendi yeni ${r.dir > 0 ? 'pozitife' : 'negatife'} döndü</b></div>`).join('');
  return `${alert}<p><b>🧭 Üst zaman dilimleri</b></p><table class="cy-upper">${rows}</table><p><em>Evre bugünkü durumu anlatır; ölçümde hiçbir evre sonraki yönü %54'ten iyi bilmedi.</em></p>`;
}
