// "📚 Geçmiş" (18.12, user's request: the comment shall weigh past data): what happened on this very coin and timeframe
// after earlier events of the same kind. Counted on the candles at hand, so the samples are small and are shown as such.

import { geriTest } from './geri-test';
import { TGF, trendPowerFilter, type Bar } from './indicators';
import { trendKirilim } from './kirilim';
import { onUyarilar } from './on-uyari';
import { paraAkisi } from './para-akisi';
import { ucluDonus } from './uclu-donus';

export type Olay = 'trend' | 'on' | 'kirilim' | 'geri' | 'para' | 'donus';
export const OLAY: Record<Olay, string> = { trend: 'trend başlangıcı', on: 'ön uyarı', kirilim: 'ana trend kırılımı', geri: 'geri test', para: 'para uyumsuzluğu', donus: 'üçlü dönüş (3/3)' };
const AFTER = 12;

export interface Gecmis { n: number; good: number; /** median move in the direction of the event, % */ move: number }

/** Where each kind of event stood in the past; dir is the way the event points. */
export function olaylar(bars: Bar[], kind: Olay, settings = TGF): Array<{ i: number; dir: number }> {
  if (kind === 'para') return paraAkisi(bars).signals;
  if (kind === 'donus') return ucluDonus(bars).filter((d) => d.count === 3);
  const g = trendPowerFilter(bars, settings);
  if (kind === 'trend') return g.trendFlips;
  if (kind === 'on') return onUyarilar(bars, settings, g);
  if (kind === 'kirilim') return trendKirilim(bars, settings, g).breaks.map((b) => ({ i: b.i, dir: -b.dir }));
  return geriTest(bars, settings, g).flatMap((q) => (q.stage === 'tamam' && q.done !== null ? [{ i: q.done, dir: q.dir }] : []));
}

/** Only events whose 12 following candles are known; `dir` limits it to one side. */
export function gecmis(bars: Bar[], events: Array<{ i: number; dir: number }>, dir = 0): Gecmis | null {
  const moves = events.filter((e) => e.i + AFTER < bars.length && (!dir || e.dir === dir)).map((e) => e.dir * (bars[e.i + AFTER].close / bars[e.i].close - 1) * 100).sort((a, b) => a - b);
  return moves.length ? { n: moves.length, good: moves.filter((m) => m > 0).length, move: moves[moves.length >> 1] } : null;
}

const pct = (v: number) => `${v >= 0 ? '+' : '−'}%${Math.abs(v).toFixed(1).replace('.', ',')}`;
export function gecmisText(bars: Bar[], kind: Olay, dir: number, settings = TGF): string {
  const r = gecmis(bars, olaylar(bars, kind, settings), dir);
  if (!r) return `📚 Geçmiş: bu coinde aynı yönde ${OLAY[kind]} örneği yok.`;
  return `📚 Geçmiş: bu coinde aynı yönde ${r.n} ${OLAY[kind]} oldu, ${AFTER} mum sonra ${r.good} tanesinde fiyat o yöndeydi (ortanca ${pct(r.move)}).${r.n < 20 ? ' Örnek az.' : ''}`;
}

export function gecmisHtml(bars: Bar[], settings = TGF): string {
  const rows = (Object.keys(OLAY) as Olay[]).map((k) => ({ k, r: gecmis(bars, olaylar(bars, k, settings)) })).filter((x) => x.r)
    .map(({ k, r }) => `<tr><th>${OLAY[k]}</th><td>${r!.n} kez</td><td>${r!.good} tutan</td><td>${pct(r!.move)}</td></tr>`).join('');
  return rows ? `<p><b>📚 Bu coinin geçmişi</b> (son ${bars.length} mum, olaydan ${AFTER} mum sonra)</p><table class="cy-upper">${rows}</table>` : '';
}
