// The "Darvas" menu of the chart bar (18.12, user's request): the box and the open trade of the coin on five timeframes, an alarm bell for
// every AL / SAT with what it earned in the past, the Dow filter and the sounds (darvas.ts).

import { ago, alarmEvents } from './alarm-log';
import { candles } from './api';
import { mountSoundPicker, playCustom } from './custom-sound';
import { TF_SEC } from './forecast';
import { px } from './format';
import type { Bar } from './indicators';
import { playSoft } from './melody';
import { RR_TFS } from './rr-menu';
import { darvas, darvasAyar, darvasDow, type DarvasIslem, type Kutu } from './darvas';
import { load, save } from './storage';
import { tgfSymbols, type TgfScope } from './tgf-menu';

/** Measurement of 18.12.2026: 24 coins, up to 3000 candles, in at the next open, out at the stop that climbs with the boxes, 0.14 % costs, open trades at the last close; r = average in multiples of the first risk; firm = all three periods positive and still above 0.05 without the best 1 %. Five minutes is only 10 days, fifteen 31. */
export const DV_OLCUM: Record<'dow' | 'hepsi', Record<string, Record<'al' | 'sat', { n: number; hit: number; r: number; firm: boolean }>>> = {
  dow: {
    '5m': { al: { n: 130, hit: 38, r: 0, firm: false }, sat: { n: 134, hit: 28, r: -0.18, firm: false } },
    '15m': { al: { n: 80, hit: 40, r: 0.07, firm: false }, sat: { n: 195, hit: 41, r: 0.22, firm: false } },
    '1h': { al: { n: 115, hit: 30, r: 0.22, firm: false }, sat: { n: 177, hit: 36, r: -0.02, firm: false } },
    '4h': { al: { n: 105, hit: 31, r: 0, firm: false }, sat: { n: 184, hit: 40, r: 0.05, firm: false } },
    '1d': { al: { n: 55, hit: 42, r: 0.31, firm: true }, sat: { n: 61, hit: 33, r: -0.02, firm: false } },
  },
  hepsi: {
    '5m': { al: { n: 282, hit: 31, r: -0.07, firm: false }, sat: { n: 291, hit: 29, r: -0.24, firm: false } },
    '15m': { al: { n: 223, hit: 32, r: 0.08, firm: false }, sat: { n: 355, hit: 39, r: 0.11, firm: false } },
    '1h': { al: { n: 211, hit: 30, r: 0.1, firm: false }, sat: { n: 317, hit: 34, r: -0.05, firm: false } },
    '4h': { al: { n: 187, hit: 32, r: -0.01, firm: false }, sat: { n: 335, hit: 40, r: 0.04, firm: false } },
    '1d': { al: { n: 116, hit: 36, r: 0.17, firm: false }, sat: { n: 115, hit: 36, r: 0.02, firm: false } },
  },
};
type Side = 'al' | 'sat';
const AD = Object.fromEntries(RR_TFS);
const SCOPES: Array<[TgfScope, string]> = [['open', 'Yalnız grafikteki coin'], ['main', '+ BTC, ETH, SOL'], ['top', '+ ilk 30 coin']];
/** "al|1d": only what held in all three periods starts with its bell on. */
export const dvDefault = (): string[] => RR_TFS.flatMap(([tf]) => (['al', 'sat'] as Side[]).filter((s) => DV_OLCUM.dow[tf][s].firm).map((s) => `${s}|${tf}`));
export const dvBells = (): string[] => load<string[]>('dv.bells', dvDefault());
export const dvAlarmOn = () => load('dv.alarm', true);
const tr = (v: number, d = 2) => `${v > 0 ? '+' : ''}${v.toFixed(d).replace('.', ',')}`;

interface Durum { last: number; time: number; n: number; /** box still open */ kutu: Kutu | null; islem: DarvasIslem | null; /** break on the last candle */ yeni: { dir: 1 | -1; stop: number; hacim: boolean } | null }
export function dvDurum(bars: Bar[], o = darvasAyar()): Durum | null {
  const n = bars.length - 1;
  if (n < o.look + 10) return null;
  const d = darvas(bars, o), k = d.kirilim.filter((x) => x.i === n && x.islem).at(-1);
  return { last: bars[n].close, time: bars[n].time, n, kutu: d.kutular.filter((x) => !x.end).at(-1) ?? null, islem: d.islemler.filter((x) => x.exit === null).at(-1) ?? null, yeni: k ? { dir: k.dir, hacim: k.hacim, stop: k.dir > 0 ? k.kutu.bottom : k.kutu.top } : null };
}

export class DarvasMenu {
  private readonly open: () => string;
  private readonly busiest: () => string[];
  private readonly go: (tf: string) => void;
  private readonly btn = document.createElement('button');
  private readonly menu = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly seen = new Set<string>(load<string[]>('dv.seen', []));
  private table: { symbol: string; of: Record<string, Durum | null> } = { symbol: '', of: {} };
  private running = false;
  private audio: AudioContext | null = null;

  constructor(open: () => string, busiest: () => string[], go: (tf: string) => void) {
    this.open = open; this.busiest = busiest; this.go = go;
    const { btn, menu, body } = this;
    btn.type = 'button'; btn.id = 'dv-btn'; btn.className = 'btn ha-btn'; btn.title = 'Darvas kutuları: AL / SAT alarmları, zaman dilimleri ve Dow filtresi';
    menu.className = 'bg-menu tg-menu rr-menu st-menu dv-menu'; menu.hidden = true;
    menu.innerHTML = '<div class="bg-t">Ses</div><div class="tg-row"><button type="button" class="tg-try" data-try="1">▶ AL sesi</button><button type="button" class="tg-try" data-try="-1">▶ SAT sesi</button></div>';
    menu.prepend(body);
    document.body.append(menu);
    const tries = menu.querySelectorAll<HTMLElement>('.tg-try');
    mountSoundPicker(tries[1], 'dv-sat', () => this.chime(-1), '▼ SAT müziği');
    mountSoundPicker(tries[0], 'dv-al', () => this.chime(1), '▲ AL müziği');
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
      void this.fill();
    });
    menu.addEventListener('click', (e) => { e.stopPropagation(); this.tap((e.target as HTMLElement).closest<HTMLElement>('button')); });
    document.addEventListener('click', () => { menu.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.hidden = true; });
    window.addEventListener('hashchange', () => { menu.hidden = true; });
    document.addEventListener('alarm-log', () => this.draw());
    document.addEventListener('tgf-alarm-label', () => this.draw());
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    this.draw();
    setTimeout(() => void this.scan(), 200_000);
    setInterval(() => void this.scan(), 300_000);
    setInterval(() => { if (!menu.hidden) void this.fill(); }, 30_000);
  }

  private tap(b: HTMLElement | null) {
    if (!b) return;
    const bells = dvBells();
    if (b.classList.contains('bg-x')) { this.menu.hidden = true; return; }
    if (b.dataset.try) { this.chime(b.dataset.try === '1' ? 1 : -1); return; }
    if (b.dataset.go) { this.menu.hidden = true; this.go(b.dataset.go); return; }
    if (b.classList.contains('tg-power')) {
      save('dv.alarm', !dvAlarmOn());
      if (dvAlarmOn()) { this.chime(1); if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); }
    } else if (b.dataset.cell) save('dv.bells', bells.includes(b.dataset.cell) ? bells.filter((x) => x !== b.dataset.cell) : [...bells, b.dataset.cell]);
    else if (b.dataset.side) {
      const list = RR_TFS.map(([tf]) => `${b.dataset.side}|${tf}`), all = list.every((x) => bells.includes(x));
      save('dv.bells', all ? bells.filter((x) => !list.includes(x)) : [...new Set([...bells, ...list])]);
    } else if (b.dataset.scope) save('dv.scope', b.dataset.scope);
    else if (b.dataset.dow) {
      save('dv.dow', !darvasDow());
      document.dispatchEvent(new CustomEvent('pulse:enable-studies', { detail: ['darvas'] }));
      void this.fill();
    }
    else return;
    this.draw();
  }

  private async read(symbol: string, tf: string) {
    return dvDurum(((await candles(symbol, tf, 1000)) as Bar[]).filter((b) => b.time + TF_SEC[tf] <= Date.now() / 1000));
  }

  private async fill() {
    const symbol = this.open();
    if (this.table.symbol !== symbol) { this.table = { symbol, of: {} }; this.draw(); }
    for (const [tf] of RR_TFS) {
      const r = await this.read(symbol, tf).catch(() => undefined);
      if (this.table.symbol !== symbol) return;
      if (r !== undefined) { this.table.of[tf] = r; this.draw(); }
    }
  }

  private draw() {
    const on = dvAlarmOn(), bells = dvBells(), dow = darvasDow(), past = DV_OLCUM[dow ? 'dow' : 'hepsi'], scope = load<TgfScope>('dv.scope', 'top'), coin = this.open().replace(/USDT$/, '');
    this.btn.innerHTML = `${on && bells.length ? '🔔' : '🔕'} <span>Darvas</span>`;
    this.btn.setAttribute('aria-pressed', String(on && bells.length > 0));
    if (this.menu.hidden) return;
    const now = RR_TFS.map(([tf]) => {
      const d = this.table.of[tf];
      if (d === undefined) return '<td>…</td>';
      const t = d?.islem, k = d?.kutu, dir = d?.yeni?.dir ?? t?.dir;
      const top = dir ? `<b class="${dir > 0 ? 'up' : 'down'}">${dir > 0 ? '▲ AL' : '▼ SAT'}</b>` : k ? `<b>📦 kutu</b>` : '<b>–</b>';
      return `<td>${top}<small>${d?.yeni ? 'YENİ' : t ? `${d!.n - t.i} mum<br>stop ${px(t.trail)}` : k ? `${k.dir > 0 ? 'AL üstü' : 'SAT altı'}<br>${px(k.dir > 0 ? k.top : k.bottom)}` : 'kutu yok'}</small></td>`;
    }).join('');
    const row = (s: Side) => `<tr><th style="--k:${s === 'al' ? '#2ee6a0' : '#ff5c80'}"><button type="button" data-side="${s}" title="Beş zaman dilimini birden aç / kapat">${s === 'al' ? '▲ AL alarmı' : '▼ SAT alarmı'}</button></th>${RR_TFS.map(([tf]) => {
      const id = `${s}|${tf}`, bell = bells.includes(id), m = past[tf][s];
      return `<td><button type="button" data-cell="${id}" aria-pressed="${bell}" class="${bell ? 'on' : ''}" title="Geçmişte ${m.n} işlem, %${m.hit} kârlı">${bell ? '🔔' : '🔕'}<small class="${m.r > 0 ? 'up' : 'down'}">${tr(m.r)}${m.firm ? ' ✓' : ''}</small></button></td>`;
    }).join('')}</tr>`;
    const rung = alarmEvents().filter((e) => e.id === 'darvas').slice(0, 4), top = this.menu.scrollTop;
    this.body.innerHTML = `<div class="bg-h"><b>📦 Darvas kutuları · ${coin}</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <button type="button" class="tg-power${on ? ' on' : ''}" aria-pressed="${on}">${on ? `🔔 ALARM AÇIK · ${bells.length} seçim` : '🔕 ALARM KAPALI'}</button>
      <table class="rr-mtf"><tr><th></th>${RR_TFS.map(([tf, n]) => `<td><button type="button" class="rr-go" data-go="${tf}" title="Grafiği ${n} aç">${n}</button></td>`).join('')}</tr>
      <tr class="st-now"><th>Şu an</th>${now}</tr>${row('al')}${row('sat')}</table>
      <small>Alttaki sayı: 24 coinde geçmiş ortalaması (R, masraf dahil). ✓ = üç dönemin üçünde de artı, ama işlem sayısı azdır. 5dk yalnız 10 günü, 15dk 31 günü kapsar.</small>
      <div class="bg-t">Filtre</div><div class="tg-row"><button type="button" data-dow="1" aria-pressed="${dow}" class="${dow ? 'on' : ''}">${dow ? '✓ ' : ''}Yalnız Dow trendi yönünde</button></div>
      <div class="bg-t">Hangi coin</div><div class="tg-row">${SCOPES.map(([id, n]) => `<button type="button" data-scope="${id}" aria-pressed="${scope === id}" class="${scope === id ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="bg-t">Son çalanlar</div>${rung.length ? rung.map((e) => `<div class="tg-last ${e.dir > 0 ? 'up' : 'down'}"><b>${e.text}</b><small>${ago(Date.now() - e.at)}</small></div>`).join('') : '<small>Henüz yok.</small>'}<p><small>Yatırım tavsiyesi değildir.</small></p>`;
    this.menu.scrollTop = top;
  }

  async scan() {
    const bells = dvBells();
    if (this.running || !dvAlarmOn() || !bells.length) return;
    this.running = true;
    const first = !this.seen.size, hits: Array<{ symbol: string; tf: string; d: Durum }> = [];
    for (const [tf] of RR_TFS) {
      if (!bells.some((x) => x.endsWith(`|${tf}`))) continue;
      for (const symbol of tgfSymbols(load<TgfScope>('dv.scope', 'top'), this.open(), this.busiest(), false)) {
        try {
          const d = await this.read(symbol, tf);
          // a coin whose candles stopped says nothing new
          if (!d?.yeni || Date.now() / 1000 - d.time > 2 * TF_SEC[tf] + 60) continue;
          const key = `${symbol}|${tf}|${d.yeni.dir}|${d.time}`;
          if (!bells.includes(`${d.yeni.dir > 0 ? 'al' : 'sat'}|${tf}`) || this.seen.has(key)) continue;
          this.seen.add(key);
          hits.push({ symbol, tf, d });
        } catch {
          // tried again in five minutes
        }
      }
    }
    this.running = false;
    this.seen.add('var');
    save('dv.seen', ['var', ...[...this.seen].filter((x) => x !== 'var').slice(-400)]);
    // the very first round only learns what is already there
    if (first || !hits.length) return;
    for (const h of hits.slice(0, 4)) this.show(h);
    this.chime(hits[0].d.yeni!.dir);
  }

  private show({ symbol, tf, d }: { symbol: string; tf: string; d: Durum }) {
    const y = d.yeni!, m = DV_OLCUM[darvasDow() ? 'dow' : 'hepsi'][tf][y.dir > 0 ? 'al' : 'sat'], title = `📦 Darvas ${y.dir > 0 ? '▲ AL' : '▼ SAT'}: ${symbol.replace(/USDT$/, '')} ${AD[tf]}`;
    const text = `Kutu kırıldı: kapanış ${px(d.last)} · stop ${px(y.stop)} (kutunun öbür ucu)${y.hacim ? ' · hacim güçlü ★' : ''}. Geçmişte ${m.n} işlemin %${m.hit} kadarı kârlı, ortalama ${tr(m.r)}R. Yatırım tavsiyesi değildir.`;
    const toast = document.createElement('div');
    toast.className = `toast ${y.dir > 0 ? 'up' : 'down'}`;
    toast.dataset.sym = `${symbol}|${tf}`;
    toast.setAttribute('role', 'alert');
    toast.innerHTML = `<b>${title}</b><span>${text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
    document.getElementById('toasts')?.prepend(toast);
    try {
      if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${title}`, { body: text, tag: `fettah-dv-${symbol}-${tf}` });
    } catch {
      // the card and the tune already said it
    }
  }

  private chime(dir: 1 | -1) {
    void playCustom(dir > 0 ? 'dv-al' : 'dv-sat').then((played) => {
      if (played) return;
      try { this.audio ??= new AudioContext(); void this.audio.resume(); playSoft(this.audio, dir); } catch { /* no audio available */ }
    });
  }
}
