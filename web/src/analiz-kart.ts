// "Analiz" card (18.12, user's request): one picture of where the price may go. Left the last candles, right the room that
// held 80 % of such moves (6 candles: forecast.ts, 26 candles: ichi-ufuk.ts) and the arrow of the analysts' majority; below it
// the two scenarios, the rule-based comment and the live market data. The room is drawn, never a promised path.

import { candles } from './api';
import { AHEAD, forecast, price, TF_LABEL, TF_SEC, type Forecast } from './forecast';
import { AHEAD26, ichiUfuk, type Ufuk } from './ichi-ufuk';
import { liquidityLevels } from './liquidity';
import { btcTrend } from './wave3';
import { webMood, type WebMood } from './web-mood';
import { teknikYorum } from './yorum';
import { TGF, type Bar } from './indicators';
import { liqHedef, liqHtml } from './liq-hedef';
import { load, save } from './storage';

const PAST = 44, W = 330, H = 178, PLOT = 284, UP = '#2bff9e', DOWN = '#ff5c80', FLAT = '#ffd54a';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const toneOf = (d: number) => (d > 0 ? 'up' : d < 0 ? 'down' : 'flat');

export interface Seviye { above: number | null; below: number | null }
/** the nearest level on each side that the candles still hold */
export function seviyeler(bars: Bar[]): Seviye {
  const now = bars[bars.length - 1].close, all = liquidityLevels(bars).map((l) => l.price);
  const up = all.filter((p) => p > now * 1.0005), down = all.filter((p) => p < now * 0.9995);
  return { above: up.length ? Math.min(...up) : null, below: down.length ? Math.max(...down) : null };
}

export function resim(bars: Bar[], f: Forecast, u: Ufuk | null, s: Seviye): string {
  const seen = bars.slice(-PAST), now = seen[seen.length - 1].close, ends = [f.low, f.high, ...(u ? [u.low, u.high] : [])];
  let min = Math.min(...seen.map((b) => b.low), ...ends), max = Math.max(...seen.map((b) => b.high), ...ends);
  const pad = (max - min) * 0.06 || now * 0.01;
  min -= pad; max += pad;
  const step = PLOT / (PAST + AHEAD26 + 1), X = (i: number) => +((PAST - seen.length + i + 0.5) * step).toFixed(1), Y = (p: number) => +(H - ((p - min) / (max - min)) * H).toFixed(1);
  const last = seen.length - 1, x0 = X(last), y0 = Y(now), x6 = X(last + AHEAD), x26 = X(last + AHEAD26), tint = f.dir > 0 ? UP : f.dir < 0 ? DOWN : FLAT;
  const body = seen.map((b, i) => {
    const c = b.close >= b.open ? 'var(--up)' : 'var(--down)', top = Y(Math.max(b.open, b.close));
    return `<path d="M${X(i)} ${Y(b.high)}V${Y(b.low)}" stroke="${c}"/><rect x="${(X(i) - step * 0.35).toFixed(1)}" y="${top}" width="${(step * 0.7).toFixed(1)}" height="${Math.max(1, Y(Math.min(b.open, b.close)) - top).toFixed(1)}" fill="${c}"/>`;
  }).join('');
  const cone = `M${x0} ${y0}L${x6} ${Y(f.high)}${u ? `L${x26} ${Y(u.high)}V${Y(u.low)}` : ''}L${x6} ${Y(f.low)}Z`;
  // labels at the right edge keep 12 px apart
  const tags = [{ p: now, c: 'var(--ink)' }, { p: u?.high ?? f.high, c: UP }, { p: u?.low ?? f.low, c: DOWN }].map((t) => ({ ...t, y: Math.max(8, Math.min(H - 5, Y(t.p) + 4)) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < tags.length; i++) tags[i].y = Math.max(tags[i].y, tags[i - 1].y + 12);
  const level = (p: number | null, c: string, name: string) => (p === null || p < min || p > max ? '' : `<path d="M0 ${Y(p)}H${PLOT}" stroke="${c}" stroke-dasharray="3 4" opacity=".75"/><text x="2" y="${Math.max(9, Y(p) - 3)}" fill="${c}">${name} ${price(p)}</text>`);
  const yt = Y(f.target), a = Math.atan2(yt - y0, x6 - x0), wing = (t: number) => `${(x6 - 11 * Math.cos(a + t)).toFixed(1)} ${(yt - 11 * Math.sin(a + t)).toFixed(1)}`;
  return `<svg class="an-pic" viewBox="0 0 ${W} ${H}" role="img" aria-label="Son ${seen.length} mum ve beklenen aralık">
    <rect x="${x0}" width="${(PLOT - x0).toFixed(1)}" height="${H}" fill="${tint}" opacity=".05"/><path d="${cone}" fill="${tint}" opacity=".2"/><path d="${cone}" fill="none" stroke="${tint}" stroke-dasharray="4 3" opacity=".8"/>
    ${level(s.above, UP, 'Üst seviye')}${level(s.below, DOWN, 'Alt seviye')}${body}<path d="M${x0} ${y0}H${PLOT}" stroke="var(--ink-3)" stroke-dasharray="1 3"/>
    ${f.dir ? `<path d="M${x0} ${y0}L${x6} ${yt}" stroke="${tint}" stroke-width="3" stroke-linecap="round"/><path d="M${x6} ${yt}L${wing(-0.5)}L${wing(0.5)}Z" fill="${tint}"/>` : ''}
    ${tags.map((t) => `<text x="${PLOT + 3}" y="${t.y.toFixed(1)}" fill="${t.c}" font-weight="700">${price(t.p)}</text>`).join('')}</svg>`;
}

export function analizMetni(coin: string, f: Forecast, u: Ufuk | null, s: Seviye, note: string, w: WebMood | null): string {
  const word = f.dir > 0 ? '▲ Yukarı ağırlıklı' : f.dir < 0 ? '▼ Aşağı ağırlıklı' : '◆ Kararsız', down = 100 - f.up;
  const way = (name: string, tone: string, chance: number, end: number, far: number | undefined, level: number | null) => `<tr><th>${name}</th><td class="${tone}">%${chance.toFixed(0)}</td><td>${price(end)}</td><td>${far === undefined ? '–' : price(far)}</td><td>${level === null ? '–' : price(level)}</td></tr>`;
  const live = !w ? [] : [w.fear && `korku endeksi ${w.fear.value}/100 (${esc(w.fear.label)})`, w.community !== null && `topluluk %${w.community.toFixed(0)} olumlu`, w.longs !== null && `hesapların %${w.longs.toFixed(0)}'i long`, w.buyers !== null && `alıcı payı %${w.buyers.toFixed(0)}`, w.funding !== null && `fonlama %${w.funding.toFixed(4)}`].filter(Boolean);
  return `<p class="an-sum"><b>${coin} ${TF_LABEL[f.tf]}</b> · <b class="${toneOf(f.dir)}">${word}</b> · ${f.bulls.length} analist yukarı, ${f.bears.length} aşağı</p>
    <table><tr><th></th><td>İhtimal</td><td>${AHEAD} mum</td><td>${AHEAD26} mum</td><td>İlk seviye</td></tr>${way('▲ Yukarı', 'up', f.up, f.high, u?.high, s.above)}${way('▼ Aşağı', 'down', down, f.low, u?.low, s.below)}</table>
    <p>🤖 ${note}</p>${live.length ? `<p>🌐 <b>Güncel:</b> ${live.join(' · ')}.</p>` : ''}
    <small>Renkli alan, geçmişte hareketlerin %80'inin kaldığı aralıktır. Analist yönü geçmişte %${f.hit.toFixed(0)} tuttu: ok bir görüştür, kesin hedef değil. Yorum kurallarla yazılır.</small>`;
}

/** Two pages in one card: the forecast and the liquidation clusters. */
export const sayfalar = (first: string, second: string, open: string) => `<div class="an-pages" data-open="${open === 'liq' ? 'liq' : 'tahmin'}"><div class="an-tabs"><button type="button" data-an="tahmin">📈 Tahmin</button><button type="button" data-an="liq">🔥 Likidasyon</button></div><div class="an-page" data-page="tahmin">${first}</div><div class="an-page" data-page="liq">${second}</div></div>`;

if (typeof document !== 'undefined') document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest?.<HTMLElement>('[data-an]');
  if (!b) return;
  save('analizSayfa', b.dataset.an);
  b.closest<HTMLElement>('.an-pages')!.dataset.open = b.dataset.an;
});

export async function analizKarti(symbol: string, tf: string): Promise<string> {
  const shut = (list: Bar[]) => list.filter((b) => b.time + TF_SEC[tf] <= Date.now() / 1000);
  const bars = shut((await candles(symbol, tf, 1000, true)) as Bar[]), f = forecast(bars, tf);
  if (!f) return '<p>Bu zaman diliminde ölçülmüş tahmin yok. 5dk ile 1g arasında bir dilim seçin.</p>';
  const [btc, mood] = await Promise.all([candles('BTCUSDT', tf, 1000).then((b) => btcTrend(shut(b as Bar[]))).catch(() => 0 as const), webMood(symbol, tf).catch(() => null)]);
  const u = ichiUfuk(bars, tf), s = seviyeler(bars);
  const liq = liqHtml(liqHedef(bars, tf, { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) }), price);
  return sayfalar(resim(bars, f, u, s) + analizMetni(symbol.replace(/USDT$/, ''), f, u, s, teknikYorum(bars, { dir: f.dir || (f.up >= 50 ? 1 : -1), btc }), mood), liq, load('analizSayfa', 'tahmin'));
}
