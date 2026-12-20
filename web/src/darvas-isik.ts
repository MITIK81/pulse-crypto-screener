// The moving light of the open Darvas box. It lives in the page above the chart, so the browser animates it and the chart itself is
// not redrawn for it; the chart only says where the box is each time it draws.

export interface IsikKutu { left: number; top: number; width: number; height: number; dir: 1 | -1; live: boolean; /** written above everything else on the chart */ label: string }

export class DarvasIsik {
  private frame: HTMLElement | null = null;
  private readonly boxes: HTMLElement[] = [];

  place(list: IsikKutu[], host: HTMLElement | null, width: number, height: number) {
    if (!list.length || !host) { if (this.frame) { this.frame.remove(); this.frame = null; this.boxes.length = 0; } return; }
    if (!this.frame) {
      this.frame = document.createElement('div');
      this.frame.className = 'dv-isik';
      this.frame.setAttribute('aria-hidden', 'true');
      host.append(this.frame);
    }
    this.frame.style.width = `${width}px`; this.frame.style.height = `${height}px`;
    while (this.boxes.length > list.length) this.boxes.pop()!.remove();
    list.forEach((b, i) => {
      let e = this.boxes[i];
      if (!e) { e = document.createElement('div'); e.innerHTML = '<div><i></i><b></b></div><span></span>'; this.frame!.append(e); this.boxes.push(e); }
      const tag = e.lastElementChild as HTMLElement;
      tag.hidden = !b.label;
      if (tag.textContent !== b.label) tag.textContent = b.label;
      if (b.label) { tag.style.left = `${Math.max(4, Math.min(b.left, width - tag.offsetWidth - 4)) - b.left}px`; tag.style.top = `${(b.dir > 0 ? Math.max(2, b.top - 27) : Math.min(height - 24, b.top + b.height + 5)) - b.top}px`; }
      const name = `dv-k ${b.dir > 0 ? 'up' : 'down'}${b.live ? ' live' : ' shine'}`;
      if (e.className !== name) e.className = name;
      e.style.transform = `translate(${b.left}px, ${b.top}px)`; e.style.width = `${b.width}px`; e.style.height = `${b.height}px`;
    });
  }
}
