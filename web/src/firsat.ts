// "Fırsatlar" view (16.12, user's request): scans the most traded pairs on four timeframes with the
// opportunity score (Fib pullback + MACD + RSI + BTC trend), rings for new strong ones, and keeps a
// list of positions the user chose to follow: price against stop and targets, alarm on each hit.
// Pulse places no orders; a "position" here is only a watch list entry.

import { candles } from './api';
import type { Market } from './market';
import { load, save } from './storage';
import { btcTrend } from './wave3';
import { OPP, opportunity, pnl, step, type Opportunity, type Position } from './opportunity';
import { playMelody } from './melody';
import { mountSoundPicker, playCustom } from './custom-sound';
import { setupFlash } from './setup-fx';
import { riskFor } from './risk';
import { positionSize } from './opportunity';
import { dayKey } from './daily-goal';
import { pressure, pressureBar } from './flow';

export const FR_TFS = ['15m', '1h', '4h', '1d'] as const;
type Tf = (typeof FR_TFS)[number];
const TF_LABEL: Record<Tf, string> = { '15m': '15dk', '1h': '1s', '4h': '4s', '1d': '1g' };
/** how long a trade on that timeframe usually lasts */
const HORIZON: Record<Tf, string> = { '15m': 'birkaç saat', '1h': 'gün içi – 1-2 gün', '4h': 'birkaç gün', '1d': '1-3 hafta' };

interface Hit extends Opportunity { symbol: string; tf: Tf }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));
const coin = (s: string) => s.replace(/USDT$/, '');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class FirsatView {
  private readonly el = (id: string) => document.getElementById(id)!;
  private readonly body = this.el('fr-body');
  private readonly posBody = this.el('fr-pos');
  private readonly meta = this.el('fr-meta');
  private readonly tfBar = this.el('fr-tfs');
  private readonly countSel = this.el('fr-count') as HTMLSelectElement;
  private readonly runBtn = this.el('fr-run') as HTMLButtonElement;
  private readonly alarmBtn = this.el('fr-alarm') as HTMLButtonElement;
  private hits: Hit[] = [];
  private filter: Tf | 'all' | 'day' = load('fr.tf', 'all');
  private minScore: number = load('fr.min', OPP.minScore);
  /** least move to TP1 in percent (user: at least 1% profit) and the risk per trade for the size */
  private minTp: number = load('fr.minTp', 1);
  private riskPct: number = load('fr.risk', 1);
  private alarm: boolean = load('fr.alarm', true);
  private seen = new Set<string>(load<string[]>('fr.seen', []));
  private learning = load<string[] | null>('fr.seen', null) === null;
  private positions: Position[] = load<Position[]>('fr.positions', []);
  private running = false;
  private lastRun = 0;
  private audio: AudioContext | null = null;
  private paintQueued = false;

  private readonly market: Market;
  private readonly open: (symbol: string, tf: string) => void;

  constructor(market: Market, open: (symbol: string, tf: string) => void) {
    this.market = market;
    this.open = open;
    setTimeout(() => void this.scan(), 25_000);
    setInterval(() => void this.scan(), 10 * 60_000);
    mountSoundPicker(this.alarmBtn, 'fr', () => this.chime(1));
    this.alarmBtn.addEventListener('click', () => {
      this.alarm = !this.alarm;
      save('fr.alarm', this.alarm);
      if (this.alarm) {
        this.audio ??= new AudioContext();
        void this.audio.resume();
        this.chime(1);
        setupFlash('Fırsat alarmı açık', `puanı ${OPP.strong} ve üstü yeni bir fırsat çıkınca ve takip ettiğin pozisyon hedefe ya da stopa değince haber vereceğim`, 1, 'romance', '💡 Fırsatlar');
      }
      this.paintAlarm();
    });
    this.paintAlarm();
    this.countSel.value = String(load('fr.count', 30));
    this.countSel.addEventListener('change', () => save('fr.count', Number(this.countSel.value)));
    const minSel = this.el('fr-min') as HTMLSelectElement;
    minSel.value = String(this.minScore);
    minSel.addEventListener('change', () => { this.minScore = Number(minSel.value); save('fr.min', this.minScore); this.render(); });
    const tpSel = this.el('fr-mintp') as HTMLSelectElement;
    tpSel.value = String(this.minTp);
    tpSel.addEventListener('change', () => { this.minTp = Number(tpSel.value); save('fr.minTp', this.minTp); this.render(); });
    const riskIn = this.el('fr-risk') as HTMLInputElement;
    riskIn.value = String(this.riskPct);
    riskIn.addEventListener('change', () => { this.riskPct = Math.min(100, Math.max(0.1, Number(riskIn.value.replace(',', '.')) || 1)); riskIn.value = String(this.riskPct); save('fr.risk', this.riskPct); this.render(); });
    this.runBtn.addEventListener('click', () => void this.scan());
    this.tfBar.innerHTML = ['all', 'day', ...FR_TFS].map((tf) => `<button type="button" data-tf="${tf}"${tf === 'day' ? ' title="15dk ve 1s: gün içinde sonuçlanması beklenenler"' : ''}>${tf === 'all' ? 'Tümü' : tf === 'day' ? 'Gün içi' : TF_LABEL[tf as Tf]}</button>`).join('');
    this.tfBar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tf]');
      if (!b) return;
      this.filter = b.dataset.tf as Tf | 'all';
      save('fr.tf', this.filter);
      this.render();
    });
    this.body.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const row = t.closest<HTMLElement>('tr[data-i]');
      if (!row) return;
      const h = this.visible()[Number(row.dataset.i)];
      if (!h) return;
      if (t.closest('.fr-follow')) this.follow(h);
      else this.open(h.symbol, h.tf);
    });
    this.posBody.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const row = t.closest<HTMLElement>('tr[data-id]');
      if (!row) return;
      if (t.closest('.fr-del')) {
        this.positions = this.positions.filter((p) => p.id !== row.dataset.id);
        this.savePositions();
        this.renderPositions();
      } else {
        const p = this.positions.find((x) => x.id === row.dataset.id);
        if (p) this.open(p.symbol, p.tf);
      }
    });
    (this.el('fr-add') as HTMLFormElement).addEventListener('submit', (e) => { e.preventDefault(); this.addManual(); });
    // every price tick moves the followed positions
    market.delta.on(() => this.tick());
    market.snapshot.on(() => this.tick());
    this.render();
    this.renderPositions();
  }

  /** for the Risk view */
  currentHits(): Hit[] { return this.hits; }
  ensureScan() { if (!this.lastRun) void this.scan(); }
  allPositions(): Position[] { return this.positions; }
  /** set by the Risk view: true while today's loss limit is reached */
  limitReached: () => boolean = () => false;
  openPositions(): Position[] { return this.positions.filter((p) => p.status === 'açık'); }

  setActive(on: boolean) {
    if (on && !this.lastRun) void this.scan();
    if (on) this.renderPositions();
  }

  private paintAlarm() {
    this.alarmBtn.textContent = this.alarm ? '🔔 Alarm açık' : '🔕 Alarm kapalı';
    this.alarmBtn.setAttribute('aria-pressed', String(this.alarm));
  }

  private chime(dir: number) {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
      const audio = this.audio;
      void playCustom('fr').then((played) => { if (!played) playMelody(audio, dir); });
    } catch {
      // no audio
    }
  }

  private toast(text: string, detail: string, dir: number, symbol: string) {
    const toasts = document.getElementById('toasts');
    if (toasts) {
      const t = document.createElement('div');
      t.className = `toast ${dir > 0 ? 'up' : 'down'}`;
      t.dataset.sym = symbol;
      t.setAttribute('role', 'alert');
      t.innerHTML = `<b>${esc(text)}</b><span>${esc(detail)}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(t);
    }
    try {
      if ('Notification' in window && Notification.permission === 'granted') new Notification(`Pulse · ${text}`, { body: detail, tag: `pulse-fr-${symbol}-${text}` });
    } catch {
      // the toast said it
    }
  }

  private symbols(): string[] {
    const n = Number(this.countSel.value) || 30;
    return [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, n).map((r) => r.symbol);
  }

  async scan() {
    if (this.running) return;
    const symbols = this.symbols();
    if (!symbols.length) {
      this.meta.textContent = 'Piyasa verisi bekleniyor…';
      setTimeout(() => void this.scan(), 5_000);
      return;
    }
    this.running = true;
    this.runBtn.disabled = true;
    const btc: Partial<Record<Tf, 1 | -1 | 0>> = {};
    await Promise.all(FR_TFS.map(async (tf) => {
      try { btc[tf] = btcTrend((await candles('BTCUSDT', tf, 300)).slice(0, -1)); } catch { btc[tf] = 0; }
    }));
    const jobs = symbols.flatMap((symbol) => FR_TFS.map((tf) => ({ symbol, tf })));
    const found: Hit[] = [];
    let done = 0, failed = 0;
    for (let i = 0; i < jobs.length; i += 6) {
      await Promise.all(jobs.slice(i, i + 6).map(async ({ symbol, tf }) => {
        try {
          const o = opportunity((await candles(symbol, tf, 300)).slice(0, -1), btc[tf] ?? 0);
          if (o && o.score >= OPP.minScore && o.rr >= OPP.minRr) found.push({ symbol, tf, ...o });
        } catch {
          failed++;
        }
        done++;
      }));
      this.meta.textContent = `Taranıyor… ${done}/${jobs.length} · ${found.length} fırsat`;
      await sleep(300);
    }
    this.hits = found.sort((a, b) => b.score - a.score || b.rr - a.rr);
    this.lastRun = Date.now();
    if (failed < jobs.length / 2) this.notify(found.filter((h) => h.score >= OPP.strong));
    this.running = false;
    this.runBtn.disabled = false;
    this.render(failed, btc);
  }

  private notify(strong: Hit[]) {
    const key = (h: Hit) => `${h.symbol}|${h.tf}|${h.dir}`;
    const fresh = strong.filter((h) => !this.seen.has(key(h)));
    this.seen = new Set(strong.map(key));
    save('fr.seen', [...this.seen]);
    if (this.learning) { this.learning = false; return; }
    if (!fresh.length || !this.alarm) return;
    for (const h of fresh.slice(0, 5)) {
      this.toast(`Fırsat ${h.score}: ${coin(h.symbol)} ${TF_LABEL[h.tf]} ${h.dir > 0 ? '▲ AL' : '▼ SAT'}`,
        `giriş ${fmt(h.entry)} · stop ${fmt(h.stop)} · TP1 ${fmt(h.targets[0])} · R/R ${h.rr}`, h.dir, h.symbol);
    }
    const h = fresh[0];
    setupFlash(`${coin(h.symbol)} · ${TF_LABEL[h.tf]} · ${h.dir > 0 ? '▲ AL' : '▼ SAT'}${fresh.length > 1 ? ` <small>+${fresh.length - 1} daha</small>` : ''}`,
      `puan ${h.score} · giriş ${fmt(h.entry)} · stop ${fmt(h.stop)} · TP1 ${fmt(h.targets[0])}`, h.dir, 'romance', '💡 Yeni işlem fırsatı');
    this.chime(h.dir);
  }

  private visible(): Hit[] {
    const tp1 = (h: Hit) => (Math.abs(h.targets[0] - h.entry) / h.entry) * 100;
    return this.hits.filter((h) => (this.filter === 'all' || h.tf === this.filter || (this.filter === 'day' && (h.tf === '15m' || h.tf === '1h')))
      && h.score >= this.minScore && tp1(h) >= this.minTp);
  }

  private render(failed = 0, btc?: Partial<Record<Tf, 1 | -1 | 0>>) {
    this.tfBar.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tf === this.filter)));
    if (this.lastRun) {
      const time = new Date(this.lastRun).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      const trend = btc ? ` · BTC: ${FR_TFS.map((tf) => `${TF_LABEL[tf]} ${btc[tf] === 1 ? '▲' : btc[tf] === -1 ? '▼' : '–'}`).join(' ')}` : '';
      this.meta.textContent = `${this.symbols().length} coin × 4 zaman dilimi · ${this.hits.length} fırsat · son tarama ${time}${trend}${failed ? ` · ${failed} istek alınamadı` : ''}`;
    } else if (!this.running) this.meta.textContent = 'Tarama birazdan başlayacak';
    const list = this.visible();
    if (!list.length) {
      this.body.innerHTML = `<tr><td colspan="14" class="w3-empty">${this.lastRun ? 'Bu filtrede fırsat yok.' : 'Tarama başlıyor…'}</td></tr>`;
      return;
    }
    this.body.innerHTML = list.map((h, i) => `
      <tr data-i="${i}" class="${h.score >= OPP.strong ? 'fr-strong' : ''}">
        <td class="w3-sym">${coin(h.symbol)}</td>
        <td>${TF_LABEL[h.tf]}<div class="fr-hz">${HORIZON[h.tf]}</div></td>
        <td><span class="w3-dir ${h.dir > 0 ? 'up' : 'down'}">${h.dir > 0 ? '▲ AL' : '▼ SAT'}</span></td>
        <td class="num"><span class="fr-score">${h.score}</span></td>
        <td class="fr-press" data-sym="${h.symbol}">${this.pressHtml.get(h.symbol) ?? '<span class="pf-bar none">…</span>'}</td>
        <td class="fr-why">${h.reasons.map((r) => `<span>${esc(r)}</span>`).join('')}${this.riskChip(h)}</td>
        <td class="num">${fmt(h.entry)}</td>
        <td class="num w3-inv">${fmt(h.stop)}</td>
        <td class="num w3-tgt">${fmt(h.targets[0])}</td>
        <td class="num w3-tgt">${fmt(h.targets[1])}</td>
        <td class="num w3-tgt">${fmt(h.targets[2])}</td>
        <td class="num">${h.rr.toFixed(2)}</td>
        <td class="num fr-size">${this.sizeCell(h)}</td>
        <td><button type="button" class="fr-follow">＋ Takip et</button></td>
      </tr>`).join('');
    void this.fillPressure(list.map((h) => h.symbol));
  }

  /** alıcı baskısı of the last hour per listed coin, refreshed with the table (60 s cache) */
  private pressHtml = new Map<string, string>();
  private async fillPressure(symbols: string[]) {
    for (const sym of [...new Set(symbols)]) {
      const p = await pressure(sym, '5m').catch(() => ({ candle: null, hour: null }));
      this.pressHtml.set(sym, pressureBar(p.hour));
      this.body.querySelectorAll<HTMLElement>(`td.fr-press[data-sym="${sym}"]`).forEach((td) => { td.innerHTML = this.pressHtml.get(sym)!; });
    }
  }

  private riskChip(h: Hit): string {
    const row = this.market.rows.get(h.symbol);
    if (!row) return '';
    const r = riskFor(h.dir, row, (Math.abs(h.entry - h.stop) / h.entry) * 100);
    if (r.level === 'Düşük') return '';
    return `<span class="fr-risk ${r.level === 'Yüksek' ? 'high' : 'mid'}" title="${esc(r.warnings.map((w) => w.text).join(' · '))}">⚠ Risk ${r.level}</span>`;
  }

  private stake(): number { return load('rk.capital', 1100) * load('rk.leverage', 1); }

  /** the size at the user's risk per trade, with what the stop and TP1 do in USDT */
  private sized(h: Hit) {
    return positionSize(load('rk.capital', 1100), load('rk.leverage', 1), this.riskPct, h.entry, h.stop);
  }
  private sizeCell(h: Hit): string {
    const z = this.sized(h);
    const tp = (z.size * Math.abs(h.targets[0] - h.entry)) / h.entry;
    return `<b>${z.size.toFixed(0)} USDT</b><div class="fr-down">stop −${z.loss.toFixed(1)}</div><div class="fr-up">TP1 +${tp.toFixed(1)} (%${((Math.abs(h.targets[0] - h.entry) / h.entry) * 100).toFixed(1)})</div>${z.capped ? '<div class="fr-hz">kasa sınırında</div>' : ''}`;
  }

  private follow(h: Hit) {
    if (this.limitReached() && !confirm('Bugünkü zarar limitine ulaştın. Yine de bu pozisyonu takibe almak istiyor musun?')) return;
    this.positions.unshift({
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, symbol: h.symbol, tf: h.tf, dir: h.dir,
      entry: this.market.rows.get(h.symbol)?.price || h.entry, stop: h.stop, stop0: h.stop, targets: [...h.targets],
      hit: h.targets.map(() => false), at: Date.now(), status: 'açık', stake: this.sized(h).size,
    });
    this.positions[0].dayRef = { day: dayKey(Date.now()), price: this.positions[0].entry };
    this.savePositions();
    this.renderPositions();
  }

  private addManual() {
    const v = (id: string) => (this.el(id) as HTMLInputElement).value.trim();
    // accepts BTC, BTCUSDT, BTC/USDT, BTCUSDT.P (TradingView) and BTCUSDTPERP
    let symbol = v('fr-a-sym').toUpperCase().replace(/\.P$|PERP$/, '').replace(/[^A-Z0-9]/g, '');
    if (symbol && !symbol.endsWith('USDT')) symbol += 'USDT';
    const dir = v('fr-a-dir') === '-1' ? -1 : 1;
    const num = (id: string) => Number(v(id).replace(',', '.'));
    const entry = num('fr-a-entry') || this.market.rows.get(symbol)?.price || 0;
    const stop = num('fr-a-stop');
    const targets = ['fr-a-tp1', 'fr-a-tp2', 'fr-a-tp3'].map(num).filter((x) => x > 0);
    const err = this.el('fr-a-err');
    if (!this.market.rows.has(symbol)) { err.textContent = `${symbol} bulunamadı: coin kutusuna yalnızca adını yaz, örneğin BTC.`; return; }
    if (!(entry > 0) || !(stop > 0) || !targets.length) { err.textContent = 'Giriş, stop ve en az bir hedef gerekli.'; return; }
    if ((entry - stop) * dir <= 0 || targets.some((t) => (t - entry) * dir <= 0)) { err.textContent = 'Stop girişin, hedefler girişin öbür tarafında olmalı.'; return; }
    const now = this.market.rows.get(symbol)!.price;
    if ((now - stop) * dir <= 0) { err.textContent = `Fiyat (${fmt(now)}) zaten stopun öbür tarafında: stopu ${dir > 0 ? 'şimdiki fiyatın altına' : 'şimdiki fiyatın üstüne'} koy.`; return; }
    err.textContent = '';
    // an older position: today counts only from the price now, not from its entry
    this.positions.unshift({ id: Date.now().toString(36), symbol, tf: '1h', dir, entry, stop, stop0: stop, targets, hit: targets.map(() => false), at: Date.now(), status: 'açık', stake: this.stake(), dayRef: { day: dayKey(Date.now()), price: now } });
    (this.el('fr-add') as HTMLFormElement).reset();
    this.savePositions();
    this.renderPositions();
  }

  private savePositions() { save('fr.positions', this.positions.slice(0, 50)); }

  private tick() {
    let changed = false;
    for (const p of this.positions) {
      if (p.status !== 'açık') continue;
      const price = this.market.rows.get(p.symbol)?.price;
      if (!price) continue;
      const today = dayKey(Date.now());
      if (!p.dayRef || p.dayRef.day !== today) { p.dayRef = { day: today, price }; changed = true; }
      for (const ev of step(p, price)) {
        changed = true;
        if (!this.alarm) continue;
        const r = pnl(p, ev.kind === 'stop' ? p.exit! : price);
        const even = (p.status as Position['status']) === 'başa baş';
        const text = ev.kind === 'tp'
          ? `🎯 ${coin(p.symbol)} TP${ev.n} geldi${ev.n === 1 ? ' · stop girişe çekildi' : ''}`
          : `${even ? '⚖ ' : '⛔ '}${coin(p.symbol)} ${even ? 'başa baş kapandı' : 'stop oldu'}`;
        this.toast(text, `${p.dir > 0 ? 'AL' : 'SAT'} · giriş ${fmt(p.entry)} · fiyat ${fmt(price)} · ${r.pct >= 0 ? '+' : ''}${r.pct.toFixed(2)}% · ${r.r.toFixed(2)}R`, ev.kind === 'tp' ? p.dir : -p.dir, p.symbol);
        this.chime(ev.kind === 'tp' ? 1 : -1);
      }
    }
    if (changed) this.savePositions();
    // repaint at most a few times a second
    if (!this.paintQueued && document.body.dataset.view === 'firsat') {
      this.paintQueued = true;
      setTimeout(() => { this.paintQueued = false; this.renderPositions(); }, 1000);
    }
  }

  private renderPositions() {
    if (!this.positions.length) {
      this.posBody.innerHTML = '<tr><td colspan="11" class="w3-empty">Takip ettiğin pozisyon yok. Yukarıdaki listeden “＋ Takip et”e bas ya da aşağıdan elle ekle.</td></tr>';
      return;
    }
    this.posBody.innerHTML = this.positions.map((p) => {
      const price = p.status === 'açık' ? this.market.rows.get(p.symbol)?.price ?? p.entry : p.exit ?? p.entry;
      const r = pnl(p, price);
      const cls = r.pct >= 0 ? 'up' : 'down';
      return `<tr data-id="${p.id}" class="fr-st-${p.status === 'açık' ? 'open' : 'done'}">
        <td class="w3-sym">${coin(p.symbol)}</td>
        <td>${TF_LABEL[p.tf as Tf] ?? p.tf}</td>
        <td><span class="w3-dir ${p.dir > 0 ? 'up' : 'down'}">${p.dir > 0 ? '▲ AL' : '▼ SAT'}</span></td>
        <td class="num">${fmt(p.entry)}</td>
        <td class="num">${fmt(price)}</td>
        <td class="num fr-${cls}">${r.pct >= 0 ? '+' : ''}${r.pct.toFixed(2)}%</td>
        <td class="num fr-${cls}">${r.r >= 0 ? '+' : ''}${r.r.toFixed(2)}R</td>
        <td class="num w3-inv">${fmt(p.stop)}${p.stop === p.entry ? ' <small>(giriş)</small>' : ''}</td>
        <td class="num">${p.targets.map((t, n) => `<span class="fr-tp ${p.hit[n] ? 'ok' : ''}">${p.hit[n] ? '✓' : ''}${fmt(t)}</span>`).join(' ')}</td>
        <td><span class="fr-status">${p.status}</span><div class="fr-hz">${new Date(p.at).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div></td>
        <td><button type="button" class="fr-del" title="Listeden kaldır">×</button></td>
      </tr>`;
    }).join('');
  }
}
