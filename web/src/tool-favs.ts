// "Sık kullanılanlar" (18.12, user's request "TradingView'deki gibi"): a ★ button near the top of the drawing toolbar opens
// the list of tools; the starred ones stand in a small bar over the chart that can be dragged anywhere.

import { load, save } from './storage';

export interface FavItem { id: string; icon: string; label: string; on: boolean }
interface Place { x: number; y: number }

/** Keeps the bar inside the chart, whatever size the chart has now. */
export function clampPlace(p: Place, area: { w: number; h: number }, bar: { w: number; h: number }): Place {
  return { x: Math.max(42, Math.min(area.w - bar.w - 4, p.x)), y: Math.max(4, Math.min(area.h - bar.h - 4, p.y)) };
}

export class ToolFavs {
  private readonly host: HTMLElement;
  private readonly items: () => FavItem[];
  private readonly bar = document.createElement('div');
  private readonly pop = document.createElement('div');
  private favs = load<string[]>('toolFavs', ['trend', 'hline', 'measure']);
  private shown = load<boolean>('toolFavBar', true);
  private place = load<Place | null>('toolFavPlace', null);

  constructor(host: HTMLElement, items: () => FavItem[], pick: (id: string) => void) {
    this.host = host;
    this.items = items;
    this.bar.className = 'fav-bar';
    this.pop.className = 'fav-pop';
    this.pop.hidden = true;
    host.append(this.bar, this.pop);
    this.bar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pick]');
      if (b) pick(b.dataset.pick!);
    });
    this.bar.addEventListener('pointerdown', (e) => this.startDrag(e));
    this.pop.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!b) return;
      if (b.dataset.star) {
        const id = b.dataset.star;
        this.favs = this.favs.includes(id) ? this.favs.filter((f) => f !== id) : [...this.favs, id];
        save('toolFavs', this.favs);
      } else if (b.dataset.pick) {
        this.pop.hidden = true;
        pick(b.dataset.pick);
      } else {
        this.shown = !this.shown;
        save('toolFavBar', this.shown);
      }
      this.paint();
    });
    document.addEventListener('pointerdown', (e) => {
      const at = e.target as HTMLElement;
      if (!this.pop.contains(at) && !at.closest?.('[data-act="favs"]')) this.pop.hidden = true;
    }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.pop.hidden = true; });
    new ResizeObserver(() => { this.pop.hidden = true; this.settle(); }).observe(host);
    this.paint();
  }

  toggleList(button: HTMLElement) {
    this.pop.hidden = !this.pop.hidden;
    if (this.pop.hidden) return;
    const box = this.host.getBoundingClientRect();
    const top = button.getBoundingClientRect().top - box.top;
    this.pop.style.top = `${Math.max(4, Math.min(top, box.height - this.pop.offsetHeight - 4))}px`;
  }

  paint() {
    const all = this.items();
    const mine = all.filter((i) => this.favs.includes(i.id));
    this.bar.hidden = !this.shown || !mine.length;
    this.bar.innerHTML = `<span class="fav-grip" title="Tutup sürükleyin">⠿</span>${mine.map((i) => `<button type="button" data-pick="${i.id}" title="${i.label}" aria-label="${i.label}" aria-pressed="${i.on}">${i.icon}</button>`).join('')}`;
    this.pop.innerHTML = `<b>★ Sık kullanılanlar</b>${all.map((i) => {
      const on = this.favs.includes(i.id);
      return `<div><button type="button" class="fav-name" data-pick="${i.id}">${i.icon}<span>${i.label}</span></button><button type="button" class="fav-star${on ? ' on' : ''}" data-star="${i.id}" aria-pressed="${on}" title="${on ? 'Sık kullanılanlardan çıkar' : 'Sık kullanılanlara ekle'}">${on ? '★' : '☆'}</button></div>`;
    }).join('')}<button type="button" class="fav-show">${this.shown ? '👁 Çubuğu gizle' : '👁 Çubuğu göster'}</button>`;
    this.settle();
  }

  private settle() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (this.bar.hidden || !w || !h) return;
    const bar = { w: this.bar.offsetWidth, h: this.bar.offsetHeight };
    const p = clampPlace(this.place ?? { x: (w - bar.w) / 2, y: 80 }, { w, h }, bar);
    this.bar.style.left = `${p.x}px`;
    this.bar.style.top = `${p.y}px`;
  }

  private startDrag(e: PointerEvent) {
    const grip = (e.target as HTMLElement).closest<HTMLElement>('.fav-grip');
    if (!grip || e.button !== 0) return;
    e.preventDefault();
    const from = { x: e.clientX - this.bar.offsetLeft, y: e.clientY - this.bar.offsetTop };
    const move = (m: PointerEvent) => {
      this.place = clampPlace({ x: m.clientX - from.x, y: m.clientY - from.y },
        { w: this.host.clientWidth, h: this.host.clientHeight }, { w: this.bar.offsetWidth, h: this.bar.offsetHeight });
      this.settle();
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      save('toolFavPlace', this.place);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }
}
