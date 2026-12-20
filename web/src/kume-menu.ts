// The "🔥 Küme" menu of the chart bar (18.12, user's request): the nearest clusters of the liquidation heat map for the coin on the chart, and an
// alarm with AL and SAT (kume-sinyal.ts) when the price has been to a cluster and the candle closed back. Same shape as the AL/SAT and OBV menus.

import { ago, alarmEvents } from './alarm-log';
import { candles } from './api';
import { celNow } from './celiski-kutu';
import { mountSoundPicker, playCustom } from './custom-sound';
import { px } from './format';
import { KUME_OLCUM } from './kume-olcum';
import { kumeSinyal, type KumeSinyal } from './kume-sinyal';
import { liqHedef, type Kume, type LiqHedef } from './liq-hedef';
import { playSoft } from './melody';
import { load, save } from './storage';
import { tgfSymbols, type TgfScope } from './tgf-menu';

const TFS: Array<[string, string, number]> = [['5m', '5dk', 300], ['15m', '15dk', 900], ['30m', '30dk', 1800], ['1h', '1s', 3600], ['2h', '2s', 7200], ['4h', '4s', 14400], ['1d', '1g', 86400]];
const SCOPES: Array<[TgfScope, string]> = [['open', 'Yalnız grafikteki coin'], ['main', '+ BTC, ETH, SOL'], ['top', '+ ilk 30 coin']];
const FRESH = 12 * 60;
const alarmOn = () => load('kumeAlarm', true);
const pick = () => ({ tfs: load<string[]>('kumeA.tfs', ['15m', '1h', '4h']), scope: load<TgfScope>('kumeA.scope', 'main'), al: load('kumeA.al', true), sat: load('kumeA.sat', true) });
const name = (symbol: string) => symbol.replace(/USDT$/, '');
const tfName = (tf: string) => TFS.find(([id]) => id === tf)?.[1] ?? tf;

/** How often the price stood that way 12 candles later, next to the same share for any candle. */
export function kumeGecmis(tf: string, dir: 1 | -1): string {
  const m = KUME_OLCUM[tf]?.[dir > 0 ? 'al' : 'sat'];
  return m ? `Geçmişte ${m.n} ${dir > 0 ? 'AL' : 'SAT'} etiketinin %${m.hit}'inde fiyat 12 mum sonra bu yöndeydi (her zamanki %${m.base}); stop ve hedefle, masraf sonrası işlem başına ortalama ${m.r > 0 ? '+' : ''}${String(m.r).replace('.', ',')}R.` : '';
}

/** The clusters in words and bars, nearest to the price in the middle. */
export function kumeTablo(h: LiqHedef | null, price: (v: number) => string): string {
  if (!h) return '<small>Mumlar bekleniyor…</small>';
  const near = [...h.ups, ...h.downs].sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist))[0];
  const row = (k: Kume) => `<div class="km-row ${k.side > 0 ? 'down' : 'up'}${k === near ? ' near' : ''}"><b>${k.side > 0 ? '▲' : '▼'} ${price(k.price)}</b><span>%${Math.abs(k.dist).toFixed(1)} ${k.side > 0 ? 'yukarıda' : 'aşağıda'}</span><i><u style="width:${Math.round(k.heat * 100)}%"></u></i></div>`;
  return `${[...h.ups].reverse().map(row).join('') || '<small>Üstte belirgin küme yok.</small>'}<div class="km-now">● Şimdi ${price(h.now)}</div>${h.downs.map(row).join('') || '<small>Altta belirgin küme yok.</small>'}
    ${near ? `<p>👉 En yakın küme <b>${price(near.price)}</b>: fiyat ${near.side > 0 ? 'çıkıp altında kapatırsa <b class="dn">▼ SAT</b>' : 'inip üstünde kapatırsa <b class="yu">▲ AL</b>'} uyarısı gelir.</p>` : ''}`;
}

export class KumeMenu {
  private readonly open: () => string;
  private readonly busiest: () => string[];
  private readonly btn = document.createElement('button');
  private readonly menu = document.createElement('div');
  private readonly body = document.createElement('div');
  private audio: AudioContext | null = null;
  private running = false;
  private turn = 0;
  private readKey = '';
  private readonly rung: Record<string, number> = load('kumeA.rung', {});

  constructor(open: () => string, busiest: () => string[]) {
    this.open = open;
    this.busiest = busiest;
    const { btn, menu, body } = this;
    btn.type = 'button'; btn.id = 'kume-btn'; btn.className = 'btn ha-btn'; btn.title = 'Likidasyon ısı haritası: en yakın kümeler ve AL/SAT alarmı';
    menu.className = 'bg-menu tg-menu'; menu.hidden = true;
    const row = document.createElement('div');
    row.className = 'tg-row';
    row.innerHTML = '<button type="button" class="tg-try" data-try="1">▶ AL sesi</button><button type="button" class="tg-try" data-try="-1">▶ SAT sesi</button>';
    menu.append(body, row);
    document.body.append(menu);
    const tries = row.querySelectorAll<HTMLElement>('.tg-try');
    mountSoundPicker(tries[1], 'kume-sat', () => this.chime(-1), '▼ SAT müziği');
    mountSoundPicker(tries[0], 'kume-al', () => this.chime(1), '▲ AL müziği');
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
      menu.style.maxHeight = `${Math.max(220, innerHeight - r.bottom - 14)}px`;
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
    setTimeout(() => void this.scan(), 85_000);
    setInterval(() => void this.scan(), 60_000);
  }

  private press(b: HTMLElement | null) {
    if (!b) return;
    const p = pick();
    if (b.classList.contains('bg-x')) { this.menu.hidden = true; return; }
    if (b.dataset.try) { this.chime(b.dataset.try === '1' ? 1 : -1); return; }
    if (b.classList.contains('tg-power')) {
      save('kumeAlarm', !alarmOn());
      if (alarmOn()) { this.chime(1); if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); }
    } else if (b.dataset.k === 'map') document.dispatchEvent(new CustomEvent('pulse:enable-studies', { detail: ['liqy'] }));
    else if (b.dataset.k) save(`kumeA.${b.dataset.k}`, !p[b.dataset.k as 'al' | 'sat']);
    else if (b.dataset.tf) save('kumeA.tfs', p.tfs.includes(b.dataset.tf) ? p.tfs.filter((t) => t !== b.dataset.tf) : [...p.tfs, b.dataset.tf]);
    else if (b.dataset.scope) save('kumeA.scope', b.dataset.scope);
    else return;
    this.draw();
  }

  private draw() {
    const on = alarmOn(), p = pick(), chip = (attr: string, text: string, sel: boolean) => `<button type="button" ${attr} aria-pressed="${sel}" class="${sel ? 'on' : ''}">${text}</button>`;
    this.btn.innerHTML = `🔥 Küme${on ? '' : ' 🔕'}`;
    this.btn.setAttribute('aria-pressed', String(on));
    const rung = alarmEvents().filter((e) => e.id === 'kume').slice(0, 4);
    this.body.innerHTML = `<div class="bg-h"><b>🔥 Likidasyon kümeleri</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <div class="cel-read km-read"></div>
      <button type="button" class="tg-power${on ? ' on' : ''}" aria-pressed="${on}">${on ? '🔔 ALARM AÇIK' : '🔕 ALARM KAPALI'}</button>
      <div class="tg-row">${chip('data-k="al"', '▲ AL', p.al)}${chip('data-k="sat"', '▼ SAT', p.sat)}<button type="button" data-k="map">🗺 Grafikte göster</button></div>
      <div class="tg-row">${TFS.map(([id, label]) => chip(`data-tf="${id}"`, label, p.tfs.includes(id))).join('')}</div>
      <div class="tg-row">${SCOPES.map(([id, label]) => chip(`data-scope="${id}"`, label, p.scope === id)).join('')}</div>
      <div class="bg-t">Son çalanlar</div>${rung.length ? rung.map((e) => `<div class="tg-last ${e.dir > 0 ? 'up' : 'down'}"><b>${e.text}</b><small>${ago(Date.now() - e.at)}</small></div>`).join('') : '<small>Henüz yok.</small>'}`;
    this.readKey = '';
    if (!this.menu.hidden) this.read();
  }

  private read() {
    const { symbol, tf, bars } = celNow, last = bars.at(-1), key = `${symbol}|${tf}|${last?.time}|${last?.close}`;
    if (key === this.readKey) return;
    this.readKey = key;
    const s = bars.length ? kumeSinyal(bars) : null;
    this.body.querySelector('.km-read')!.innerHTML = `<b class="cel-v">${name(symbol)} ${tfName(tf)}${s ? `: ${s.dir > 0 ? '▲ AL' : '▼ SAT'} (son mumda)` : ''}</b>${kumeTablo(last ? liqHedef(bars, tf) : null, px)}<small>Kümeler mumlardan hesaplanan tahmindir, borsanın verisi değildir. ${kumeGecmis(tf, 1)} ${kumeGecmis(tf, -1)} Yatırım tavsiyesi değildir.</small>`;
  }

  async scan() {
    if (this.running || !alarmOn()) return;
    this.running = true;
    const p = pick(), quick = this.turn++ % 5 !== 0, hits: Array<{ symbol: string; tf: string; s: KumeSinyal }> = [];
    for (const symbol of tgfSymbols(p.scope, this.open(), this.busiest(), quick)) for (const [tf, , seconds] of TFS.filter(([id]) => p.tfs.includes(id))) {
      try {
        const bars = (await candles(symbol, tf, 1000, true)).filter((b) => b.time + seconds <= Date.now() / 1000), last = bars.at(-1);
        if (!last || Date.now() / 1000 - last.time - seconds > FRESH) continue;
        const s = kumeSinyal(bars);
        if (!s || !(s.dir > 0 ? p.al : p.sat)) continue;
        const id = `${symbol}|${tf}|${s.dir}`;
        if (this.rung[id] === last.time) continue;
        this.rung[id] = last.time;
        hits.push({ symbol, tf, s });
      } catch {
        // tried again in a minute
      }
    }
    this.running = false;
    if (!hits.length) return;
    save('kumeA.rung', this.rung);
    for (const { symbol, tf, s } of hits.slice(0, 4)) this.show(symbol, tf, s);
    this.chime(hits[0].s.dir);
  }

  private show(symbol: string, tf: string, s: KumeSinyal) {
    const up = s.dir > 0, title = `🔥 Likidasyon kümesi ${up ? 'AL ▲' : 'SAT ▼'}: ${name(symbol)} ${tfName(tf)}`;
    const text = `Fiyat ${px(s.cluster)} ${up ? 'altındaki long' : 'üstündeki short'} kümesine gidip geri kapandı. Giriş ${px(s.entry)} · Stop ${px(s.stop)}${s.target ? ` · Karşı küme ${px(s.target)}` : ''}. ${kumeGecmis(tf, s.dir)}`;
    const toast = document.createElement('div');
    toast.className = `toast ${up ? 'up' : 'down'}`;
    toast.dataset.kume = `${symbol}|${tf}`;
    toast.setAttribute('role', 'alert');
    toast.innerHTML = `<b>${title}</b><span>${text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
    document.getElementById('toasts')?.prepend(toast);
    try {
      if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${title}`, { body: text, tag: `fettah-kume-${symbol}-${tf}` });
    } catch {
      // the card and the tune already said it
    }
  }

  private chime(dir: 1 | -1) {
    void playCustom(dir > 0 ? 'kume-al' : 'kume-sat').then((played) => {
      if (played) return;
      try { this.audio ??= new AudioContext(); void this.audio.resume(); playSoft(this.audio, dir); } catch { /* no audio available */ }
    });
  }
}
