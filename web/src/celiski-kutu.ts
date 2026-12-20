// Draws celiski.ts as a rectangle on the price chart. It is switched in the OBV menu (celiski-menu.ts, which also
// holds the alarm) and closes with its × until the next contradiction.

import { celiski, type Celiski } from './celiski';
import { CELISKI_OLCUM } from './celiski-olcum';
import type { Bar } from './indicators';
import { load } from './storage';

const ICON = { para: '💵', obv: '📦', hacim: '📊' }, LABEL: Record<string, string> = { '5m': '5dk', '15m': '15dk', '30m': '30dk', '1h': '1s', '2h': '2s', '4h': '4s', '1d': '1g' };

export function celOdds(c: Celiski, tf: string) {
  const m = CELISKI_OLCUM[tf], kind = c.list.find((l) => l.kind !== 'para')?.kind;
  if (!m || !kind || kind === 'para') return 'Uyarıdır, al/sat sinyali değildir.';
  return `Geçmişte böyle ${m[kind].n} durumun %${m[kind].back}'inde 12 mum sonra fiyat geri döndü (her zamanki %${m.base}). Al/sat sinyali değildir.`;
}

/** The closed candles on the chart, for the words in the OBV menu. */
export const celNow: { symbol: string; tf: string; bars: Bar[] } = { symbol: '', tf: '', bars: [] };

export class CeliskiKutu {
  private readonly box = document.createElement('div');
  private of = '';
  private closed = '';

  constructor(host: HTMLElement) {
    this.box.className = 'cel-box';
    this.box.hidden = true;
    host.append(this.box);
    this.box.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('.cel-x')) { this.closed = this.box.dataset.key ?? ''; this.box.hidden = true; } });
    this.box.addEventListener('dblclick', (e) => e.stopPropagation());
  }

  /** `bars`: closed candles; `place`: where the volume box at the left stands. */
  paint(symbol: string, tf: string, bars: Bar[], place: { width: number; bottom: number }) {
    Object.assign(celNow, { symbol, tf, bars });
    const on = load('celKutu', true);
    const last = bars.at(-1);
    if (!on || !last) { this.box.hidden = true; this.of = ''; return; }
    // the close and the volume too: another coin's candles end at the same time
    const of = `${symbol}|${tf}|${last.time}|${bars.length}|${last.close}|${last.volume}`;
    if (of !== this.of) {
      this.of = of;
      const c = celiski(bars);
      this.box.dataset.key = c ? `${symbol}|${tf}|${c.dir}|${bars[c.start].time}` : '';
      if (c) this.draw(c, symbol, tf);
    }
    const key = this.box.dataset.key;
    this.box.hidden = !key || key === this.closed;
    if (this.box.hidden) return;
    const host = this.box.parentElement!, beside = host.clientWidth - 90 - this.box.offsetWidth > place.width + 16;
    // no room beside the volume box: shorter, at the bottom left, over the oldest candles of the lowest pane
    this.box.classList.toggle('dar', !beside);
    this.box.style.bottom = `${beside ? place.bottom : 30}px`;
  }

  private draw(c: Celiski, symbol: string, tf: string) {
    const name = `${symbol.replace(/USDT$/, '')} ${LABEL[tf] ?? tf}`;
    this.box.className = `cel-box ${c.dir > 0 ? 'up' : 'down'}`;
    this.box.setAttribute('role', 'status');
    this.box.innerHTML = `<div class="cel-h"><b>⚠ HACİM / FİYAT ÇELİŞKİSİ</b><span>${name} · ${c.since ? `${c.since + 1} mumdur` : 'yeni başladı'}</span><button type="button" class="cel-x" aria-label="Kapat">×</button></div>
      ${c.list.map((l) => `<p>${ICON[l.kind]} ${l.text}</p>`).join('')}
      <p><b>${c.dir > 0 ? '▲ Düşüş zayıf olabilir' : '▼ Yükseliş zayıf olabilir'}</b> · son 12 mumda fiyat ${c.price >= 0 ? '+' : '−'}%${Math.abs(c.price).toFixed(1)}</p><small>${celOdds(c, tf)}</small>`;
  }
}
