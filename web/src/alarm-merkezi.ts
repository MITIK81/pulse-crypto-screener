// "Alarm Merkezi" page (18.12, user's request): one coloured button per alarm with the last coin it rang for and the
// time since; a click lists that alarm's own events, a click on an event opens its chart.

import { ago, ALARMS, alarmEvents, type AlarmEvent } from './alarm-log';
import { load, save } from './storage';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const FRESH = 10 * 60_000;
const clock = (at: number) => new Date(at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const side = (d: number) => (d > 0 ? '▲' : d < 0 ? '▼' : '•');

/** The alarms' own buttons: pressed from here they keep their label, their chime and what they remember in step. */
const DUGME: Record<string, string> = {
  btcSig: '.btc-sig', tgfAlarm: '.tgf-alarm', cfAlarm: '.cf-alarm', 'w3.alarm': '#w3-alarm', setupAlarm: '#setup-alarm', ewrAlarm: '.ewr-alarm', sm4Alarm: '.sm4-alarm', smcAlarm: '.smc-alarm', sqAlarm: '.sq-alarm',
  wallAlarm: '.wall-alarm', mdAlarm: '.md-alarm', macdAlarm: '.macd-alarm', divAlarm: '.div-alarm', patAlarm: '.pat-alarm', p121Alarm: '.p121-alarm', paraAlarm: '.para-alarm', flowAlarm: '.flow-alarm', mtfAlarm: '.mtf-alarm', 'fr.alarm': '#fr-alarm',
  dttAlarm: '[data-t4="dtt"]', rngfAlarm: '[data-t4="rngf"]', ottAlarm: '[data-t4="ott"]', emasAlarm: '[data-t4="emas"]', pivotHighAlarm: '.pivot-alarm[data-dir="1"]', pivotLowAlarm: '.pivot-alarm[data-dir="-1"]',
};
export const alarmAcik = (key: string) => load(key, key !== 'gf.alarm');
export function alarmCevir(key: string) {
  const on = alarmAcik(key);
  if (DUGME[key]) document.querySelector<HTMLElement>(DUGME[key])?.click();
  if (alarmAcik(key) === on) save(key, !on);
}

export class AlarmMerkeziView {
  private readonly body = document.querySelector<HTMLElement>('section.am .am-body')!;
  private active = false;
  private pick = '';
  private shown: AlarmEvent[] = [];

  constructor(onOpen: (e: AlarmEvent) => void) {
    this.body.addEventListener('click', (ev) => {
      const x = ev.target as HTMLElement, sw = x.closest<HTMLElement>('[data-sw]');
      if (sw) { const k = sw.dataset.sw!; alarmCevir(k); this.render(); this.body.querySelector<HTMLElement>(`[data-sw="${k}"]`)?.focus(); return; }
      const tile = x.closest<HTMLElement>('[data-am]'), row = x.closest<HTMLElement>('[data-ev]');
      if (tile) { this.pick = this.pick === tile.dataset.am ? '' : tile.dataset.am!; this.render(); if (this.pick) this.body.querySelector('.am-h')?.scrollIntoView({ block: 'start' }); }
      else if (row) { const e = this.shown[Number(row.dataset.ev)]; if (e?.symbol) onOpen(e); }
    });
    document.addEventListener('alarm-log', () => this.render());
    setInterval(() => this.render(), 20_000);
  }

  setActive(on: boolean) { this.active = on; this.render(); }

  private render() {
    if (!this.active) return;
    const now = Date.now(), all = alarmEvents(), day = now - 86_400_000;
    const tiles = ALARMS.map((a, i) => {
      const mine = all.filter((e) => e.id === a.id);
      return { a, i, last: mine[0] as AlarmEvent | undefined, today: mine.filter((e) => e.at > day).length };
    }).filter((t) => t.a.id !== 'diger' || t.last).sort((x, y) => x.a.name.localeCompare(y.a.name, 'tr') || x.i - y.i);
    this.shown = all.filter((e) => !this.pick || e.id === this.pick).slice(0, 60);
    const kind = (id: string) => ALARMS.find((a) => a.id === id) ?? ALARMS.at(-1)!;
    const picked = this.pick ? kind(this.pick) : null;
    this.body.innerHTML = `<p class="am-yol">Her alarmın altındaki <b>🔔 Açık / 🔕 Kapalı</b> düğmesi o alarmı açar ya da kapatır. Kutunun kendisine basınca gelen alarmları listelenir.</p><div class="am-grid">${tiles.map(({ a, last, today }) => {
      const on = a.key ? alarmAcik(a.key) : true, same = ALARMS.filter((b) => b !== a && b.key && b.key === a.key).map((b) => b.name);
      return `<div class="am-tile${on ? '' : ' off'}"><button type="button" data-am="${a.id}" style="--c:${a.color}" aria-pressed="${this.pick === a.id}" class="${last ? (now - last.at < FRESH ? 'fresh' : '') : 'none'}">
<span class="am-name">${a.icon} ${a.name}</span>
<span class="am-coin">${last ? `${side(last.dir)} ${esc(last.symbol.replace(/USDT$/, '') || last.text)}` : 'Henüz gelmedi'}</span>
<span class="am-ago">${last ? `${ago(now - last.at)}<em>24 saatte ${today}</em>` : '&nbsp;'}</span></button>${a.key ? `<button type="button" class="am-sw" data-sw="${a.key}" aria-pressed="${on}" aria-label="${esc(a.name)} alarmı" title="${on ? 'Kapatmak' : 'Açmak'} için basın${same.length ? `. Birlikte açılıp kapananlar: ${esc(same.join(', '))}` : ''}">${on ? '🔔 Açık' : '🔕 Kapalı'}${same.length ? ' <small>grup</small>' : ''}</button>` : ''}</div>`;
    }).join('')}</div>
<h3 class="am-h">${picked ? `${picked.icon} ${picked.name} · gelen alarmlar` : 'Son gelen alarmlar · hepsi'}</h3>
${/^pv[hl]$/.test(this.pick) ? '<div class="pv-durum"></div>' : ''}<div class="am-list">${this.shown.map((e, i) => `<button type="button" data-ev="${i}" style="--c:${kind(e.id).color}"><b class="${e.dir > 0 ? 'up' : e.dir < 0 ? 'down' : ''}">${esc(e.text)}</b><span>${esc(e.detail)}</span><time>${ago(now - e.at)}<small>${clock(e.at)}</small></time></button>`).join('') || '<p class="rs-wait">Henüz kayıt yok. Bundan sonra çalan her alarm burada görünecek.</p>'}</div>
<p class="w3-note">Kayıt yalnız FETTAH açıkken tutulur ve bu bilgisayarda kalır (son 400 alarm). Aynı anda çok sayıda alarm gelirse bazı alarmlar yalnız ilk 5 coini yazar. Yatırım tavsiyesi değildir.</p>`;
  }
}
