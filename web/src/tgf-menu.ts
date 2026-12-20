// The "AL/SAT" menu of the chart bar (18.12, user's request): the alarm of Trend Gücü + Filtre's AL and SAT labels alone, with its own
// switch, timeframes, coins, directions and tunes. The scan itself is tgf-alarm.ts; what is chosen here is what it reads.

import { ago, alarmEvents } from './alarm-log';
import { mountSoundPicker } from './custom-sound';
import { load, save } from './storage';

export const TGF_TFS: Array<[string, string]> = [['5m', '5dk'], ['15m', '15dk'], ['30m', '30dk'], ['1h', '1s'], ['2h', '2s'], ['4h', '4s'], ['1d', '1g']];
export type TgfScope = 'open' | 'main' | 'top';
const SCOPES: Array<[TgfScope, string]> = [['open', 'Yalnız grafikteki coin'], ['main', '+ BTC, ETH, SOL'], ['top', '+ ilk 30 coin']];
export const tgfOn = () => load('tgfAlarm', true);
export const tgfPick = () => ({ tfs: load<string[]>('tgfA.tfs', ['15m', '1h', '4h']), scope: load<TgfScope>('tgfA.scope', 'top'), al: load('tgfA.al', true), sat: load('tgfA.sat', true), mute: load('tgfA.mute', false) });

/** Coins of a scan; `quick` is the pass every minute, over the coin on the chart alone. */
export function tgfSymbols(scope: TgfScope, open: string, busiest: string[], quick: boolean): string[] {
  return [...new Set([open, ...(quick || scope === 'open' ? [] : ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']), ...(!quick && scope === 'top' ? busiest.slice(0, 30) : [])])].filter(Boolean);
}

export function mountTgfMenu(chime: (dir: 1 | -1) => void) {
  const btn = document.createElement('button'), menu = document.createElement('div');
  btn.type = 'button'; btn.id = 'tg-btn'; btn.className = 'btn ha-btn'; btn.title = 'Trend Gücü + Filtre: AL ve SAT etiketi alarmı';
  menu.className = 'bg-menu tg-menu'; menu.hidden = true;
  menu.innerHTML = '<div class="tg-body"></div><div class="bg-t">Ses</div><div class="tg-row"><button type="button" class="tg-try" data-try="1">▶ AL sesi</button><button type="button" class="tg-try" data-try="-1">▶ SAT sesi</button></div>';
  const body = menu.querySelector<HTMLElement>('.tg-body')!;
  const draw = () => {
    const on = tgfOn(), p = tgfPick(), chip = (attr: string, text: string, sel: boolean) => `<button type="button" ${attr} aria-pressed="${sel}" class="${sel ? 'on' : ''}">${text}</button>`;
    btn.innerHTML = `${on ? '🔔' : '🔕'} <span>AL/SAT</span>`;
    btn.setAttribute('aria-pressed', String(on));
    const rung = alarmEvents().filter((e) => e.id === 'tgf').slice(0, 5);
    body.innerHTML = `<div class="bg-h"><b>📈 Trend Gücü AL/SAT alarmı</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <button type="button" class="tg-power${on ? ' on' : ''}" aria-pressed="${on}">${on ? '🔔 ALARM AÇIK' : '🔕 ALARM KAPALI'}</button>
      <div class="bg-t">Hangi etiket</div><div class="tg-row">${chip('data-k="al"', '▲ AL', p.al)}${chip('data-k="sat"', '▼ SAT', p.sat)}</div>
      <div class="bg-t">Zaman dilimi</div><div class="tg-row">${TGF_TFS.map(([id, name]) => chip(`data-tf="${id}"`, name, p.tfs.includes(id))).join('')}</div>
      <div class="bg-t">Hangi coin</div><div class="tg-row">${SCOPES.map(([id, name]) => chip(`data-scope="${id}"`, name, p.scope === id)).join('')}</div>
      <div class="tg-row">${chip('data-k="mute"', 'Karne’de zararda olan zaman dilimini sustur', p.mute)}</div>
      <div class="bg-t">⑦ RSI 7 kopyası · günlük grafik</div><div class="tg-row">${chip('data-seven="1"', load('tgf7Alarm', true) ? '🔔 Günlük RSI 7 alarmı açık' : '🔕 Günlük RSI 7 alarmı kapalı', load('tgf7Alarm', true))}</div>
      ${load('tt.alarm', true) ? '<small>2s, 4s ve 1g etiketleri diğer coinlerde Trend Tarama alarmından çalar; iki kez çalmasın diye burada atlanır.</small>' : ''}
      <div class="bg-t">Son çalanlar</div>${rung.length ? rung.map((e) => `<div class="tg-last ${e.dir > 0 ? 'up' : 'down'}"><b>${e.text}</b><small>${ago(Date.now() - e.at)}</small></div>`).join('') : '<small>Henüz yok.</small>'}`;
  };
  draw();
  document.body.append(menu);
  const tries = menu.querySelectorAll<HTMLElement>('.tg-try');
  // each bar goes in at the top of the row's surroundings, so the last one mounted stands first
  mountSoundPicker(tries[1], 'tgf-sat', () => chime(-1), '▼ SAT müziği');
  mountSoundPicker(tries[0], 'tgf-al', () => chime(1), '▲ AL müziği');
  document.getElementById('focus-btn')!.before(btn);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    document.querySelectorAll<HTMLElement>('.bg-menu').forEach((m) => { if (m !== menu) m.hidden = true; });
    menu.hidden = !menu.hidden;
    if (menu.hidden) return;
    draw();
    const r = btn.getBoundingClientRect();
    menu.style.top = `${r.bottom + 6}px`;
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.right = 'auto';
  });
  menu.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.classList.contains('bg-x')) { menu.hidden = true; return; }
    if (b.dataset.try) { chime(b.dataset.try === '1' ? 1 : -1); return; }
    const p = tgfPick();
    if (b.classList.contains('tg-power')) {
      save('tgfAlarm', !tgfOn());
      if (tgfOn()) { chime(1); if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); }
    } else if (b.dataset.seven) save('tgf7Alarm', !load('tgf7Alarm', true));
    else if (b.dataset.k) save(`tgfA.${b.dataset.k}`, !p[b.dataset.k as 'al' | 'sat' | 'mute']);
    else if (b.dataset.tf) save('tgfA.tfs', p.tfs.includes(b.dataset.tf) ? p.tfs.filter((t) => t !== b.dataset.tf) : [...p.tfs, b.dataset.tf]);
    else if (b.dataset.scope) save('tgfA.scope', b.dataset.scope);
    else return;
    draw();
    document.dispatchEvent(new CustomEvent('tgf-alarm-set'));
  });
  document.addEventListener('click', () => { menu.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.hidden = true; });
  window.addEventListener('hashchange', () => { menu.hidden = true; });
  // switched in the indicator's settings or in Alarm Merkezi, or a new one rang
  document.addEventListener('tgf-alarm-label', draw);
  document.addEventListener('alarm-log', draw);
}
