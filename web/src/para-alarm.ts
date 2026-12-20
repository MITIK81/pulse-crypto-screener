// Alarm of "Para akışı uyumsuzluğu" (para-akisi.ts): the coin on the chart and the 20 most traded ones, 15m to 1d, every 5 minutes, closed
// candles only. Each event rings once; the first scan only learns.

import { candles } from './api';
import { STABLE } from './divalarm';
import { TRADFI } from './btc-signal';
import type { Market } from './market';
import { playSoft } from './melody';
import { paraAkisi, paraText, paraTitle } from './para-akisi';
import { paraOdds } from './para-odds';
import { evreText, evreTitle, trendEvre } from './evre';
import { TGF } from './indicators';
import { gecmisText, type Olay } from './gecmis';
import { geriOlay, geriText, geriTitle } from './geri-test';
import { onText, onTitle, onUyarilar } from './on-uyari';
import { kirilimOdds, kirilimText, kirilimTitle, trendKirilim } from './kirilim';
import { load, save } from './storage';
import { ucluDonus, ucluOdds, ucluText, ucluTitle } from './uclu-donus';
import { btcTrend } from './wave3';
import { teknikYorum } from './yorum';

// the coin on the chart is read on every timeframe, the others on four
const OPEN_TFS = ['5m', '15m', '30m', '1h', '2h', '4h', '1d'], TFS = ['15m', '1h', '4h', '1d'], LABEL: Record<string, string> = { '5m': '5dk', '15m': '15dk', '30m': '30dk', '1h': '1s', '2h': '2s', '4h': '4s', '1d': '1g' };
export const paraAlarmLabel = () => (load('paraAlarm', true) ? '🔔 Para ve trend alarmı açık' : '🔕 Para ve trend alarmı kapalı');

interface Hit { symbol: string; tf: string; dir: 1 | -1; title: string; text: string; note: string }

export class ParaAlarm {
  private readonly market: Market;
  private readonly open: () => string;
  private running = false;
  private learning = load<string[] | null>('para.seen', null) === null;
  private readonly seen = new Set<string>(load<string[]>('para.seen', []));
  private audio: AudioContext | null = null;

  constructor(market: Market, open: () => string) {
    this.market = market;
    this.open = open;
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.para-alarm');
      if (!btn) return;
      const on = !load('paraAlarm', true);
      save('paraAlarm', on);
      btn.textContent = paraAlarmLabel();
      if (on) { this.chime(1); void this.scan(); }
    });
    document.addEventListener('pointerdown', () => { this.audio ??= new AudioContext(); void this.audio.resume(); }, { once: true });
    setTimeout(() => void this.scan(), 200_000);
    setInterval(() => void this.scan(), 5 * 60_000);
  }

  async scan() {
    if (this.running || !load('paraAlarm', true)) return;
    const busiest = [...this.market.rows.values()].filter((r) => r.price > 0 && !STABLE.test(r.symbol) && !TRADFI.test(r.symbol)).sort((a, b) => b.vol24h - a.vol24h).slice(0, 20).map((r) => r.symbol);
    if (!busiest.length) return;
    const symbols = [...new Set([this.open(), ...busiest])].filter(Boolean);
    this.running = true;
    const hits: Hit[] = [], btc: Record<string, number> = {};
    let failed = 0;
    for (const symbol of symbols) for (const tf of symbol === symbols[0] ? OPEN_TFS : TFS) {
      try {
        const bars = (await candles(symbol, tf, 1000, true)).slice(0, -1), s = paraAkisi(bars).signals.at(-1);
        btc[tf] ??= btcTrend((await candles('BTCUSDT', tf, 1000, true)).slice(0, -1));
        const own = symbol === symbols[0] || tf !== '15m', cfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) }, last = bars.length - 1;
        const note = (dir: 1 | -1, kind: Olay) => `${teknikYorum(bars, { dir, btc: btc[tf] as 1 | -1 | 0 })} ${gecmisText(bars, kind, dir, cfg)}`;
        // the coin on the chart also rings when its trend starts or shows signs of ending
        const now = symbol === symbols[0] ? trendEvre(bars) : null, before = now && trendEvre(bars.slice(0, -1));
        if (now && before && now.phase !== 'run' && (now.phase !== before.phase || now.dir !== before.dir)) {
          const key = `evre|${symbol}|${tf}|${bars[bars.length - 1].time}`;
          if (!this.seen.has(key)) { this.seen.add(key); hits.push({ symbol, tf, dir: now.dir, title: evreTitle(now), text: evreText(now), note: note(now.dir, 'trend') }); }
        }
        // before the turn: RSI close to the far side while the old trend still stands; after it: the first pullback
        const soon = own ? onUyarilar(bars, cfg).at(-1) : undefined, back = own ? geriOlay(bars, cfg) : null;
        if (soon && soon.i === last && !this.seen.has(`on|${symbol}|${tf}|${bars[last].time}`)) { this.seen.add(`on|${symbol}|${tf}|${bars[last].time}`); hits.push({ symbol, tf, dir: soon.dir, title: onTitle(soon.dir), text: onText(soon, tf), note: note(soon.dir, 'on') }); }
        if (back && !this.seen.has(`geri|${symbol}|${tf}|${bars[last].time}`)) { this.seen.add(`geri|${symbol}|${tf}|${bars[last].time}`); hits.push({ symbol, tf, dir: back.dir, title: geriTitle(back), text: geriText(back, bars, tf), note: note(back.dir, 'geri') }); }
        // MACD, Bollinger and RSI together: only three out of three rings, two did no better than chance
        const three = own ? ucluDonus(bars).at(-1) : undefined, key3 = `donus|${symbol}|${tf}|${bars[last].time}`;
        if (three && three.i === last && three.count === 3 && !this.seen.has(key3)) { this.seen.add(key3); hits.push({ symbol, tf, dir: three.dir, title: ucluTitle(three), text: `${ucluText(three)} ${ucluOdds(tf, three)}`, note: note(three.dir, 'donus') }); }
        // a break of Trend Gücü's line: every timeframe for the coin on the chart, from 1h up for the others
        const cut = own ? trendKirilim(bars, cfg).breaks.at(-1) : undefined;
        if (cut && cut.i === bars.length - 1) {
          const key = `kir|${symbol}|${tf}|${bars[cut.i].time}`;
          if (!this.seen.has(key)) { this.seen.add(key); hits.push({ symbol, tf, dir: cut.dir > 0 ? -1 : 1, title: kirilimTitle(cut.dir), text: `${kirilimText(cut.dir)} ${kirilimOdds(tf)}`, note: note(cut.dir > 0 ? -1 : 1, 'kirilim') }); }
        }
        if (!s || s.i !== bars.length - 1) continue;
        const key = `${symbol}|${tf}|${bars[s.i].time}`;
        if (this.seen.has(key)) continue;
        this.seen.add(key);
        hits.push({ symbol, tf, dir: s.dir, title: `💵 ${paraTitle(s.dir)}`, text: `${paraText(s.read)} ${paraOdds(tf, s.dir)}`, note: note(s.dir, 'para') });
      } catch {
        failed++;
      }
    }
    this.running = false;
    if (failed > (symbols.length * TFS.length) / 2) return;
    save('para.seen', [...this.seen].slice(-400));
    if (this.learning) { this.learning = false; return; }
    if (hits.length) this.ring(hits);
  }

  private ring(hits: Hit[]) {
    const box = document.getElementById('toasts');
    for (const h of hits.slice(0, 4)) {
      const title = `${h.title}: ${h.symbol.replace(/USDT$/, '')} ${LABEL[h.tf]}`;
      const toast = document.createElement('div');
      toast.className = `toast ${h.dir > 0 ? 'up' : 'down'}`;
      toast.dataset.para = `${h.symbol}|${h.tf}`;
      toast.setAttribute('role', 'alert');
      toast.innerHTML = `<b>${title}</b><span>${h.text}</span><small class="toast-note">🤖 ${h.note}</small><button type="button" class="toast-x" aria-label="Kapat">×</button>`;
      box?.prepend(toast);
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification(`Fettah · ${title}`, { body: h.text, tag: `fettah-${h.title}-${h.symbol}-${h.tf}` });
      } catch {
        // the card and the tune already said it
      }
    }
    this.chime(hits[0].dir);
  }

  private chime(dir: number) {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
      playSoft(this.audio, dir);
    } catch {
      // no audio available
    }
  }
}
