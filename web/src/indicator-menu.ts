import { pivotAlarmHtml } from './pivot-alarm';
import { trend4Html } from './trend4-alarm';
import { paraAlarmLabel } from './para-alarm';
import { macdAlarmLabel } from './macd-alarm';
import { strictLabel } from './confirm';
import { wallLabel } from './wall-alarm';
import { smcLabel } from './smc-alarm';
import { btcSigLabel, btcSigStatus, coinChips } from './btc-signal';
import { sweepResultHtml } from './liqsweep-measure';
import { patAlarmLabel, patResultHtml } from './patterns-measure';
import { mdAlarmLabel, mdResultHtml } from './macddiv-scan';
import { gannResultHtml } from './gann-measure';
import { qzResultHtml, qztResultHtml, qzLongHtml } from './qz-measure';
import { p121AlarmLabel, p121ResultHtml } from './p121-scan';
import { squeezeLabel } from './squeeze-alarm';
import { px } from './format';
import type { SetupResult } from './indicators';
import { TGF } from './indicators';
import type { BacktestLine, StudyId } from './studies';
import { STUDIES } from './studies';
import { t } from './i18n';
import { load, save } from './storage';
import { tgfAlarmLabel } from './tgf-alarm';
import { ewrAlarmLabel } from './ewr-alarm';
import { smart4Label } from './smart4-alarm';
import { divAlarmLabel, divListHtml } from './divalarm';
import { confluenceLabel, confluenceMin } from './confluence-alarm';
import { flowAlarmLabel } from './flow-alarm';
import { gizle, gorunen } from './gizli';

/**
 * The Indicators dropdown in the chart bar. It only keeps the chosen set (and remembers it in
 * this browser); the chart decides what that means.
 */
export class IndicatorMenu {
  private readonly button = document.getElementById('ind-btn') as HTMLButtonElement;
  private readonly menu = document.getElementById('ind-menu')!;
  private readonly chosen = new Set<StudyId>(
    [...new Set([...load<StudyId[]>('studies', ['ema']), 'tgf' as StudyId, ...(load('lqt.init', false) ? [] : ['lqt' as StudyId]), ...(load('tgf7.init', false) ? [] : ['tgf7' as StudyId]), ...(load('rrs.init', false) ? [] : ['rrs' as StudyId]), ...(load('st.init', false) ? [] : ['st' as StudyId]), ...(load('darvas.init', false) ? [] : ['darvas' as StudyId]), ...(load('wnav.init', false) ? [] : ['wnav' as StudyId]), ...(load('para.init', false) ? [] : ['para' as StudyId]), ...(load('evre.init', false) ? [] : ['evre' as StudyId]), ...(load('ichiu.init', false) ? [] : ['ichiu' as StudyId]), ...(load('donus.init', false) ? [] : ['donus' as StudyId]), ...(load('liqy.init', false) ? [] : ['liqy' as StudyId, 'balina' as StudyId]), ...(load('binance.init', false) ? [] : ['evre' as StudyId, 'binance' as StudyId])])].filter((id) => STUDIES.some((s) => s.id === id)),
  );
  private readonly onChange: (ids: Set<StudyId>) => void;

  constructor(onChange: (ids: Set<StudyId>) => void) {
    this.onChange = onChange;
    // the liquidity targets come on once by themselves; after that the menu decides
    if (!load('lqt.init', false)) { save('lqt.init', true); save('studies', [...this.chosen]); }
    if (!load('tgf7.init', false)) { save('tgf7.init', true); save('studies', [...this.chosen]); }
    if (!load('darvas.init', false)) { save('darvas.init', true); save('studies', [...this.chosen]); }
    if (!load('st.init', false)) { save('st.init', true); save('studies', [...this.chosen]); }
    if (!load('rrs.init', false)) { save('rrs.init', true); save('studies', [...this.chosen]); }
    if (!load('wnav.init', false)) { save('wnav.init', true); save('studies', [...this.chosen]); }
    // RSI Pro takes the place of the plain RSI panes once (the user did not like those); both can be put back from the menu
    if (!load('rsip.init', false)) { for (const id of ['rsi', 'rsit', 'div'] as StudyId[]) this.chosen.delete(id); this.chosen.add('rsip'); save('rsip.init', true); save('studies', [...this.chosen]); }
    if (!load('macdp.init', false)) { this.chosen.delete('macd'); this.chosen.add('macdp'); save('macdp.init', true); save('studies', [...this.chosen]); }
    if (!load('binance.init', false)) { save('binance.init', true); save('studies', [...this.chosen]); }
    if (!load('liqy.init', false)) { save('liqy.init', true); save('studies', [...this.chosen]); }
    if (!load('donus.init', false)) { save('donus.init', true); save('studies', [...this.chosen]); }
    if (!load('ichiu.init', false)) { save('ichiu.init', true); save('studies', [...this.chosen]); }
    if (!load('evre.init', false)) { save('evre.init', true); save('studies', [...this.chosen]); }
    if (!load('para.init', false)) { save('para.init', true); save('studies', [...this.chosen]); }
    // the four trend indicators (19.12): the user wants them on from the start; once, so what is switched off stays off
    if (!load('t4.init', false)) { for (const id of ['dtt', 'rngf', 'ott', 'emas'] as StudyId[]) this.chosen.add(id); save('t4.init', true); save('studies', [...this.chosen]); }
    this.render();
    // an alarm asked for the studies its signal is built on (focus-signal.ts)
    document.addEventListener('pulse:enable-studies', (e) => {
      const ids = ((e as CustomEvent<string[]>).detail ?? []).filter((id) => STUDIES.some((s) => s.id === id)) as StudyId[];
      if (!ids.length) return;
      for (const id of ids) { this.chosen.add(id); gizle(id, false); }
      save('studies', [...this.chosen]);
      for (const box of this.menu.querySelectorAll<HTMLInputElement>('input[type=checkbox]')) if (ids.includes(box.value as StudyId)) box.checked = true;
      this.renderCount();
      this.onChange(this.enabled);
      document.dispatchEvent(new CustomEvent('pulse:studies-changed'));
    });
    this.button.addEventListener('click', () => this.toggle(this.menu.hidden !== false));
    this.menu.addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('.tgf-reset')) return;
      save('tgf', {});
      for (const input of this.menu.querySelectorAll<HTMLInputElement>('input[data-tgf]')) input.value = input.placeholder;
      this.onChange(this.enabled);
    });
    // typing a number must not reach the chart's keyboard shortcuts
    this.menu.addEventListener('keydown', (e) => { if ((e.target as HTMLElement).dataset.tgf) e.stopPropagation(); });
    this.menu.addEventListener('change', (e) => {
      const box = e.target as HTMLInputElement;
      if (box.dataset.tgf) {
        this.saveTgf();
        this.onChange(this.enabled);
        return;
      }
      this.set(box.value as StudyId, box.checked);
    });
    document.addEventListener('pointerdown', (e) => {
      if (!this.menu.hidden && !(e.target as HTMLElement).closest('.ind')) this.toggle(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.menu.hidden) {
        this.toggle(false);
        this.button.focus();
      }
    });
  }

  /** turn one study on/off (menu checkbox and the chart's quick panel, ind-dock.ts, both come here) */
  set(id: StudyId, on: boolean) {
    if (on) this.chosen.add(id);
    else this.chosen.delete(id);
    gizle(id, false);
    save('studies', [...this.chosen]);
    const box = this.menu.querySelector<HTMLInputElement>(`input[type=checkbox][value="${id}"]`);
    if (box) box.checked = on;
    this.renderCount();
    this.onChange(this.enabled);
    document.dispatchEvent(new CustomEvent('pulse:studies-changed'));
  }

  /** Out of sight or back, with its place in the bar kept (ind-dock.ts). */
  hide(id: StudyId, hidden: boolean) {
    gizle(id, hidden);
    this.onChange(this.enabled);
    document.dispatchEvent(new CustomEvent('pulse:studies-changed'));
  }

  /** Switched on, those out of sight included. */
  get all(): Set<StudyId> {
    return new Set(this.chosen);
  }

  /** What the chart draws. */
  get enabled(): Set<StudyId> {
    return new Set(gorunen(this.chosen));
  }

  private toggle(open: boolean) {
    this.menu.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    if (open) this.menu.querySelector<HTMLInputElement>('input')?.focus();
  }

  /** Settings of Trend Gücü + Filtre, kept in this browser; blank or invalid fields fall back to the default. */
  private tgfPanel(): string {
    const cur = { ...TGF, ...load<Partial<typeof TGF>>('tgf', {}) };
    const field = (key: keyof typeof TGF, label: string, step = 1) =>
      `<label class="tgf-f"><span>${label}</span><input type="number" step="${step}" data-tgf="${key}" value="${cur[key]}" placeholder="${TGF[key]}"></label>`;
    return `<fieldset class="tgf-set"><legend>Trend Gücü + Filtre ayarları</legend><div class="tgf-grid">${[
      field('rsiLen', 'RSI periyodu'),
      field('overbought', 'Aşırı alım'),
      field('oversold', 'Aşırı satım'),
      field('atrLen', 'ATR periyodu'),
      field('powerLookback', 'Güç lookback'),
      field('smoothPower', 'Güç yumuşatma'),
      field('sigDip', 'Dip al RSI'),
      field('sigTop', 'Tepe sat RSI'),
      field('maLen', 'Ana EMA'),
      field('fastLen', 'Hızlı EMA'),
      field('slowLen', 'Yavaş EMA'),
      field('minConfirm', 'Filtre onayı (1-2)'),
      field('adxLen', 'ADX periyodu'),
      field('adxThr', 'ADX eşiği', 0.5),
    ].join('')}</div><button type="button" class="tgf-reset">Varsayılana dön</button><button type="button" class="tgf-alarm" title="Yeni trend AL/SAT etiketinde (15dk/1s/4s, ilk 30 coin) MIDI melodi, bildirim ve açılır uyarı">${tgfAlarmLabel()}</button></fieldset>`;
  }

  private saveTgf() {
    const out: Record<string, number> = {};
    for (const input of this.menu.querySelectorAll<HTMLInputElement>('input[data-tgf]')) {
      const v = Number(input.value);
      if (input.value.trim() !== '' && Number.isFinite(v) && v > 0) out[input.dataset.tgf!] = v;
    }
    save('tgf', out);
  }

  private renderCount() {
    const n = this.chosen.size;
    this.button.querySelector('.count')!.textContent = n ? String(n) : '';
  }

  private render() {
    const groups = [...new Set(STUDIES.map((s) => s.group))];
    this.menu.innerHTML =
      groups
        .map(
          (g) => `<fieldset><legend>${t(g)}</legend>${STUDIES.filter((s) => s.group === g)
            .map(
              (s) => `<label class="ind-item"><input type="checkbox" value="${s.id}"${this.chosen.has(s.id) ? ' checked' : ''}><span>${t(s.name)}</span><span class="hint">${t(s.hint)}</span></label>`,
            )
            .join('')}</fieldset>`,
        )
        .join('') +
      this.tgfPanel() +
      `<fieldset class="tgf-set"><legend>Fonlama ve OI</legend><button type="button" class="flow-alarm" title="İlk 30 coin: fonlama ±%0,05 ve üstü; son 4 saatte fiyat %1,5+ oynarken OI %2+ düşerse zayıf hareket, %4+ artarsa güçlü hareket uyarısı (robotik ses)">${flowAlarmLabel()}</button></fieldset>` +
      `<fieldset class="tgf-set"><legend>RSI uyumsuzluk</legend><button type="button" class="div-alarm" title="Yüksek hacimli ilk 20 coin (stabil coinler hariç) × 5dk/15dk/30dk/1s/4s/1g, 5 dakikada bir; yeni onaylanan RSI uyumsuzluğunda alarm, MACD teyidi ✓/✗">${divAlarmLabel()}</button>${divListHtml()}</fieldset>` +
      `<fieldset class="tgf-set"><legend>💵 Para uyumsuzluğu · ⏳ yeni trend · 🧭 trend evresi · ⚡ ana trend kırılımı · ↩ geri test · 🔱 üçlü dönüş</legend><button type="button" class="para-alarm" title="Açık coinde 5dk, 15dk, 30dk, 1s, 2s, 4s ve 1g; yüksek hacimli ilk 20 coinde 15dk, 1s, 4s ve 1g. 5 dakikada bir, kapanmış mumlarla">${paraAlarmLabel()}</button></fieldset>` +
      `<fieldset class="tgf-set"><legend>🔀 MACD kesişimi</legend><button type="button" class="macd-alarm" title="Grafikteki coinde 15dk, 30dk, 1s, 2s, 4s ve 1g; BTC, ETH ve SOL'da 1s, 4s ve 1g. 2 dakikada bir, kapanmış mumlarla">${macdAlarmLabel()}</button></fieldset>` +
      trend4Html() +
      pivotAlarmHtml() +
      `<fieldset class="tgf-set"><legend>Smart trail</legend><button type="button" class="sm4-alarm" title="Yalnızca 4/4 puanlı Smart trail dönüşleri (kapanmış mum): 15dk/1s/4s, ilk 30 coin, 5 dakikada bir">${smart4Label()}</button></fieldset>` +
      `<fieldset class="tgf-set btc-sig-set"><legend>₿ Ana Sinyal · BTC · ETH · SOL (5dk → 1g)</legend><div class="ms-coins">${coinChips()}</div><button type="button" class="btc-sig" title="BTC, ETH ve SOL (çiplerle seç), 5dk/15dk/30dk/1s/2s/4s/1g, 2 dakikada bir. Tetik (BOS/CHoCH + emir bloğu, sıkışma kırılımı ya da RSI uyumsuzluğu + MACD) + üst zaman dilimi aynı yön + hacim + likidasyon haritası ters çekmiyor + fonlama kalabalık değil">${btcSigLabel()}</button> <button type="button" class="btc-sig-try">▶ Sesi ve efekti dene</button><div id="btc-sig-status">${btcSigStatus() || '<small>İlk tarama açılıştan 1 dk sonra</small>'}</div></fieldset>` +
      `<fieldset class="tgf-set"><legend>◆ QZ Quant Toolkit · 15dk/1s/4s/1g</legend><button type="button" class="qzt-measure" title="BTC/ETH/SOL + ilk 20 coin × 4 zaman dilimi, 1000 kapanmış mum (birkaç dakika)">📏 Ölç</button><div id="qzt-result">${qztResultHtml()}</div></fieldset>` +
      `<fieldset class="tgf-set"><legend>▬ QZ uyum stratejisi · 15dk/1s/4s/1g</legend><button type="button" class="qz-measure" title="BTC/ETH/SOL + ilk 20 coin × 4 zaman dilimi, 1000 kapanmış mum (2-4 dakika)">📏 Ölç</button><div id="qz-result">${qzResultHtml()}</div><button type="button" class="qz-long" title="1s/4s/1g × 3000 mum, BTC/ETH/SOL + ilk 40 coin, 3 döneme bölünmüş (5-10 dakika)">📏 Uzun ölçüm</button><div id="qz-long-result">${qzLongHtml()}</div></fieldset>` +
      `<fieldset class="tgf-set"><legend>①②① 121 formasyonu · 15dk/1s/4s/1g</legend><button type="button" class="p121-alarm" title="BTC, ETH, SOL + hacme göre ilk 20 coin, 5 dk'da bir">${p121AlarmLabel()}</button> <button type="button" class="p121-measure" title="BTC/ETH/SOL + ilk 20 coin × 4 zaman dilimi, 1000 kapanmış mum (2-4 dakika)">📏 Ölç</button><div id="p121-result">${p121ResultHtml()}</div></fieldset>` +
      `<fieldset class="tgf-set"><legend>▦ Gann kutusu · hedef ölçümü</legend><button type="button" class="gann-measure" title="İlk 20 coin × 1s/4s/1g, 1000 kapanmış mum">📏 Ölç</button><div id="gann-result">${gannResultHtml()}</div></fieldset>` +
      `<fieldset class="tgf-set"><legend>〰 MACD uyumsuzluk trade · 1s/4s/1g</legend><button type="button" class="md-alarm" title="Hacme göre ilk 20 coin × 1s/4s/1g, 5 dk'da bir; trend kanalı ve BTC aynı yönde">${mdAlarmLabel()}</button> <button type="button" class="md-measure" title="İlk 20 coin × 1s/4s/1g, 1000 kapanmış mum (1-3 dakika)">📏 Ölç</button><div id="md-result">${mdResultHtml()}</div></fieldset>` +
      `<fieldset class="tgf-set"><legend>📐 Formasyon Avcısı</legend><button type="button" class="pat-alarm" title="Hacme göre ilk 20 coin × 15dk/1s/4s, 5 dk'da bir; son kapanmış mumda ★★ ve üstü formasyon">${patAlarmLabel()}</button> <button type="button" class="pat-measure" title="İlk 20 coin × 15dk/1s/4s, 1000 kapanmış mum; her formasyonun geçmiş sonucu (1-3 dakika)">📏 Ölç</button><div id="pat-result">${patResultHtml()}</div></fieldset>` +
      `<fieldset class="tgf-set"><legend>Lik. süpürme · Model 3 · geçmiş ölçümü</legend><button type="button" class="lqsw-measure" title="Hacme göre ilk 20 coin × 15dk/1s/4s, 1000 kapanmış mum; indikatörün geçmişte verdiği sinyallerin sonucunu ölçer (1-2 dakika sürer)">📏 Ölç</button><div id="lqsw-result">${sweepResultHtml()}</div></fieldset>` +
      `<fieldset class="tgf-set"><legend>Sıkışma kırılımı</legend><button type="button" class="sq-alarm" title="Sıkışma kırılımı girişi (kapanmış mum, BTC yönünde): 15dk/1s/4s/1g, en yüksek hacimli 30 coin, 5 dakikada bir">${squeezeLabel()}</button></fieldset>` +
      `<fieldset class="tgf-set"><legend>BOS / CHoCH + emir bloğu</legend><button type="button" class="smc-alarm" title="Yapı kırılımı (BOS/CHoCH) sonrası aynı yönlü emir bloğuna ilk geri çekilme (kapanmış mum, BTC yönünde); FVG çakışırsa ★: 15dk/1s/4s, en yüksek hacimli 30 coin, 5 dakikada bir">${smcLabel()}</button></fieldset>` +
      `<fieldset class="tgf-set"><legend>Yoğunluklar · duvardan sekme</legend><button type="button" class="wall-alarm" title="En az 5 dakikalık emir defteri duvarına %0,3 yaklaşıp kırmadan dönen 5dk mum (kapanmış, BTC 1s yönünde): emir defteri izlenen ~30 coin">${wallLabel()}</button></fieldset>` +
      `<fieldset class="tgf-set"><legend>Üçlü teyit (Sıkışma · BOS/CHoCH · Duvar)</legend><button type="button" class="strict3" title="Açıkken bu üç alarm yalnızca BTC yönü + üst zaman dilimi trendi + hacim (20 ort.'nın 1,5 katı) üçü birden uyunca çalar; kapalıyken hepsi çalar, teyit kartta yazar">${strictLabel()}</button> <button type="button" class="strict3-try" title="Üçlü teyit alarmının sesini ve efektini örnek olarak gösterir">▶ Sesi ve efekti dene</button></fieldset>` +
      `<fieldset class="tgf-set"><legend>Çoklu onay</legend><button type="button" class="cf-alarm" title="BTC trendi + Trend Gücü + 3. Dalga + Pulse Setup + EW Radar: seçilen sayıda kaynak BTC yönünde uyuşunca (15dk/1s/4s, ilk 30 coin) güçlü alarm">${confluenceLabel()}</button> <label class="tgf-f" style="display:inline-flex;gap:6px"><span>En az</span><select class="cf-min">${[2, 3, 4, 5].map((n) => `<option value="${n}"${n === confluenceMin() ? ' selected' : ''}>${n}/5</option>`).join('')}</select></label></fieldset>` +
      `<fieldset class="tgf-set"><legend>EW Radar</legend><button type="button" class="ewr-alarm" title="EW Radar sayımında yeni dalga oluşunca (15dk/1s/4s, ilk 30 coin) MIDI melodi, bildirim ve açılır uyarı">${ewrAlarmLabel()}</button></fieldset>` +
      `<p class="ind-legend"><span class="dim"><i class="dash"></i>${t('walls')}</span><span class="dim"><i class="dot"></i>${t('liquidations')}</span><span class="hot"><i class="dot"></i>${t('signals')}</span><span class="amber"><i class="line"></i>${t('alerts')}</span></p>`;
    this.renderCount();
  }
}

/**
 * Pulse Setups in full: the trade it holds or what it is waiting for, and its record on the
 * candles loaded, after fees. The verdict is spelled out, because a 31% win rate reads as a
 * failure until one remembers the target is three times the stop.
 */
function renderPlan(r: SetupResult): string {
  const pct = (from: number, to: number) => `${to >= from ? '+' : '−'}${Math.abs(((to - from) / from) * 100).toFixed(2)}%`;
  let head: string;
  if (r.open) {
    const o = r.open;
    head = `<span class="plan-side ${o.dir === 1 ? 'up' : 'down'}">${o.dir === 1 ? t('Long') : t('Short')}</span>
      <span>${t('Entry')} <b>${px(o.entry)}</b></span>
      <span>${t('Stop')} <b>${px(o.stop)}</b> <i class="down">${pct(o.entry, o.stop)}</i></span>
      <span>${t('Target')} <b>${px(o.target)}</b> <i class="up">${pct(o.entry, o.target)}</i></span>
      <span class="mute">${o.banked ? t('half banked at 1R, stop at entry') : t('{n} to 1', { n: 3 })}</span>
      <span class="${o.r >= 0 ? 'up' : 'down'} open">${t('now')} ${o.r >= 0 ? '+' : ''}${o.r.toFixed(2)}R</span>`;
  } else if (r.needsFlow) {
    head = `<span class="mute">${t('Waiting for open interest history from the exchange')}</span>`;
  } else if (r.state) {
    const s = r.state;
    const checks: Array<[string, boolean]> = [
      [s.trend === 1 ? t('trend up') : s.trend === -1 ? t('trend down') : t('no trend'), s.trend !== 0],
      [t('breakout'), s.breakout],
      [t('volume'), s.volume],
      [t('open interest growing'), s.money],
      [t('room for fees'), s.room],
    ];
    head = `<span class="mute">${t('No trade. Waiting for')}</span>${checks
      .map(([label, met]) => `<span class="plan-check${met ? ' met' : ''}">${label}</span>`)
      .join('')}`;
  } else {
    head = `<span class="mute">${t('No trade right now')}</span>`;
  }
  const s = r.stats;
  const record = !s
    ? `<span class="mute">${t('no closed trades on these candles yet')}</span>`
    : `<span>${t('{n} trades', { n: s.trades })}</span>
      <span class="${r.scaled || s.winRate >= s.breakEven ? 'up' : 'down'}">${t('{n}% win', { n: s.winRate.toFixed(0) })}</span>
      ${r.scaled ? '' : `<span class="mute">${t('break-even {n}%', { n: s.breakEven.toFixed(0) })}</span>`}
      <span class="${s.netR >= 0 ? 'up' : 'down'}">${s.netR >= 0 ? '+' : ''}${s.netR.toFixed(1)}R ${t('after fees')}</span>
      <span class="mute">${t('over {n} candles', { n: r.covered })}</span>
      <span class="mute">${t('worst run −{n}R', { n: s.drawdown.toFixed(1) })}</span>
      <span class="plan-verdict">${s.trades < 8 ? t('too few trades to judge') : s.netR > 0 ? t('has paid on this chart') : t('has not paid on this chart')}</span>`;
  return `<div class="plan"><p><b>Pulse Setups</b>${head}</p><p class="plan-record" title="${t('Every past setup on these candles, one position at a time, stop checked before target')}">${record}</p></div>`;
}

/** One line per enabled strategy: how it would have done on the candles on screen. */
export function renderBacktest(el: HTMLElement, lines: BacktestLine[]) {
  el.hidden = !lines.length;
  const html = lines
    .map(({ id, name, result: r }) => {
      if (id === 'setups' && !r.tooFew) return renderPlan(r as SetupResult);
      if (r.tooFew) return `<p><b>${name}</b><span class="mute">${t('needs more history, pick a longer timeframe')}</span></p>`;
      if (!r.stats && !r.open) return `<p><b>${name}</b><span class="mute">${t('no setups on these candles')}</span></p>`;
      const s = r.stats;
      const open = r.open
        ? `<span class="${r.open.dir === 1 ? 'up' : 'down'} open">${r.open.dir === 1 ? t('Long open') : t('Short open')} ${r.open.r >= 0 ? '+' : ''}${r.open.r.toFixed(2)}R</span>`
        : '';
      if (!s) return `<p><b>${name}</b><span class="mute">${t('first setup is still open')}</span>${open}</p>`;
      const pf = Number.isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : '∞';
      return `<p title="${t('Every past setup on these candles, one position at a time, stop checked before target')}">
        <b>${name}</b>
        <span>${t('{n} trades', { n: s.trades })}</span>
        <span class="${s.winRate >= s.breakEven ? 'up' : 'down'}">${t('{n}% win', { n: s.winRate.toFixed(0) })}</span>
        <span class="mute">${t('break-even {n}%', { n: s.breakEven.toFixed(0) })}</span>
        <span>PF ${pf}</span>
        <span class="${s.netR >= 0 ? 'up' : 'down'}">${s.netR >= 0 ? '+' : ''}${s.netR.toFixed(1)}R</span>
        ${open}
      </p>`;
    })
    .join('');
  // rewritten only when something changed, so a hovered tooltip does not flicker on every tick
  if (el.dataset.html !== html) {
    el.dataset.html = html;
    el.innerHTML = html;
  }
}
