// Alarms of the "Pivot High" / "Pivot Low" labels of Wave Navigator (Pro) (19.12, user's request), each with its own switch.
// The coin on the chart from 15m to 1d, BTC, ETH and SOL on 1h, 4h and 1d; every 2 minutes, closed candles, the same 1000 candles
// as the chart. A label is only known once price has turned away from it (2 ATR, at least 10 candles), and the card says how late.

import { candles } from './api';
import { px } from './format';
import type { Bar } from './indicators';
import { pivotCal } from './pivot-ses';
import { load, save } from './storage';
import { pivotEtiket } from './wavenav';
import { zigzag } from './wavepro';

const OPEN: Record<string, number> = { '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14400, '1d': 86400 }, MAIN = ['1h', '4h', '1d'];
const LABEL: Record<string, string> = { '15m': '15dk', '30m': '30dk', '1h': '1s', '2h': '2s', '4h': '4s', '1d': '1g' };
const FRESH = 12 * 60;
const KEY = { '1': 'pivotHighAlarm', '-1': 'pivotLowAlarm' } as const;
const key = (dir: 1 | -1) => KEY[`${dir}`];
const label = (dir: 1 | -1) => { const on = load(key(dir), true); return `${on ? '🔔' : '🔕'} Pivot ${dir > 0 ? 'High (tepe)' : 'Low (dip)'} alarmı ${on ? 'açık' : 'kapalı'}`; };
export const pivotAcik = () => load(key(1), true) || load(key(-1), true);
export const pivotDugmeler = () => ([1, -1] as const).map((d) => `<button type="button" class="pivot-alarm" data-dir="${d}" aria-pressed="${load(key(d), true)}" title="Grafikteki coinde 15dk, 30dk, 1s, 2s, 4s ve 1g; BTC, ETH ve SOL'da 1s, 4s ve 1g. 2 dakikada bir, kapanmış mumlarla">${label(d)}</button>`).join(' ');
export const pivotAlarmHtml = () => `<fieldset class="tgf-set"><legend>🔺 Wave Navigator Pro · Pivot High / Low</legend>${pivotDugmeler()}<div class="pv-durum"></div></fieldset>`;

/** The last label seen in each place the alarm looks at: "SOLUSDT|1h" (null = none yet). */
export interface Goz { dir: 1 | -1; ago: number; price: number }
const saat = (at: number) => new Date(at).toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
export const taranan = (shown: string): [string, string[]][] => [...new Set([shown, 'BTCUSDT', 'ETHUSDT', 'SOLUSDT'])].filter(Boolean).map((s) => [s, s === shown ? Object.keys(OPEN) : MAIN]);
/** What is watched, as a table (19.12, user's request): coins down, timeframes across, a lit cell is a chart that is scanned. */
export function pivotTablo(shown: string, goz: ReadonlyMap<string, Goz | null>, at: number) {
  const high = load(key(1), true), low = load(key(-1), true), on = high || low;
  const rows = taranan(shown).map(([s, tfs]) => `<tr><th>${s === shown ? '📍 ' : ''}${s.replace(/USDT$/, '')}${s === shown ? '<small>grafikte açık</small>' : ''}</th>${Object.keys(OPEN).map((tf) => {
    if (!tfs.includes(tf)) return '<td class="yok" title="Bu zaman dilimi yalnız coin grafikte açıkken taranır">–</td>';
    const g = goz.get(`${s}|${tf}`), mark = g ? `<b class="${g.dir > 0 ? 'down' : 'up'}">${g.dir > 0 ? '🔺 Tepe' : '🔻 Dip'}</b><small><span>${px(g.price)}</span>${g.ago} mum önce</small>` : `<b>${g === null ? 'pivot yok' : '…'}</b>`;
    return `<td><button type="button" data-pv="${s}|${tf}" class="${on ? 'on' : ''}" title="${s.replace(/USDT$/, '')} ${LABEL[tf]} grafiğini aç">${mark}</button></td>`;
  }).join('')}</tr>`).join('');
  const n = taranan(shown).reduce((k, [, t]) => k + t.length, 0);
  return `<p class="pv-ozet${on ? ' on' : ''}"><i></i>${!on ? 'İki alarm da kapalı, hiçbir grafik taranmıyor' : `${n} grafik taranıyor · ${high && low ? 'tepe ve dip' : high ? 'yalnız tepe' : 'yalnız dip'} · ${at ? `son tarama ${saat(at)}` : 'ilk tarama birazdan'}`}</p><div class="pv-kay"><table><tr><th></th>${Object.values(LABEL).map((l) => `<td>${l}</td>`).join('')}</tr>${rows}</table></div><small>Parlak kutu = taranan grafik, içinde kesinleşmiş son pivot. Kutuya basınca o grafik açılır.</small>`;
}

export interface YeniPivot { dir: 1 | -1; ago: number; price: number; close: number; text: string }
/** The pivot that became known on the last closed candle, if any. */
export function yeniPivot(bars: Bar[]): YeniPivot | null {
  const all = zigzag(bars), v = all.at(-1), last = bars.length - 1;
  if (!v || v.at !== last) return null;
  return { dir: v.dir, ago: last - v.i, price: v.dir > 0 ? bars[v.i].high : bars[v.i].low, close: bars[last].close, text: pivotEtiket(all.slice(-2), px).at(-1)!.text };
}

export const pivotTitle = (v: YeniPivot, symbol: string, tf: string) => `${v.dir > 0 ? '🔺 Pivot High' : '🔻 Pivot Low'}: ${symbol.replace(/USDT$/, '')} ${LABEL[tf] ?? tf}`;
export const pivotText = (v: YeniPivot) => `${v.dir > 0 ? 'Tepe' : 'Dip'} ${px(v.price)}, ${v.ago} mum önce oldu, şimdi kesinleşti. Fiyat ${px(v.close)}. Tek başına ${v.dir > 0 ? 'SAT' : 'AL'} demek değildir.`;

export class PivotAlarm {
  private readonly open: () => string;
  private readonly go: (symbol: string, tf: string) => void;
  private readonly goz = new Map<string, Goz | null>();
  private at = 0;
  private tried = 0;
  private last = '';
  private running = false;
  private readonly seen = new Set<string>(load<string[]>('pivotAlarm.seen', []));
  private audio: AudioContext | null = null;

  constructor(open: () => string, go: (symbol: string, tf: string) => void = () => {}) {
    this.open = open; this.go = go;
    document.addEventListener('click', (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-pv]');
      if (cell) { const [s, tf] = cell.dataset.pv!.split('|'); this.go(s, tf); return; }
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.pivot-alarm');
      if (!btn) return;
      const dir = btn.dataset.dir === '1' ? 1 : -1, on = !load(key(dir), true);
      save(key(dir), on);
      // the same switch stands in the big menu and in the chart bar's menu
      document.querySelectorAll<HTMLElement>(`.pivot-alarm[data-dir="${dir}"]`).forEach((b) => { b.textContent = label(dir); b.setAttribute('aria-pressed', String(on)); });
      this.draw();
      document.dispatchEvent(new CustomEvent('pivot-degisti'));
      if (on) { this.chime(dir); void this.scan(); }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    document.addEventListener('pivot-ciz', () => this.draw());
    document.addEventListener('pivot-dinle', (e) => this.chime((e as CustomEvent<1 | -1>).detail));
    setTimeout(() => void this.scan(), 70_000);
    setInterval(() => void this.scan(), 2 * 60_000);
    // another coin on the chart is looked at straight away; drawn only where the table can be seen
    setInterval(() => { const s = this.open(); if (this.at && s !== this.last && !this.running) void this.scan(); this.draw(); }, 2000);
  }

  private draw() {
    for (const el of document.querySelectorAll<HTMLElement>('.pv-durum')) {
      if (!el.offsetParent) continue;
      // the first look does not wait for the round
      if (!this.at && !this.running && Date.now() - this.tried > 30_000) void this.scan();
      const html = pivotTablo(this.open(), this.goz, this.at);
      if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
    }
  }

  async scan() {
    if (this.running || !(load(key(1), true) || load(key(-1), true))) return;
    this.running = true;
    let read = 0;
    this.tried = Date.now();
    const shown = this.last = this.open(), hits: Array<{ symbol: string; tf: string; v: YeniPivot }> = [];
    for (const [symbol, tfs] of taranan(shown)) for (const tf of tfs) {
      try {
        const bars = (await candles(symbol, tf, 1000, true)).slice(0, -1), last = bars.length - 1;
        if (last < 0) continue;
        read++;
        const z = zigzag(bars).at(-1);
        this.goz.set(`${symbol}|${tf}`, z ? { dir: z.dir, ago: last - z.i, price: z.dir > 0 ? bars[z.i].high : bars[z.i].low } : null);
        if (Date.now() / 1000 - (bars[last].time + OPEN[tf]) > FRESH) continue;
        const v = yeniPivot(bars), id = `${symbol}|${tf}|${bars[last].time}`;
        if (!v || !load(key(v.dir), true) || this.seen.has(id)) continue;
        this.seen.add(id); hits.push({ symbol, tf, v });
      } catch {
        // tried again in two minutes
      }
    }
    this.running = false;
    // no candles, no scan: the table must not say that it looked
    if (read) this.at = Date.now();
    if (!hits.length) return;
    save('pivotAlarm.seen', [...this.seen].slice(-200));
    const box = document.getElementById('toasts');
    for (const { symbol, tf, v } of hits.slice(0, 5)) {
      const title = pivotTitle(v, symbol, tf), text = pivotText(v), toast = document.createElement('div');
      toast.className = `toast ${v.dir > 0 ? 'down' : 'up'}`;
      toast.dataset.pivot = `${symbol}|${tf}`;
      toast.setAttribute('role', 'alert');
      toast.innerHTML = `<b>${title}</b><span>${text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      box?.prepend(toast);
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${title}`, { body: text, tag: `fettah-pivot-${symbol}-${tf}` });
      } catch {
        // the card and the tune already said it
      }
    }
    this.chime(hits[0].v.dir);
  }

  private chime(dir: 1 | -1) {
    void pivotCal(dir, () => { this.audio ??= new AudioContext(); void this.audio.resume(); return this.audio; });
  }
}
