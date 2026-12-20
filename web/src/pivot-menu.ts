// The "Pivot" menu of the chart bar (19.12, user's request: the alarms of Wave Navigator Pro beside AL/SAT, Hacim, Darvas…): the two
// switches, the charts that are scanned and what rang last. The alarm itself, its switches and the table are pivot-alarm.ts.

import { ago, alarmEvents } from './alarm-log';
import { pivotAcik, pivotDugmeler } from './pivot-alarm';
import { pivotSesKur } from './pivot-ses';

export class PivotMenu {
  private readonly btn = document.createElement('button');
  private readonly menu = document.createElement('div');

  constructor(show: () => void) {
    const { btn, menu } = this;
    btn.type = 'button'; btn.id = 'pv-btn'; btn.className = 'btn ha-btn'; btn.title = 'Wave Navigator Pro: Pivot High / Pivot Low alarmları ve taranan grafikler';
    menu.className = 'bg-menu tg-menu pv-menu'; menu.hidden = true;
    menu.innerHTML = `<div class="bg-h"><b>🔺 Wave Navigator Pro · Pivot alarmı</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <div class="pv-dugme">${pivotDugmeler()}</div><div class="bg-t">🎵 Alarm sesi</div><div class="pv-sesler"></div><div class="pv-durum"></div>
      <div class="tg-row"><button type="button" class="pv-goster">📈 Etiketleri grafikte göster</button></div>
      <div class="bg-t">Son çalanlar</div><div class="pv-son"></div>
      <p><small>Etiket, tepe ya da dipten en az 10 mum sonra kesinleşir; alarm bu yüzden geç gelir. Yatırım tavsiyesi değildir.</small></p>`;
    document.body.append(menu);
    pivotSesKur(menu.querySelector<HTMLElement>('.pv-sesler')!);
    document.getElementById('focus-btn')!.before(btn);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll<HTMLElement>('.bg-menu').forEach((m) => { if (m !== menu) m.hidden = true; });
      menu.hidden = !menu.hidden;
      if (menu.hidden) return;
      this.draw();
      const r = btn.getBoundingClientRect();
      menu.style.top = `${r.bottom + 6}px`;
      menu.style.maxHeight = `${innerHeight - r.bottom - 16}px`;
      menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
      menu.style.right = 'auto';
      document.dispatchEvent(new CustomEvent('pivot-ciz'));
    });
    // the switches and the table listen on the document, so clicks inside go on; composedPath: the table may have been redrawn since
    document.addEventListener('click', (e) => {
      const x = e.target as HTMLElement;
      if (!e.composedPath().includes(menu) || x.closest('.bg-x, [data-pv]')) menu.hidden = true;
      else if (x.closest('.pv-goster')) { show(); menu.hidden = true; }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.hidden = true; });
    window.addEventListener('hashchange', () => { menu.hidden = true; });
    for (const ev of ['alarm-log', 'pivot-degisti']) document.addEventListener(ev, () => this.draw());
    this.draw();
  }

  private draw() {
    const on = pivotAcik();
    this.btn.innerHTML = `${on ? '🔺' : '🔕'} Pivot`;
    this.btn.setAttribute('aria-pressed', String(on));
    if (this.menu.hidden) return;
    const rung = alarmEvents().filter((e) => e.id === 'pvh' || e.id === 'pvl').slice(0, 4);
    this.menu.querySelector('.pv-son')!.innerHTML = rung.map((e) => `<div class="tg-last ${e.dir > 0 ? 'up' : 'down'}"><b>${e.text}</b><small>${ago(Date.now() - e.at)}</small></div>`).join('') || '<small>Henüz yok.</small>';
  }
}
