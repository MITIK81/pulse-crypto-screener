// "Risk" view (16.12, user's request): every current opportunity from the Fırsatlar scan and every
// followed position, with what the live market data says against it (funding, open interest, a
// late or sudden move, volatility against the stop, liquidations, thin volume). Refreshes every
// few seconds while open. No news: Pulse has no news source.

import { logAlarm } from './alarm-log';
import type { Market } from './market';
import { riskFor, type RiskResult, type RiskWarning } from './risk';
import { news, refreshNews, newsWarnings, trTitle, KIND_LABEL, mentions } from './news';
import type { FirsatView } from './firsat';
import { load, save } from './storage';
import { dayResult, type DayResult } from './daily-goal';
import { setupFlash } from './setup-fx';
import { playMelody } from './melody';

const TF_LABEL: Record<string, string> = { '15m': '15dk', '1h': '1s', '4h': '4s', '1d': '1g' };
const coin = (s: string) => s.replace(/USDT$/, '');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const LEVEL_CLS: Record<RiskResult['level'], string> = { Düşük: 'low', Orta: 'mid', Yüksek: 'high' };

interface Item { kind: 'Fırsat' | 'Pozisyon'; symbol: string; tf: string; dir: 1 | -1; score: number | null; risk: RiskResult; stopPct: number; tpPct: number }

export class RiskView {
  private readonly market: Market;
  private readonly firsat: FirsatView;
  private readonly open: (symbol: string, tf: string) => void;
  private readonly body = document.getElementById('rk-body')!;
  private readonly meta = document.getElementById('rk-meta')!;
  private readonly onlyRisky = document.getElementById('rk-only') as HTMLInputElement;
  private active = false;
  private items: Item[] = [];

  constructor(market: Market, firsat: FirsatView, open: (symbol: string, tf: string) => void) {
    this.market = market;
    this.firsat = firsat;
    this.open = open;
    setInterval(() => { if (this.active) this.render(); }, 3_000);
    // the daily goal is watched whichever view is open
    setInterval(() => this.watchDay(), 15_000);
    // news and community: 20 s after load, then every 10 minutes, whichever view is open
    setTimeout(() => void this.pollNews(), 20_000);
    setInterval(() => void this.pollNews(), 600_000);
    firsat.limitReached = () => this.today().state === 'limit';
    const tgt = document.getElementById('dg-target') as HTMLInputElement;
    const lim = document.getElementById('dg-limit') as HTMLInputElement;
    tgt.value = String(load('day.target', 2));
    lim.value = String(load('day.maxLoss', 2));
    tgt.addEventListener('change', () => { save('day.target', Math.max(0.1, Number(tgt.value) || 2)); this.renderDay(); });
    lim.addEventListener('change', () => { save('day.maxLoss', Math.max(0.1, Number(lim.value) || 2)); this.renderDay(); });
    document.getElementById('dg-report')!.addEventListener('click', () => this.report(this.today()));
    this.onlyRisky.addEventListener('change', () => this.render());
    // the user's own sizing (16.12): 1x on futures, starting with 1100 USDT
    const cap = document.getElementById('rk-cap') as HTMLInputElement;
    const lev = document.getElementById('rk-lev') as HTMLInputElement;
    cap.value = String(load('rk.capital', 1100));
    lev.value = String(load('rk.leverage', 1));
    const keep = () => {
      save('rk.capital', Math.max(0, Number(cap.value) || 0));
      save('rk.leverage', Math.min(125, Math.max(1, Number(lev.value) || 1)));
      this.render();
    };
    cap.addEventListener('change', keep);
    lev.addEventListener('change', keep);
    this.body.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('tr[data-i]');
      const it = row && this.items[Number(row.dataset.i)];
      if (it) this.open(it.symbol, it.tf);
    });
  }

  private today(): DayResult {
    const prices = new Map<string, number>();
    for (const p of this.firsat.allPositions()) { const r = this.market.rows.get(p.symbol); if (r) prices.set(p.symbol, r.price); }
    return dayResult(this.firsat.allPositions(), prices, load('rk.capital', 1100), load('day.target', 2), load('day.maxLoss', 2));
  }

  /** keeps the history, rings once when the target or the limit is reached, and writes the day's report at 23:50 */
  private watchDay() {
    const d = this.today();
    const hist = load<DayResult[]>('day.history', []).filter((x) => x.day !== d.day);
    if (d.closed || d.open) { hist.unshift(d); save('day.history', hist.slice(0, 30)); }
    const said = load<string>('day.alerted', '');
    if ((d.state === 'hedef' || d.state === 'limit') && said !== `${d.day}|${d.state}`) {
      save('day.alerted', `${d.day}|${d.state}`);
      const audio = new AudioContext();
      logAlarm('risk', { text: d.state === 'hedef' ? '🎯 Günlük hedef tamam' : '⛔ Günlük zarar limiti', detail: `${d.pct.toFixed(2)}% · ${this.usd(d.total)}`, dir: d.state === 'hedef' ? 1 : -1, symbol: '', tf: '' });
      if (d.state === 'hedef') {
        setupFlash(`Günlük hedef tamam: ${d.pct >= 0 ? '+' : ''}${d.pct.toFixed(2)}%`, `${this.usd(d.total)} · bugün için yeterli, kârı korumak için yeni işlem açmamayı düşün`, 1, 'romance', '🎯 Günlük hedef');
        playMelody(audio, 1);
      } else {
        setupFlash(`Günlük zarar limiti: ${d.pct.toFixed(2)}%`, `${this.usd(d.total)} · bugün yeni işlem açma, yarın taze başla`, -1, 'romance', '⛔ Günlük zarar limiti');
        playMelody(audio, -1);
      }
    }
    const now = new Date();
    if (now.getHours() === 23 && now.getMinutes() >= 50 && load<string>('day.reported', '') !== d.day) {
      save('day.reported', d.day);
      this.report(d);
    }
    if (this.active) this.renderDay();
  }

  private usd(v: number) { return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)} USDT`; }

  private renderDay() {
    const d = this.today();
    const tgt = load('day.target', 2), lim = load('day.maxLoss', 2);
    const box = document.getElementById('dg-box')!;
    // the bar runs from -limit (left) through 0 to +target (right)
    const span = tgt + lim, pos = Math.min(100, Math.max(0, ((d.pct + lim) / span) * 100)), zero = (lim / span) * 100;
    box.className = `dg-box ${d.state === 'hedef' ? 'ok' : d.state === 'limit' ? 'stop' : ''}`;
    box.innerHTML = `
      <div class="dg-main"><b class="${d.total >= 0 ? 'fr-up' : 'fr-down'}">${d.pct >= 0 ? '+' : ''}${d.pct.toFixed(2)}%</b> <span>${this.usd(d.total)}</span>
        <span class="dg-state">${d.state === 'hedef' ? '🎯 Hedefe ulaşıldı' : d.state === 'limit' ? '⛔ Zarar limiti: bugün yeni işlem açma' : `Hedefe kalan ${Math.max(0, tgt - d.pct).toFixed(2)}%`}</span></div>
      <div class="dg-bar"><i style="left:${zero}%" class="dg-zero"></i><i style="left:${pos}%" class="dg-dot"></i><span class="l">−${lim}%</span><span class="r">+${tgt}%</span></div>
      <div class="dg-sub">Kapanan ${d.closed} (✓${d.wins} ✗${d.losses}) · gerçekleşen ${this.usd(d.realized)} · açık ${d.open} pozisyon ${this.usd(d.unrealized)}</div>`;
  }

  private report(d: DayResult) {
    const hist = load<DayResult[]>('day.history', []).filter((x) => x.day !== d.day).slice(0, 6);
    const rows = [d, ...hist].map((x) => `<tr><td>${x.day}</td><td class="num ${x.total >= 0 ? 'fr-up' : 'fr-down'}">${x.pct >= 0 ? '+' : ''}${x.pct.toFixed(2)}%</td><td class="num">${this.usd(x.total)}</td><td class="num">${x.closed} (✓${x.wins} ✗${x.losses})</td><td>${x.state === 'hedef' ? '🎯' : x.state === 'limit' ? '⛔' : '·'}</td></tr>`).join('');
    const hitDays = [d, ...hist].filter((x) => x.state === 'hedef').length;
    const card = document.createElement('div');
    card.className = 'dg-report';
    card.innerHTML = `<div class="dg-card" role="dialog" aria-label="Gün sonu raporu">
      <button type="button" class="dg-x" aria-label="Kapat">×</button>
      <h3>📒 Gün sonu raporu · ${d.day}</h3>
      <p class="dg-big ${d.total >= 0 ? 'fr-up' : 'fr-down'}">${d.pct >= 0 ? '+' : ''}${d.pct.toFixed(2)}% · ${this.usd(d.total)}</p>
      <p>Hedef +${load('day.target', 2)}% · limit −${load('day.maxLoss', 2)}% · kasa ${load('rk.capital', 1100)} USDT × ${load('rk.leverage', 1)}x</p>
      <p>Kapanan işlem ${d.closed}: ${d.wins} kazanç, ${d.losses} kayıp · açık ${d.open} pozisyon (${this.usd(d.unrealized)})</p>
      <table class="w3-table"><thead><tr><th>Gün</th><th class="num">%</th><th class="num">USDT</th><th class="num">İşlem</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <p class="dg-note">Son ${hist.length + 1} günün ${hitDays} gününde hedef tuttu. Hedefi tutturmak için zorlamak yerine kurala uymak daha önemli. Bu yalnızca takip listesinin hesabıdır, borsadaki gerçek bakiyen değildir. Yatırım tavsiyesi değildir.</p>
    </div>`;
    card.addEventListener('click', (e) => { if (e.target === card || (e.target as HTMLElement).closest('.dg-x')) card.remove(); });
    document.body.append(card);
  }

  setActive(on: boolean) {
    this.active = on;
    if (on) { this.firsat.ensureScan(); this.render(); this.renderDay(); }
  }

  /** the market warnings plus the news ones, re-levelled on the sum */
  private withNews(r: RiskResult, symbol: string): RiskResult {
    const extra: RiskWarning[] = newsWarnings(symbol, news.articles, news.mood, news.trending);
    if (!extra.length) return r;
    const warnings = [...r.warnings, ...extra];
    const points = warnings.reduce((a, w) => a + w.weight, 0);
    return { warnings, points, level: points >= 4 ? 'Yüksek' : points >= 2 ? 'Orta' : 'Düşük' };
  }

  private collect(): Item[] {
    const out: Item[] = [];
    for (const p of this.firsat.openPositions()) {
      const r = this.market.rows.get(p.symbol);
      if (!r) continue;
      out.push({ kind: 'Pozisyon', symbol: p.symbol, tf: p.tf, dir: p.dir, score: null, risk: this.withNews(riskFor(p.dir, r, (Math.abs(r.price - p.stop) / r.price) * 100), p.symbol), stopPct: ((p.stop - p.entry) / p.entry) * 100 * p.dir, tpPct: ((p.targets[0] - p.entry) / p.entry) * 100 * p.dir });
    }
    for (const h of this.firsat.currentHits()) {
      const r = this.market.rows.get(h.symbol);
      if (!r) continue;
      out.push({ kind: 'Fırsat', symbol: h.symbol, tf: h.tf, dir: h.dir, score: h.score, risk: this.withNews(riskFor(h.dir, r, (Math.abs(h.entry - h.stop) / h.entry) * 100), h.symbol), stopPct: ((h.stop - h.entry) / h.entry) * 100 * h.dir, tpPct: ((h.targets[0] - h.entry) / h.entry) * 100 * h.dir });
    }
    // positions first, then the riskiest
    return out.sort((a, b) => (a.kind === b.kind ? b.risk.points - a.risk.points : a.kind === 'Pozisyon' ? -1 : 1));
  }

  /** what hitting the stop / the first target does to the whole stake, at the user's leverage */
  private money(it: Item): string {
    const cap = load('rk.capital', 1100), lev = load('rk.leverage', 1);
    const size = cap * lev;
    const usd = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)} USDT`;
    const loss = (size * it.stopPct) / 100, gain = (size * it.tpPct) / 100;
    const liq = lev > 1 ? `<div class="fr-hz">likidasyon ≈ %${(100 / lev).toFixed(0)} ters harekette</div>` : '<div class="fr-hz">1x: likidasyon yok sayılır</div>';
    return `<div class="fr-down">Stop ${usd(loss)} (${(loss / cap * 100).toFixed(1)}%)</div><div class="fr-up">TP1 ${usd(gain)}</div>${liq}`;
  }

  private newsSeen = new Set<number>(load<number[]>('news.seen', []));

  private async pollNews() {
    await refreshNews();
    // a new delisting for a followed coin: alarm once
    const followed = new Set(this.firsat.openPositions().map((p) => p.symbol.replace(/USDT$/, '').replace(/^1000+/, '')));
    const first = this.newsSeen.size === 0;
    for (const a of news.articles) {
      if (this.newsSeen.has(a.id)) continue;
      this.newsSeen.add(a.id);
      if (first || a.kind !== 'delist') continue;
      const coin = [...followed].find((c) => mentions(a.title, c));
      if (!coin) continue;
      logAlarm('risk', { text: `📰 ${coin} listeden çıkıyor`, detail: trTitle(a.title), dir: -1, symbol: '', tf: '' });
      setupFlash('📰 Takip ettiğin coin listeden çıkıyor', `${coin}: ${trTitle(a.title)}`, -1, 'mehter', 'Binance duyurusu');
      playMelody(new AudioContext(), -1);
      if ('Notification' in window && Notification.permission === 'granted') new Notification(`Pulse · ${coin} listeden çıkıyor`, { body: trTitle(a.title) });
    }
    save('news.seen', [...this.newsSeen].slice(-300));
    this.renderNews();
    if (this.active) this.render();
  }

  private renderNews() {
    const box = document.getElementById('nw-box');
    if (!box) return;
    const m = news.mood;
    const moodCls = !m ? '' : m.value <= 25 ? 'fr-down' : m.value >= 75 ? 'fr-up' : '';
    const ago = (t: number) => { const h = (Date.now() - t) / 3_600_000; return h < 1 ? `${Math.max(1, Math.round(h * 60))} dk` : h < 48 ? `${Math.round(h)} sa` : `${Math.round(h / 24)} gün`; };
    const list = news.articles.slice(0, 12).map((a) => `<li class="nw-${a.kind}"><span class="nw-kind">${KIND_LABEL[a.kind]}</span> <a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer" title="${esc(a.title)}">${esc(trTitle(a.title))}</a> <span class="fr-hz">${ago(a.at)} önce</span></li>`).join('');
    box.innerHTML = `
      <div class="nw-top">
        <span>Piyasa ruh hâli: ${m ? `<b class="${moodCls}">${m.value}/100 · ${esc(m.label)}</b>` : '—'}</span>
        <span>🔥 Gündemde (CoinGecko): ${news.trending.length ? news.trending.slice(0, 10).map(esc).join(', ') : '—'}</span>
        <span class="fr-hz">${news.at ? `güncellendi ${new Date(news.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}` : 'yükleniyor…'}${news.failed.length ? ` · alınamadı: ${news.failed.join(', ')}` : ''}</span>
      </div>
      <ul class="nw-list">${list || '<li class="fr-hz">Duyuru yok ya da henüz yüklenmedi.</li>'}</ul>`;
  }

  private render() {
    const all = this.collect();
    this.items = this.onlyRisky.checked ? all.filter((i) => i.risk.level !== 'Düşük') : all;
    const n = (l: RiskResult['level']) => all.filter((i) => i.risk.level === l).length;
    this.meta.textContent = all.length
      ? `${all.length} kayıt · Yüksek ${n('Yüksek')} · Orta ${n('Orta')} · Düşük ${n('Düşük')} · canlı, 3 sn'de bir`
      : 'Fırsatlar taraması bitince burada görünür';
    if (!this.items.length) {
      this.body.innerHTML = `<tr><td colspan="6" class="w3-empty">${all.length ? 'Uyarılı kayıt yok.' : 'Henüz fırsat ya da takip edilen pozisyon yok. Fırsatlar sekmesi arka planda tarıyor.'}</td></tr>`;
      return;
    }
    this.body.innerHTML = this.items.map((it, i) => `
      <tr data-i="${i}">
        <td><span class="rk-kind ${it.kind === 'Pozisyon' ? 'pos' : ''}">${it.kind}</span></td>
        <td class="w3-sym">${coin(it.symbol)}</td>
        <td>${TF_LABEL[it.tf] ?? it.tf} · <span class="w3-dir ${it.dir > 0 ? 'up' : 'down'}">${it.dir > 0 ? '▲ AL' : '▼ SAT'}</span>${it.score === null ? '' : ` · puan ${it.score}`}</td>
        <td><span class="rk-level ${LEVEL_CLS[it.risk.level]}">${it.risk.level}</span></td>
        <td class="num rk-money">${this.money(it)}</td>
        <td class="rk-warn">${it.risk.warnings.length ? it.risk.warnings.map((w) => `<div class="w${w.weight}">${w.weight >= 2 ? '⚠' : '•'} ${esc(w.text)}</div>`).join('') : '<span class="rk-ok">✓ Belirgin bir risk işareti yok</span>'}</td>
      </tr>`).join('');
  }
}
