// The "R:R" menu of the chart bar (18.12, user's request): the ten kinds of rr-sistem.ts over five timeframes for the coin on the
// chart, each cell with its own alarm bell and what that kind earned in the past. On at first: only what held in all three periods.

import { ago, alarmEvents } from './alarm-log';
import { candles } from './api';
import { mountSoundPicker, playCustom } from './custom-sound';
import { TF_SEC } from './forecast';
import { px } from './format';
import type { Bar } from './indicators';
import { playSoft } from './melody';
import { RR_OLCUM } from './rr-olcum';
import { RR_KINDS, rrOpts, rrPair, rrSistem, type RrKind, type RrResult } from './rr-sistem';
import { load, save } from './storage';
import { tgfSymbols, type TgfScope } from './tgf-menu';

export const RR_TFS: Array<[string, string]> = [['5m', '5dk'], ['15m', '15dk'], ['1h', '1s'], ['4h', '4s'], ['1d', '1g']];
const AD = Object.fromEntries(RR_TFS);
const SCOPES: Array<[TgfScope, string]> = [['open', 'Yalnız grafikteki coin'], ['main', '+ BTC, ETH, SOL'], ['top', '+ ilk 30 coin']];
/** "kind|timeframe" of every bell that starts on. */
export const rrDefault = (): string[] => RR_TFS.flatMap(([tf]) => RR_KINDS.filter((k) => { const m = RR_OLCUM[tf]?.[k.id]; return m && m.firm && m.r > 0.05 && m.n >= 100; }).map((k) => `${k.id}|${tf}`));
export const rrBells = (): string[] => load<string[]>('rr.bells', rrDefault());
export const rrAlarmOn = () => load('rr.alarm', true);

/** The kinds that gave an entry on the last of these closed candles. */
export const rrFresh = (all: RrResult[]): RrKind[] => all.filter((k) => k.fresh).map((k) => k.kind);
const tr = (v: number, d = 2) => `${v > 0 ? '+' : ''}${v.toFixed(d).replace('.', ',')}`;
const side = (d: number) => (d > 0 ? '▲ AL' : '▼ SAT');

export class RrMenu {
  private readonly open: () => string;
  private readonly busiest: () => string[];
  private readonly go: (tf: string) => void;
  private readonly btn = document.createElement('button');
  private readonly menu = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly seen = new Set<string>(load<string[]>('rr.seen', []));
  /** what the table shows: the open coin on every timeframe */
  private table: { symbol: string; of: Record<string, { all: RrResult[]; last: number }> } = { symbol: '', of: {} };
  private running = false;
  private audio: AudioContext | null = null;

  constructor(open: () => string, busiest: () => string[], go: (tf: string) => void) {
    this.open = open; this.busiest = busiest; this.go = go;
    const { btn, menu, body } = this;
    btn.type = 'button'; btn.id = 'rr-btn'; btn.className = 'btn ha-btn'; btn.title = 'R:R Sistem: 10 strateji, zaman dilimleri ve alarmları';
    menu.className = 'bg-menu tg-menu rr-menu'; menu.hidden = true;
    menu.innerHTML = '<div class="bg-t">Ses</div><div class="tg-row"><button type="button" class="tg-try" data-try="1">▶ AL sesi</button><button type="button" class="tg-try" data-try="-1">▶ SAT sesi</button></div>';
    menu.prepend(body);
    document.body.append(menu);
    const tries = menu.querySelectorAll<HTMLElement>('.tg-try');
    mountSoundPicker(tries[1], 'rr-sat', () => this.chime(-1), '▼ SAT müziği');
    mountSoundPicker(tries[0], 'rr-al', () => this.chime(1), '▲ AL müziği');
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
    setTimeout(() => void this.scan(), 140_000);
    setInterval(() => void this.scan(), 300_000);
    setInterval(() => { if (!menu.hidden) void this.fill(); }, 30_000);
  }

  private tap(b: HTMLElement | null) {
    if (!b) return;
    const bells = rrBells(), flip = (list: string[], on: boolean) => save('rr.bells', on ? [...new Set([...bells, ...list])] : bells.filter((x) => !list.includes(x)));
    if (b.classList.contains('bg-x')) { this.menu.hidden = true; return; }
    if (b.dataset.try) { this.chime(b.dataset.try === '1' ? 1 : -1); return; }
    if (b.dataset.go) { this.menu.hidden = true; this.go(b.dataset.go); return; }
    if (b.classList.contains('tg-power')) {
      save('rr.alarm', !rrAlarmOn());
      if (rrAlarmOn()) { this.chime(1); if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); }
    } else if (b.dataset.cell) flip([b.dataset.cell], !bells.includes(b.dataset.cell));
    else if (b.dataset.kind) { const list = RR_TFS.map(([tf]) => `${b.dataset.kind}|${tf}`); flip(list, !list.every((x) => bells.includes(x))); }
    else if (b.dataset.set) save('rr.bells', b.dataset.set === 'none' ? [] : rrDefault());
    else if (b.dataset.scope) save('rr.scope', b.dataset.scope);
    else return;
    this.draw();
  }

  private async read(symbol: string, tf: string) {
    const bars = ((await candles(symbol, tf, 1000)) as Bar[]).filter((b) => b.time + TF_SEC[tf] <= Date.now() / 1000);
    return { all: rrSistem(bars, rrOpts()), last: bars.at(-1)?.close ?? 0, time: bars.at(-1)?.time ?? 0 };
  }

  private async fill() {
    const symbol = this.open();
    if (this.table.symbol !== symbol) { this.table = { symbol, of: {} }; this.draw(); }
    for (const [tf] of RR_TFS) {
      const r = await this.read(symbol, tf).catch(() => null);
      if (this.table.symbol !== symbol) return;
      if (r) { this.table.of[tf] = r; this.draw(); }
    }
  }

  private draw() {
    const on = rrAlarmOn(), bells = rrBells(), scope = load<TgfScope>('rr.scope', 'top'), coin = this.open().replace(/USDT$/, '');
    this.btn.innerHTML = `${on && bells.length ? '🔔' : '🔕'} <span>R:R</span>`;
    this.btn.setAttribute('aria-pressed', String(on && bells.length > 0));
    if (this.menu.hidden) return;
    const cell = (k: RrKind, tf: string) => {
      const id = `${k.id}|${tf}`, bell = bells.includes(id), m = RR_OLCUM[tf]?.[k.id], d = this.table.of[tf], r = d?.all.find((x) => x.kind.id === k.id), q = r?.open;
      const now = q ? ((d!.last - q.entry) * k.dir) / Math.abs(q.entry - q.stop) : 0;
      const state = !d ? '…' : r?.fresh ? '<b class="rr-new">YENİ</b>' : q ? `<b class="${now > 0 ? 'up' : 'down'}">${tr(now, 1)}R</b>` : '<i>–</i>';
      return `<td><button type="button" data-cell="${id}" aria-pressed="${bell}" class="${bell ? 'on' : ''}" title="${k.name} ${side(k.dir)} ${AD[tf]}: alarmı ${bell ? 'kapat' : 'aç'}${m ? `. Geçmişte ${m.n} işlem, %${m.hit} kârlı` : ''}">${state}<small class="${m && m.r > 0 ? 'up' : 'down'}">${bell ? '🔔' : '🔕'} ${m ? tr(m.r) : '–'}</small></button></td>`;
    };
    const rows = (dir: 1 | -1) => RR_KINDS.filter((k) => k.dir === dir).map((k) => `<tr><th style="--k:${k.color}"><button type="button" data-kind="${k.id}" title="Beş zaman dilimini birden aç / kapat">${k.name}</button></th>${RR_TFS.map(([tf]) => cell(k, tf)).join('')}</tr>`).join('');
    const sum = RR_TFS.map(([tf]) => { const a = this.table.of[tf]?.all.filter((x) => x.open) ?? [], up = a.filter((x) => x.kind.dir > 0).length; return `<td><span class="up">▲${up}</span> <span class="down">▼${a.length - up}</span></td>`; }).join('');
    const rung = alarmEvents().filter((e) => e.id === 'rrs').slice(0, 4), top = this.menu.scrollTop;
    this.body.innerHTML = `<div class="bg-h"><b>📊 R:R Sistem · ${coin}</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <button type="button" class="tg-power${on ? ' on' : ''}" aria-pressed="${on}">${on ? `🔔 ALARM AÇIK · ${bells.length} seçim` : '🔕 ALARM KAPALI'}</button>
      <table class="rr-mtf"><tr><th></th>${RR_TFS.map(([tf, n]) => `<td><button type="button" class="rr-go" data-go="${tf}" title="Grafiği ${n} aç">${n}</button></td>`).join('')}</tr>
      <tr class="rr-dir"><th colspan="6" class="up">▲ AL (yalnız SMA 200 üstünde)</th></tr>${rows(1)}<tr class="rr-dir"><th colspan="6" class="down">▼ SAT (yalnız SMA 200 altında)</th></tr>${rows(-1)}<tr class="rr-sum"><th>Açık işlem</th>${sum}</tr></table>
      <small>Üstte: ${coin} şu an (açık işlemin kârı ya da YENİ giriş). Altta: 24 coinde geçmiş ortalaması (R, masraf dahil). Kutuya dokunmak o alarmı açar / kapatır.</small>
      <div class="tg-row"><button type="button" data-set="best">Geçmişte tutanlar</button><button type="button" data-set="none">Hepsini kapat</button></div>
      <div class="bg-t">Hangi coin</div><div class="tg-row">${SCOPES.map(([id, n]) => `<button type="button" data-scope="${id}" aria-pressed="${scope === id}" class="${scope === id ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="bg-t">Son çalanlar</div>${rung.length ? rung.map((e) => `<div class="tg-last ${e.dir > 0 ? 'up' : 'down'}"><b>${e.text}</b><small>${ago(Date.now() - e.at)}</small></div>`).join('') : '<small>Henüz yok.</small>'}<p><small>Yatırım tavsiyesi değildir.</small></p>`;
    this.menu.scrollTop = top;
  }

  async scan() {
    const bells = rrBells();
    if (this.running || !rrAlarmOn() || !bells.length) return;
    this.running = true;
    const first = !this.seen.size, hits: Array<{ symbol: string; tf: string; k: RrKind; last: number }> = [];
    for (const [tf] of RR_TFS) {
      if (!bells.some((x) => x.endsWith(`|${tf}`))) continue;
      for (const symbol of tgfSymbols(load<TgfScope>('rr.scope', 'top'), this.open(), this.busiest(), false)) {
        try {
          const r = await this.read(symbol, tf);
          // a coin whose candles stopped says nothing new
          if (Date.now() / 1000 - r.time > 2 * TF_SEC[tf] + 60) continue;
          for (const k of rrFresh(r.all)) {
            const key = `${symbol}|${tf}|${k.id}|${r.time}`;
            if (!bells.includes(`${k.id}|${tf}`) || this.seen.has(key)) continue;
            this.seen.add(key);
            hits.push({ symbol, tf, k, last: r.last });
          }
        } catch {
          // tried again in five minutes
        }
      }
    }
    this.running = false;
    this.seen.add('var');
    save('rr.seen', ['var', ...[...this.seen].filter((x) => x !== 'var').slice(-400)]);
    // the very first round only learns what is already there
    if (first || !hits.length) return;
    for (const h of hits.slice(0, 4)) this.show(h);
    this.chime(hits[0].k.dir);
  }

  private show({ symbol, tf, k, last }: { symbol: string; tf: string; k: RrKind; last: number }) {
    const o = rrOpts(), pct = (o.stops[k.id] ?? k.stop) / 100, m = RR_OLCUM[tf]?.[k.id], at = (r: number) => px(last * (1 + k.dir * pct * r));
    const title = `📊 R:R ${side(k.dir)} ${k.name}: ${symbol.replace(/USDT$/, '')} ${AD[tf]}`;
    const text = `Giriş ≈ ${px(last)} · Stop ${at(-1)} · ${o.tps.slice(0, 2).map((t, i) => `TP${i + 1} ${at(t)}`).join(' · ')}.${m ? ` Geçmişte %${m.hit} kârlı, ortalama ${tr(m.r)}R.` : ''} Yatırım tavsiyesi değildir.`;
    const toast = document.createElement('div');
    toast.className = `toast ${k.dir > 0 ? 'up' : 'down'}`;
    toast.dataset.sym = `${symbol}|${tf}`;
    toast.setAttribute('role', 'alert');
    toast.innerHTML = `<b>${title}</b><span>${text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
    // the chart that opens draws the kind that rang
    toast.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('.toast-x')) save('rr.pair', [...rrPair().filter((x) => x !== k.id), k.id].slice(-2)); });
    document.getElementById('toasts')?.prepend(toast);
    try {
      if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${title}`, { body: text, tag: `fettah-rr-${symbol}-${tf}-${k.id}` });
    } catch {
      // the card and the tune already said it
    }
  }

  private chime(dir: 1 | -1) {
    void playCustom(dir > 0 ? 'rr-al' : 'rr-sat').then((played) => {
      if (played) return;
      try { this.audio ??= new AudioContext(); void this.audio.resume(); playSoft(this.audio, dir); } catch { /* no audio available */ }
    });
  }
}
