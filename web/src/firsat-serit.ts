// The strip of "Günün fırsatları" right above the candles (18.12, user's request): the best candidates of the moment over the busiest
// futures coins on 1h, 4h and 1d. A tap opens the chart with entry, stop and targets drawn, and a card with the reasons.

import { logAlarm } from './alarm-log';
import { candles } from './api';
import { TRADFI } from './btc-signal';
import { playCustom } from './custom-sound';
import { STABLE } from './divalarm';
import { canliTeyit, firsatDurum, type Canli } from './firsat-canli';
import { GF_OLCUM } from './firsat-olcum';
import { pressure } from './flow';
import { focusSignal } from './focus-signal';
import { px } from './format';
import { firsatBul, GF_TFS, type Firsat, type GfTf } from './gunun-firsati';
import type { Bar } from './indicators';
import type { Market } from './market';
import { playSoft } from './melody';
import { load, save } from './storage';

const COINS = 30, SHOWN = 6;
const SEC: Record<GfTf, number> = { '1h': 3600, '4h': 14400, '1d': 86400 };
/** How many closed candles a candidate may be old. */
const AGE: Record<GfTf, number> = { '1h': 3, '4h': 2, '1d': 1 };
const AD: Record<GfTf, string> = { '1h': '1s', '4h': '4s', '1d': '1g' };
const name = (s: string) => s.replace(/USDT$/, '');
const tr = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')}`;
export interface Aday { symbol: string; tf: GfTf; f: Firsat; after: Bar[]; bars: Bar[]; also: GfTf[] }

export const gecmis = (tf: GfTf, dir: 1 | -1) => GF_OLCUM[tf][dir > 0 ? 'al' : 'sat'];
/** Best first by what the same kind earned in the past; one line per coin. */
export function sirala(all: Aday[]): Aday[] {
  const out: Aday[] = [], rank = (a: Aday) => gecmis(a.tf, a.f.dir).r + (a.f.oy.lehte - a.f.oy.karsi) / 1000;
  for (const a of [...all].sort((x, y) => rank(y) - rank(x))) {
    const has = out.find((o) => o.symbol === a.symbol);
    if (!has) out.push({ ...a, also: [] });
    else if (has.f.dir === a.f.dir && has.tf !== a.tf && !has.also.includes(a.tf)) has.also.push(a.tf);
  }
  return out;
}

export class FirsatSerit {
  private readonly market: Market;
  private readonly open: (symbol: string, tf: string) => void;
  private readonly strip = document.createElement('div');
  private readonly btn = document.createElement('button');
  private readonly card = document.createElement('div');
  private readonly found = new Map<string, Firsat | null>();
  private list: Aday[] = [];
  private at = 0;
  private done = 0;
  private total = 0;
  private running = false;
  private shownKey = '';
  private audio: AudioContext | null = null;
  private readonly rung = new Set<string>(load<string[]>('gf.rung', []));

  constructor(market: Market, open: (symbol: string, tf: string) => void) {
    this.market = market;
    this.open = open;
    const { strip, btn, card } = this;
    strip.id = 'gf-strip';
    card.className = 'bg-menu gf-card'; card.hidden = true;
    btn.type = 'button'; btn.id = 'gf-btn'; btn.className = 'btn ha-btn'; btn.title = 'Günün fırsatları: şeridi göster / gizle';
    document.getElementById('focus-btn')!.before(btn);
    document.querySelector('.chart-area')!.before(strip);
    document.body.append(card);
    btn.addEventListener('click', () => { save('gf.on', !this.on()); this.draw(); if (this.on()) void this.scan(); });
    strip.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!b) return;
      if (b.dataset.act === 'x') { save('gf.on', false); card.hidden = true; this.draw(); }
      else if (b.dataset.act === 'bell') {
        save('gf.alarm', !load('gf.alarm', false));
        if (load('gf.alarm', false)) { this.chime(1); if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); }
        this.draw();
      } else if (b.dataset.act === 'info') this.info(b);
      else if (b.dataset.i) void this.pick(this.list[+b.dataset.i]);
    });
    card.addEventListener('click', (e) => { e.stopPropagation(); if ((e.target as HTMLElement).closest('.bg-x')) card.hidden = true; });
    document.addEventListener('click', () => { card.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') card.hidden = true; });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    this.draw();
    setTimeout(() => void this.scan(), 45_000);
    setInterval(() => void this.scan(), 240_000);
    setInterval(() => this.draw(), 5000);
  }

  private on() { return load('gf.on', true); }
  private price(symbol: string) { return this.market.rows.get(symbol)?.price ?? 0; }

  async scan() {
    if (this.running || !this.on()) return;
    const coins = [...this.market.rows.values()].filter((r) => r.price > 0 && /USDT$/.test(r.symbol) && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, COINS).map((r) => r.symbol);
    if (!coins.length) return;
    this.running = true;
    this.total = coins.length * GF_TFS.length;
    this.done = 0;
    const all: Aday[] = [], used = new Set<string>();
    let failed = 0;
    for (const tf of GF_TFS) {
      const closed = async (s: string) => (await candles(s, tf, 1000) as Bar[]).filter((b) => b.time + SEC[tf] <= Date.now() / 1000);
      const btc = await closed('BTCUSDT').catch(() => []);
      for (const symbol of coins) {
        this.done++;
        try {
          const bars = await closed(symbol);
          for (let k = 1; k <= AGE[tf]; k++) {
            const seen = bars.slice(0, bars.length - k + 1), time = seen.at(-1)?.time, lead = btc.filter((b) => b.time <= (time ?? 0));
            // a coin whose candles stopped, or BTC a candle behind: wait for the next round
            if (!time || lead.at(-1)?.time !== time || Date.now() / 1000 - time > (AGE[tf] + 1) * SEC[tf]) continue;
            const key = `${symbol}|${tf}|${time}`;
            used.add(key);
            if (!this.found.has(key)) { this.found.set(key, firsatBul(seen, lead, tf)); await new Promise((r) => setTimeout(r)); }
            const f = this.found.get(key);
            if (!f) continue;
            if (gecmis(tf, f.dir).ok) all.push({ symbol, tf, f, after: bars.slice(bars.length - k + 1), bars: seen.slice(-400), also: [] });
            break;
          }
        } catch {
          failed++;
        }
      }
    }
    for (const key of this.found.keys()) if (!used.has(key)) this.found.delete(key);
    this.running = false;
    // more than half did not load: the old list says more than a hole-ridden new one
    if (failed * 2 < this.total) { this.list = sirala(all); this.at = Date.now(); this.alarm(); }
    this.shownKey = '';
    this.draw();
  }

  private live() { return this.list.map((a, i) => ({ a, i, price: this.price(a.symbol) })).filter(({ a, price }) => price > 0 && firsatDurum(a.f, a.after, price) !== 'bitti'); }

  private draw() {
    const on = this.on(), all = on ? this.live() : [], fresh = all.filter(({ a, price }) => firsatDurum(a.f, a.after, price) === 'taze'), gone = all.length - fresh.length;
    this.strip.hidden = !on;
    const bell = load('gf.alarm', false), wait = !this.at ? (this.running ? `Taranıyor ${this.done}/${this.total}…` : 'Tarama birazdan başlıyor…') : '';
    const key = JSON.stringify([on, bell, wait, gone, this.at, fresh.map(({ i, price }) => [i, price])]);
    if (key === this.shownKey) return;
    this.shownKey = key;
    this.btn.innerHTML = `🎯${fresh.length ? ` <b>${fresh.length}</b>` : ''}`;
    this.btn.setAttribute('aria-pressed', String(on));
    // needed only to bring the strip back; the bar is full
    this.btn.hidden = on;
    const ups = fresh.filter(({ a }) => a.f.dir > 0).length, one = fresh.length >= 3 && (ups === 0 || ups === fresh.length);
    this.strip.innerHTML = `<button type="button" class="gf-title" data-act="info" title="Nasıl seçiliyor?">🎯 Günün fırsatları</button><div class="gf-list">${
      fresh.slice(0, SHOWN).map(({ a, i, price }) => `<button type="button" class="gf-chip ${a.f.dir > 0 ? 'up' : 'down'}" data-i="${i}" title="Grafikte aç, nedenlerini gör"><b>${a.f.dir > 0 ? '▲' : '▼'} ${name(a.symbol)}</b><span>${[a.tf, ...a.also].map((t) => AD[t]).join('+')}</span><em>${px(price)}</em></button>`).join('')
      || `<span class="gf-empty">${wait || 'Şu an kurala uyan ve girişi kaçmamış aday yok. Beklemek de bir karardır.'}</span>`}${
      fresh.length > SHOWN ? `<span class="gf-more">+${fresh.length - SHOWN}</span>` : ''}${one ? '<span class="gf-more" title="Coinler birlikte hareket eder">⚠ hepsi aynı yön: tek işlem sayın</span>' : ''}${gone ? `<span class="gf-more">${gone} adayın girişi kaçtı</span>` : ''}</div>
      <button type="button" class="gf-i" data-act="bell" aria-pressed="${bell}" title="Yeni aday çıkınca ses ve uyarı">${bell ? '🔔' : '🔕'}</button><button type="button" class="gf-i" data-act="x" aria-label="Şeridi gizle" title="Şeridi gizle (üstteki 🎯 geri getirir)">×</button>`;
  }

  private place(near: Element, html: string) {
    this.card.innerHTML = html;
    this.card.hidden = false;
    const r = near.getBoundingClientRect();
    this.card.style.top = `${r.bottom + 6}px`;
    this.card.style.maxHeight = `${Math.max(200, innerHeight - r.bottom - 16)}px`;
    this.card.style.left = `${Math.max(8, Math.min(r.left, innerWidth - this.card.offsetWidth - 8))}px`;
    this.card.style.right = 'auto';
  }

  private info(near: Element) {
    const row = (tf: GfTf, dir: 1 | -1) => { const m = gecmis(tf, dir); return `<tr><th>${AD[tf]} ${dir > 0 ? '▲ AL' : '▼ SAT'}</th><td>${m.n}</td><td>%${m.hit}</td><td class="${m.r > 0 ? 'up' : 'down'}">${tr(m.r)}R</td><td>${m.ok ? 'gösterilir' : 'gösterilmez'}</td></tr>`; };
    this.place(near, `<div class="bg-h"><b>🎯 Nasıl seçiliyor?</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <p>En hacimli ${COINS} vadeli coin 1s, 4s ve 1g grafikte, 4 dakikada bir taranır.</p>
      <p><b>1s ve 4s:</b> coinin ana trendi, BTC trendi, üst zaman dilimi ve ICT yapısı aynı yönde olacak; 13 yöntemden biri son mumda, en az ikisi son 6 mumda işaret verecek. <b>1g:</b> RSI 7, CHoCH, Ichimoku, dalga sonu ya da RSI trend kırılımı işaret verecek, son 6 mumda en az 3 yöntem aynı yönde olacak.</p>
      <table><tr><th>Geçmiş</th><td>işlem</td><td>kârlı</td><td>ortalama</td><td></td></tr>${GF_TFS.flatMap((tf) => [row(tf, 1), row(tf, -1)]).join('')}</table>
      <p>⚠ 1s ve 4s grafikte AL tarafı geçmişte tutmadı, orada yalnız SAT gösterilir; AL yalnız günlükte. SAT ölçümü büyük ölçüde düşen piyasadan geliyor (1s: 81 gün); yükselişte zayıflayabilir.</p>
      <p><small>24 coin, masraf dahil, stop 1,5 ATR, hedef 2R, en çok 48 mum. Kural bu verinin kendisinden seçildi: canlıda daha zayıf olabilir. Duvar, ısı haritası, alıcı, fonlama ve açık pozisyonun geçmişi yok; yalnız bilgi olarak yazılır. 5-30 dakikada tutarlı sonuç çıkmadığı için taranmaz. Yatırım tavsiyesi değildir.</small></p>`);
  }

  private async pick(a: Aday | undefined) {
    if (!a) return;
    const { f, symbol, tf } = a;
    this.open(symbol, tf);
    focusSignal({ time: f.time, close: f.entry, dir: f.dir, label: '🎯 Fırsat', entry: f.entry, stop: f.stop, targets: [f.h1, f.target] }, []);
    const m = gecmis(tf, f.dir), row = this.market.rows.get(symbol), chip = () => this.strip.querySelector(`[data-i="${this.list.indexOf(a)}"]`) ?? this.strip, pc = (v: number) => `%${(Math.abs(v / f.entry - 1) * 100).toFixed(1)}`;
    const html = (live: Canli[] | null) => {
      const good = live?.filter((c) => c.ok > 0).length ?? 0, bad = live?.filter((c) => c.ok < 0).length ?? 0;
      return `<div class="bg-h"><b class="${f.dir > 0 ? 'gf-up' : 'gf-down'}">${f.dir > 0 ? '▲ AL adayı' : '▼ SAT adayı'}: ${name(symbol)} ${AD[tf]}</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
        <div class="gf-plan"><div>Giriş<b>${px(f.entry)}</b><small>şimdi ${px(this.price(symbol))}</small></div><div class="down">Stop<b>${px(f.stop)}</b><small>${pc(f.stop)}</small></div><div class="up">Hedef 1<b>${px(f.h1)}</b><small>${pc(f.h1)}</small></div><div class="up">Hedef 2<b>${px(f.target)}</b><small>${pc(f.target)}</small></div></div>
        <p><b>Son mumda:</b> ${f.tetik.join(', ')}</p><p><b>Son 6 mumda aynı yönde:</b> ${f.yakin.join(', ')}</p>
        ${tf === '1d' ? '' : '<p><b>Dört yön de uyumlu:</b> coin trendi, BTC, üst zaman, ICT yapısı</p>'}${a.also.length ? `<p><b>Ayrıca:</b> ${a.also.map((t) => AD[t]).join(', ')} grafikte de aday</p>` : ''}
        <div class="bg-t">Şu anki durum${live ? ` · ${good} lehte, ${bad} karşı` : ''}</div>${live ? live.map((c) => `<div class="gf-live ${c.ok > 0 ? 'up' : c.ok < 0 ? 'down' : ''}">${c.ok > 0 ? '✓' : c.ok < 0 ? '✗' : '•'} ${c.text}</div>`).join('') : '<small>Alıcılar ve duvarlar okunuyor…</small>'}
        ${live && bad > good ? '<p class="gf-warn">⚠ Anlık veriler bu adayı desteklemiyor, acele etmeyin.</p>' : ''}
        <p><small>Geçmişte bu türden ${m.n} adayın %${m.hit}'i kârlı kapandı, işlem başına ortalama ${tr(m.r)}R (masraf dahil). Yani ${m.hit < 50 ? 'çoğu tek tek kaybeder; stop şarttır' : 'garanti değildir'}. Yatırım tavsiyesi değildir.</small></p>`;
    };
    this.place(chip(), html(null));
    const buyers = await pressure(symbol, tf).then((p) => p.hour).catch(() => null);
    // another candidate or a closed card meanwhile
    if (this.card.hidden || !this.card.querySelector('.bg-h b')?.textContent?.includes(`${name(symbol)} ${AD[tf]}`)) return;
    this.place(chip(), html(canliTeyit(f, { price: this.price(symbol) || f.entry, walls: this.market.wallsFor(symbol), buyers, funding: row?.funding ?? null, oi15: row?.oiCh15m ?? null, bars: a.bars }, px)));
  }

  private alarm() {
    const first = !this.rung.size, news = this.list.filter((a) => { const p = this.price(a.symbol); return !this.rung.has(`${a.symbol}|${a.tf}|${a.f.time}`) && p > 0 && firsatDurum(a.f, a.after, p) === 'taze'; });
    for (const a of news) this.rung.add(`${a.symbol}|${a.tf}|${a.f.time}`);
    save('gf.rung', [...this.rung].slice(-300));
    // the first round only learns what is already on the strip
    if (first || !news.length || !load('gf.alarm', false)) return;
    const box = document.getElementById('toasts');
    for (const a of news.slice(0, 3)) {
      const title = `🎯 Günün fırsatı ${a.f.dir > 0 ? 'AL ▲' : 'SAT ▼'}: ${name(a.symbol)} ${AD[a.tf]}`, m = gecmis(a.tf, a.f.dir), text = `Giriş ${px(a.f.entry)} · Stop ${px(a.f.stop)} · Hedef ${px(a.f.h1)}, ${px(a.f.target)}. ${a.f.yakin.join(', ')}. Geçmişte %${m.hit} kârlı, ortalama ${tr(m.r)}R.`;
      const toast = document.createElement('div');
      toast.className = `toast ${a.f.dir > 0 ? 'up' : 'down'}`;
      toast.dataset.gf = `${a.symbol}|${a.tf}`;
      toast.setAttribute('role', 'alert');
      toast.innerHTML = `<b>${title}</b><span>${text}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      if (box) box.prepend(toast); else logAlarm('gf', { text: title, detail: text, dir: a.f.dir, symbol: a.symbol, tf: a.tf });
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${title}`, { body: text, tag: `fettah-gf-${a.symbol}-${a.tf}` });
      } catch {
        // the card and the tune already said it
      }
    }
    this.chime(news[0].f.dir);
  }

  private chime(dir: 1 | -1) {
    void playCustom('gf').then((played) => {
      if (played) return;
      try { this.audio ??= new AudioContext(); void this.audio.resume(); playSoft(this.audio, dir); } catch { /* no audio available */ }
    });
  }
}
