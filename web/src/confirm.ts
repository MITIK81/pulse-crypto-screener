// Üçlü teyit (17.12, user's request): a signal is strongest when BTC agrees (the alarms already demand
// that), the higher timeframe trends the same way (EMA50/200 on the next timeframe up) and the signal
// candle came on volume (above 1.5x the 20-candle average). With `pulse.strict3` on (default) the
// squeeze, SMC and wall alarms ring only when all three agree.

import { candles } from './api';
import { sma, type Bar } from './indicators';
import { load, save } from './storage';
import { btcTrend } from './wave3';
import { playSoft } from './melody';
import { mountSoundPicker, playCustom } from './custom-sound';
import { setupFlash } from './setup-fx';
import { domWarn } from './dominance';

/** The timeframe one step up, the one whose trend should agree. */
export const HTF: Record<string, string> = { '5m': '1h', '15m': '4h', '30m': '4h', '1h': '4h', '2h': '1d', '4h': '1d', '1d': '1w' };

export const strictLabel = () => (load('strict3', true) ? '✅ Yalnızca üçlü teyitli alarmlar' : '⬜ Tüm alarmlar (teyit yalnız yazılır)');

/** The user's own file if one is chosen (slot 'triple'), otherwise the soft MIDI melody. */
export async function playTriple(audio: AudioContext, dir: number) {
  try { if (await playCustom('triple')) return; } catch { /* fall back */ }
  try { playSoft(audio, dir); } catch { /* no audio */ }
}

export function initStrictToggle() {
  // the menu is drawn later: mount the "choose your own sound" strip once the try button exists
  const t = setInterval(() => {
    const b = document.querySelector<HTMLElement>('.strict3-try');
    if (!b) return;
    clearInterval(t);
    mountSoundPicker(b, 'triple', () => previewTriple(), '🎵 Üçlü teyit müziği');
  }, 1000);
  document.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.strict3-try')) { previewTriple(); return; }
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.strict3');
    if (!btn) return;
    save('strict3', !load('strict3', true));
    btn.textContent = strictLabel();
  });
}

/** The signal candle traded more than 1.5 times the average of the 20 before it. */
export function volumeOk(bars: Bar[], i = bars.length - 1): boolean {
  const avg = sma(bars.map((b) => b.volume), 20)[i - 1];
  return avg !== null && avg !== undefined && avg > 0 && bars[i].volume > 1.5 * avg;
}

const htfCache = new Map<string, { at: number; dir: number }>();

/** EMA50/200 direction of the symbol on the timeframe above, cached for 10 minutes. */
export async function htfTrend(symbol: string, tf: string): Promise<number> {
  const up = HTF[tf];
  if (!up) return 0;
  const key = `${symbol}|${up}`;
  const hit = htfCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.dir;
  const dir = btcTrend((await candles(symbol, up, 300)).slice(0, -1));
  htfCache.set(key, { at: Date.now(), dir });
  return dir;
}

export interface Confirm { htf: boolean; vol: boolean; all: boolean; text: string }

/** BTC is already checked by the caller; this adds the higher timeframe and the volume. */
export async function confirm(symbol: string, tf: string, dir: number, bars: Bar[]): Promise<Confirm> {
  let htf = false;
  try { htf = (await htfTrend(symbol, tf)) === dir; } catch { htf = false; }
  const vol = volumeOk(bars);
  const all = htf && vol;
  const w = domWarn(symbol, dir);
  return { htf, vol, all, text: `BTC ✓ · Üst TF (${HTF[tf] ?? '-'}) ${htf ? '✓' : '✗'} · Hacim ${vol ? '✓' : '✗'}${w ? ` · ${w}` : ''}` };
}

/** Whether the alarm should ring given the user's strict setting. */
export const passes = (c: Confirm) => c.all || !load('strict3', true);

let previewDir = 1;
/** Demo of the triple-confirm alarm (sound + effect), alternating LONG / SHORT on each click. */
export function previewTriple() {
  const dir = previewDir;
  previewDir = -previewDir;
  void playTriple(new AudioContext(), dir);
  setupFlash(`ÖRNEK · 15dk · ${dir > 0 ? 'LONG' : 'SHORT'}`, 'Bu bir denemedir · gerçek sinyal değil', dir, 'triple', '★★★ ÜÇLÜ TEYİT ★★★', ['BTC ✓', 'Üst TF ✓', 'Hacim ✓']);
}
