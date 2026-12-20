// "🧭 Zaman kuralı" (19.12, user's request: which indicator on which timeframe, as an automatic rule on the screen).
// Changing the timeframe switches the four trend indicators (trend4.ts) to the set that was measured best there, and a
// button on the chart says what they read now; a tap opens all timeframes. A choice made by hand stays until the
// timeframe changes. Closed candles only. Walk-forward (19.12, 12 coins, 2024-2026): no proven edge for the 1h / 4h signals, alone or paired; the card says so.

import { candles } from './api';
import { px } from './format';
import type { Bar } from './indicators';
import type { IndicatorMenu } from './indicator-menu';
import { load, save } from './storage';
import { donchian, ott, rangeFilter, T4_RULE, type Trend4Id } from './trend4';

const DORT: Trend4Id[] = ['dtt', 'rngf', 'ott', 'emas'];
/** The indicators that belong on a timeframe. */
export const kuralSeti = (tf: string): Trend4Id[] => (tf === '1h' ? ['dtt', 'rngf'] : tf === '4h' ? ['dtt', 'ott'] : ['dtt']);
const AD: Record<string, string> = { '1m': '1dk', '5m': '5dk', '15m': '15dk', '30m': '30dk', '1h': '1s', '2h': '2s', '4h': '4s', '1d': '1g' };

export interface AnaYon { yukari: boolean; puan: number; olcek: number; stop: number | null }
export function anaYon(gun: Bar[]): AnaYon | null {
  const d = donchian(gun), k = gun.length - 1;
  return k >= 0 && d.olcek[k] >= 5 ? { yukari: d.yon[k] === 1, puan: d.puan[k], olcek: d.olcek[k], stop: d.stop[k] } : null;
}

export interface Durum { karar: 'AL' | 'SAT' | 'BEKLE'; neden: string; yas?: number; entry?: number; stop?: number; target?: number }
/** What the rule of 1h (rngf) or 4h (ott) says on closed candles: a running signal that the daily direction supports, or wait. */
export function kuralDurumu(id: 'rngf' | 'ott', bars: Bar[], ana: AnaYon | null): Durum {
  const f = (id === 'rngf' ? rangeFilter : ott)(bars).donusler.at(-1), n = bars.length - 1;
  if (!f || n - f.i > T4_RULE.maxBars) return { karar: 'BEKLE', neden: 'yeni sinyal yok' };
  if (!f.uyum) return { karar: 'BEKLE', neden: 'son dönüş EMA 50/200 yönüne ters' };
  const al = f.dir > 0, yon = al ? 'AL' : 'SAT';
  for (let i = f.i + 1; i <= n; i++) {
    if (al ? bars[i].low <= f.stop : bars[i].high >= f.stop) return { karar: 'BEKLE', neden: `son ${yon} stop oldu` };
    if (al ? bars[i].high >= f.target : bars[i].low <= f.target) return { karar: 'BEKLE', neden: `son ${yon} hedefe vardı, yenisini bekle` };
  }
  if (!ana) return { karar: 'BEKLE', neden: `${yon} var ama günlük yön bilinmiyor` };
  if (ana.yukari !== al) return { karar: 'BEKLE', neden: `${yon} var ama günlük yön desteklemiyor` };
  return { karar: yon, neden: 'günlük yön de uygun', yas: n - f.i, entry: f.entry, stop: f.stop, target: f.target };
}

const renk = (k: string) => (k === 'AL' ? 'up' : k === 'SAT' ? 'down' : '');
const isaret = (k: string) => (k === 'AL' ? '▲ AL' : k === 'SAT' ? '▼ SAT' : '⏸ BEKLE');

let metin = '🧭 Zaman kuralı';
/** The button, placed by ind-dock.ts beside "İndikatörler". */
export const kuralDugme = () => `<button type="button" class="idk-chip zk-btn" title="Hangi zaman diliminde hangi gösterge: ayrıntı için basın">${metin}</button>`;

export class ZamanKurali {
  private readonly menu: IndicatorMenu;
  private readonly read: () => { symbol: string; tf: string };
  private readonly kart = document.createElement('div');
  private symbol = '';
  private at = 0;
  private busy = false;
  private ana: AnaYon | null = null;
  private d: { '1h': Durum; '4h': Durum } | null = null;

  constructor(menu: IndicatorMenu, read: () => { symbol: string; tf: string }) {
    this.menu = menu;
    this.read = read;
    this.kart.className = 'zk-kart';
    this.kart.hidden = true;
    document.querySelector('.chart-area')!.append(this.kart);
    document.addEventListener('click', (e) => {
      const x = e.target as HTMLElement;
      if (x.closest('.zk-btn')) { this.kart.hidden = !this.kart.hidden; this.ciz(); return; }
      if (x.closest('.zk-x')) { this.kart.hidden = true; return; }
      if (!x.closest('.zk-oto')) return;
      save('zk.on', !load('zk.on', true));
      save('zk.tf', null);
      this.uygula();
      this.ciz();
    });
    this.tick();
    setInterval(() => this.tick(), 1000);
  }

  /** Only a change of timeframe switches indicators, so a choice made by hand is left alone until then. */
  private uygula() {
    const { tf } = this.read();
    if (!load('zk.on', true) || !tf || load<string | null>('zk.tf', null) === tf) return;
    save('zk.tf', tf);
    const want = kuralSeti(tf), on = this.menu.all;
    for (const id of DORT) if (on.has(id) !== want.includes(id)) this.menu.set(id, want.includes(id));
  }

  private tick() {
    this.uygula();
    const { symbol } = this.read();
    if (symbol !== this.symbol) { this.symbol = symbol; this.ana = null; this.d = null; this.at = 0; }
    if (symbol && !this.busy && Date.now() - this.at > 120_000) void this.yukle(symbol);
    this.ciz();
  }

  private async yukle(symbol: string) {
    this.busy = true;
    this.at = Date.now();
    try {
      const [g, h1, h4] = (await Promise.all([candles(symbol, '1d', 700), candles(symbol, '1h', 1000), candles(symbol, '4h', 1000)])).map((b) => b.slice(0, -1));
      if (symbol !== this.symbol) return;
      this.ana = anaYon(g);
      this.d = { '1h': kuralDurumu('rngf', h1, this.ana), '4h': kuralDurumu('ott', h4, this.ana) };
    } catch { this.at = Date.now() - 90_000; /* again in half a minute */ } finally { this.busy = false; }
  }

  private ciz() {
    const { tf, symbol } = this.read(), ad = AD[tf] ?? tf, d = tf === '1h' || tf === '4h' ? this.d?.[tf] : null, ana = this.ana;
    const yon = ana ? (ana.yukari ? '▲ ana yön yukarı' : '▼ yukarı trend yok') : 'hesaplanıyor…';
    metin = `🧭 ${ad}: ${d ? `<b class="zk-k ${renk(d.karar)}">${isaret(d.karar)}</b>` : tf === '1h' || tf === '4h' ? 'hesaplanıyor…' : yon}`;
    const b = document.querySelector<HTMLElement>('.zk-btn');
    if (b && b.dataset.m !== metin) { b.dataset.m = metin; b.innerHTML = metin; }
    if (this.kart.hidden) return;
    const plan = (x?: Durum) => (!x ? 'hesaplanıyor…' : `<b class="${renk(x.karar)}">${isaret(x.karar)}</b> ${x.neden}${x.entry ? `<small>${x.yas} mum önce · giriş ${px(x.entry)} · stop ${px(x.stop!)} · hedef ${px(x.target!)}</small>` : ''}`);
    const satir = (bu: boolean, a: string, g: string, m: string) => `<tr class="${bu ? 'bu' : ''}"><th>${a}</th><td>${g}</td><td>${m}</td></tr>`;
    const oto = load('zk.on', true);
    const html = `<div class="zk-bas"><b>🧭 Zaman kuralı · ${symbol.replace(/USDT$/, '')}</b><button type="button" class="zk-oto" aria-pressed="${oto}" title="Zaman dilimi değişince göstergeleri kendisi açar / kapatır">${oto ? '✓ Otomatik açık' : 'Otomatik kapalı'}</button><button type="button" class="zk-x" aria-label="Kapat">×</button></div>
      <table><tr><td></td><td>Gösterge</td><td>Şu an</td></tr>
      ${satir(tf === '1d', '1g', 'Donchian', ana ? `<b class="${ana.yukari ? 'up' : 'down'}">${yon}</b> puan ${ana.puan}/${ana.olcek}${ana.stop ? `<small>20 günlük stop ${px(ana.stop)}</small>` : ''}` : this.d ? 'yeterli geçmiş yok' : yon)}
      ${satir(tf === '4h', '4s', 'Donchian + OTT', plan(this.d?.['4h']))}
      ${satir(tf === '1h', '1s', 'Donchian + Range Filter', plan(this.d?.['1h']))}
      ${satir(!['1h', '4h', '1d'].includes(tf), '15dk ve diğerleri', 'Yalnız Donchian', 'Ana yönü gör, işlem için 1s ya da 4s\'e geç. 15dk\'da ölçülen 19 göstergenin hepsi zarar etti.')}</table>
      <p>Kapanmış mumlarla, 2 dakikada bir. <b>Ölçüm (12 coin, 2024-2026, görmediği dönemlerde):</b> 1s ve 4s sinyallerinin kazandırdığı kanıtlanamadı, sonuç sıfıra yakın. Günlük Donchian büyük düşüşleri azalttı. Tavsiye değildir.</p>`;
    if (this.kart.dataset.h !== html) { this.kart.dataset.h = html; this.kart.innerHTML = html; }
  }
}
