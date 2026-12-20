// "Ana Sinyal" page (17.12, user's request): the main-signal coins (BTC, ETH, SOL by default) in one table, every
// timeframe 5m → 1d side by side, plus a box to add other coins (at most MAX_COINS) and × to remove them. The scan
// itself is btc-signal.ts (BtcSignal, every 2 minutes); this page only shows its results and edits the coin list.

import { BTC_TFS, MAX_COINS, addCoin, autoFill, autoOn, coinList, coinOn, lastScan, removeCoin, results, type TfState } from './btc-signal';
import { HTF } from './confirm';
import type { Market } from './market';
import { save, load } from './storage';

const LABEL: Record<string, string> = { '5m': '5dk', '15m': '15dk', '30m': '30dk', '1h': '1s', '2h': '2s', '4h': '4s', '1d': '1g', '1w': '1h' };
const k = (x: boolean) => (x ? '✓' : '✗');

function cell(st: TfState | undefined, symbol: string): string {
  if (!st) return '<td class="as-wait">…</td>';
  if (st.error) return '<td class="as-err">veri yok</td>';
  const arrow = st.htf > 0 ? '▲' : st.htf < 0 ? '▼' : '–';
  const ew = st.wave ? `<div class="as-ew">EW ${st.wave}</div>` : '';
  const c = st.check;
  if (!c) return `<td class="as-none" data-s="${symbol}" data-tf="${st.tf}"><div>tetik yok</div><div class="as-sub">üst TF ${LABEL[HTF[st.tf]] ?? HTF[st.tf] ?? ''} ${arrow}</div>${ew}</td>`;
  const n = [c.htf, c.vol, c.liq, c.fund].filter(Boolean).length;
  return `<td class="as-hit ${c.dir > 0 ? 'up' : 'down'}${c.ok ? ' ok' : ''}" data-s="${symbol}" data-tf="${st.tf}">
    <div class="as-dir">${c.dir > 0 ? '▲ AL' : '▼ SAT'}${c.ok ? ' ★★★' : ` · ${n}/4`}</div>
    <div class="as-sub">${c.trigger}</div>
    <div class="as-sub">Üst TF ${k(c.htf)} Hacim ${k(c.vol)} Lik. ${k(c.liq)} Fon. ${k(c.fund)}${c.sweep ? ' · 🧲' : ''}</div>
    ${c.ok ? `<div class="as-plan">giriş ${c.entry.toPrecision(6)} · stop ${c.stop.toPrecision(6)} · H1 ${c.targets[0].toPrecision(6)}</div>` : ''}${ew}</td>`;
}

export class AnaSinyalView {
  private readonly el = document.querySelector<HTMLElement>('section.as')!;
  private active = false;

  constructor(market: Market, onSelect: (symbol: string, tf: string) => void) {
    document.addEventListener('ms-update', () => { if (this.active) this.render(); });
    this.el.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = this.el.querySelector<HTMLInputElement>('#as-add')!;
      const msg = addCoin(input.value);
      this.el.querySelector('#as-msg')!.textContent = msg || `${input.value.toUpperCase()} eklendi, taranıyor…`;
      if (!msg) { input.value = ''; document.dispatchEvent(new CustomEvent('ms-scan')); }
      this.render();
    });
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const rm = t.closest<HTMLElement>('.as-rm');
      if (rm) { removeCoin(rm.dataset.s!); this.render(); return; }
      const tog = t.closest<HTMLElement>('.as-tog');
      if (tog) {
        const s = tog.dataset.s!;
        const on = load<string[]>('ms.coins', coinList().map((c) => c.symbol));
        save('ms.coins', on.includes(s) ? on.filter((x) => x !== s) : [...on, s]);
        if (!on.includes(s)) document.dispatchEvent(new CustomEvent('ms-scan'));
        this.render();
        return;
      }
      const td = t.closest<HTMLElement>('td[data-s]');
      if (td) onSelect(td.dataset.s!, td.dataset.tf!);
    });
    const fill = () => { if (autoFill([...market.rows.values()])) { document.dispatchEvent(new CustomEvent('ms-scan')); if (this.active) this.render(); } };
    setTimeout(fill, 30_000);
    setInterval(fill, 30 * 60_000);
    this.el.addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('.as-auto')) return;
      save('ms.auto', !autoOn());
      if (autoOn()) fill(); else this.render();
      this.render();
    });
    // symbol suggestions from the live pair list
    setInterval(() => {
      const dl = this.el.querySelector('#as-list');
      if (!dl || dl.childElementCount || !market.rows.size) return;
      dl.innerHTML = [...market.rows.values()].sort((a, b) => b.vol24h - a.vol24h).slice(0, 150).map((r) => `<option value="${r.symbol.replace(/USDT$/, '')}">`).join('');
    }, 5000);
  }

  setActive(on: boolean) {
    this.active = on;
    if (on) this.render();
  }

  private render() {
    const coins = coinList();
    const head = `<tr><th>Coin</th>${BTC_TFS.map((tf) => `<th>${LABEL[tf]}</th>`).join('')}</tr>`;
    const body = coins.map((c) => {
      const on = coinOn(c.symbol);
      const st = results.get(c.symbol);
      const cells = on ? BTC_TFS.map((tf) => cell(st?.find((x) => x.tf === tf), c.symbol)).join('') : `<td colspan="${BTC_TFS.length}" class="as-off">kapalı · taranmıyor</td>`;
      return `<tr><th class="as-coin"><span class="as-icon">${c.icon}</span> ${c.name}<div class="as-tools"><button type="button" class="as-tog" data-s="${c.symbol}">${on ? '⏸ kapat' : '▶ aç'}</button>${coins.length > 1 ? `<button type="button" class="as-rm" data-s="${c.symbol}" title="Listeden çıkar">×</button>` : ''}</div></th>${cells}</tr>`;
    }).join('');
    this.el.querySelector('#as-table')!.innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
    this.el.querySelector<HTMLButtonElement>('.as-auto')!.textContent = autoOn() ? '⚡ Otomatik: en hacimli coinler açık' : '⚡ Otomatik: kapalı';
    this.el.querySelector('#as-meta')!.textContent = `${coins.length}/${MAX_COINS} coin · ${lastScan ? `son tarama ${new Date(lastScan).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}` : 'ilk tarama açılıştan 1 dk sonra'} · 2 dk'da bir`;
  }
}
