// "RSI Tarama" page (17.12, user's request, separate from Formasyon Avcısı): top-volume coins × 15m/1h/4h/1d,
// RSI 14 value and zone, the move back out of an extreme on the last closed candle (≤30 → above 30 = AL, ≥70 → under
// 70 = SAT) and the newest RSI divergence (divalarm.latestDivergence, ≤5 candles, MACD ✓/✗). BTC trend per TF is
// shown. Background scan every 5 min; an exit from an extreme on 1h/4h/1d that agrees with BTC rings once.

import { candles } from './api';
import { latestDivergence, type DivInfo } from './divalarm';
import { atr, rsi, sma, type Bar } from './indicators';
import type { Market } from './market';
import { playMelody } from './melody';
import { olcumHtml } from './olcum';
import { load, save } from './storage';
import { btcTrend } from './wave3';
import { TRADFI } from './btc-signal';

export const RS_TFS = ['15m', '1h', '4h', '1d'] as const;
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s', '1d': '1g' };
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD|XAU|XAG|PAXG)USDT$/;

export interface RsiRead { rsi: number; prev: number; zone: 'satım' | 'alım' | 'nötr'; exit: 1 | -1 | 0; div: DivInfo | null; r2: number | null; r2sig: 1 | -1 | 0; entry: number; stop: number; target: number }

/** RSI read of closed candles: value, zone (≤30 / ≥70), exit from an extreme on the last candle, divergence ≤5 candles old */
export function rsiRead(bars: Bar[]): RsiRead | null {
  const r = rsi(bars.map((b) => b.close), 14);
  const now = r.at(-1), prev = r.at(-2);
  if (now == null || prev == null) return null;
  const exit = prev <= 30 && now > 30 ? 1 : prev >= 70 && now < 70 ? -1 : 0;
  const d = latestDivergence(bars);
  // RSI-2 pullback (same rule as the chart's rsi2Strategy): above SMA200 and RSI(2) < 10 → long; below and > 90 → short.
  // Signal only on the candle the condition starts; plan stop 2.2 ATR, target 1.4 ATR.
  const c = bars.map((b) => b.close), r2 = rsi(c, 2), t = sma(c, 200), a = atr(bars, 14);
  const cond = (i: number) => (r2[i] == null || t[i] == null ? 0 : c[i] > t[i]! && r2[i]! < 10 ? 1 : c[i] < t[i]! && r2[i]! > 90 ? -1 : 0);
  const n = c.length - 1, now2 = cond(n), r2sig = now2 && cond(n - 1) !== now2 ? now2 : 0;
  const at = a[n] ?? 0, entry = c[n];
  return { rsi: now, prev, zone: now <= 30 ? 'satım' : now >= 70 ? 'alım' : 'nötr', exit, div: d && d.ago <= 5 ? d : null, r2: r2[n], r2sig, entry, stop: entry - (r2sig || 1) * 2.2 * at, target: entry + (r2sig || 1) * 1.4 * at };
}

type Cell = RsiRead | 'err' | undefined;
export class RsiScanView {
  private readonly el = document.querySelector<HTMLElement>('section.rs')!;
  private active = false;
  private running = false;
  private data = new Map<string, Record<string, Cell>>();
  private btc: Record<string, number> = {};
  private at = 0;
  private seen = new Set(load<string[]>('rs.seen', []));
  private learning = load<string[] | null>('rs.seen', null) === null;
  private audio: AudioContext | null = null;

  private readonly market: Market;
  private readonly onSelect: (symbol: string, tf: string) => void;

  constructor(market: Market, onSelect: (symbol: string, tf: string) => void) {
    this.market = market;
    this.onSelect = onSelect;
    this.el.addEventListener('click', (e) => {
      const x = e.target as HTMLElement;
      const f = x.closest<HTMLElement>('[data-f]');
      if (f) { save('rs.filter', f.dataset.f); this.render(); return; }
      const c = x.closest<HTMLElement>('[data-n]');
      if (c) { save('rs.count', Number(c.dataset.n)); void this.scan(); this.render(); return; }
      if (x.closest('.rs-alarm')) { save('rs.alarm', !load('rs.alarm', true)); this.render(); return; }
      if (x.closest('.rs-r2alarm')) { save('rs.r2alarm', !load('rs.r2alarm', true)); this.render(); return; }
      const td = x.closest<HTMLElement>('td[data-s]');
      if (td) this.onSelect(td.dataset.s!, td.dataset.tf!);
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 120_000);
    setInterval(() => void this.scan(), 5 * 60_000);
  }

  setActive(on: boolean) {
    this.active = on;
    if (on) { this.render(); if (!this.at) void this.scan(); }
  }

  private async scan() {
    if (this.running) return;
    const coins = [...this.market.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, load('rs.count', 30)).map((r) => r.symbol);
    if (!coins.length) { if (this.active) setTimeout(() => void this.scan(), 5000); return; }
    this.running = true;
    if (this.active) this.render();
    const hits: Array<{ s: string; tf: string; r: RsiRead; r2?: boolean }> = [];
    try {
      for (const tf of RS_TFS) { try { this.btc[tf] = btcTrend((await candles('BTCUSDT', tf, 1000)).slice(0, -1)); } catch { this.btc[tf] = 0; } }
      for (const s of coins) {
        const row: Record<string, Cell> = this.data.get(s) ?? {};
        for (const tf of RS_TFS) {
          try {
            const bars = (await candles(s, tf, 1000)).slice(0, -1).slice(-300);
            const r = rsiRead(bars);
            row[tf] = r ?? 'err';
            if (r?.exit && tf !== '15m' && r.exit === this.btc[tf]) {
              const key = `${s}|${tf}|${bars.at(-1)!.time}|${r.exit}`;
              if (!this.seen.has(key)) { this.seen.add(key); if (!this.learning) hits.push({ s, tf, r }); }
            }
            if (r?.r2sig && tf !== '15m' && load('rs.r2alarm', true)) {
              const key = `r2|${s}|${tf}|${bars.at(-1)!.time}|${r.r2sig}`;
              if (!this.seen.has(key)) { this.seen.add(key); if (!this.learning) hits.push({ s, tf, r, r2: true }); }
            }
          } catch { row[tf] = 'err'; }
        }
        this.data.set(s, row);
        if (this.active) this.render();
      }
      for (const k of [...this.data.keys()]) if (!coins.includes(k)) this.data.delete(k);
      this.at = Date.now();
    } finally { this.running = false; }
    this.learning = false;
    save('rs.seen', [...this.seen].slice(-500));
    if (this.active) this.render();
    const ok = hits.filter((h) => (h.r2 ? load('rs.r2alarm', true) : load('rs.alarm', true)));
    if (ok.length) this.ring(ok);
  }

  private ring(hits: Array<{ s: string; tf: string; r: RsiRead; r2?: boolean }>) {
    const toasts = document.getElementById('toasts');
    const t0 = (h: { s: string; tf: string }, html: string, dir: number) => {
      const x = document.createElement('div');
      x.className = `toast ${dir === 1 ? 'up' : 'down'}`;
      x.innerHTML = `${html}<button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      x.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('.toast-x')) this.onSelect(h.s, h.tf); });
      toasts!.prepend(x);
    };
    for (const h of hits.slice(0, 5)) {
      if (!toasts) break;
      const t = document.createElement('div');
      const f = (v: number) => (v >= 100 ? v.toFixed(2) : v.toPrecision(5));
      if (h.r2) {
        t0(h, `<b>⚡ RSI-2 geri çekilme ${h.r.r2sig === 1 ? 'LONG' : 'SHORT'}: ${h.s.replace('USDT', '')} ${LABEL[h.tf]}</b><span>RSI(2) ${h.r.r2?.toFixed(1)} · fiyat SMA200 ${h.r.r2sig === 1 ? 'üstünde' : 'altında'} · giriş ${f(h.r.entry)} · stop ${f(h.r.stop)} (2,2 ATR) · hedef ${f(h.r.target)} (1,4 ATR) · en fazla 24 mum</span>`, h.r.r2sig);
        continue;
      }
      t.className = `toast ${h.r.exit === 1 ? 'up' : 'down'}`;
      t.innerHTML = `<b>📈 RSI ${h.r.exit === 1 ? 'aşırı satımdan çıktı · AL' : 'aşırı alımdan döndü · SAT'}: ${h.s.replace('USDT', '')} ${LABEL[h.tf]}</b><span>RSI ${h.r.prev.toFixed(1)} → ${h.r.rsi.toFixed(1)} · BTC aynı yönde${h.r.div ? ` · ${h.r.div.bull ? 'boğa' : 'ayı'} uyumsuzluğu${h.r.div.macdOk ? ' + MACD ✓' : ''}` : ''}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      t.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('.toast-x')) this.onSelect(h.s, h.tf); });
      toasts.prepend(t);
    }
    const h0 = hits[0], d0 = h0.r2 ? h0.r.r2sig : h0.r.exit;
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(`FETTAH · ${h0.r2 ? 'RSI-2 geri çekilme' : 'RSI'} ${d0 === 1 ? 'AL' : 'SAT'}: ${h0.s} ${LABEL[h0.tf]}`); } catch { /* toast */ }
    try { this.audio ??= new AudioContext(); void this.audio.resume(); playMelody(this.audio, d0, 0.6); } catch { /* no audio */ }
  }

  private render() {
    if (!this.active) return;
    const filter = load('rs.filter', 'hepsi'), count = load('rs.count', 30);
    const want = (c: Cell) => c && c !== 'err' && (filter === 'hepsi' || (filter === 'satım' && c.zone === 'satım') || (filter === 'alım' && c.zone === 'alım') || (filter === 'uyum' && c.div) || (filter === 'çıkış' && c.exit) || (filter === 'r2' && c.r2sig));
    const ext = (row: Record<string, Cell>) => Math.max(...RS_TFS.map((tf) => { const c = row[tf]; return c && c !== 'err' ? Math.abs(c.rsi - 50) : 0; }));
    const rows = [...this.data.entries()].filter(([, row]) => filter === 'hepsi' || RS_TFS.some((tf) => want(row[tf]))).sort((a, b) => ext(b[1]) - ext(a[1]));
    const cell = (s: string, tf: string, c: Cell) => {
      if (!c) return '<td class="rs-wait">…</td>';
      if (c === 'err') return '<td class="rs-wait">veri yok</td>';
      const cls = c.zone === 'satım' ? 'lo' : c.zone === 'alım' ? 'hi' : c.rsi < 40 ? 'lo2' : c.rsi > 60 ? 'hi2' : '';
      const tags = [c.exit === 1 ? '<span class="rs-tag up">↗ çıkış AL</span>' : c.exit === -1 ? '<span class="rs-tag down">↘ dönüş SAT</span>' : '', c.div ? `<span class="rs-tag ${c.div.bull ? 'up' : 'down'}">〰 ${c.div.bull ? 'boğa' : 'ayı'} uyums.${c.div.macdOk ? ' + MACD ✓' : ''}</span>` : '', c.r2sig ? `<span class="rs-tag ${c.r2sig === 1 ? 'up' : 'down'}">⚡ RSI-2 ${c.r2sig === 1 ? 'LONG' : 'SHORT'} (${c.r2?.toFixed(0)})</span>` : ''].join('');
      return `<td class="rs-c ${cls}${want(c) && filter !== 'hepsi' ? ' hit' : ''}" data-s="${s}" data-tf="${tf}" title="önceki mum ${c.prev.toFixed(1)}"><b>${c.rsi.toFixed(1)}</b><small>${c.zone === 'nötr' ? '' : `aşırı ${c.zone}`}</small>${tags}</td>`;
    };
    const arrow = (d: number) => (d > 0 ? '▲' : d < 0 ? '▼' : '–');
    const btn = (f: string, t: string) => `<button type="button" data-f="${f}" class="${filter === f ? 'on' : ''}">${t}</button>`;
    this.el.querySelector('.rs-body')!.innerHTML = `<div class="rs-bar">${btn('hepsi', 'Hepsi')}${btn('satım', 'Aşırı satım ≤30')}${btn('alım', 'Aşırı alım ≥70')}${btn('çıkış', 'Bölgeden çıkış')}${btn('uyum', 'Uyumsuzluk')}${btn('r2', '⚡ RSI-2 geri çekilme')}<span class="rs-sep"></span>${[20, 30, 50].map((n) => `<button type="button" data-n="${n}" class="${count === n ? 'on' : ''}">${n} coin</button>`).join('')}<button type="button" class="rs-alarm">${load('rs.alarm', true) ? '🔔 RSI alarmı açık' : '🔕 RSI alarmı kapalı'}</button><button type="button" class="rs-r2alarm">${load('rs.r2alarm', true) ? '🔔 RSI-2 alarmı açık' : '🔕 RSI-2 alarmı kapalı'}</button><span class="rs-meta">${this.running ? 'taranıyor…' : this.at ? `son tarama ${new Date(this.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} · 5 dk'da bir` : 'ilk tarama başlıyor…'}</span></div>
<table class="rs-table"><tr><th>Coin</th>${RS_TFS.map((tf) => `<th>${LABEL[tf]}<small> BTC ${arrow(this.btc[tf] ?? 0)}</small></th>`).join('')}</tr>${rows.map(([s, row]) => `<tr><th class="rs-coin">${s.replace('USDT', '')}</th>${RS_TFS.map((tf) => cell(s, tf, row[tf])).join('')}</tr>`).join('') || `<tr><td colspan="5" class="rs-wait">${this.at ? 'Bu filtreye uyan coin yok.' : 'Taranıyor…'}</td></tr>`}</table>
${olcumHtml('rsi')}
<p class="w3-note">RSI 14, Binance USDT-M vadeli kapanmış mumlar. ≤30 aşırı satım (yeşil), ≥70 aşırı alım (kırmızı). <b>Bölgeden çıkış</b>: son kapanan mumda RSI 30'un üstüne çıktı (AL) ya da 70'in altına indi (SAT). <b>Uyumsuzluk</b>: son 5 mumda onaylanan RSI uyumsuzluğu, MACD teyidiyle. Alarm: 1s/4s/1g'de BTC trendiyle aynı yöndeki bölgeden çıkışlar, her biri bir kez. <b>⚡ RSI-2 geri çekilme</b>: fiyat SMA200 üstündeyken RSI(2) 10'un altına inince LONG, altındayken 90'ı geçince SHORT (şartın başladığı mum); plan stop 2,2 ATR, hedef 1,4 ATR, en fazla 24 mum; alarmı 1s/4s/1g'de, BTC filtresi yok. Hücreye tıklayınca grafik açılır. <b>📏 Ölç</b> iki alarmın geçmişteki sonucunu verir. Kural tabanlı tarama; yatırım tavsiyesi değildir.</p>`;
  }
}
