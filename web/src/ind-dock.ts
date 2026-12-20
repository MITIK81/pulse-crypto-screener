// Quick indicator panel on the chart (17.12, user's request "TradingView'deki gibi"): every study in STUDIES,
// grouped, with a search box; one click turns it on/off. Active ones also sit as chips with × on the bar.
// Uses IndicatorMenu.set so the big menu, localStorage and the chart stay in step.

import { gizliler } from './gizli';
import type { IndicatorMenu } from './indicator-menu';
import { STUDIES, type StudyId } from './studies';
import { t } from './i18n';
import { load, save } from './storage';

const GROUP: Record<string, string> = { Overlays: 'Fiyat üstü', 'Smart money': 'Smart money', Oscillators: 'Osilatörler', Strategies: 'Stratejiler', Positioning: 'Pozisyonlanma' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

import { kuralDugme } from './zaman-kurali';

export function mountIndDock(menu: IndicatorMenu) {
  const host = document.querySelector('.chart-area');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'ind-dock';
  host.appendChild(el);
  let open = false, q = '';
  const favs = () => new Set(load<StudyId[]>('dock.fav', []));

  const paint = () => {
    const on = menu.all, off = gizliler(), fav = favs();
    const chips = STUDIES.filter((s) => on.has(s.id)).map((s) => `<span class="idk-chip${off.has(s.id) ? ' gizli' : ''}" data-id="${s.id}" title="${off.has(s.id) ? 'Gizli: göstermek için basın' : 'Gizlemek için basın'} · ${esc(t(s.hint))}"><button type="button" class="idk-eye" data-eye="${s.id}" aria-pressed="${!off.has(s.id)}">${esc(t(s.name))}</button><b data-off="${s.id}" title="Kapat">×</b></span>`).join('');
    const match = (s: (typeof STUDIES)[number]) => !q || (t(s.name) + ' ' + t(s.hint)).toLocaleLowerCase('tr').includes(q);
    const row = (s: (typeof STUDIES)[number]) => `<label class="idk-row${on.has(s.id) ? ' on' : ''}" title="${esc(t(s.hint))}"><input type="checkbox" data-id="${s.id}"${on.has(s.id) ? ' checked' : ''}><span>${esc(t(s.name))}</span><i data-fav="${s.id}" class="${fav.has(s.id) ? 'f' : ''}" title="Sık kullanılan">★</i></label>`;
    const favRows = STUDIES.filter((s) => fav.has(s.id) && match(s));
    const groups = [...new Set(STUDIES.map((s) => s.group))].map((g) => {
      const rows = STUDIES.filter((s) => s.group === g && match(s));
      return rows.length ? `<div class="idk-g">${GROUP[g] ?? g}</div>${rows.map(row).join('')}` : '';
    }).join('');
    el.innerHTML = `<div class="idk-bar"><button type="button" class="idk-btn" aria-expanded="${open}">📊 İndikatörler <small>${on.size}/${STUDIES.length}</small></button>${kuralDugme()}<a class="idk-chip idk-al" href="#alarmlar" title="Bütün alarmları açıp kapatın">🔔 Alarm aç / kapa</a>${chips}</div>` +
      (open ? `<div class="idk-pop"><div class="idk-top"><input type="search" class="idk-q" placeholder="Ara…" value="${esc(q)}"><button type="button" class="idk-none">Hepsini kapat</button></div><button type="button" class="idk-big">⚙ Alarmlar ve 📏 Ölç (büyük menü) →</button><div class="idk-list">${favRows.length ? `<div class="idk-g">★ Sık kullanılan</div>${favRows.map(row).join('')}` : ''}${groups || '<small>Bulunamadı</small>'}</div></div>` : '');
    if (open) { const i = el.querySelector<HTMLInputElement>('.idk-q')!; i.focus(); i.setSelectionRange(q.length, q.length); }
  };

  el.addEventListener('click', (e) => {
    const x = e.target as HTMLElement;
    if (x.closest('.idk-btn')) { open = !open; paint(); return; }
    const off = x.dataset.off;
    if (off) { menu.set(off as StudyId, false); return; }
    const eye = x.dataset.eye as StudyId | undefined;
    if (eye) { menu.hide(eye, !gizliler().has(eye)); el.querySelector<HTMLElement>(`[data-eye="${eye}"]`)?.focus(); return; }
    const f = x.dataset.fav;
    if (f) { e.preventDefault(); const s = favs(); s.has(f as StudyId) ? s.delete(f as StudyId) : s.add(f as StudyId); save('dock.fav', [...s]); paint(); return; }
    if (x.closest('.idk-big')) { open = false; paint(); setTimeout(() => { const b = document.getElementById('ind-btn'); b?.scrollIntoView({ block: 'nearest' }); b?.click(); }, 0); return; }
    if (x.closest('.idk-none')) { for (const id of menu.all) menu.set(id, false); }
  });
  el.addEventListener('change', (e) => {
    const box = e.target as HTMLInputElement;
    if (box.dataset.id) menu.set(box.dataset.id as StudyId, box.checked);
  });
  el.addEventListener('input', (e) => {
    const i = e.target as HTMLInputElement;
    if (i.classList.contains('idk-q')) { q = i.value.trim().toLocaleLowerCase('tr'); paint(); }
  });
  // typing in the search box must not reach the chart's keyboard shortcuts
  el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { open = false; paint(); } });
  document.addEventListener('pointerdown', (e) => { if (open && !(e.target as HTMLElement).closest('.ind-dock')) { open = false; paint(); } });
  document.addEventListener('pulse:studies-changed', paint);
  paint();
}
