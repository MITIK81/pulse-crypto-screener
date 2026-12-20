// Scan + alarm + "Ölç" for MACD uyumsuzluk trade: top 20 coins × 1h/4h/1d, BTC (EMA50/200, same TF) must agree.

import { candles } from './api';
import { signalR } from './liqsweep';
import type { Market } from './market';
import { playMelody } from './melody';
import { macdDivs } from './macddiv';
import { load, save } from './storage';
import { TRADFI } from './btc-signal';
import { btcTrend } from './wave3';

const TFS = ['1h', '4h', '1d'];
const LABEL: Record<string, string> = { '1h': '1s', '4h': '4s', '1d': '1g' };
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD|XAU|XAG|PAXG)USDT$/;
interface Row { n: number; win: number; stop: number; sum: number }
const GR = ['güçlü', 'orta', 'zayıf'] as const;
const top = (m: Market) => [...m.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, 20).map((r) => r.symbol);
let live: string[] = [];

export const mdAlarmLabel = () => (load('mdAlarm', true) ? '🔔 MACD uyumsuzluk alarmı açık' : '🔕 MACD uyumsuzluk alarmı kapalı');
export const mdResultHtml = () => {
  const r = load<{ at: number; rows: Record<string, Row> } | null>('md.last', null);
  const list = live.length ? `<div><b>Son 3 mumda (BTC uyumlu):</b> ${live.join(' · ')}</div>` : '';
  if (!r) return `${list}<small>Henüz ölçülmedi.</small>`;
  return `${list}<table class="lqsw-tab"><tr><th>TF</th><th>İşlem</th><th>Kârlı</th><th>Stop</th><th>Ort.</th></tr>${Object.entries(r.rows).map(([k, s]) => { const v = s.n ? s.sum / s.n : 0; return `<tr><td>${k}</td><td>${s.n}</td><td>${s.n ? ((s.win / s.n) * 100).toFixed(0) : 0}%</td><td>${s.stop}</td><td class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '+' : ''}${v.toFixed(2)}R</td></tr>`; }).join('')}</table><small>20 coin · 1000 kapanmış mum · kanal filtresi var, BTC filtresi yok (ölçümde) · maliyet %0,14 · üçte bir H1/H2/H3</small>`;
};

export function initMacdDiv(market: Market, onSelect: (symbol: string, tf: string) => void) {
  let busy = false, running = false, audio: AudioContext | null = null;
  const seen = new Set(load<string[]>('md.seen', []));
  let learning = load<string[] | null>('md.seen', null) === null;
  const paint = () => { const el = document.getElementById('md-result'); if (el) el.innerHTML = mdResultHtml(); };
  document.addEventListener('pointerdown', () => { audio ??= new AudioContext(); void audio.resume(); }, { once: true });
  document.addEventListener('click', async (e) => {
    const x = e.target as HTMLElement;
    if (x.closest('.md-alarm')) { save('mdAlarm', !load('mdAlarm', true)); x.closest('.md-alarm')!.textContent = mdAlarmLabel(); return; }
    const toast = x.closest<HTMLElement>('.toast[data-md]');
    if (toast && !x.closest('.toast-x')) { const [s, tf] = toast.dataset.md!.split('|'); onSelect(s, tf); return; }
    if (!x.closest('.md-measure') || busy) return;
    busy = true;
    const out = document.getElementById('md-result');
    const coins = top(market), rows: Record<string, Row> = {};
    try {
      for (const tf of TFS) {
        const row = (rows[LABEL[tf]] = { n: 0, win: 0, stop: 0, sum: 0 });
        for (const g of GR) rows[`RSI ${g}`] ??= { n: 0, win: 0, stop: 0, sum: 0 };
        for (const [k, s] of coins.entries()) {
          if (out) out.innerHTML = `<small>Ölçülüyor… ${LABEL[tf]} ${k + 1}/${coins.length}</small>`;
          try {
            const bars = (await candles(s, tf, 1000)).slice(0, -1);
            for (const g of macdDivs(bars, bars.length - 500)) { const r = signalR(g, bars); if (r === null) continue; for (const x of [row, rows[`RSI ${g.grade}`]]) { x.n++; x.sum += r; if (r > 0) x.win++; if (g.status === 'stop') x.stop++; } }
          } catch { /* skip */ }
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      save('md.last', { at: Date.now(), rows });
    } finally { busy = false; paint(); }
  });

  const scan = async () => {
    if (running) return;
    const coins = top(market);
    if (!coins.length) return;
    running = true;
    const hits: string[] = [], found: string[] = [];
    try {
      for (const tf of TFS) {
        let btc = 0;
        try { btc = btcTrend((await candles('BTCUSDT', tf, 1000)).slice(0, -1)); } catch { /* none */ }
        for (const s of coins) {
          try {
            const bars = (await candles(s, tf, 1000)).slice(0, -1);
            for (const g of macdDivs(bars, 5)) {
              if (bars.length - 1 - g.i > 2 || g.dir !== btc) continue;
              const f = (v: number) => (v >= 100 ? v.toFixed(2) : v.toPrecision(5));
              const txt = `${s.replace('USDT', '')} ${LABEL[tf]} ${g.bull ? '▲ boğa' : '▼ ayı'} ${g.grade === 'güçlü' ? '★★' : g.grade === 'orta' ? '★' : '☆'} RSI ${g.rsiAt.toFixed(0)}`;
              found.push(`<a href="#" data-md-go="${s}|${tf}">${txt}</a>`);
              const key = `${s}|${tf}|${bars[g.i].time}|${g.dir}`;
              if (g.i === bars.length - 1 && !seen.has(key)) { seen.add(key); if (!learning) hits.push(`${s}|${tf}|${txt}|${f(g.entry)}|${f(g.stop)}|${f(g.targets[0])}|${g.dir}`); }
            }
          } catch { /* skip */ }
        }
      }
    } finally { running = false; }
    learning = false;
    live = found;
    paint();
    save('md.seen', [...seen].slice(-500));
    if (!hits.length || !load('mdAlarm', true)) return;
    const toasts = document.getElementById('toasts');
    for (const h of hits.slice(0, 5)) {
      const [s, tf, txt, en, st, h1, d] = h.split('|');
      if (!toasts) break;
      const t = document.createElement('div');
      t.className = `toast ${d === '1' ? 'up' : 'down'}`;
      t.dataset.md = `${s}|${tf}`;
      t.innerHTML = `<b>〰 MACD uyumsuzluk ${d === '1' ? 'AL' : 'SAT'}: ${txt}</b><span>kanal + BTC aynı yönde · ★★ = RSI aşırı bölge + RSI uyumsuzluğu · giriş ${en} · stop ${st} · H1 ${h1}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(t);
    }
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(`FETTAH · MACD uyumsuzluk: ${hits[0].split('|')[2]}`); } catch { /* toast */ }
    try { audio ??= new AudioContext(); void audio.resume(); playMelody(audio, Number(hits[0].split('|')[6]), 0.6); } catch { /* no audio */ }
  };
  document.addEventListener('click', (e) => { const a = (e.target as HTMLElement).closest<HTMLElement>('[data-md-go]'); if (a) { e.preventDefault(); const [s, tf] = a.dataset.mdGo!.split('|'); onSelect(s, tf); } });
  setTimeout(() => void scan(), 130_000);
  setInterval(() => void scan(), 5 * 60_000);
}
