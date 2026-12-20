// "₿ BTC Ana Sinyal" (17.12, user's request: trade mostly BTC, steady signals both ways, all timeframes):
// BTCUSDT only, 5m / 15m / 30m / 1h / 2h / 4h / 1d, every 2 minutes, closed candles. Rings when on the
// last closed candle all of this holds:
//   1. Trigger (one of): BOS/CHoCH + order-block pullback (smcSetup), squeeze breakout entry, or a fresh
//      RSI divergence with MACD turning (latestDivergence, ago 0, macd ✓).
//   2. Trend: the timeframe above (HTF map: 5m→1h, 15m/30m/1h→4h, 2h/4h→1d, 1d→1w) points the same way.
//   3. Volume: signal candle > 1.5× the 20-candle average.
//   4. Liquidation map (model 3, same candles) does not pull the other way.
//   5. Funding is not crowded against it (long needs < +0.05 %, short > −0.05 %).
// Card: big gold/BTC flash, entry / stop / H1-H3, soft melody (or the user's own music), Windows notice.

import { candles } from './api';
import { HTF, htfTrend, playTriple, volumeOk } from './confirm';
import { focusSignal } from './focus-signal';
import { EW_NAMES, atr, elliottRadar, squeezeStrategy, type Bar } from './indicators';
import { latestDivergence } from './divalarm';
import { liqMap, magnet } from './liqmap';
import { liquidityLevels } from './liquidity';
import type { Market } from './market';
import { setupFlash } from './setup-fx';
import { smcSetup } from './smc-alarm';
import { load, save } from './storage';
import { mountSoundPicker, playCustom } from './custom-sound';

/** The user's own music for this alarm (slot 'btc'), otherwise the soft melody. */
async function playBtc(audio: AudioContext, dir: number) {
  try { if (await playCustom('btc')) return; } catch { /* fall back */ }
  void playTriple(audio, dir);
}

export const BTC_TFS = ['5m', '15m', '30m', '1h', '2h', '4h', '1d'] as const;
const LABEL: Record<string, string> = { '5m': '5dk', '15m': '15dk', '30m': '30dk', '1h': '1s', '2h': '2s', '4h': '4s', '1d': '1g' };
const fmt = (v: number) => v.toFixed(v >= 1000 ? 1 : v >= 10 ? 2 : 4);

/** Coins of the main signal (17.12: BTC, then ETH and SOL on the user's request). */
const DEFAULT_COINS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const ICONS: Record<string, string> = { BTCUSDT: '₿', ETHUSDT: 'Ξ', SOLUSDT: '◎' };
/** Most coins the page lets the user add: each one is 7 more candle requests every 2 minutes. */
export const MAX_COINS = 8;
export interface Coin { symbol: string; name: string; icon: string }
export const coinInfo = (symbol: string): Coin => ({ symbol, name: symbol.replace(/USDT$/, ''), icon: ICONS[symbol] ?? '●' });
/** Coins of the main signal: BTC, ETH, SOL by default, more added on the "Ana Sinyal" page (pulse.ms.list). */
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDE|USDP|PYUSD|EUR|USD1|RLUSD)USDT$/;
/** Non-crypto futures (metals, oil, stocks, ETFs) that Binance/Gate also list; the auto list is crypto only. */
export const TRADFI = /^(BZ|SNDK|XAU|XAG|XPT|XPD|PAXG|XAUT|WTI|BRENT|CL|NG|COPPER|SOXL|SOXS|TQQQ|SQQQ|SPY|QQQ|IWM|GLD|SLV|TSLA|NVDA|AAPL|MSFT|AMZN|GOOGL|GOOG|META|NFLX|AMD|INTC|COIN|MSTR|HOOD|PLTR|BABA|TSM|SKHYNIX|SAMSUNG|CRCL|GME|AMC|MU|ORCL|AVGO|ASML|ARM|SMCI|UBER|DIS|JPM|V|MA|WMT|BA|SNOW|SHOP|PYPL|RIVN|NIO|LCID|CRWD|SOFI|RDDT|QCOM|TXN|ADBE|CRM|IBM|CSCO|NKE|KO|PEP|XOM|CVX|LLY|UNH|BRK|SBUX|F|GM|T|VZ|SPX|NDX|DJI|DXY|EURUSD|GBPUSD|USDJPY)USDT$/;
export const autoOn = () => load('ms.auto', true);
/** Auto mode (user, 17.12): BTC/ETH/SOL + the user's own picks, then the highest 24h-volume futures pairs until
 *  MAX_COINS (stablecoins and coins the user removed are skipped). Returns true if the list changed. */
export function autoFill(rows: { symbol: string; vol24h: number; price: number }[]): boolean {
  if (!autoOn() || !rows.length) return false;
  const skip = new Set(load<string[]>('ms.skip', []));
  const base = [...DEFAULT_COINS, ...load<string[]>('ms.manual', []).filter((x) => !DEFAULT_COINS.includes(x))];
  const top = rows.filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol) && /USDT$/.test(r.symbol) && !base.includes(r.symbol) && !skip.has(r.symbol))
    .sort((a, b) => b.vol24h - a.vol24h).map((r) => r.symbol);
  const next = [...base, ...top].slice(0, MAX_COINS);
  const prev = load<string[]>('ms.list', DEFAULT_COINS);
  if (next.join() === prev.join()) return false;
  const on = new Set(load<string[]>('ms.coins', prev));
  save('ms.list', next);
  save('ms.coins', next.filter((x) => on.has(x) || !prev.includes(x)));
  return true;
}
export const coinList = (): Coin[] => load<string[]>('ms.list', DEFAULT_COINS).map(coinInfo);
export const coinOn = (symbol: string) => load<string[]>('ms.coins', coinList().map((c) => c.symbol)).includes(symbol);
export function addCoin(symbol: string): string {
  const s = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const sym = s.endsWith('USDT') ? s : `${s}USDT`;
  const list = coinList().map((c) => c.symbol);
  if (!s) return 'Coin adı yaz (ör. XRP).';
  if (list.includes(sym)) return `${coinInfo(sym).name} zaten listede.`;
  if (list.length >= MAX_COINS) return `En fazla ${MAX_COINS} coin: Binance'e giden istekler artar. Önce birini çıkar.`;
  save('ms.list', [...list, sym]);
  save('ms.manual', [...load<string[]>('ms.manual', []), sym]);
  save('ms.skip', load<string[]>('ms.skip', []).filter((x) => x !== sym));
  save('ms.coins', [...load<string[]>('ms.coins', list), sym]);
  return '';
}
export function removeCoin(symbol: string) {
  save('ms.manual', load<string[]>('ms.manual', []).filter((x) => x !== symbol));
  if (!DEFAULT_COINS.includes(symbol)) save('ms.skip', [...load<string[]>('ms.skip', []), symbol]);
  save('ms.list', coinList().map((c) => c.symbol).filter((x) => x !== symbol));
  save('ms.coins', load<string[]>('ms.coins', []).filter((x) => x !== symbol));
  results.delete(symbol);
}
export interface TfState { tf: string; htf: number; wave: string; check: BtcCheck | null; error?: boolean }
/** Last scan per coin and timeframe, for the "Ana Sinyal" page. */
export const results = new Map<string, TfState[]>();
export let lastScan = 0;

export const btcSigLabel = () => (load('btcSig', true) ? '🔔 Ana Sinyal alarmı açık' : '🔕 Ana Sinyal alarmı kapalı');
export const coinChips = () => coinList().map((c) => `<button type="button" class="ms-coin${coinOn(c.symbol) ? ' on' : ''}" data-s="${c.symbol}">${c.icon} ${c.name}</button>`).join('');

export interface BtcCheck { symbol?: string; tf: string; wave: string; sweep: boolean; liqTarget: string; trigger: string; dir: number; htf: boolean; vol: boolean; liq: boolean; fund: boolean; ok: boolean; entry: number; stop: number; targets: number[]; time: number; close: number }

/** Pure check of one timeframe (htfDir and funding passed in). Exported for tests. */
/** Elliott Wave Radar stage on these candles, e.g. "İtki 3 ▲" ('' if no count). */
export function waveOf(bars: Bar[]): string {
  try {
    const ew = elliottRadar(bars);
    return ew.type === 'NONE' ? '' : `${EW_NAMES[ew.type]}${ew.dir === 1 ? ' ▲' : ew.dir === -1 ? ' ▼' : ''}`;
  } catch { return ''; }
}

/** Smart-money liquidity read: did the last 5 candles sweep the prior 20-candle low (long) / high (short) and close back
 *  inside, and where is the nearest untaken liquidity (equal highs/lows, swing points) in the trade direction. */
export function liquidityRead(bars: Bar[], dir: number): { sweep: boolean; liqTarget: string } {
  const n = bars.length, recent = bars.slice(-5), prior = bars.slice(-25, -5), last = bars[n - 1];
  let sweep = false;
  if (prior.length) {
    if (dir > 0) { const lo = Math.min(...prior.map((b) => b.low)); sweep = Math.min(...recent.map((b) => b.low)) < lo && last.close > lo; }
    else { const hi = Math.max(...prior.map((b) => b.high)); sweep = Math.max(...recent.map((b) => b.high)) > hi && last.close < hi; }
  }
  const lv = liquidityLevels(bars).filter((l) => l.side === (dir > 0 ? 'up' : 'down') && !/lik\./i.test(l.kind)).sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance))[0];
  return { sweep, liqTarget: lv ? `${lv.price.toFixed(1)} (${lv.kind}, ${lv.distance > 0 ? '+' : ''}${lv.distance.toFixed(2)}%)` : '' };
}

export function checkBtc(tf: string, bars: Bar[], htfDir: number, funding: number | null): BtcCheck | null {
  if (bars.length < 80) return null;
  const i = bars.length - 1, b = bars[i];
  let trigger = '', dir = 0, entry = b.close, stop = 0;
  const smc = smcSetup(bars);
  if (smc) { trigger = `${smc.kind} + emir bloğu${smc.fvg ? ' + FVG' : ''}`; dir = smc.dir; entry = smc.entry; stop = smc.stop; }
  if (!dir) {
    const res = squeezeStrategy(bars);
    const t = [...res.trades, ...(res.open ? [res.open] : [])].find((x) => x.entryIndex === i);
    if (t) { trigger = 'Sıkışma kırılımı'; dir = Math.sign(t.dir); entry = t.entry; stop = t.stop; }
  }
  if (!dir) {
    const d = latestDivergence(bars);
    if (d && d.ago === 0 && d.macdOk) {
      trigger = `RSI ${d.bull ? 'boğa' : 'ayı'} uyumsuzluğu + MACD`;
      dir = d.bull ? 1 : -1;
      const a = atr(bars, 14)[i] ?? 0, last = bars.slice(-10);
      stop = dir > 0 ? Math.min(...last.map((x) => x.low)) - 0.25 * a : Math.max(...last.map((x) => x.high)) + 0.25 * a;
    }
  }
  if (!dir || !stop || Math.sign(entry - stop) !== dir) return null;
  const risk = Math.abs(entry - stop);
  const m = liqMap(bars, 120, 3);
  const pull = m ? magnet(m).pull : 0;
  const c = {
    htf: htfDir === dir,
    vol: volumeOk(bars),
    liq: pull !== -dir,
    fund: funding === null ? true : dir > 0 ? funding < 0.05 : funding > -0.05,
  };
  return { tf, wave: waveOf(bars), ...liquidityRead(bars, dir), trigger, dir, ...c, ok: c.htf && c.vol && c.liq && c.fund, entry, stop, targets: [1, 2, 3].map((r) => entry + dir * r * risk), time: Number(b.time), close: b.close };
}

let status = '';
export const btcSigStatus = () => status;
const coinOf = coinInfo;
const kicker = (symbol: string) => { const c = coinOf(symbol); return `${c.icon} ${c.name} ANA SİNYAL ${c.icon}`; };

/** Demo of the card, sound and effects (menu "▶ Dene" button). */
export function previewBtc(audio: AudioContext | null) {
  const dir = Math.random() < 0.5 ? 1 : -1;
  const all = coinList(); const c = all[Math.floor(Math.random() * all.length)] ?? coinInfo('BTCUSDT');
  setupFlash(`${c.name} · 1s · ${dir > 0 ? 'LONG' : 'SHORT'} · ÖRNEK`, 'BOS + emir bloğu · Elliott: İtki 1-5 ▲ · giriş · stop · H1-H3 (örnek)', dir, 'btc', kicker(c.symbol), ['Üst TF ✓', 'Hacim ✓', 'Likidasyon ✓', 'Fonlama ✓']);
  try { const a = audio ?? new AudioContext(); void a.resume(); void playBtc(a, dir); } catch { /* no audio */ }
}

export class BtcSignal {
  private readonly market: Market;
  private readonly onSelect: (symbol: string, tf: string) => void;
  private seen = new Set(load<string[]>('btcSig.seen', []));
  private running = false;
  private audio: AudioContext | null = null;
  private blocks = new Map<string, string>();

  constructor(market: Market, onSelect: (symbol: string, tf: string) => void) {
    this.market = market;
    this.onSelect = onSelect;
    document.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const btn = t.closest<HTMLButtonElement>('.btc-sig');
      if (btn) {
        const on = !load('btcSig', true);
        save('btcSig', on);
        btn.textContent = btcSigLabel();
        if (on) void this.scan();
        return;
      }
      const chip = t.closest<HTMLButtonElement>('.ms-coin');
      if (chip) {
        const s = chip.dataset.s!;
        const list: string[] = coinList().map((c): string => c.symbol).filter((x) => (x === s ? !coinOn(x) : coinOn(x)));
        save('ms.coins', list);
        chip.classList.toggle('on', list.includes(s));
        if (list.includes(s)) void this.scan();
        return;
      }
      if (t.closest('.btc-sig-try')) { this.audio ??= new AudioContext(); previewBtc(this.audio); }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    // "choose your own sound" strip next to the try button; the menu may be redrawn, so re-mount when it is missing
    setInterval(() => {
      const b = document.querySelector<HTMLElement>('.btc-sig-try');
      if (!b || b.dataset.picker) return;
      b.dataset.picker = '1';
      mountSoundPicker(b, 'btc', () => { this.audio ??= new AudioContext(); previewBtc(this.audio); }, '🎵 Ana Sinyal müziği');
    }, 1000);
    document.addEventListener('ms-scan', () => void this.scan());
    setTimeout(() => void this.scan(), 60_000);
    setInterval(() => void this.scan(), 2 * 60_000);
  }

  /** Scan now (the page calls it after adding a coin). */
  async scan() {
    if (this.running || !load('btcSig', true)) return;
    this.running = true;
    const hits: BtcCheck[] = [];
    const soft: BtcCheck[] = [];
    this.blocks.clear();
    for (const coin of coinList()) {
      if (!coinOn(coin.symbol)) { results.delete(coin.symbol); continue; }
      const states: TfState[] = [];
      const funding = this.market.rows.get(coin.symbol)?.funding ?? null;
      const rows: string[] = [];
      for (const tf of BTC_TFS) {
        try {
          const bars = (await candles(coin.symbol, tf, 400)).slice(0, -1);
          const h = await htfTrend(coin.symbol, tf).catch(() => 0);
          const c = checkBtc(tf, bars, h, funding);
          states.push({ tf, htf: h, wave: c?.wave ?? waveOf(bars), check: c });
          const arrow = h > 0 ? '▲' : h < 0 ? '▼' : '–';
          const w = c?.wave ?? waveOf(bars);
          const ewTag = w ? ` · <span class="btc-ew">EW ${w}</span>` : '';
          if (!c) rows.push(`<li><b>${LABEL[tf]}</b> üst TF (${LABEL[HTF[tf]] ?? HTF[tf]}) ${arrow} · tetik yok${ewTag}</li>`);
          else {
            const k = (x: boolean) => (x ? '✓' : '✗');
            rows.push(`<li class="${c.ok ? 'ok' : ''}"><b>${LABEL[tf]}</b> ${c.dir > 0 ? '▲ AL' : '▼ SAT'} · ${c.trigger} · Üst TF ${k(c.htf)} Hacim ${k(c.vol)} Lik. ${k(c.liq)} Fon. ${k(c.fund)}${c.sweep ? ' · 🧲 süpürme ✓' : ''}${ewTag}</li>`);
            const key = `${coin.symbol}|${tf}|${c.time}|${c.dir}`;
            if (c.ok && !this.seen.has(key)) { this.seen.add(key); hits.push({ ...c, symbol: coin.symbol }); }
            // 3/4 (17.12, user's request): a quiet heads-up, once per setup; it rings again as ★★★ if the 4th comes
            const n = [c.htf, c.vol, c.liq, c.fund].filter(Boolean).length;
            if (!c.ok && n === 3 && load('btcSig.soft', true) && !this.seen.has(`3|${key}`)) { this.seen.add(`3|${key}`); soft.push({ ...c, symbol: coin.symbol }); }
          }
        } catch {
          rows.push(`<li><b>${LABEL[tf]}</b> veri alınamadı</li>`);
          states.push({ tf, htf: 0, wave: '', check: null, error: true });
        }
      }
      results.set(coin.symbol, states);
      document.dispatchEvent(new CustomEvent('ms-update'));
      this.blocks.set(coin.symbol, `<div class="ms-coin-head">${coin.icon} ${coin.name}</div><ul class="btc-sig-list">${rows.join('')}</ul>`);
    }
    status = `${[...this.blocks.values()].join('')}<small>Son tarama ${new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} · 2 dk'da bir</small>`;
    const el = document.getElementById('btc-sig-status');
    if (el) el.innerHTML = status;
    lastScan = Date.now();
    document.dispatchEvent(new CustomEvent('ms-update'));
    save('btcSig.seen', [...this.seen].slice(-500));
    this.running = false;
    if (hits.length) this.ring(hits);
    else if (soft.length) this.ringSoft(soft);
  }

  /** ★★☆ 3/4: small toast + soft two-note chime, no flash. */
  private ringSoft(list: BtcCheck[]) {
    const toasts = document.getElementById('toasts');
    for (const h of list) {
      const coin = coinOf(h.symbol ?? 'BTCUSDT');
      const k = (x: boolean) => (x ? '✓' : '✗');
      const text = `${coin.icon} ${coin.name} Ana Sinyal 3/4: ${LABEL[h.tf]} ${h.dir > 0 ? '▲ LONG' : '▼ SHORT'} hazırlanıyor`;
      const detail = `${h.trigger} · Üst TF ${k(h.htf)} Hacim ${k(h.vol)} Lik. ${k(h.liq)} Fon. ${k(h.fund)} · eksik şart gelirse ★★★ alarmı çalar · giriş ${fmt(h.entry)} · stop ${fmt(h.stop)}`;
      if (!toasts) continue;
      const t = document.createElement('div');
      t.className = `toast ${h.dir > 0 ? 'up' : 'down'} soft3`;
      t.setAttribute('role', 'status');
      t.innerHTML = `<b>★★☆ ${text}</b><span>${detail}</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      t.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('.toast-x')) this.onSelect(coin.symbol, h.tf); });
      toasts.prepend(t);
      setTimeout(() => t.remove(), 60_000);
    }
    try {
      this.audio ??= new AudioContext(); void this.audio.resume();
      const a = this.audio, up = list[0].dir > 0, t0 = a.currentTime + 0.05;
      (up ? [659, 880] : [880, 659]).forEach((f, i) => {
        const o = a.createOscillator(), g = a.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t0 + i * 0.22); g.gain.linearRampToValueAtTime(0.12, t0 + i * 0.22 + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + i * 0.22 + 0.5);
        o.connect(g).connect(a.destination); o.start(t0 + i * 0.22); o.stop(t0 + i * 0.22 + 0.55);
      });
    } catch { /* no audio */ }
  }

  private ring(hits: BtcCheck[]) {
    const toasts = document.getElementById('toasts');
    for (const h of hits) {
      const coin = coinOf(h.symbol ?? 'BTCUSDT');
      const text = `${coin.icon} ${coin.name} Ana Sinyal: ${LABEL[h.tf]} ${h.dir > 0 ? '▲ LONG' : '▼ SHORT'}`;
      const detail = `${h.trigger}${h.sweep ? ' · likidite süpürmesi ✓' : ''}${h.wave ? ` · Elliott: ${h.wave}` : ''}${h.liqTarget ? ` · likidite hedefi ${h.liqTarget}` : ''} · giriş ${fmt(h.entry)} · stop ${fmt(h.stop)} · H1 ${fmt(h.targets[0])} · H2 ${fmt(h.targets[1])} · H3 ${fmt(h.targets[2])}`;
      if (toasts) {
        const t = document.createElement('div');
        t.className = `toast ${h.dir > 0 ? 'up' : 'down'} triple`;
        t.setAttribute('role', 'alert');
        t.innerHTML = `<b>★★★ ${text}</b><span>${detail}</span><span class="confirm-line">Üst TF ✓ · Hacim ✓ · Likidasyon ✓ · Fonlama ✓</span><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
        t.addEventListener('click', (e) => {
          if ((e.target as HTMLElement).closest('.toast-x')) return;
          this.onSelect(coin.symbol, h.tf);
          focusSignal({ time: h.time, close: h.close, dir: h.dir > 0 ? 1 : -1, label: `${coin.name} Ana`, entry: h.entry, stop: h.stop, targets: h.targets }, ['ob', 'ms']);
        });
        toasts.prepend(t);
      }
      try { if ('Notification' in window && Notification.permission === 'granted') new Notification(`FETTAH · ${text}`, { body: detail, tag: `ms-${coin.symbol}-${h.tf}-${h.time}` }); } catch { /* toast is enough */ }
    }
    const best = hits[hits.length - 1];
    const bc = coinOf(best.symbol ?? 'BTCUSDT');
    setupFlash(`${bc.name} · ${LABEL[best.tf]} · ${best.dir > 0 ? 'LONG' : 'SHORT'}`, `${best.trigger}${best.wave ? ` · Elliott: ${best.wave}` : ''} · giriş ${fmt(best.entry)} · stop ${fmt(best.stop)} · H1 ${fmt(best.targets[0])} · H3 ${fmt(best.targets[2])}`, best.dir, 'btc', kicker(bc.symbol), ['Üst TF ✓', 'Hacim ✓', 'Likidasyon ✓', 'Fonlama ✓']);
    try { this.audio ??= new AudioContext(); void this.audio.resume(); void playBtc(this.audio, best.dir); } catch { /* no audio */ }
  }
}
