// The "Hacim" menu of the chart bar (18.12, user's request): is volume growing or drying up on every timeframe of the open coin,
// and the switches of the 3D columns on the charts (hacim.ts, hacim3d.ts).

import { candles } from './api';
import { usd } from './format';
import { TF_SEC } from './forecast';
import { HACIM, trendGucu, type TrendGucu, hacimDurum, hacimOku, sureAd, YON_AD, YON_SINIF, yuzde, type HacimDurum } from './hacim';
import { hacimAcik, hareketAcik, hareketUygula } from './hacim3d';
import { RR_TFS } from './rr-menu';
import { save } from './storage';

const trendKutu = (t: TrendGucu | null) => (!t ? '–' : `<div class="hc-kutu ${t.dir > 0 ? 'up' : 'down'}"><i style="--h:${Math.max(8, Math.min(100, Math.round(t.guc)))}%"></i><b>${t.dir > 0 ? '▲ YUKARI' : '▼ AŞAĞI'}</b><strong>${t.guc.toFixed(0)}</strong><small>${t.artan ? '↑ güçleniyor' : '↓ zayıflıyor'}</small></div>`);

export class HacimMenu {
  private readonly open: () => string;
  private readonly go: (tf: string) => void;
  private readonly btn = document.createElement('button');
  private readonly menu = document.createElement('div');
  private table: { symbol: string; of: Record<string, (HacimDurum & { trend: TrendGucu | null }) | null> } = { symbol: '', of: {} };

  constructor(open: () => string, go: (tf: string) => void) {
    this.open = open; this.go = go;
    const { btn, menu } = this;
    hareketUygula();
    btn.type = 'button'; btn.id = 'hc-btn'; btn.className = 'btn ha-btn'; btn.title = 'Hacim artıyor mu, azalıyor mu: bütün zaman dilimleri ve 3 boyutlu hacim';
    btn.innerHTML = '🧊 <span>Hacim</span>';
    menu.className = 'bg-menu tg-menu rr-menu hc-menu'; menu.hidden = true;
    document.body.append(menu);
    document.getElementById('focus-btn')!.before(btn);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll<HTMLElement>('.bg-menu').forEach((m) => { if (m !== menu) m.hidden = true; });
      menu.hidden = !menu.hidden;
      if (menu.hidden) return;
      this.draw();
      const r = btn.getBoundingClientRect();
      menu.style.top = `${r.bottom + 6}px`; menu.style.maxHeight = `${innerHeight - r.bottom - 16}px`;
      menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`; menu.style.right = 'auto';
      void this.fill();
    });
    menu.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!b) return;
      if (b.dataset.go) { menu.hidden = true; this.go(b.dataset.go); return; }
      if (b.classList.contains('bg-x')) { menu.hidden = true; return; }
      if (b.classList.contains('tg-power')) save('hc.on', !hacimAcik());
      else if (b.dataset.move) { save('hc.hareket', !hareketAcik()); hareketUygula(); }
      document.dispatchEvent(new CustomEvent('hacim-ayar'));
      this.draw();
    });
    document.addEventListener('click', () => { menu.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.hidden = true; });
    window.addEventListener('hashchange', () => { menu.hidden = true; });
    setInterval(() => { if (!menu.hidden) void this.fill(); }, 30_000);
    this.draw();
  }

  private async fill() {
    const symbol = this.open();
    if (this.table.symbol !== symbol) { this.table = { symbol, of: {} }; this.draw(); }
    for (const [tf] of RR_TFS) {
      const d = await candles(symbol, tf, 1000).then((b) => { const h = hacimDurum(b, TF_SEC[tf]); return h && { ...h, trend: trendGucu(b, TF_SEC[tf]) }; }, () => undefined);
      if (this.table.symbol !== symbol) return;
      if (d !== undefined) { this.table.of[tf] = d; this.draw(); }
    }
  }

  private draw() {
    const on = hacimAcik(), move = hareketAcik();
    this.btn.setAttribute('aria-pressed', String(on));
    if (this.menu.hidden) return;
    const { of } = this.table, cell = (tf: string, f: (d: HacimDurum) => string) => `<td>${of[tf] === undefined ? '…' : of[tf] ? f(of[tf]!) : '–'}</td>`;
    const tile = (y: 1 | 0 | -1, v: number | null, alt: string) => `<div class="hc-kutu ${YON_SINIF[y]}"><i style="--h:${Math.round(Math.min(1, Math.max(0.12, 0.5 + (v ?? 0) / 2)) * 100)}%"></i><b>${YON_AD[y]}</b><strong>${yuzde(v)}</strong><small>${alt}</small></div>`;
    this.menu.innerHTML = `<div class="bg-h"><b>🧊 Hacim · ${this.open().replace(/USDT$/, '')}</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <button type="button" class="tg-power${on ? ' on' : ''}" aria-pressed="${on}">${on ? '🧊 GRAFİKTE 3 BOYUTLU HACİM AÇIK' : '🧊 GRAFİKTE 3 BOYUTLU HACİM KAPALI'}</button>
      <div class="tg-row"><button type="button" data-move="1" aria-pressed="${move}" class="${move ? 'on' : ''}">${move ? '✨ Hareket açık' : '✨ Hareket kapalı'}</button></div>
      <table class="rr-mtf"><tr><th></th>${RR_TFS.map(([tf, n]) => `<td><button type="button" class="rr-go" data-go="${tf}" title="Grafiği ${n} aç">${n}</button></td>`).join('')}</tr>
      <tr><th>Hacim</th>${RR_TFS.map(([tf]) => cell(tf, (d) => tile(d.hizYon, d.hiz, d.saatine ? 'saatine göre' : `son ${HACIM.son} mum`))).join('')}</tr>
      <tr><th>Toplam</th>${RR_TFS.map(([tf]) => cell(tf, (d) => tile(d.toplamYon, d.toplam, `${sureAd(d.sure)}<br>${usd(d.toplamSu)}`))).join('')}</tr>
      <tr><th>Trend<br>gücü</th>${RR_TFS.map(([tf]) => `<td>${of[tf] === undefined ? '…' : trendKutu(of[tf]?.trend ?? null)}</td>`).join('')}</tr></table>
      <div class="hc-oku">${RR_TFS.map(([tf, n]) => (of[tf] ? `<p><b>${n}</b> ${hacimOku(of[tf]!)}</p>` : '')).join('')}</div>
      <small>Hacim: son ${HACIM.son} kapanmış mum; 1 saate kadar önceki günlerin aynı saatlerine, üstünde önceki ${HACIM.once} muma göre. Toplam: yazan süre, ondan önceki aynı süreye göre. <b class="hc-art">Turkuaz artıyor</b>, <b class="hc-azal">turuncu azalıyor</b>. Trend gücü, Trend Gücü + Filtre indikatörünün 0–100 değeridir. Grafikte <b>beyaz kapak</b> çok hacim, az yol; <b class="hc-sari">sarı elmas</b> son 20 mumun tepesi veya dibi aşıldı (dolu hacimli, boş zayıf). Alıcı / satıcı: son ${HACIM.son} mumda piyasa emrini verenlerin payı. Hacim yönü söylemez; yatırım tavsiyesi değildir.</small>`;
  }
}
