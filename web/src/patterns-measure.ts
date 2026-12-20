// "Ölç" for Formasyon Avcısı + its alarm: top coins × 15m/1h/4h. Results per pattern name in pulse.pat.last.

import { candles } from './api';
import { LQSW, signalR } from './liqsweep';
import type { Market } from './market';
import { playMelody } from './melody';
import { patterns, type PatSignal } from './patterns';
import { load, save } from './storage';

const TFS = ['15m', '1h', '4h'];
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s' };
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD|XAU|XAG|PAXG)USDT$/;
interface Row { n: number; win: number; stop: number; sum: number }
interface Saved { at: number; coins: number; rows: Record<string, Row> }
const top = (m: Market, k: number) => [...m.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, k).map((r) => r.symbol);

/** 17.12 user's choice: no alarm for a pattern whose last measurement is negative (≥20 trades) */
export function muted(name: string): boolean {
  const r = load<Saved | null>('pat.last', null)?.rows[name];
  return !!r && r.n >= 20 && r.sum / r.n < 0;
}
export const patAlarmLabel = () => (load('patAlarm', true) ? '🔔 Formasyon alarmı açık' : '🔕 Formasyon alarmı kapalı');
export const patResultHtml = () => {
  const r = load<Saved | null>('pat.last', null);
  if (!r) return '<small>Henüz ölçülmedi.</small>';
  const rows = Object.entries(r.rows).sort((a, b) => b[1].sum / b[1].n - a[1].sum / a[1].n);
  return `<table class="lqsw-tab"><tr><th>Formasyon</th><th>İşlem</th><th>Kârlı</th><th>Stop</th><th>Ort.</th></tr>${rows.map(([k, s]) => { const avg = s.n ? s.sum / s.n : 0; return `<tr><td>${k}${s.n >= 20 && s.sum / s.n < 0 ? ' 🔕' : ''}</td><td>${s.n}</td><td>${s.n ? ((s.win / s.n) * 100).toFixed(0) : 0}%</td><td>${s.stop}</td><td class="${avg >= 0 ? 'up' : 'down'}">${avg >= 0 ? '+' : ''}${avg.toFixed(2)}R</td></tr>`; }).join('')}</table><small>${r.coins} coin × 15dk/1s/4s · 1000 kapanmış mum · maliyet %0,14 · üçte bir H1/H2/H3, H1'den sonra stop girişe · 🔕 = ölçümde eksi (≥20 işlem), alarmı çalmaz · ${n(r.at)}</small>`;
};
const n = (t: number) => new Date(t).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function initPatterns(market: Market, onSelect: (symbol: string, tf: string) => void) {
  let busy = false, running = false, audio: AudioContext | null = null;
  const seen = new Set(load<string[]>('pat.seen', []));
  let learning = load<string[] | null>('pat.seen', null) === null;
  document.addEventListener('pointerdown', () => { audio ??= new AudioContext(); void audio.resume(); }, { once: true });
  document.addEventListener('click', async (e) => {
    const x = e.target as HTMLElement;
    const al = x.closest<HTMLButtonElement>('.pat-alarm');
    if (al) { save('patAlarm', !load('patAlarm', true)); al.textContent = patAlarmLabel(); return; }
    const toast = x.closest<HTMLElement>('.toast[data-pat]');
    if (toast && !x.closest('.toast-x')) { const [s, tf] = toast.dataset.pat!.split('|'); onSelect(s, tf); return; }
    if (!x.closest('.pat-measure') || busy) return;
    busy = true;
    const out = document.getElementById('pat-result');
    const coins = top(market, 20), rows: Record<string, Row> = {};
    try {
      for (const tf of TFS) for (const [k, s] of coins.entries()) {
        if (out) out.innerHTML = `<small>Ölçülüyor… ${LABEL[tf]} ${k + 1}/${coins.length}</small>`;
        try {
          const bars = (await candles(s, tf, 1000)).slice(0, -1);
          for (const g of patterns(bars, bars.length)) {
            const r = signalR(g, bars); if (r === null) continue;
            const row = (rows[g.name] ??= { n: 0, win: 0, stop: 0, sum: 0 });
            row.n++; row.sum += r; if (r > 0) row.win++; if (g.status === 'stop') row.stop++;
          }
        } catch { /* skip */ }
        await new Promise((r) => setTimeout(r, 0));
      }
      save('pat.last', { at: Date.now(), coins: coins.length, rows });
    } finally { busy = false; if (out) out.innerHTML = patResultHtml(); }
  });

  // alarm: last closed candle, ★★ or more, top 20 × 15m/1h/4h, every 5 min
  const scan = async () => {
    if (running || !load('patAlarm', true)) return;
    const coins = top(market, 20);
    if (!coins.length) return;
    running = true;
    const hits: Array<PatSignal & { symbol: string; tf: string }> = [];
    try {
      for (const tf of TFS) for (const s of coins) {
        try {
          const bars = (await candles(s, tf, 1000)).slice(0, -1).slice(-400);
          for (const g of patterns(bars, 3)) {
            if (g.i !== bars.length - 1 || g.score < 2 || muted(g.name)) continue;
            const key = `${s}|${tf}|${bars[g.i].time}|${g.name}`;
            if (seen.has(key)) continue;
            seen.add(key); if (!learning) hits.push({ ...g, symbol: s, tf });
          }
        } catch { /* skip */ }
      }
    } finally { running = false; }
    learning = false;
    save('pat.seen', [...seen].slice(-600));
    if (!hits.length) return;
    const toasts = document.getElementById('toasts');
    const f = (v: number) => (v >= 100 ? v.toFixed(2) : v.toPrecision(5));
    for (const h of hits.slice(0, 5)) {
      if (!toasts) break;
      const t = document.createElement('div');
      t.className = `toast ${h.dir === 1 ? 'up' : 'down'}`;
      t.dataset.pat = `${h.symbol}|${h.tf}`;
      t.innerHTML = `<b>📐 ${h.name} ${h.dir === 1 ? 'AL' : 'SAT'} ${'★'.repeat(h.score)}: ${h.symbol.replace('USDT', '')} ${LABEL[h.tf]}</b><span>hacim ×${h.vol.toFixed(1)} · giriş ${f(h.entry)} · stop ${f(h.stop)} · H1 ${f(h.targets[0])}${h.targets[2] ? ` · H3 ${f(h.targets[2])}` : ''}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(t);
    }
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(`FETTAH · 📐 ${hits[0].name} ${hits[0].dir === 1 ? 'AL' : 'SAT'}: ${hits[0].symbol} ${LABEL[hits[0].tf]}`); } catch { /* toast is enough */ }
    try { audio ??= new AudioContext(); void audio.resume(); playMelody(audio, hits[0].dir, 0.6); } catch { /* no audio */ }
  };
  setTimeout(() => void scan(), 100_000);
  setInterval(() => void scan(), 5 * 60_000);
}
export { LQSW };
