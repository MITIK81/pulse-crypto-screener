// The "Supertrend" menu of the chart bar (18.12, user's request): where the coin on the chart stands on five timeframes, an alarm bell
// for every Al / Sat with what it earned in the past, and the settings of the Pine code (st-klasik.ts).

import { ago, alarmEvents } from './alarm-log';
import { candles } from './api';
import { mountSoundPicker, playCustom } from './custom-sound';
import { TF_SEC } from './forecast';
import { px } from './format';
import type { Bar } from './indicators';
import { playSoft } from './melody';
import { RR_TFS } from './rr-menu';
import { ST_AYAR, stAyar, stKlasik, type StAyar } from './st-klasik';
import { load, save } from './storage';
import { tgfSymbols, type TgfScope } from './tgf-menu';

/** Measurement of 18.12.2026: 24 coins, up to 3000 candles, ATR 10 × 3, in at the next open and out at the opposite turn, 0.14 % costs; r = average in multiples of the distance to the line. */
export const ST_OLCUM: Record<string, Record<'al' | 'sat', { n: number; hit: number; r: number; firm: boolean }>> = {
  '5m': { al: { n: 829, hit: 29, r: -0.06, firm: false }, sat: { n: 845, hit: 38, r: -0.12, firm: false } },
  '15m': { al: { n: 801, hit: 33, r: -0.12, firm: false }, sat: { n: 805, hit: 36, r: 0.16, firm: false } },
  '1h': { al: { n: 832, hit: 30, r: 0.09, firm: false }, sat: { n: 847, hit: 42, r: 0.02, firm: false } },
  '4h': { al: { n: 827, hit: 26, r: -0.1, firm: false }, sat: { n: 846, hit: 40, r: 0.03, firm: false } },
  '1d': { al: { n: 352, hit: 38, r: 0.66, firm: true }, sat: { n: 352, hit: 38, r: -0.07, firm: false } },
};
type Side = 'al' | 'sat';
const AD = Object.fromEntries(RR_TFS);
const SCOPES: Array<[TgfScope, string]> = [['open', 'Yalnız grafikteki coin'], ['main', '+ BTC, ETH, SOL'], ['top', '+ ilk 30 coin']];
/** "al|1d": only what held in all three periods starts with its bell on. */
export const stDefault = (): string[] => RR_TFS.flatMap(([tf]) => (['al', 'sat'] as Side[]).filter((s) => ST_OLCUM[tf][s].firm).map((s) => `${s}|${tf}`));
export const stBells = (): string[] => load<string[]>('st.bells', stDefault());
export const stAlarmOn = () => load('st.alarm', true);
const tr = (v: number, d = 2) => `${v > 0 ? '+' : ''}${v.toFixed(d).replace('.', ',')}`;

interface Durum { dir: 1 | -1; line: number; last: number; time: number; age: number; fresh: boolean }
export function stDurum(bars: Bar[], o = stAyar()): Durum | null {
  const s = stKlasik(bars, o), n = bars.length - 1, line = s.line[n];
  if (line === null || line === undefined) return null;
  const f = s.flips.at(-1);
  return { dir: s.dir[n], line, last: bars[n].close, time: bars[n].time, age: f ? n - f.i : n, fresh: f?.i === n };
}

export class StMenu {
  private readonly open: () => string;
  private readonly busiest: () => string[];
  private readonly go: (tf: string) => void;
  private readonly btn = document.createElement('button');
  private readonly menu = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly seen = new Set<string>(load<string[]>('st.seen', []));
  private table: { symbol: string; of: Record<string, Durum | null> } = { symbol: '', of: {} };
  private running = false;
  private audio: AudioContext | null = null;

  constructor(open: () => string, busiest: () => string[], go: (tf: string) => void) {
    this.open = open; this.busiest = busiest; this.go = go;
    const { btn, menu, body } = this;
    btn.type = 'button'; btn.id = 'st-btn'; btn.className = 'btn ha-btn'; btn.title = 'Supertrend: Al / Sat alarmları, zaman dilimleri ve ayarlar';
    menu.className = 'bg-menu tg-menu rr-menu st-menu'; menu.hidden = true;
    menu.innerHTML = '<div class="bg-t">Ses</div><div class="tg-row"><button type="button" class="tg-try" data-try="1">▶ AL sesi</button><button type="button" class="tg-try" data-try="-1">▶ SAT sesi</button></div>';
    menu.prepend(body);
    document.body.append(menu);
    const tries = menu.querySelectorAll<HTMLElement>('.tg-try');
    mountSoundPicker(tries[1], 'st-sat', () => this.chime(-1), '▼ SAT müziği');
    mountSoundPicker(tries[0], 'st-al', () => this.chime(1), '▲ AL müziği');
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
    setTimeout(() => void this.scan(), 170_000);
    setInterval(() => void this.scan(), 300_000);
    setInterval(() => { if (!menu.hidden) void this.fill(); }, 30_000);
  }

  private tap(b: HTMLElement | null) {
    if (!b) return;
    const bells = stBells(), o = stAyar(), set = (v: Partial<StAyar>) => { save('st.set', { ...o, ...v }); document.dispatchEvent(new CustomEvent('pulse:enable-studies', { detail: ['st'] })); void this.fill(); };
    if (b.classList.contains('bg-x')) { this.menu.hidden = true; return; }
    if (b.dataset.try) { this.chime(b.dataset.try === '1' ? 1 : -1); return; }
    if (b.dataset.go) { this.menu.hidden = true; this.go(b.dataset.go); return; }
    if (b.classList.contains('tg-power')) {
      save('st.alarm', !stAlarmOn());
      if (stAlarmOn()) { this.chime(1); if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); }
    } else if (b.dataset.cell) save('st.bells', bells.includes(b.dataset.cell) ? bells.filter((x) => x !== b.dataset.cell) : [...bells, b.dataset.cell]);
    else if (b.dataset.side) {
      const list = RR_TFS.map(([tf]) => `${b.dataset.side}|${tf}`), all = list.every((x) => bells.includes(x));
      save('st.bells', all ? bells.filter((x) => !list.includes(x)) : [...new Set([...bells, ...list])]);
    } else if (b.dataset.scope) save('st.scope', b.dataset.scope);
    else if (b.dataset.len) set({ len: Math.max(2, Math.min(50, o.len + Number(b.dataset.len))) });
    else if (b.dataset.mult) set({ mult: Math.max(0.5, Math.min(10, Math.round((o.mult + Number(b.dataset.mult)) * 10) / 10)) });
    else if (b.dataset.flag) set({ [b.dataset.flag]: !o[b.dataset.flag as 'rma' | 'fill' | 'labels'] });
    else if (b.dataset.reset) set(ST_AYAR);
    else return;
    this.draw();
  }

  private async read(symbol: string, tf: string) {
    return stDurum(((await candles(symbol, tf, 1000)) as Bar[]).filter((b) => b.time + TF_SEC[tf] <= Date.now() / 1000));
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
    const on = stAlarmOn(), bells = stBells(), o = stAyar(), scope = load<TgfScope>('st.scope', 'top'), coin = this.open().replace(/USDT$/, ''), own = o.len !== ST_AYAR.len || o.mult !== ST_AYAR.mult || !o.rma;
    this.btn.innerHTML = `${on && bells.length ? '🔔' : '🔕'} <span>ST</span>`;
    this.btn.setAttribute('aria-pressed', String(on && bells.length > 0));
    if (this.menu.hidden) return;
    const now = RR_TFS.map(([tf]) => {
      const d = this.table.of[tf];
      return `<td>${d === undefined ? '…' : !d ? '–' : `<b class="${d.dir > 0 ? 'up' : 'down'}">${d.dir > 0 ? '▲ AL' : '▼ SAT'}</b><small>${d.fresh ? 'YENİ' : `${d.age} mum`}<br>çizgi ${px(d.line)}</small>`}</td>`;
    }).join('');
    const row = (s: Side) => `<tr><th style="--k:${s === 'al' ? '#2ee6a0' : '#ff5c80'}"><button type="button" data-side="${s}" title="Beş zaman dilimini birden aç / kapat">${s === 'al' ? '▲ AL alarmı' : '▼ SAT alarmı'}</button></th>${RR_TFS.map(([tf]) => {
      const id = `${s}|${tf}`, bell = bells.includes(id), m = ST_OLCUM[tf][s];
      return `<td><button type="button" data-cell="${id}" aria-pressed="${bell}" class="${bell ? 'on' : ''}" title="Geçmişte ${m.n} işlem, %${m.hit} kârlı">${bell ? '🔔' : '🔕'}<small class="${m.r > 0 ? 'up' : 'down'}">${tr(m.r)}${m.firm ? ' ✓' : ''}</small></button></td>`;
    }).join('')}</tr>`;
    const flag = (k: 'rma' | 'fill' | 'labels', text: string) => `<button type="button" data-flag="${k}" aria-pressed="${o[k]}" class="${o[k] ? 'on' : ''}">${text}</button>`;
    const rung = alarmEvents().filter((e) => e.id === 'st').slice(0, 4), top = this.menu.scrollTop;
    this.body.innerHTML = `<div class="bg-h"><b>📈 Supertrend · ${coin}</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <button type="button" class="tg-power${on ? ' on' : ''}" aria-pressed="${on}">${on ? `🔔 ALARM AÇIK · ${bells.length} seçim` : '🔕 ALARM KAPALI'}</button>
      <table class="rr-mtf"><tr><th></th>${RR_TFS.map(([tf, n]) => `<td><button type="button" class="rr-go" data-go="${tf}" title="Grafiği ${n} aç">${n}</button></td>`).join('')}</tr>
      <tr class="st-now"><th>Şu an</th>${now}</tr>${row('al')}${row('sat')}</table>
      <small>Alttaki sayı: 24 coinde geçmiş ortalaması (R, masraf dahil; giriş sonraki mum, çıkış ters dönüşte). ✓ = üç dönemin üçünde de artı.${own ? ' Ayarı değiştirdiniz: bu sayılar 10 / 3 ayarı içindir.' : ''}</small>
      <div class="bg-t">Ayarlar</div><div class="tg-row st-set"><button type="button" data-len="-1" aria-label="ATR periyodunu azalt">−</button><span>ATR ${o.len}</span><button type="button" data-len="1" aria-label="ATR periyodunu artır">+</button><button type="button" data-mult="-0.1" aria-label="Çarpanı azalt">−</button><span>Çarpan ${o.mult.toFixed(1).replace('.', ',')}</span><button type="button" data-mult="0.1" aria-label="Çarpanı artır">+</button></div>
      <div class="tg-row">${flag('labels', 'AL / SAT etiketi')}${flag('fill', 'Renkli dolgu')}${flag('rma', 'Wilder ATR')}<button type="button" data-reset="1">↺ 10 / 3</button></div>
      <div class="bg-t">Hangi coin</div><div class="tg-row">${SCOPES.map(([id, n]) => `<button type="button" data-scope="${id}" aria-pressed="${scope === id}" class="${scope === id ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="bg-t">Son çalanlar</div>${rung.length ? rung.map((e) => `<div class="tg-last ${e.dir > 0 ? 'up' : 'down'}"><b>${e.text}</b><small>${ago(Date.now() - e.at)}</small></div>`).join('') : '<small>Henüz yok.</small>'}<p><small>Yatırım tavsiyesi değildir.</small></p>`;
    this.menu.scrollTop = top;
  }

  async scan() {
    const bells = stBells();
    if (this.running || !stAlarmOn() || !bells.length) return;
    this.running = true;
    const first = !this.seen.size, hits: Array<{ symbol: string; tf: string; d: Durum }> = [];
    for (const [tf] of RR_TFS) {
      if (!bells.some((x) => x.endsWith(`|${tf}`))) continue;
      for (const symbol of tgfSymbols(load<TgfScope>('st.scope', 'top'), this.open(), this.busiest(), false)) {
        try {
          const d = await this.read(symbol, tf);
          // a coin whose candles stopped says nothing new
          if (!d?.fresh || Date.now() / 1000 - d.time > 2 * TF_SEC[tf] + 60) continue;
          const key = `${symbol}|${tf}|${d.dir}|${d.time}`;
          if (!bells.includes(`${d.dir > 0 ? 'al' : 'sat'}|${tf}`) || this.seen.has(key)) continue;
          this.seen.add(key);
          hits.push({ symbol, tf, d });
        } catch {
          // tried again in five minutes
        }
      }
    }
    this.running = false;
    this.seen.add('var');
    save('st.seen', ['var', ...[...this.seen].filter((x) => x !== 'var').slice(-400)]);
    // the very first round only learns what is already there
    if (first || !hits.length) return;
    for (const h of hits.slice(0, 4)) this.show(h);
    this.chime(hits[0].d.dir);
  }

  private show({ symbol, tf, d }: { symbol: string; tf: string; d: Durum }) {
    const m = ST_OLCUM[tf][d.dir > 0 ? 'al' : 'sat'], title = `📈 Supertrend ${d.dir > 0 ? '▲ AL' : '▼ SAT'}: ${symbol.replace(/USDT$/, '')} ${AD[tf]}`;
    const text = `Kapanış ${px(d.last)} · Supertrend çizgisi ${px(d.line)} (stop gibi izlenir). Geçmişte %${m.hit} kârlı, ortalama ${tr(m.r)}R. Yatırım tavsiyesi değildir.`;
    const toast = document.createElement('div');
    toast.className = `toast ${d.dir > 0 ? 'up' : 'down'}`;
    toast.dataset.sym = `${symbol}|${tf}`;
    toast.setAttribute('role', 'alert');
    toast.innerHTML = `<b>${title}</b><span>${text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
    document.getElementById('toasts')?.prepend(toast);
    try {
      if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${title}`, { body: text, tag: `fettah-st-${symbol}-${tf}` });
    } catch {
      // the card and the tune already said it
    }
  }

  private chime(dir: 1 | -1) {
    void playCustom(dir > 0 ? 'st-al' : 'st-sat').then((played) => {
      if (played) return;
      try { this.audio ??= new AudioContext(); void this.audio.resume(); playSoft(this.audio, dir); } catch { /* no audio available */ }
    });
  }
}
