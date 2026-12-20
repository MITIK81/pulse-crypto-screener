// ⑦ RSI 7 menu in the top bar (19.12, user's request): the RSI 7 Trend Gücü scan of the 50 most-traded coins on 2h, 4h and 1d,
// with its alarm switch and the labels found in the last scan. Rows are information only; the chart is opened from the coin picker.

import { px } from './format';
import { load, save } from './storage';
import { ago } from './alarm-log';
import { tgf7On, TGF7_COINS, type Tgf7Event } from './tgf7-alarm';
import { tgf3On } from './tgf3-alarm';

type Item = Tgf7Event & { symbol: string; tf: string };
interface Last { at: number; coins: number; items: Item[] }
const TF_LABEL: Record<string, string> = { '2h': '2s', '4h': '4s', '1d': '1g' };

export function mountTgf7Menu(open: (symbol: string, tf: string) => void) {
  const btn = document.createElement('button'), menu = document.createElement('div');
  btn.type = 'button'; btn.id = 't7-btn'; btn.className = 'btn ha-btn'; btn.title = 'RSI 7 Trend Gücü: 50 coin, 2s/4s/1g AL/SAT ve DİP/TEPE taraması';
  menu.className = 'bg-menu t7-menu'; menu.hidden = true;
  menu.innerHTML = '<div class="t7-body"></div>';
  const body = menu.querySelector<HTMLElement>('.t7-body')!;

  const draw = () => {
    const on = tgf7On(), last = load<Last | null>('tgf7Alarm.last', null);
    btn.innerHTML = `${on ? '🔔' : '🔕'} <span>⑦ RSI 7</span>`;
    btn.setAttribute('aria-pressed', String(on));
    const items = (last?.items ?? []).slice().sort((a, b) => b.time - a.time);
    body.innerHTML = `<div class="bg-h"><b>⑦ RSI 7 · Trend Gücü taraması</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <button type="button" class="tg-power${on ? ' on' : ''}" aria-pressed="${on}">${on ? '🔔 ALARM AÇIK' : '🔕 ALARM KAPALI'}</button>
      <button type="button" class="tg-power tg-power3${tgf3On() ? ' on' : ''}" aria-pressed="${tgf3On()}">${tgf3On() ? '🔔 ③ RSI 3 alarmı AÇIK' : '🔕 ③ RSI 3 alarmı KAPALI'}</button>
      <small>${TGF7_COINS} coin · 2s, 4s, 1g · AL/SAT ve DİP AL / TEPE SAT · 5 dakikada bir</small>
      <div class="bg-t">Son tarama ${last ? ago(Date.now() - last.at) : '—'}</div>
      ${last ? `<small>${last.coins} coin tarandı, son mumda ${items.length} etiket</small>` : '<small>Henüz tarama yok. Uygulama açıldıktan birkaç dakika sonra gelir.</small>'}
      <div class="bg-t">Son mumdaki etiketler</div>
      ${items.length ? items.slice(0, 40).map((it) => `<div class="tg-last t7-row ${it.dir > 0 ? 'up' : 'down'}" data-sym="${it.symbol}" data-tf="${it.tf}" title="Grafiği bu zaman diliminde aç"><b>${it.dir > 0 ? '▲' : '▼'} ${it.label} · ${it.symbol.replace(/USDT$/, '')} ${TF_LABEL[it.tf] ?? it.tf}</b><small>${px(it.price)} · ${ago(Date.now() - it.time * 1000)}</small></div>`).join('') : '<small>Bu mumda etiket yok.</small>'}`;
  };

  draw();
  document.body.append(menu);
  document.getElementById('focus-btn')!.before(btn);
  document.addEventListener('tgf7-scan', draw);
  document.addEventListener('tgf3-scan', draw);

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    document.querySelectorAll<HTMLElement>('.bg-menu').forEach((m) => { if (m !== menu) m.hidden = true; });
    menu.hidden = !menu.hidden;
    if (!menu.hidden) {
      draw();
      const r = btn.getBoundingClientRect();
      menu.style.top = `${r.bottom + 6}px`;
      menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    }
  });
  menu.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.bg-x')) { menu.hidden = true; return; }
    const row = t.closest<HTMLElement>('.t7-row');
    if (row?.dataset.sym && row.dataset.tf) { menu.hidden = true; open(row.dataset.sym, row.dataset.tf); return; }
    if (t.closest('.tg-power3')) { save('tgf3Alarm', !tgf3On()); draw(); return; }
    if (t.closest('.tg-power')) { save('tgf7Alarm', !tgf7On()); draw(); }
  });
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !menu.contains(e.target as Node) && e.target !== btn) menu.hidden = true;
  });
}
