// "Karne" view: runs the scorecard over the most traded pairs on 15m, 1h and 4h (1000 closed
// Binance candles each, signals in the last 700) and shows, per source and per timeframe, how
// many signals there were, how many hit the target and the average result in R.

import { candles, positioning } from './api';
import { TGF } from './indicators';
import type { Market } from './market';
import { MUTE_MIN, SOURCE_NAME, isMuted, scoreSignals, summarize, type Card, type Outcome, type Source } from './scorecard';
import { load, save } from './storage';
import { flowOn } from './studies';

const TFS = ['15m', '1h', '4h'] as const;
const LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s' };
const SPAN = 700;
const PERIOD: Record<string, string> = { '15m': '~7 gün', '1h': '~29 gün', '4h': '~4 ay' };

interface Saved { at: number; coins: number; byTf: Record<string, Card[]>; all: Card[]; failed: number }

export class ScorecardView {
  private readonly market: Market;
  private readonly body = document.getElementById('sc-body')!;
  private readonly tfBody = document.getElementById('sc-tf-body')!;
  private readonly meta = document.getElementById('sc-meta')!;
  private readonly countSel = document.getElementById('sc-count') as HTMLSelectElement;
  private readonly runBtn = document.getElementById('sc-run') as HTMLButtonElement;
  private readonly muteBtn = document.getElementById('sc-mute') as HTMLButtonElement;
  private running = false;
  private data: Saved | null = load<Saved | null>('sc.last', null);

  constructor(market: Market) {
    this.market = market;
    this.countSel.value = String(load('sc.count', 20));
    this.countSel.addEventListener('change', () => save('sc.count', Number(this.countSel.value)));
    this.runBtn.addEventListener('click', () => void this.run());
    this.muteBtn.addEventListener('click', () => {
      save('sc.autoMute', !load('sc.autoMute', true));
      this.render();
    });
    // the mute list should follow the market: recount once a day in the background
    setTimeout(() => { if (!this.data || Date.now() - this.data.at > 24 * 3600_000) void this.run(); }, 3 * 60_000);
    setInterval(() => { if (this.data && Date.now() - this.data.at > 24 * 3600_000) void this.run(); }, 3600_000);
    this.render();
  }

  setActive(on: boolean) {
    if (on && !this.data) void this.run();
  }

  async run() {
    if (this.running) return;
    const n = Number(this.countSel.value) || 20;
    const symbols = [...this.market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).slice(0, n).map((r) => r.symbol);
    if (!symbols.length) { this.meta.textContent = 'Piyasa verisi bekleniyor…'; setTimeout(() => void this.run(), 3_000); return; }
    this.running = true;
    this.runBtn.disabled = true;
    const cfg = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) };
    const jobs = symbols.flatMap((symbol) => TFS.map((tf) => ({ symbol, tf })));
    const total = jobs.length;
    const byTf: Record<string, Outcome[]> = { '15m': [], '1h': [], '4h': [] };
    let done = 0;
    let failed = 0;
    const next = async (): Promise<void> => {
      const job = jobs.shift();
      if (!job) return;
      try {
        const [all, flow] = await Promise.all([candles(job.symbol, job.tf, 1000), positioning(job.symbol, job.tf)]);
        const bars = all.slice(0, -1);
        byTf[job.tf].push(...scoreSignals(bars, flowOn(bars, flow), SPAN, cfg));
      } catch {
        failed++;
      }
      this.meta.textContent = `Hesaplanıyor… ${++done}/${total}`;
      await new Promise((r) => setTimeout(r, 120));
      return next();
    };
    await Promise.all([next(), next(), next()]);
    this.data = {
      at: Date.now(),
      coins: symbols.length,
      failed,
      all: summarize(Object.values(byTf).flat()),
      byTf: Object.fromEntries(TFS.map((tf) => [tf, summarize(byTf[tf])])),
    };
    save('sc.last', this.data);
    this.running = false;
    this.runBtn.disabled = false;
    this.render();
  }

  private row(c: Card, tf?: string) {
    const pct = c.winRate === null ? '–' : `%${Math.round(c.winRate * 100)}`;
    const avg = c.avgR === null ? '–' : `${c.avgR >= 0 ? '+' : ''}${c.avgR.toFixed(2)}R`;
    const tone = c.avgR === null ? '' : c.avgR > 0.05 ? 'up' : c.avgR < -0.05 ? 'down' : '';
    const muted = tf && isMuted(c.source as Source, tf) ? ' <span class="sc-g bad">🔕 alarm susturuldu</span>' : '';
    const grade = c.closed < MUTE_MIN ? '<span class="sc-few">az örnek</span>' : c.avgR! > 0.25 ? '<span class="sc-g ok">güçlü</span>' : c.avgR! > 0 ? '<span class="sc-g">pozitif</span>' : '<span class="sc-g bad">zayıf</span>';
    return `<tr><td class="w3-sym">${SOURCE_NAME[c.source as Source]}</td>${tf ? `<td>${LABEL[tf]}</td>` : ''}<td class="num">${c.count}</td><td class="num">${c.closed}</td><td class="num">${pct}</td><td class="num sc-r ${tone}">${avg}</td><td class="num sc-r ${tone}">${c.totalR >= 0 ? '+' : ''}${c.totalR.toFixed(1)}R</td><td>${grade}${muted}</td></tr>`;
  }

  private render() {
    const on = load('sc.autoMute', true);
    this.muteBtn.textContent = on ? '🔕 Zayıfları sustur: açık' : '🔔 Zayıfları sustur: kapalı';
    this.muteBtn.setAttribute('aria-pressed', String(on));
    const d = this.data;
    if (!d) {
      this.meta.textContent = this.running ? 'Hesaplanıyor…' : 'Henüz hesaplanmadı';
      this.body.innerHTML = `<tr><td colspan="7" class="w3-empty">Karne hesaplanıyor…</td></tr>`;
      this.tfBody.innerHTML = '';
      return;
    }
    const time = new Date(d.at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    this.meta.textContent = `${d.coins} coin × 15dk/1s/4s · son ${SPAN} mum (15dk ${PERIOD['15m']}, 1s ${PERIOD['1h']}, 4s ${PERIOD['4h']}) · ${time}${d.failed ? ` · ${d.failed} istek alınamadı` : ''}`;
    this.body.innerHTML = [...d.all].sort((a, b) => (b.avgR ?? -9) - (a.avgR ?? -9)).map((c) => this.row(c)).join('');
    this.tfBody.innerHTML = TFS.flatMap((tf) => d.byTf[tf].map((c) => this.row(c, tf))).join('');
  }
}

