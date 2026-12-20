// 121 formasyonu: scan + alarm + Ölç. BTC/ETH/SOL first + top 20 by volume × 15m/1h/4h/1d (no BTC filter).

import { candles } from './api';
import { signalR } from './liqsweep';
import type { Market } from './market';
import { playMelody } from './melody';
import { p121 } from './p121';
import { load, save } from './storage';
import { TRADFI } from './btc-signal';

const TFS = ['15m', '1h', '4h', '1d'];
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s', '1d': '1g' };
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD|XAU|XAG|PAXG)USDT$/;
interface Row { n: number; win: number; stop: number; sum: number }
const top = (m: Market) => [...m.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, 20).map((r) => r.symbol);
const coinsOf = (m: Market) => [...new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', ...top(m)])];
let live: string[] = [];

export const p121AlarmLabel = () => (load('p121Alarm', true) ? '🔔 121 alarmı açık' : '🔕 121 alarmı kapalı');
export const p121ResultHtml = () => {
  const r = load<{ at: number; rows: Record<string, Row> } | null>('p121.last', null);
  const list = live.length ? `<div><b>Son 3 mumda D'ye gelenler:</b> ${live.join(' · ')}</div>` : '';
  if (!r) return `${list}<small>Henüz ölçülmedi.</small>`;
  return `${list}<table class="lqsw-tab"><tr><th>TF</th><th>İşlem</th><th>Kârlı</th><th>Stop</th><th>Ort.</th></tr>${Object.entries(r.rows).map(([k, s]) => { const v = s.n ? s.sum / s.n : 0; return `<tr><td>${k}</td><td>${s.n}</td><td>${s.n ? ((s.win / s.n) * 100).toFixed(0) : 0}%</td><td>${s.stop}</td><td class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '+' : ''}${v.toFixed(2)}R</td></tr>`; }).join('')}</table><small>20 coin · 1000 kapanmış mum · giriş D'de limit · maliyet %0,14 · üçte bir H1/H2/H3</small>`;
};

export function initP121(market: Market, onSelect: (symbol: string, tf: string) => void) {
  let busy = false, running = false, audio: AudioContext | null = null;
  const seen = new Set(load<string[]>('p121.seen', []));
  let learning = load<string[] | null>('p121.seen', null) === null;
  const paint = () => { const el = document.getElementById('p121-result'); if (el) el.innerHTML = p121ResultHtml(); };
  document.addEventListener('pointerdown', () => { audio ??= new AudioContext(); void audio.resume(); }, { once: true });
  document.addEventListener('click', async (e) => {
    const x = e.target as HTMLElement;
    if (x.closest('.p121-alarm')) { save('p121Alarm', !load('p121Alarm', true)); x.closest('.p121-alarm')!.textContent = p121AlarmLabel(); return; }
    const toast = x.closest<HTMLElement>('.toast[data-p121]');
    if (toast && !x.closest('.toast-x')) { const [s, tf] = toast.dataset.p121!.split('|'); onSelect(s, tf); return; }
    if (!x.closest('.p121-measure') || busy) return;
    busy = true;
    const out = document.getElementById('p121-result');
    const coins = coinsOf(market), rows: Record<string, Row> = {};
    try {
      for (const tf of TFS) {
        const row = (rows[LABEL[tf]] = { n: 0, win: 0, stop: 0, sum: 0 });
        for (const [k, s] of coins.entries()) {
          if (out) out.innerHTML = `<small>Ölçülüyor… ${LABEL[tf]} ${k + 1}/${coins.length}</small>`;
          try {
            const bars = (await candles(s, tf, 1000)).slice(0, -1);
            for (const g of p121(bars, bars.length - 300)) { const r = signalR(g, bars); if (r === null) continue; row.n++; row.sum += r; if (r > 0) row.win++; if (g.status === 'stop') row.stop++; }
          } catch { /* skip */ }
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      save('p121.last', { at: Date.now(), rows });
    } finally { busy = false; paint(); }
  });

  const scan = async () => {
    if (running) return;
    const coins = coinsOf(market);
    if (coins.length < 4) return;
    running = true;
    const hits: string[] = [], found: string[] = [];
    try {
      for (const tf of TFS) {
        for (const s of coins) {
          try {
            const bars = (await candles(s, tf, 1000)).slice(0, -1);
            for (const g of p121(bars, 5)) {
              if (bars.length - 1 - g.i > 2) continue;
              const f = (v: number) => (v >= 100 ? v.toFixed(2) : v.toPrecision(5));
              const txt = `${s.replace('USDT', '')} ${LABEL[tf]} ${g.dir === 1 ? '▲ AL' : '▼ SAT'}`;
              found.push(`<a href="#" data-p121-go="${s}|${tf}">${txt}</a>`);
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
    save('p121.seen', [...seen].slice(-500));
    if (!hits.length || !load('p121Alarm', true)) return;
    const toasts = document.getElementById('toasts');
    for (const h of hits.slice(0, 5)) {
      const [s, tf, txt, en, st, h1, d] = h.split('|');
      if (!toasts) break;
      const t = document.createElement('div');
      t.className = `toast ${d === '1' ? 'up' : 'down'}`;
      t.dataset.p121 = `${s}|${tf}`;
      t.innerHTML = `<b>①②① 121 formasyonu D bölgesi: ${txt}</b><span> giriş ${en} · stop ${st} · H1 ${h1}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(t);
    }
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(`FETTAH · 121 formasyonu: ${hits[0].split('|')[2]}`); } catch { /* toast */ }
    try { audio ??= new AudioContext(); void audio.resume(); playMelody(audio, Number(hits[0].split('|')[6]), 0.6); } catch { /* no audio */ }
  };
  document.addEventListener('click', (e) => { const a = (e.target as HTMLElement).closest<HTMLElement>('[data-p121-go]'); if (a) { e.preventDefault(); const [s, tf] = a.dataset.p121Go!.split('|'); onSelect(s, tf); } });
  setTimeout(() => void scan(), 170_000);
  setInterval(() => void scan(), 5 * 60_000);
}
