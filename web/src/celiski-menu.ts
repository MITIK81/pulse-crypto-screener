// The "OBV" menu of the chart bar (18.12, user's request): the reading of On-Balance Volume, traded volume and money flow in words,
// the warning rectangle (celiski-kutu.ts) on or off, and an alarm of its own when volume and price begin to disagree.

import { ago, alarmEvents } from './alarm-log';
import { candles } from './api';
import { celiski, celOku, type Celiski } from './celiski';
import { celNow, celOdds } from './celiski-kutu';
import { mountSoundPicker, playCustom } from './custom-sound';
import { playSoft } from './melody';
import { load, save } from './storage';

const TFS: Array<[string, string, number]> = [['5m', '5dk', 300], ['15m', '15dk', 900], ['30m', '30dk', 1800], ['1h', '1s', 3600], ['2h', '2s', 7200], ['4h', '4s', 14400], ['1d', '1g', 86400]];
const FRESH = 12 * 60;
const alarmOn = () => load('celAlarm', true);
const pick = () => ({ tfs: load<string[]>('celA.tfs', ['15m', '1h', '4h']), main: load('celA.main', true), box: load('celKutu', true) });

/** An alarm is due for a contradiction in OBV or volume that began on the last candle, unless the same one rang within 12 candles. */
export function celDue(c: Celiski | null, last: number, seconds: number, rung: number | undefined): boolean {
  return !!c && c.since === 0 && c.list.some((l) => l.kind !== 'para') && (rung === undefined || last - rung > 12 * seconds);
}

export class CelMenu {
  private readonly open: () => string;
  private readonly btn = document.createElement('button');
  private readonly menu = document.createElement('div');
  private readonly body = document.createElement('div');
  private audio: AudioContext | null = null;
  private running = false;
  private turn = 0;
  private readonly rung: Record<string, number> = load('celA.rung', {});

  constructor(open: () => string) {
    this.open = open;
    const { btn, menu, body } = this;
    btn.type = 'button'; btn.id = 'cel-btn'; btn.className = 'btn ha-btn'; btn.title = 'OBV, hacim ve para akışı: yorum, uyarı kutusu ve alarm';
    menu.className = 'bg-menu tg-menu'; menu.hidden = true;
    const row = document.createElement('div'), test = document.createElement('button');
    row.className = 'tg-row'; test.type = 'button'; test.className = 'tg-try'; test.textContent = '▶ Alarm sesini dene';
    row.append(test);
    menu.append(body, row);
    document.body.append(menu);
    mountSoundPicker(test, 'celiski', () => this.chime(1), '📦 Kendi müziğin');
    document.getElementById('focus-btn')!.before(btn);
    this.draw();
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll<HTMLElement>('.bg-menu').forEach((m) => { if (m !== menu) m.hidden = true; });
      menu.hidden = !menu.hidden;
      if (menu.hidden) return;
      this.draw();
      const r = btn.getBoundingClientRect();
      menu.style.top = `${r.bottom + 6}px`;
      menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
      menu.style.right = 'auto';
    });
    menu.addEventListener('click', (e) => { e.stopPropagation(); this.press((e.target as HTMLElement).closest<HTMLElement>('button')); });
    document.addEventListener('click', () => { menu.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.hidden = true; });
    window.addEventListener('hashchange', () => { menu.hidden = true; });
    document.addEventListener('alarm-log', () => this.draw());
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setInterval(() => { if (!menu.hidden) this.read(); }, 5000);
    setTimeout(() => void this.scan(), 70_000);
    setInterval(() => void this.scan(), 60_000);
  }

  private press(b: HTMLElement | null) {
    if (!b) return;
    const p = pick();
    if (b.classList.contains('bg-x')) { this.menu.hidden = true; return; }
    if (b.classList.contains('tg-try') && !b.classList.contains('sound-pick')) { if (b.textContent?.startsWith('▶')) this.chime(1); return; }
    if (b.classList.contains('tg-power')) {
      save('celAlarm', !alarmOn());
      if (alarmOn()) { this.chime(1); if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); }
    } else if (b.dataset.k === 'box') save('celKutu', !p.box);
    else if (b.dataset.k === 'main') save('celA.main', !p.main);
    else if (b.dataset.tf) save('celA.tfs', p.tfs.includes(b.dataset.tf) ? p.tfs.filter((t) => t !== b.dataset.tf) : [...p.tfs, b.dataset.tf]);
    else return;
    this.draw();
  }

  private draw() {
    const on = alarmOn(), p = pick(), chip = (attr: string, text: string, sel: boolean) => `<button type="button" ${attr} aria-pressed="${sel}" class="${sel ? 'on' : ''}">${text}</button>`;
    this.btn.innerHTML = `📦 OBV${on ? '' : ' 🔕'}`;
    this.btn.setAttribute('aria-pressed', String(on));
    const rung = alarmEvents().filter((e) => e.id === 'cel').slice(0, 4);
    this.body.innerHTML = `<div class="bg-h"><b>📦 OBV / Hacim</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <div class="cel-read"></div>
      <button type="button" class="tg-power${on ? ' on' : ''}" aria-pressed="${on}">${on ? '🔔 ALARM AÇIK' : '🔕 ALARM KAPALI'}</button>
      <div class="bg-t">Alarmın zaman dilimi</div><div class="tg-row">${TFS.map(([id, name]) => chip(`data-tf="${id}"`, name, p.tfs.includes(id))).join('')}</div>
      <div class="tg-row">${chip('data-k="main"', 'BTC, ETH, SOL da', p.main)}${chip('data-k="box"', 'Grafikte uyarı kutusu', p.box)}</div>
      <div class="bg-t">Son çalanlar</div>${rung.length ? rung.map((e) => `<div class="tg-last ${e.dir > 0 ? 'up' : 'down'}"><b>${e.text}</b><small>${ago(Date.now() - e.at)}</small></div>`).join('') : '<small>Henüz yok.</small>'}`;
    this.read();
  }

  /** The words about the coin on the chart, from its closed candles. */
  private read() {
    const el = this.body.querySelector<HTMLElement>('.cel-read')!, { symbol, tf, bars } = celNow, r = bars.length ? celOku(bars) : null;
    if (!r) { el.innerHTML = '<small>Mumlar bekleniyor…</small>'; return; }
    const c = celiski(bars), name = `${symbol.replace(/USDT$/, '')} ${TFS.find(([id]) => id === tf)?.[1] ?? tf}`;
    el.innerHTML = `<b class="cel-v ${c ? (c.dir > 0 ? 'up' : 'down') : ''}">${name}: ${c ? (c.dir > 0 ? '⚠ çelişki, düşüş zayıf olabilir' : '⚠ çelişki, yükseliş zayıf olabilir') : '✓ belirgin çelişki yok'}</b>${r.map((line) => `<p>${line}</p>`).join('')}${c ? `<small>${celOdds(c, tf)}</small>` : ''}`;
  }

  async scan() {
    if (this.running || !alarmOn()) return;
    this.running = true;
    const p = pick(), shown = this.open(), all = this.turn++ % 5 === 0, hits: Array<{ symbol: string; tf: string; c: Celiski }> = [];
    for (const symbol of new Set([shown, ...(all && p.main ? ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'] : [])])) for (const [tf, , seconds] of symbol ? TFS.filter(([id]) => p.tfs.includes(id)) : []) {
      try {
        const bars = (await candles(symbol, tf, 1000, true)).filter((b) => b.time + seconds <= Date.now() / 1000), last = bars.at(-1), key = `${symbol}|${tf}`;
        if (!last || Date.now() / 1000 - last.time - seconds > FRESH) continue;
        const c = celiski(bars), id = `${key}|${c?.dir}`;
        if (!c || !celDue(c, last.time, seconds, this.rung[id])) continue;
        this.rung[id] = last.time;
        hits.push({ symbol, tf, c });
      } catch {
        // tried again in a minute
      }
    }
    this.running = false;
    if (!hits.length) return;
    save('celA.rung', this.rung);
    for (const { symbol, tf, c } of hits.slice(0, 4)) {
      const title = `📦 Hacim-fiyat çelişkisi ${c.dir > 0 ? '▲' : '▼'}: ${symbol.replace(/USDT$/, '')} ${TFS.find(([id]) => id === tf)![1]}`, text = `${c.list.map((l) => l.text).join('. ')}. ${celOdds(c, tf)}`, toast = document.createElement('div');
      toast.className = `toast ${c.dir > 0 ? 'up' : 'down'}`;
      toast.dataset.cel = `${symbol}|${tf}`;
      toast.setAttribute('role', 'alert');
      toast.innerHTML = `<b>${title}</b><span>${text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      document.getElementById('toasts')?.prepend(toast);
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${title}`, { body: text, tag: `fettah-cel-${symbol}-${tf}` });
      } catch {
        // the card and the tune already said it
      }
    }
    this.chime(hits[0].c.dir);
  }

  private chime(dir: number) {
    void playCustom('celiski').then((played) => {
      if (played) return;
      try { this.audio ??= new AudioContext(); void this.audio.resume(); playSoft(this.audio, dir); } catch { /* no audio available */ }
    });
  }
}
