// The live half of a candidate of "Günün fırsatları": walls, estimated liquidation clusters, buyers, funding, open interest. There is
// no history of these to measure, so they are shown next to the candidate as for (✓) or against (✗) and never open one.

import type { Firsat } from './gunun-firsati';
import type { Bar } from './indicators';
import { liqMap, magnet, topClusters } from './liqmap';
import type { Wall } from './types';

export interface Canli { ok: 1 | 0 | -1; text: string }

export function canliTeyit(f: Firsat, at: { price: number; walls: Wall[]; buyers: number | null; funding: number | null; oi15: number | null; bars: Bar[] }, px: (v: number) => string): Canli[] {
  const out: Canli[] = [], { dir } = f, along = (p: number) => ((p - at.price) * dir) / f.risk;
  const diff = f.oy.lehte - f.oy.karsi;
  out.push({ ok: diff >= 3 ? 1 : diff <= -3 ? -1 : 0, text: `15 yöntemin oyu: ${f.oy.lehte} bu yönde, ${f.oy.karsi} ters` });
  const map = at.bars.length >= 160 ? liqMap(at.bars.slice(-400), 120, 1) : null;
  if (map) {
    const goal = topClusters(map, dir > 0 ? 'short' : 'long').map((c) => c.price).filter((p) => along(p) > 0).sort((a, b) => along(a) - along(b))[0], pull = magnet(map).pull * dir;
    out.push({ ok: pull > 0 ? 1 : pull < 0 ? -1 : 0, text: `Isı haritası: ${pull > 0 ? 'ağır küme bu yönde' : pull < 0 ? 'ağır küme ters yönde' : 'iki taraf dengeli'}${goal ? `, ilk küme ${px(goal)}` : ''} (tahmini)` });
  }
  const block = at.walls.filter((w) => (w.side === 'ASK') === dir > 0 && along(w.price) > 0 && along(w.price) < 1).sort((a, b) => along(a.price) - along(b.price))[0];
  const back = at.walls.filter((w) => (w.side === 'BID') === dir > 0 && along(w.price) < 0 && along(w.price) > -1.5).sort((a, b) => along(b.price) - along(a.price))[0];
  if (block || back) out.push({ ok: block && back ? 0 : block ? -1 : 1, text: `Duvar: ${[block && `yolda ${px(block.price)}`, back && `arkada destek ${px(back.price)}`].filter(Boolean).join(', ')}` });
  if (at.buyers !== null) { const share = dir > 0 ? at.buyers : 1 - at.buyers; out.push({ ok: share >= 0.53 ? 1 : share <= 0.47 ? -1 : 0, text: `Son 1 saat: %${Math.round(at.buyers * 100)} alıcı` }); }
  if (at.funding !== null) { const pay = at.funding * dir; out.push({ ok: pay >= 0.05 ? -1 : pay <= -0.02 ? 1 : 0, text: `Fonlama %${at.funding.toFixed(3)}${pay >= 0.05 ? ': bu yön kalabalık' : ''}` }); }
  if (at.oi15 !== null) out.push({ ok: at.oi15 >= 1 ? 1 : at.oi15 <= -1 ? -1 : 0, text: `Açık pozisyon 15dk %${at.oi15.toFixed(1)}` });
  return out;
}

/** Where the price stands in the plan: still near the entry, run away from it, or over. */
export function firsatDurum(f: Firsat, after: Bar[], price: number): 'taze' | 'kaçtı' | 'bitti' {
  const r = (p: number) => ((p - f.entry) * f.dir) / f.risk, worst = (b: Bar) => (f.dir > 0 ? b.low : b.high), best = (b: Bar) => (f.dir > 0 ? b.high : b.low);
  if (r(price) <= -1 || r(price) >= 2 || after.some((b) => r(worst(b)) <= -1 || r(best(b)) >= 2)) return 'bitti';
  return r(price) > 0.5 ? 'kaçtı' : 'taze';
}
