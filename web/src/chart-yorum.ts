// "Otomatik yorum" (18.12, user's request): a card on the chart that reads the open coin on the open timeframe and rewrites
// itself when either changes. The text is built by rules from closed candles; the probabilities come from forecast.ts and the
// web figures from web-mood.ts. It also hands the forecasts to the chart, which draws them. Not advice.

import { candles } from './api';
import { forecast, forecastOn, ladder, price, TF_LABEL as LABEL, TF_SEC, type Forecast } from './forecast';
import { atr, ema, macd, mfi, rsi, sma, trendPowerFilter, type Bar } from './indicators';
import { load, save } from './storage';
import { webMood, type WebMood } from './web-mood';
import { paraAkisi, paraText, paraTitle } from './para-akisi';
import { paraOdds } from './para-odds';
import { gecmisHtml } from './gecmis';
import { balinalar, balinaOdds, balinaText, balinaTitle } from './balina';
import { ucluDonus, ucluOdds, ucluText, ucluTitle } from './uclu-donus';
import { above, readUpper, upperHtml, type UpperRead } from './ust-zaman';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const fmt = (v: number) => (v >= 1000 ? v.toFixed(1) : v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));
const word = (d: number) => (d > 0 ? 'yukarı' : d < 0 ? 'aşağı' : 'yatay');

export interface Reading { dir: -1 | 0 | 1; agree: number; of: number; lines: string[] }

/** Which way EMA 50/200 point, 0 with too little history. */
function emaDir(closes: number[]): number {
  const f = ema(closes, 50).at(-1), s = ema(closes, 200).at(-1);
  return f == null || s == null ? 0 : Math.sign(f - s);
}

/** `btc`: BTC's closed candles on the same timeframe; null when the coin is BTC itself or they are missing. */
export function readChart(bars: Bar[], btc: Bar[] | null): Reading | null {
  if (bars.length < 60) return null;
  const closes = bars.map((b) => b.close), last = bars.length - 1, now = closes[last];
  const trend = emaDir(closes), power = Math.sign(trendPowerFilter(bars).dir.at(-1) ?? 0);
  const r = rsi(closes, 14)[last] ?? 50, hist = macd(closes).hist, h0 = hist[last] ?? 0, h1 = hist[last - 1] ?? 0;
  const lead = btc && btc.length >= 200 ? emaDir(btc.map((b) => b.close)) : null;
  const votes = [trend, power, Math.sign(h0), r >= 55 ? 1 : r <= 45 ? -1 : 0, ...(lead === null ? [] : [lead])];
  const sum = votes.reduce((a, v) => a + v, 0);
  const dir = sum >= 2 ? 1 : sum <= -2 ? -1 : 0;

  const win = bars.slice(-51, -1), hi = Math.max(...win.map((b) => b.high)), lo = Math.min(...win.map((b) => b.low));
  const up = ((hi - now) / now) * 100, down = ((now - lo) / now) * 100;
  const vAvg = sma(bars.map((b) => b.volume), 20)[last] ?? 0, k = vAvg ? bars[last].volume / vAvg : 1;
  const a = atr(bars, 14)[last] ?? 0;

  const lines = [
    `<b>Yön:</b> ${trend ? `ana trend ${word(trend)} (EMA 50/200)` : 'ana trend için mum az'}, Trend Gücü ${word(power)}.`,
    `<b>Momentum:</b> RSI ${r.toFixed(0)}${r >= 70 ? ', aşırı alım' : r <= 30 ? ', aşırı satım' : ''}; MACD ${h0 >= 0 ? 'yukarı' : 'aşağı'} tarafta, ${Math.abs(h0) >= Math.abs(h1) ? 'güçleniyor' : 'zayıflıyor'}.`,
    `<b>Hacim:</b> son mum ortalamanın ${k.toFixed(1)} katı${k >= 1.5 ? ', ilgi yüksek' : k <= 0.6 ? ', ilgi düşük' : ''}. Mum boyu yaklaşık %${((a / now) * 100).toFixed(2)}.`,
    `<b>Seviyeler:</b> ${up > 0 ? `direnç ${fmt(hi)} (%${up.toFixed(1)} yukarıda)` : `son 50 mumun tepesi ${fmt(hi)} aşıldı`}, ${down > 0 ? `destek ${fmt(lo)} (%${down.toFixed(1)} aşağıda)` : `son 50 mumun dibi ${fmt(lo)} kırıldı`}.`,
  ];
  if (lead !== null) lines.push(`<b>BTC:</b> aynı zaman diliminde ${word(lead)}${dir && lead ? (lead === dir ? ', uyumlu' : ', ters') : ''}.`);
  const care: string[] = [];
  if (!dir) care.push('göstergeler aynı yönü göstermiyor');
  if (r >= 70) care.push('RSI aşırı alımda, geri çekilme gelebilir');
  if (r <= 30) care.push('RSI aşırı satımda, tepki yükselişi gelebilir');
  if (dir > 0 && up > 0 && up < 1) care.push('direnç çok yakın');
  if (dir < 0 && down > 0 && down < 1) care.push('destek çok yakın');
  if (dir && trend && trend !== dir) care.push('ana trende ters');
  if (dir && lead && lead !== dir) care.push('BTC ters yönde');
  if (k <= 0.6) care.push('hacim düşük');
  if (care.length) lines.push(`<b>⚠ Dikkat:</b> ${care.join('; ')}.`);
  return { dir, agree: votes.filter((v) => v === (dir || 2)).length, of: votes.length, lines };
}

/** Two-sided bar: green share up, red share down. */
const meter = (up: number) => `<span class="cy-meter"><i style="width:${up.toFixed(0)}%"></i></span>`;

function oddsHtml(list: Forecast[], own: string): string {
  if (!list.length) return '<p>Bu zaman dilimi için ölçülmüş tahmin yok.</p>';
  const rows = list.map((f) => `<tr class="${f.tf === own ? 'own' : ''}" title="${f.dir ? `Analist çoğunluğunun hedefi: ${price(f.target)}` : 'Analistler kararsız'}"><th>${LABEL[f.tf]}</th><td class="up">▲ %${f.up.toFixed(0)}</td><td>${meter(f.up)}</td><td class="down">▼ %${(100 - f.up).toFixed(0)}</td><td>${price(f.low)} – ${price(f.high)}</td><td>%${f.hit.toFixed(0)}</td></tr>`).join('');
  const f = list.find((x) => x.tf === own) ?? list[0];
  return `<table><tr><th></th><td colspan="3">🔮 Sonraki 6 mum</td><td title="Geçmişte hareketlerin %80'i böyle bir aralıkta kaldı.">%80 aralık</td><td title="Modelin görmediği geçmiş dönemde analist çoğunluğunun yönü doğru bilme oranı. %50 yazı tura demektir.">İsabet</td></tr>${rows}</table><p><em>Yön için ölçülen isabet %50 civarında: ok bir görüştür, kesinlik değil. Aralık daha güvenilir.</em></p>
    <p><b class="up">▲ ${f.bulls.length} analist:</b> ${f.bulls.join(', ') || '–'}</p><p><b class="down">▼ ${f.bears.length} analist:</b> ${f.bears.join(', ') || '–'}</p>`;
}

/** Money against price: an alert box while they disagree, one quiet line otherwise, and the money flow index. */
/** On-Balance Volume: volume of rising candles minus that of falling ones; compared over the last 12 candles with the price. */
export function obvRead(bars: Bar[], window = 12): { obv: 1 | -1 | 0; agrees: boolean } | null {
  if (bars.length <= window) return null;
  let sum = 0;
  const last = bars.slice(-window - 1), price = Math.sign(last[window].close - last[0].close);
  for (let i = 1; i <= window; i++) sum += Math.sign(last[i].close - last[i - 1].close) * last[i].volume;
  const obv = Math.sign(sum) as 1 | -1 | 0;
  return { obv, agrees: !obv || !price || obv === price };
}

function obvHtml(bars: Bar[]): string {
  const o = obvRead(bars);
  return o ? `<p><b>📦 Hacim dengesi (OBV):</b> son 12 mumda <b class="${o.obv > 0 ? 'up' : o.obv < 0 ? 'down' : ''}">${o.obv > 0 ? '▲ yükseliyor' : o.obv < 0 ? '▼ düşüyor' : '◆ yatay'}</b>, ${o.agrees ? 'fiyatla uyumlu' : 'fiyatla ters: hareketi hacim desteklemiyor'}.</p>` : '';
}

function donusHtml(bars: Bar[], tf: string): string {
  const d = ucluDonus(bars).at(-1), ago = d ? bars.length - 1 - d.i : 99;
  if (!d || ago > 20) return '<p><b>🔱 Üçlü dönüş</b> (MACD, Bollinger, RSI): son 20 mumda yok.</p>';
  const text = `<b>${ucluTitle(d)}</b> · ${ago ? `${ago} mum önce` : 'son mumda'}<p>${ucluText(d)}</p><p>${ucluOdds(tf, d)}</p>`;
  return d.count === 3 ? `<div class="cy-alert ${d.dir > 0 ? 'in' : 'out'}">${text}</div>` : `<div>${text}</div>`;
}

function balinaHtml(bars: Bar[], tf: string): string {
  const d = balinalar(bars).at(-1), ago = d ? bars.length - 1 - d.i : 99;
  return !d || ago > 30 ? '<p><b>🐋 Balina:</b> son 30 mumda büyük tek yönlü işlem yok.</p>' : `<p><b>${balinaTitle(d)}</b> · ${ago ? `${ago} mum önce` : 'son mumda'}. ${balinaText(d)} ${balinaOdds(tf, d)}</p>`;
}

function paraHtml(bars: Bar[], tf: string): string {
  const { last } = paraAkisi(bars), index = mfi(bars).at(-1) ?? null;
  const money = !last ? '<p><b>💵 Para akışı:</b> alıcı verisi yok.</p>'
    : last.div ? `<div class="cy-alert ${last.div > 0 ? 'in' : 'out'}"><b>${last.div > 0 ? '💵' : '💸'} ${paraTitle(last.div)}</b><p>${paraText(last)}</p><p>${paraOdds(tf, last.div)}</p></div>`
      : `<p><b>💵 Para akışı:</b> ${paraText(last)}</p>`;
  return `${donusHtml(bars, tf)}${balinaHtml(bars, tf)}${money}${obvHtml(bars)}${index === null ? '' : `<table class="cy-web"><tr><th>💰 Para endeksi (MFI)</th><td>${meter(index)}</td><td>${index.toFixed(0)}/100 ${index >= 80 ? 'aşırı alım' : index <= 20 ? 'aşırı satım' : index >= 50 ? 'giriş ağır' : 'çıkış ağır'}</td></tr></table>`}`;
}

function webHtml(w: WebMood | null): string {
  if (!w) return '<p><em>web verisi alınıyor…</em></p>';
  const row = (name: string, v: number | null, text: string) => `<tr><th>${name}</th><td>${v === null ? '–' : meter(v)}</td><td>${v === null ? 'veri yok' : text}</td></tr>`;
  const f = w.fear;
  return `<table class="cy-web">${row('😱 Korku endeksi', f?.value ?? null, `${f?.value}/100 ${esc(f?.label ?? '')}`)}${row('👥 Topluluk', w.community, `%${w.community?.toFixed(0)} olumlu`)}${row('⚖ Long hesaplar', w.longs, `%${w.longs?.toFixed(0)} long`)}${row('🛒 Alıcılar', w.buyers, `%${w.buyers?.toFixed(0)} alım`)}</table>
    ${w.funding === null ? '' : `<p><b>Fonlama:</b> %${w.funding.toFixed(4)}${w.funding >= 0.03 ? ', long tarafı kalabalık' : w.funding <= -0.03 ? ', short tarafı kalabalık' : ', dengeli'}</p>`}${w.notes.map((n) => `<p>📰 ${esc(n)}</p>`).join('')}`;
}

export class ChartYorum {
  private readonly box = document.createElement('div');
  private readonly host: HTMLElement;
  private readonly at: () => { symbol: string; tf: string; seconds: number };
  private run = 0;
  private html = '';
  private web: { of: string; mood: WebMood } | null = null;
  private readonly onOdds: (list: Forecast[]) => void;

  constructor(host: HTMLElement, at: () => { symbol: string; tf: string; seconds: number }, onOdds: (list: Forecast[]) => void) {
    this.host = host;
    this.at = at;
    this.onOdds = onOdds;
    this.box.className = 'cy-card';
    this.box.hidden = true;
    host.append(this.box);
    this.box.classList.toggle('mini', !load('chartYorum', true));
    this.box.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('.cy-close')) { save('chartKart', false); this.box.hidden = true; } }); // only the card goes, the arrows stay
    document.addEventListener('pulse:forecast', () => {
      // switched on again by the button: open and back at its first place, so that it is always found
      if (forecastOn()) { save('chartYorum', true); save('chartYorumPlace', null); this.box.classList.remove('mini'); }
      void this.refresh();
    });
    this.box.addEventListener('pointerdown', (e) => this.drag(e));
    this.box.addEventListener('dblclick', (e) => e.stopPropagation()); // a double click on the chart enlarges it
    new ResizeObserver(() => this.settle()).observe(host);
    setInterval(() => { if (!document.hidden) void this.refresh(); }, 60_000);
  }

  async refresh() {
    const run = ++this.run, { symbol, tf, seconds } = this.at();
    if (!symbol) return;
    if (!forecastOn()) { this.box.hidden = true; this.onOdds([]); return; }
    const name = `${symbol.replace(/USDT$/, '')} ${LABEL[tf] ?? tf}`;
    if (this.box.dataset.of !== name) this.onOdds([]);
    if (this.box.dataset.of !== name) this.draw(name, '<em>yorum hazırlanıyor…</em>', '');
    const closed = (list: Bar[], sec = seconds) => list.filter((b) => b.time + sec <= Date.now() / 1000);
    try {
      const [own, btc] = await Promise.all([candles(symbol, tf, 1000, true), symbol === 'BTCUSDT' ? null : candles('BTCUSDT', tf, 1000).catch(() => null)]);
      if (run !== this.run) return;
      const r = readChart(closed(own as Bar[]), btc && closed(btc as Bar[]));
      const odds = (await Promise.all(ladder(tf).map(async (t) => forecast(closed((t === tf ? own : await candles(symbol, t, 1000, true)) as Bar[], TF_SEC[t]), t)))).filter((f): f is Forecast => !!f);
      if (run !== this.run) return;
      this.onOdds(odds);
      const upper = (await Promise.all(above(tf).map(async (t) => readUpper(closed((t === tf ? own : await candles(symbol, t, 1000, true)) as Bar[], TF_SEC[t]), t)))).filter((u): u is UpperRead => !!u);
      if (run !== this.run) return;
      if (!r) return this.draw(name, '<em>yeterli mum yok</em>', '');
      const head = r.dir > 0 ? `<i class="up">▲ Yükseliş ağırlıklı ${r.agree}/${r.of}</i>` : r.dir < 0 ? `<i class="down">▼ Düşüş ağırlıklı ${r.agree}/${r.of}</i>` : '<i>◆ Kararsız</i>';
      const money = paraHtml(closed(own as Bar[]), tf);
      const past = gecmisHtml(closed(own as Bar[]));
      const lines = r.lines.map((l) => `<p>${l}</p>`).join('');
      const show = () => this.draw(name, head, `${oddsHtml(odds, tf)}<hr>${money}<hr>${upperHtml(upper, LABEL, tf)}<hr>${past}<hr>${lines}<hr>${webHtml(this.web?.of === name ? this.web.mood : null)}`);
      show();
      const mood = await webMood(symbol, tf);
      if (run !== this.run) return;
      this.web = { of: name, mood };
      show();
    } catch {
      if (run === this.run) this.draw(name, '<em>veri alınamadı, yeniden denenecek</em>', '');
    }
  }

  private draw(name: string, head: string, body: string) {
    const html = `<button type="button" class="cy-head" title="Basın: aç / küçült. Tutup sürükleyin: yerini değiştir."><b>🤖 ${name}</b>${head}<span class="cy-arrow"></span></button><button type="button" class="cy-close" title="Yalnız kartı kapat; oklar kalır. 🔮 Olasılık düğmesi geri açar" aria-label="Kapat">✕</button><div class="cy-body">${body}<small>Oranlar geçmişte ölçülmüş modelin tahminidir; topluluk ve korku endeksi bilgidir, orana katılmaz. Dakikada bir yenilenir. Yatırım tavsiyesi değildir.</small></div>`;
    this.box.dataset.of = name;
    this.box.hidden = !load('chartKart', true);
    const read = this.box.querySelector('.cy-body')?.scrollTop ?? 0, same = this.html.includes(`<b>🤖 ${name}</b>`);
    if (html !== this.html) { this.box.innerHTML = this.html = html; if (same) this.box.querySelector('.cy-body')!.scrollTop = read; }
    this.settle();
  }

  private settle() {
    const p = load<{ x: number; y: number } | null>('chartYorumPlace', null);
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || this.box.hidden) return;
    // its place is kept as the share of the free room, so it stays on the chart at every size; first: left, over the oldest candles
    const x = 42 + (p?.x ?? 0) * Math.max(0, w - this.box.offsetWidth - 120), y = 6 + (p?.y ?? 0.3) * Math.max(0, h - this.box.offsetHeight - 36);
    this.box.style.left = `${Math.round(x)}px`;
    this.box.style.top = `${Math.round(y)}px`;
  }

  private drag(e: PointerEvent) {
    if (!(e.target as HTMLElement).closest('.cy-head') || e.button !== 0) return;
    const x0 = e.clientX - this.box.offsetLeft, y0 = e.clientY - this.box.offsetTop, sx = e.clientX, sy = e.clientY;
    let moved = false;
    const move = (m: PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return;
      moved = true;
      const roomX = Math.max(1, this.host.clientWidth - this.box.offsetWidth - 120), roomY = Math.max(1, this.host.clientHeight - this.box.offsetHeight - 36);
      const part = (v: number) => Math.max(0, Math.min(1, v));
      save('chartYorumPlace', { x: part((m.clientX - x0 - 42) / roomX), y: part((m.clientY - y0 - 6) / roomY) });
      this.settle();
    };
    const end = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      if (moved) return;
      save('chartYorum', !this.box.classList.toggle('mini'));
      this.settle();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  }
}
