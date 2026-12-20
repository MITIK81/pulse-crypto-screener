// The card of "R:R Sistem" (rr-sistem.ts): the trade tracking table and the risk:reward table of the Pine code in one place, with the
// two kinds drawn on the chart, their stops and the targets to choose.

import { candles } from './api';
import { TF_LABEL, TF_SEC } from './forecast';
import { px } from './format';
import type { Bar } from './indicators';
import { RR_OLCUM } from './rr-olcum';
import { RR_KINDS, rrOpts, rrPair, rrSistem, type RrResult } from './rr-sistem';
import { save } from './storage';

const tr = (v: number, d = 2) => `${v > 0 ? '+' : ''}${v.toFixed(d).replace('.', ',')}`;

export function rrHtml(all: RrResult[], tf: string, pair: string[], o: { stops: Record<string, number>; tps: number[] }, last: number, n: number): string {
  if (!all.length) return '<p>Yeterli mum yok (en az 202 gerekir).</p>';
  const side = (d: number) => `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲ AL' : '▼ SAT'}</span>`, past = RR_OLCUM[tf];
  const live = all.filter((k) => k.open).map((k) => {
    const q = k.open!, risk = Math.abs(q.entry - q.stop), now = ((last - q.entry) * k.kind.dir) / risk;
    return `<tr><th style="--k:${k.kind.color}">${k.kind.name}</th><td>${side(k.kind.dir)}</td><td>${px(q.entry)}</td><td>${px(q.trail)}</td>${q.tps.map((p, i) => `<td class="${q.hits[i] !== null ? 'up' : ''}">${q.hits[i] !== null ? '✓ ' : ''}${px(p)}</td>`).join('')}<td class="${now > 0 ? 'up' : 'down'}">${tr(now, 1)}R</td><td>${n - 1 - q.i}</td></tr>`;
  });
  const rows = all.map((k) => {
    const m = past?.[k.kind.id], on = pair.includes(k.kind.id);
    return `<tr class="${on ? 'sel' : ''}"><th style="--k:${k.kind.color}"><button type="button" data-rr="${k.kind.id}" aria-pressed="${on}" title="Grafikte çiz (en çok iki tür)">${on ? '●' : '○'} ${k.kind.name}</button></th><td>${side(k.kind.dir)}</td>
      <td class="rr-st"><button type="button" data-rrs="${k.kind.id}" data-d="-0.25" aria-label="Stopu daralt">−</button>%${String(o.stops[k.kind.id] ?? k.kind.stop).replace('.', ',')}<button type="button" data-rrs="${k.kind.id}" data-d="0.25" aria-label="Stopu genişlet">+</button></td>
      <td>${k.n}</td><td>%${Math.round(k.win)}</td><td>%${Math.round(k.fail)}</td>${k.tp.map((v) => `<td>%${Math.round(v)}</td>`).join('')}<td class="${k.avg > 0 ? 'up' : 'down'}"><b>${k.n ? tr(k.avg) : '–'}</b></td><td class="${!m ? '' : m.r > 0 ? 'up' : 'down'}">${m ? `${tr(m.r)}${m.firm ? ' ✓' : ''}` : '–'}</td></tr>`;
  }).join('');
  return `<div class="rr-t">Açık işlemler</div>${live.length ? `<table><tr><th></th><td>Yön</td><td>Giriş</td><td>Stop</td>${o.tps.map((v) => `<td>TP ${String(v).replace('.', ',')}</td>`).join('')}<td>Şimdi</td><td>Mum</td></tr>${live.join('')}</table>` : '<p>Şu an açık işlem yok.</p>'}
    <div class="rr-t">Bu coinin geçmişi · türe dokununca grafikte çizilir</div>
    <table><tr><th>Tür</th><td>Yön</td><td>Stop</td><td>#</td><td>Kârlı</td><td>Fail</td>${o.tps.map((_, i) => `<td>TP${i + 1}</td>`).join('')}<td>Ort. R</td><td title="24 coin, aynı zaman dilimi, varsayılan stop">24 coin</td></tr>${rows}</table>
    <small>Ort. R: işlem başına ortalama, %0,14 masraf düşülmüş. ✓ = üç dönemin üçünde de artı. Fail: TP1 görmeden stop. Tek coindeki sonuç az işlemle yanıltır; 24 coin sütununa bakın. Yatırım tavsiyesi değildir.</small>`;
}

export async function rrKarti(symbol: string, tf: string): Promise<string> {
  const bars = ((await candles(symbol, tf, 1000)) as Bar[]).filter((b) => b.time + (TF_SEC[tf] ?? 60) <= Date.now() / 1000), o = rrOpts();
  return `<p><b>${symbol.replace(/USDT$/, '')} ${TF_LABEL[tf] ?? tf}</b></p>${rrHtml(rrSistem(bars, o), tf, rrPair(), o, bars.at(-1)?.close ?? 0, bars.length)}`;
}

/** Taps on the card: which kinds are drawn and how wide their stops are. */
export function mountRrKart() {
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rr], [data-rrs]');
    if (!b) return;
    if (b.dataset.rr) {
      const now = rrPair(), id = b.dataset.rr;
      save('rr.pair', now.includes(id) ? now.filter((x) => x !== id) : [...now, id].slice(-2));
    } else {
      const id = b.dataset.rrs!, stops = rrOpts().stops, was = stops[id] ?? RR_KINDS.find((k) => k.id === id)!.stop;
      save('rr.stops', { ...stops, [id]: Math.min(20, Math.max(0.25, was + Number(b.dataset.d))) });
    }
    // the chart and the card read the choice again
    document.dispatchEvent(new CustomEvent('pulse:enable-studies', { detail: ['rrs'] }));
  });
}
