// Günün özeti: a short morning briefing. Once a day, about a minute after Pulse opens (when the
// trend bar, the 3. Dalga scan and the market list have data), a card shows the BTC main trend,
// market breadth, the biggest 24h movers, open Pulse Setups and fresh 3. Dalga candidates, and
// reads a short version aloud with the browser's Turkish voice (Emel where the browser has it).
// The 📋 button in the top bar shows it again at any time. Analysis only, not advice.

import type { Market } from './market';
import { load, save } from './storage';
import { trendState } from './trend-bar';
import { w3State } from './wave3';
import type { SetupBoard } from './types';

const TF: Record<string, string> = { '5m': '5dk', '15m': '15dk', '30m': '30dk', '1h': '1s', '2h': '2s', '4h': '4s', '1d': '1g' };
const coin = (s: string) => s.replace(/USDT$/, '');
const pct = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;

export interface SummaryData {
  trend: number;
  dirs: Record<string, number>;
  up: number;
  total: number;
  gainers: Array<[string, number]>;
  losers: Array<[string, number]>;
  setups: Array<{ symbol: string; tf: string; dir: number }>;
  waves: Array<{ symbol: string; tf: string; dir: number; stage: string }>;
}

/** The spoken version: short, no symbols a voice would stumble over. */
export function speech(d: SummaryData): string {
  const trend = d.trend > 0 ? 'yukarı' : d.trend < 0 ? 'aşağı' : 'kararsız';
  const share = d.total ? Math.round((d.up / d.total) * 100) : 0;
  const parts = [
    `Günaydın. Günün Pulse özeti. Bitcoin ana trendi ${trend}.`,
    d.total ? `Coinlerin yüzde ${share}'i son yirmi dört saatte yükselişte.` : '',
    d.gainers.length ? `En çok yükselen ${coin(d.gainers[0][0])}, yüzde ${Math.abs(d.gainers[0][1]).toFixed(0)}.` : '',
    d.losers.length ? `En çok düşen ${coin(d.losers[0][0])}, yüzde ${Math.abs(d.losers[0][1]).toFixed(0)}.` : '',
    d.setups.length ? `${d.setups.length} açık setup var.` : 'Şu an açık setup yok.',
    d.waves.length ? `${d.waves.length} üçüncü dalga adayı var, ilki ${coin(d.waves[0].symbol)}.` : 'Üçüncü dalga adayı yok.',
    'Bunlar yatırım tavsiyesi değildir. Hayırlı işler.',
  ];
  return parts.filter(Boolean).join(' ');
}

export class DailySummary {
  private readonly market: Market;
  private readonly board: () => Promise<SetupBoard | null>;
  private boardNow: SetupBoard | null = null;

  constructor(market: Market, board: () => Promise<SetupBoard | null>) {
    this.market = market;
    this.board = board;
    const gear = document.getElementById('settings-btn');
    if (gear) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn icon-only ghost look-btn';
      btn.title = 'Günün özeti';
      btn.textContent = '📋';
      btn.addEventListener('click', () => void this.open(true));
      gear.before(btn);
    }
    // once a day, when the data has had time to arrive
    setTimeout(() => {
      const today = new Date().toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });
      if (load('summary.day', '') === today) return;
      save('summary.day', today);
      void this.open(load('summary.voice', true));
    }, 75_000);
  }

  /** Shows the card at once, and again with the setups when the board is ready. */
  async open(voice: boolean) {
    // speak at once with what is known; when the setups arrive, refresh the card quietly
    this.show(voice);
    const board = await this.board();
    if (!board) return;
    this.boardNow = board;
    const open = document.querySelector('.dsum');
    if (open) this.show(false, true);
  }

  data(): SummaryData {
    const rows = [...this.market.rows.values()].filter((r) => r.price > 0 && r.ch24h !== null);
    const byMove = rows.filter((r) => r.vol24h > 5e6).sort((a, b) => b.ch24h! - a.ch24h!);
    const board = this.boardNow;
    return {
      trend: trendState.main,
      dirs: trendState.dirs,
      up: rows.filter((r) => r.ch24h! > 0).length,
      total: rows.length,
      gainers: byMove.slice(0, 3).map((r) => [r.symbol, r.ch24h!]),
      losers: byMove.slice(-3).reverse().map((r) => [r.symbol, r.ch24h!]),
      setups: (board?.open ?? []).slice(0, 5).map((t) => ({ symbol: t.symbol, tf: t.timeframe, dir: t.direction })),
      waves: w3State.hits.slice().sort((a, b) => b.score - a.score).slice(0, 5).map((h) => ({ symbol: h.symbol, tf: h.tf, dir: h.dir, stage: h.stage })),
    };
  }

  show(voice: boolean, refresh = false) {
    document.querySelector('.dsum')?.remove();
    const d = this.data();
    const share = d.total ? Math.round((d.up / d.total) * 100) : 0;
    const trendWord = d.trend > 0 ? '▲ YUKARI' : d.trend < 0 ? '▼ AŞAĞI' : '◆ KARARSIZ';
    const cls = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
    const chips = Object.entries(d.dirs).map(([tf, v]) => `<span class="${cls(v)}">${TF[tf] ?? tf} ${v > 0 ? '▲' : v < 0 ? '▼' : '–'}</span>`).join('');
    const list = (xs: Array<[string, number]>) => xs.map(([s, v]) => `<li><b>${coin(s)}</b><span class="${cls(v)}">${pct(v)}</span></li>`).join('') || '<li class="dim">veri yok</li>';
    const el = document.createElement('div');
    el.className = 'dsum';
    el.innerHTML = `<div class="dsum-card" role="dialog" aria-label="Günün özeti">
      <div class="dsum-h"><span>📋 Günün Pulse özeti</span><small>${new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</small><button type="button" class="dsum-x" aria-label="Kapat">×</button></div>
      <div class="dsum-trend ${cls(d.trend)}"><b>BTC ana trend ${trendWord}</b><span class="dsum-chips">${chips}</span></div>
      <div class="dsum-breadth"><span>Piyasa genişliği</span><div class="dsum-bar"><i style="width:${share}%"></i></div><b>%${share} yükselişte</b><small>${d.up} / ${d.total} coin, 24 saat</small></div>
      <div class="dsum-grid">
        <section><h4>En çok yükselen</h4><ul>${list(d.gainers)}</ul></section>
        <section><h4>En çok düşen</h4><ul>${list(d.losers)}</ul></section>
        <section><h4>Açık setuplar</h4><ul>${d.setups.map((s) => `<li><b>${coin(s.symbol)}</b><span>${TF[s.tf] ?? s.tf}</span><span class="${cls(s.dir)}">${s.dir > 0 ? 'LONG' : 'SHORT'}</span></li>`).join('') || `<li class="dim">${this.boardNow ? 'şu an yok' : 'taranıyor… birkaç dakika sürebilir'}</li>`}</ul></section>
        <section><h4>3. dalga adayları</h4><ul>${d.waves.map((w) => `<li><b>${coin(w.symbol)}</b><span>${TF[w.tf] ?? w.tf} · ${w.stage}</span><span class="${cls(w.dir)}">${w.dir > 0 ? 'AL' : 'SAT'}</span></li>`).join('') || '<li class="dim">şu an aday yok</li>'}</ul></section>
      </div>
      <div class="dsum-f"><button type="button" class="dsum-say">🔊 Sesli oku</button><label><input type="checkbox" class="dsum-auto" ${load('summary.voice', true) ? 'checked' : ''}> sabah sesli okusun</label><span>Analiz içindir, yatırım tavsiyesi değildir.</span></div>
    </div>`;
    document.body.appendChild(el);
    if (refresh) el.classList.add('still');
    const close = () => { speechSynthesis.cancel(); el.remove(); };
    el.addEventListener('click', (e) => { if (e.target === el) close(); });
    el.querySelector('.dsum-x')!.addEventListener('click', close);
    el.querySelector('.dsum-say')!.addEventListener('click', () => this.say(d));
    el.querySelector<HTMLInputElement>('.dsum-auto')!.addEventListener('change', (e) => save('summary.voice', (e.target as HTMLInputElement).checked));
    if (voice) this.say(d);
  }

  private say(d: SummaryData) {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(speech(d));
    u.lang = 'tr-TR';
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('tr'));
    u.voice = voices.find((v) => /emel/i.test(v.name)) ?? voices.find((v) => /natural|online/i.test(v.name)) ?? voices[0] ?? null;
    u.rate = 1;
    speechSynthesis.speak(u);
  }
}
