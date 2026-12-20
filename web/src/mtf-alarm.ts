// 3 Zaman tetik alarmı (17.12, user: "Çalsın."): BTC, ETH, SOL + coins armed from 3 Zaman, in the background every 2 minutes, on the
// 3 Zaman timeframes (largest = yön, middle = zamanlama, smallest = giriş). Rings when all three Trend Gücü
// directions agree and the entry timeframe flipped that way on its last closed candle (same rule as the
// strip's "TETİĞİ"). Each flip rings once (pulse.mtfa.seen); the first scan only learns.
import { candles } from './api';
import { trendPowerFilter, TGF, type Bar } from './indicators';
import { playMehter, playMelody, playRobot, playRomance, playSoft } from './melody';
import { mountSoundPicker, playCustom } from './custom-sound';
import { load, save } from './storage';

const ORDER = ['5m', '15m', '30m', '1h', '4h', '1d'];
const LABEL: Record<string, string> = { '5m': '5dk', '15m': '15dk', '30m': '30dk', '1h': '1s', '4h': '4s', '1d': '1g' };
const BASE = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const MAX = 10;
/** BTC/ETH/SOL plus the coins the user armed from 3 Zaman (pulse.mtfa.coins, at most 10 in all) */
export const alarmCoins = () => [...new Set([...BASE, ...load<string[]>('mtfa.coins', [])])].slice(0, MAX);
export function toggleAlarmCoin(sym: string): boolean | null {
  const extra = load<string[]>('mtfa.coins', []);
  if (BASE.includes(sym)) return true;
  if (extra.includes(sym)) { save('mtfa.coins', extra.filter((s) => s !== sym)); return false; }
  if (alarmCoins().length >= MAX) return null;
  save('mtfa.coins', [...extra, sym]); return true;
}
const fmt = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));
export const mtfAlarmLabel = () => (load('mtfAlarm', true) ? '🔔 Tetik alarmı açık' : '🔕 Tetik alarmı kapalı');

/** stop beyond the entry timeframe's last 10-candle swing, target 2R */
export function mtfPlan(bars: Bar[], dir: 1 | -1) {
  const last = bars.slice(-10), entry = bars[bars.length - 1].close;
  const stop = dir > 0 ? Math.min(...last.map((b) => b.low)) : Math.max(...last.map((b) => b.high));
  const risk = (entry - stop) * dir;
  return { entry, stop, target: entry + dir * 2 * Math.max(risk, entry * 0.001) };
}

/** built-in tunes to choose from (pulse.mtfa.sound); a file of the user's own wins over them */
export const MTF_SOUNDS: Record<string, string> = { melody: 'Melodi', soft: 'Yumuşak', romance: 'Romantik', mehter: 'Mehter', robot: 'Robot' };
/** each coin may have its own tune (pulse.mtfa.sound.SYM, 17.12); otherwise the common one */
export const soundFor = (sym: string) => load<string>(`mtfa.sound.${sym}`, load('mtfa.sound', 'melody'));
export function playMtfSound(audio: AudioContext, dir: number, which = load('mtfa.sound', 'melody')) {
  if (which === 'soft') playSoft(audio, dir, 1);
  else if (which === 'romance') playRomance(audio, dir, 1);
  else if (which === 'mehter') playMehter(audio, dir, 1);
  else if (which === 'robot') playRobot(audio, dir > 0, 1);
  else playMelody(audio, dir, 1);
}

export class MtfAlarm {
  private seen = new Set<string>(load<string[]>('mtfa.seen', []));
  private learning = load<string[] | null>('mtfa.seen', null) === null;
  private audio: AudioContext | null = null;
  private running = false;
  private readonly onSelect: (symbol: string) => void;
  constructor(onSelect: (symbol: string) => void) {
    this.onSelect = onSelect;
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.mtf-alarm');
      if (btn) { const on = !load('mtfAlarm', true); save('mtfAlarm', on); btn.textContent = mtfAlarmLabel(); if (on) this.chime(1); return; }
      const t = (e.target as HTMLElement).closest<HTMLElement>('.toast[data-mtfa]');
      if (t && !(e.target as HTMLElement).closest('.toast-x')) this.onSelect(t.dataset.mtfa!);
    });
    document.querySelectorAll<HTMLButtonElement>('.mtf-alarm').forEach((b) => {
      b.textContent = mtfAlarmLabel();
      // sound menu: built-in tunes, then "own sound" (custom-sound.ts, slot 'mtf')
      const sel = document.createElement('select'); sel.className = 'mt-preset mt-sound'; sel.title = 'Açık coinin tetik alarmı sesi';
      let sym = 'BTCUSDT';
      const paint = () => {
        sel.innerHTML = '';
        for (const [k, v] of Object.entries(MTF_SOUNDS)) sel.add(new Option(`🎵 ${sym.replace(/USDT$/, '')} sesi: ${v}`, k));
        sel.value = soundFor(sym);
      };
      paint();
      window.addEventListener('mtf-symbol', (e) => { sym = (e as CustomEvent<string>).detail; paint(); });
      sel.addEventListener('change', () => { save(`mtfa.sound.${sym}`, sel.value); this.chime(1, sym); });
      b.after(sel);
      mountSoundPicker(sel, 'mtf', () => this.chime(1), '🎵 Kendi sesin');
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 90_000);
    setInterval(() => void this.scan(), 2 * 60_000);
  }
  async scan() {
    if (this.running || !load('mtfAlarm', true)) return;
    const tfs = [...load<string[]>('mtf.tfs', ['1h', '15m', '5m'])].sort((a, b) => ORDER.indexOf(b) - ORDER.indexOf(a));
    // Üçlü Tarama rings for these coins by the same rule while its alarm is on: not twice for one trigger
    if (load('ut.alarm', true) && tfs.join() === '1h,15m,5m') return;
    this.running = true;
    const cfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) };
    let ok = 0;
    for (const sym of alarmCoins()) {
      try {
        const sets = await Promise.all(tfs.map(async (tf) => (await candles(sym, tf, 1000)).slice(0, -1) as unknown as Bar[]));
        ok++;
        const dirs = sets.map((b) => trendPowerFilter(b, cfg).dir);
        const d = dirs.map((x) => x.at(-1) ?? 0), g = dirs[2];
        const flipped = g.length > 1 && g[g.length - 1] !== g[g.length - 2];
        if (!(d[0] && d[0] === d[1] && d[1] === d[2] && flipped)) continue;
        const e = sets[2], key = `${sym}|${tfs.join(',')}|${e[e.length - 1].time}`;
        if (this.seen.has(key)) continue;
        this.seen.add(key);
        if (!this.learning) this.ring(sym, tfs, d[0] as 1 | -1, mtfPlan(e, d[0] as 1 | -1), key);
      } catch { /* try next time */ }
    }
    this.running = false;
    if (!ok) return;
    save('mtfa.seen', [...this.seen].slice(-200));
    this.learning = false;
  }
  private ring(sym: string, tfs: string[], dir: 1 | -1, p: { entry: number; stop: number; target: number }, key: string) {
    const text = `③ 3 Zaman ${dir > 0 ? 'AL' : 'SAT'} TETİĞİ: ${sym.replace(/USDT$/, '')} · ${tfs.map((t) => LABEL[t]).join(' / ')} ${dir > 0 ? '▲' : '▼'}`;
    const detail = `giriş ≈ ${fmt(p.entry)} · stop ${fmt(p.stop)} · hedef ${fmt(p.target)} (2R) · kural tabanlı, yatırım tavsiyesi değil`;
    const toasts = document.getElementById('toasts');
    if (toasts) {
      const t = document.createElement('div');
      t.className = `toast ${dir > 0 ? 'up' : 'down'}`; t.dataset.mtfa = sym; t.setAttribute('role', 'alert');
      t.innerHTML = `<b>${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      toasts.prepend(t);
    }
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(`FETTAH · ${text}`, { body: detail, tag: `fettah-mtfa-${key}` }); } catch { /* toast said it */ }
    this.chime(dir, sym);
  }
  private chime(dir: number, sym = 'BTCUSDT') {
    void playCustom('mtf').then((own) => {
      if (own) return;
      try { this.audio ??= new AudioContext(); void this.audio.resume(); playMtfSound(this.audio, dir, soundFor(sym)); } catch { /* no audio */ }
    });
  }
}
