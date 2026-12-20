import '@fontsource-variable/onest';
import '@fontsource-variable/unbounded';
import './styles.css';

import { Alerts } from './alerts';
import { base } from './format';
import { STANDALONE, pollSummary, startFeed, watchVenues } from './api';
import { INTERVALS, PriceChart } from './chart';
import { ClipFrame } from './clip';
import { Densities } from './densities';
import { LiveFeed, isPhone, nothingStored, phoneMode, type PhoneMode } from './feed';
import { ChartGrid } from './grid';
import { Heatmap } from './heatmap';
import { Wave3Scanner } from './wave3';
import { MtfView } from './mtf-view';
import { MtfAlarm } from './mtf-alarm';
import { FirsatView } from './firsat';
import { RiskView } from './risk-view';
import { SetupAlarm } from './setup-alarm';
import { TgfAlarm } from './tgf-alarm';
import { mountTgf7Menu } from './tgf7-menu';
import { Tgf7Alarm } from './tgf7-alarm';
import { Tgf3Alarm } from './tgf3-alarm';
import { FirsatSerit } from './firsat-serit';
import { RrMenu } from './rr-menu';
import { StMenu } from './st-menu';
import { DarvasMenu } from './darvas-menu';
import { HacimMenu } from './hacim-menu';
import { EwrAlarm } from './ewr-alarm';
import { ConfluenceAlarm } from './confluence-alarm';
import { Smart4Alarm } from './smart4-alarm';
import { PivotAlarm } from './pivot-alarm';
import { PivotMenu } from './pivot-menu';
import { Trend4Alarm } from './trend4-alarm';
import { ParaAlarm } from './para-alarm';
import { MacdAlarm } from './macd-alarm';
import { CelMenu } from './celiski-menu';
import { KayitMenu } from './kayit';
import { KumeMenu } from './kume-menu';
import { SqueezeAlarm } from './squeeze-alarm';
import { SmcAlarm } from './smc-alarm';
import { WallAlarm } from './wall-alarm';
import { initStrictToggle } from './confirm';
import { DivergenceAlarm } from './divalarm';
import { FlowAlarm } from './flow-alarm';
import { TrendBar } from './trend-bar';
import { ScorecardView } from './scorecard-view';
import { LiquidityBoard } from './liquidity';
import { LiqMapView } from './liqmap';
import { startDominance } from './dominance';
import { BtcSignal } from './btc-signal';
import { AnaSinyalView } from './anasinyal';
import { RsiScanView } from './rsi-scan';
import { TrendTaramaView } from './trend-tarama';
import { UcluTaramaView } from './uclu-tarama';
import { watchToasts } from './alarm-log';
import { mountToastClear } from './toast-clear';
import { mountBigChart } from './big-chart';
import { LineAlarms } from './line-alarm';
import { alarmStudies, mountAlarmOpen, switchOn, type AlarmOpen } from './alarm-open';
import { mountChartBg } from './chart-bg';
import { AlarmMerkeziView } from './alarm-merkezi';
import { initSweepMeasure } from './liqsweep-measure';
import { initPatterns } from './patterns-measure';
import { initMacdDiv } from './macddiv-scan';
import { initGannMeasure } from './gann-measure';
import { initP121 } from './p121-scan';
import { initOlcum } from './olcum';
import { initQzMeasure, initQztMeasure, initQzLong } from './qz-measure';
import { lang, localize, mountLangSwitch, setLang, t } from './i18n';
import { ICONS, mountIcons } from './icons';
import { InstrumentPanel } from './instrument';
import { LiquidationsPanel } from './liquidations';
import { Market } from './market';
import { Masthead } from './masthead';
import { mountTypeToSearch } from './yaz-ara';
import { Palette, type Command } from './palette';
import { Screener } from './screener';
import { SetupJournal } from './setups';
import { tourOnce } from './tour';
import { mountGlossary } from './glossary';
import { Layout } from './layout';
import { Settings } from './settings';
import { mountPush } from './push';
import { SignalRecord } from './signals';
import { save } from './storage';
import { Tape } from './tape';
import { currentView, initViews, momentLink, parseHash, parseMoment, rememberSymbol } from './views';
import { hit } from './visit';
import { apply as applyLook } from './appearance';
import { showBismillah } from './bismillah';
import { DailySummary } from './daily-summary';
import type { SetupBoard } from './types';
import { mountViewGroups } from './view-groups';

localize();
mountIcons();
mountLangSwitch(document.getElementById('lang')!);

applyLook();
showBismillah();

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
// drawn by CSS: the shortcut is shown, but stays out of the button's spoken name
document.getElementById('cmd-kbd')!.dataset.key = isMac ? '⌘K' : 'Ctrl K';
document.getElementById('cmd-btn')!.setAttribute('aria-keyshortcuts', isMac ? 'Meta+K' : 'Control+K');

// asked before anything below saves a setting: a first visit on a phone opens the live feed
const firstVisit = nothingStored();
document.body.dataset.phone = phoneMode(isPhone(), firstVisit, location.hash);

// a shared link names its pair; it wins over the one remembered in this browser
const linked = parseHash(location.hash).symbol;
if (linked) save('selected', linked);

const market = new Market();
const instrument = new InstrumentPanel(market, () => chart.timeframe);
// set later: the screener (which owns the selection) is built after the panels it drives
let selectSymbol: (symbol: string) => void = () => {};
const alerts = new Alerts(market, (symbol) => selectSymbol(symbol));
const chart = new PriceChart(market, alerts);
// a shared moment opens on its timeframe, centred on the time it points at
const shared = parseMoment(location.hash, Object.keys(INTERVALS));
if (shared.tf) chart.setTimeframe(shared.tf);
if (shared.at !== null) chart.focusMoment(shared.at);
new Masthead(market);
new LiquidationsPanel(market, () => screener.selected);
const clip = new ClipFrame(market);

// the screener owns the selection; every other view selects through it so they stay in step
let densities: Densities | null = null;
let record: SignalRecord | null = null;
let setups: SetupJournal | null = null;
let heatmap: Heatmap | null = null;
let mtf: MtfView | null = null;
const screener = new Screener(market, (symbol) => {
  instrument.show(symbol);
  chart.show(symbol);
  alerts.show(symbol);
  clip.setSymbol(symbol);
  densities?.setSelected(symbol);
  record?.setSelected(symbol);
  heatmap?.setSelected(symbol);
  mtf?.setSymbol(symbol);
  rememberSymbol(symbol);
});
selectSymbol = (symbol) => {
  if (market.rows.has(symbol)) screener.select(symbol);
};
densities = new Densities(market, selectSymbol);
new Tape(market, selectSymbol);
densities.setSelected(screener.selected);
record = new SignalRecord(market, selectSymbol);
// a row of the journal opens that pair on the timeframe the setup was taken on
setups = new SetupJournal(market, (symbol, timeframe) => {
  chart.setTimeframe(timeframe);
  selectSymbol(symbol);
});
record.setSelected(screener.selected);
heatmap = new Heatmap(market, selectSymbol);
heatmap.setSelected(screener.selected);
mtf = new MtfView((s) => selectSymbol(s));
mtf.setSymbol(screener.selected);
const grid = new ChartGrid(
  market,
  () => ({ rows: screener.list(), label: screener.presetLabel }),
  (symbol) => {
    selectSymbol(symbol);
    location.hash = `#screener:${symbol}`;
  },
);
// 30m and 2h are not on the chart's timeframe bar: the nearest one opens
const CHART_TF: Record<string, string> = { '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '2h': '2h', '4h': '4h', '1d': '1d' };
const wave3 = new Wave3Scanner(market, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? '1h');
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
// Windows notifications for every alarm: ask once on the first click (the browser needs a click),
// after that the permission stays granted (a Chrome/Edge policy for localhost:5190 also grants it)
document.addEventListener('pointerdown', () => {
  if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
}, { once: true });
const firsat = new FirsatView(market, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? '1h');
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
const riskView = new RiskView(market, firsat, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? '1h');
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
new SetupAlarm(market);
new DailySummary(market, async (): Promise<SetupBoard | null> => {
  if (!STANDALONE) return null;
  const m = await import('./lite/setup-board');
  // build it if nobody has yet; the card fills the setups in whenever it is ready
  return m.cachedBoard() ?? m.localSetupBoard().catch(() => null);
});
new TgfAlarm(market, () => screener.selected ?? '');
new Tgf7Alarm(() => [...market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).map((r) => r.symbol));
new Tgf3Alarm(() => [...market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).map((r) => r.symbol));
mountTgf7Menu((symbol, tf) => openAlarm({ id: 'tgf7', symbol, tf, studies: ['tgf7'] }));
new MacdAlarm(() => screener.selected ?? '');
new HacimMenu(() => screener.selected ?? '', (tf) => chart.setTimeframe(CHART_TF[tf] ?? '1h'));
new DarvasMenu(() => screener.selected ?? '', () => [...market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).map((r) => r.symbol), (tf) => { switchOn(['darvas']); chart.setTimeframe(CHART_TF[tf] ?? '1h'); });
new StMenu(() => screener.selected ?? '', () => [...market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).map((r) => r.symbol), (tf) => { switchOn(['st']); chart.setTimeframe(CHART_TF[tf] ?? '1h'); });
new RrMenu(() => screener.selected ?? '', () => [...market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).map((r) => r.symbol), (tf) => { switchOn(['rrs']); chart.setTimeframe(CHART_TF[tf] ?? '1h'); });
new CelMenu(() => screener.selected ?? '');
new PivotMenu(() => switchOn(['wpro']));
new KumeMenu(() => screener.selected ?? '', () => [...market.rows.values()].filter((r) => r.price > 0).sort((a, b) => b.vol24h - a.vol24h).map((r) => r.symbol));
if (STANDALONE) new KayitMenu();
new EwrAlarm(market);
new ConfluenceAlarm(market);
new ParaAlarm(market, () => screener.selected ?? '');
new DivergenceAlarm(market, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? '1h');
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
new MtfAlarm((symbol) => { selectSymbol(symbol); mtf?.setSymbol(symbol); location.hash = `#mtf:${symbol}`; });
new Trend4Alarm(market);
new PivotAlarm(() => screener.selected ?? '', (symbol, tf) => openAlarm({ id: 'pvh', symbol, tf, studies: ['wpro'] }));
new Smart4Alarm(market, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? '1h');
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
new SqueezeAlarm(market, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? '1h');
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
new SmcAlarm(market, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? '1h');
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
new WallAlarm(market, (symbol) => {
  chart.setTimeframe('5m');
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
initStrictToggle();
new FlowAlarm(market);
new TrendBar(() => screener.selected);
startDominance(market);
initSweepMeasure(market);
initGannMeasure(market);
initQzMeasure(market);
initOlcum(market);
initQztMeasure(market);
initQzLong(market);
initP121(market, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? tf);
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
initMacdDiv(market, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? tf);
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
initPatterns(market, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? '1h');
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
new BtcSignal(market, (symbol, tf) => { chart.setTimeframe(tf); selectSymbol(symbol); location.hash = `#screener:${symbol}`; });
if (STANDALONE) void import('./lite/setup-board').then(({ boardRef }) => { boardRef.market = market; });
if (STANDALONE) void import('./lite/signal-log').then(({ SignalLog }) => new SignalLog(market));
const scorecard = new ScorecardView(market);
const liquidity = new LiquidityBoard(market, (symbol, tf) => {
  chart.setTimeframe(tf);
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
const anaSinyal = new AnaSinyalView(market, (symbol, tf) => {
  chart.setTimeframe(tf);
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
const rsiScan = new RsiScanView(market, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? tf);
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
const trendTarama = new TrendTaramaView(market, (symbol, tf) => {
  switchOn(['tgf']);
  chart.setTimeframe(tf);
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
watchToasts(document.getElementById('toasts')!);
new FirsatSerit(market, (symbol, tf) => {
  chart.setTimeframe(CHART_TF[tf] ?? '1h');
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
mountToastClear(document.getElementById('toasts')!);
// from a card or from Alarm Merkezi: the coin, the timeframe of the alarm, and its indicator switched on
const openAlarm = ({ id, symbol, tf, studies }: AlarmOpen) => {
  if (!market.rows.has(symbol)) return;
  switchOn(studies);
  if (tf) chart.setTimeframe(CHART_TF[tf] ?? '1h');
  selectSymbol(symbol);
  if (id === 'uclu' || id === 'mtf') { mtf?.setSymbol(symbol); location.hash = `#mtf:${symbol}`; return; }
  location.hash = `#screener:${symbol}`;
};
mountAlarmOpen(document.getElementById('toasts')!, openAlarm);
const alarmMerkezi = new AlarmMerkeziView((e) => openAlarm({ id: e.id, symbol: e.symbol, tf: e.tf, studies: alarmStudies(e.id, `${e.text} ${e.detail}`) }));
const ucluTarama = new UcluTaramaView(market, (symbol) => { switchOn(['tgf']); selectSymbol(symbol); mtf?.setSymbol(symbol); location.hash = `#mtf:${symbol}`; });
const liqmap = new LiqMapView(market, (symbol, tf) => {
  chart.setTimeframe(tf);
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
});
mountViewGroups(document.querySelector<HTMLElement>('nav.views')!);
initViews(
  (view) => {
    wave3.setActive(view === 'wave3');
    firsat.setActive(view === 'firsat');
    riskView.setActive(view === 'risk');
    liquidity.setActive(view === 'liquidity');
    liqmap.setActive(view === 'liqmap');
    anaSinyal.setActive(view === 'anasinyal');
    rsiScan.setActive(view === 'rsitara');
    trendTarama.setActive(view === 'trendtara');
    ucluTarama.setActive(view === 'uclutara');
    alarmMerkezi.setActive(view === 'alarmlar');
    scorecard.setActive(view === 'scorecard');
    densities?.setActive(view === 'densities');
    grid.setActive(view === 'grid');
    mtf?.setActive(view === 'mtf');
    record?.setActive(view === 'signals');
    setups?.setActive(view === 'setups');
    heatmap?.setActive(view === 'heatmap');
    clip.setActive(view === 'clip');
    // the 9:16 frame is what videos are recorded in; counted to see whether anyone else uses it
    if (view === 'clip') hit('clip');
  },
  (symbol) => {
    if (symbol !== screener.selected) selectSymbol(symbol);
  },
);

const layout = new Layout();

/** The feed or the full terminal; a choice made with the switch is remembered. */
const setPhoneMode = (mode: PhoneMode) => {
  document.body.dataset.phone = mode;
  save('phoneMode', mode);
  if (mode === 'feed') history.replaceState(null, '', location.pathname);
  // the first look at the full terminal gets its tour (it waited while the feed was on screen)
  else requestAnimationFrame(() => tourOnce());
  window.scrollTo({ top: 0 });
};
const feed = new LiveFeed(
  market,
  // a card's chart opens in the terminal for now; the feed stays the place this phone starts in
  (symbol) => {
    document.body.dataset.phone = 'terminal';
    location.hash = `#screener:${symbol}`;
    selectSymbol(symbol);
    window.scrollTo({ top: 0 });
  },
  setPhoneMode,
);

// chart only (18.12, user's request): every menu and panel goes, the chart fills the screen; alarm cards still come up
const focusButton = document.getElementById('focus-btn')!;
function setFocus(on: boolean) {
  if (on) document.body.dataset.focus = '';
  else delete document.body.dataset.focus;
  focusButton.setAttribute('aria-pressed', String(on));
  focusButton.querySelector('.i')!.innerHTML = on ? ICONS.collapse : ICONS.expand;
  // the whole screen too, where the browser allows it; leaving that (Esc) also brings the menus back
  if (on) void document.documentElement.requestFullscreen?.().catch(() => undefined);
  else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}
const soloExit = document.createElement('button');
soloExit.type = 'button';
soloExit.className = 'solo-exit';
soloExit.textContent = '✕ Menüleri geri getir';
soloExit.title = 'Menüleri geri getir (Esc)';
soloExit.addEventListener('click', () => setFocus(false));
document.querySelector('.chart-area')!.append(soloExit);
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && 'focus' in document.body.dataset) setFocus(false);
});
// an alarm card may open another page: the menus are needed there
window.addEventListener('hashchange', () => {
  if ('focus' in document.body.dataset && currentView() !== 'screener') setFocus(false);
});
const toggleFocus = () => {
  if (currentView() !== 'screener') location.hash = `#screener:${screener.selected}`;
  setFocus(!('focus' in document.body.dataset));
};
focusButton.addEventListener('click', toggleFocus);
mountBigChart();
mountChartBg();

// the vertical frame for recording a short video of one pair; Esc or V again brings the terminal back
const toggleClip = () => (location.hash = `#${currentView() === 'clip' ? 'screener' : 'clip'}:${screener.selected}`);

/** Downloads the chart as a PNG; the button shows a tick for a moment so the click is not silent. */
function saveSnapshot() {
  const shot = chart.snapshot();
  if (!shot) return;
  shot.canvas.toBlob((blob) => {
    if (!blob) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = shot.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    const icon = document.querySelector<HTMLElement>('#shot-btn .i')!;
    icon.innerHTML = ICONS.check;
    setTimeout(() => (icon.innerHTML = ICONS.camera), 1_600);
  }, 'image/png');
}
document.getElementById('shot-btn')!.addEventListener('click', saveSnapshot);

/** The link to what is on the chart now: the pair, the timeframe and the moment (see shareMoment). */
const shareLink = () => momentLink(location.origin, location.pathname, screener.selected, chart.timeframe, chart.shareMoment());

/**
 * Shares the moment: on a phone the share sheet with the picture and the link; elsewhere the link
 * is copied and the picture saved, and the button says so.
 */
async function shareMoment() {
  const link = shareLink();
  const shot = chart.snapshot();
  const blob = shot ? await new Promise<Blob | null>((resolve) => shot.canvas.toBlob(resolve, 'image/png')) : null;
  const file = blob && shot ? new File([blob], shot.name, { type: 'image/png' }) : null;
  try {
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text: `${base(screener.selected)} ${chart.timeframe} · FETTAH`, url: link });
      return;
    }
  } catch {
    return; // the sheet was closed
  }
  await navigator.clipboard?.writeText(link).catch(() => {});
  const button = document.getElementById('share-btn')!;
  button.title = t('Link copied');
  const icon = button.querySelector<HTMLElement>('.i')!;
  icon.innerHTML = ICONS.check;
  setTimeout(() => {
    icon.innerHTML = ICONS.link;
    button.title = t('Share this moment');
  }, 1_600);
}
document.getElementById('share-btn')!.addEventListener('click', () => void shareMoment());
chart.onPick = (symbol) => selectSymbol(symbol);
chart.useLineAlarms(new LineAlarms(market, (symbol, tf) => {
  chart.setTimeframe(tf);
  selectSymbol(symbol);
  location.hash = `#screener:${symbol}`;
}));

const keys = document.getElementById('keys') as HTMLDialogElement;
if (/Mac|iPhone|iPad/.test(navigator.platform)) keys.querySelectorAll('.keys-mod').forEach((key) => (key.textContent = '⌘'));
function showKeys() {
  if (!keys.open) keys.showModal();
}
// a click on the dimmed page around the sheet closes it
keys.addEventListener('click', (e) => e.target === keys && keys.close());
document.getElementById('keys-btn')!.addEventListener('click', showKeys);

const go = (view: string) => () => (location.hash = `#${view}:${screener.selected}`);
// eslint-disable-next-line prefer-const
const palette = new Palette(market, selectSymbol, (): Command[] => [
  { label: t('Terminal'), icon: 'view', run: go('screener') },
  { label: t('Grid'), icon: 'view', run: go('grid') },
  { label: t('Heatmap'), icon: 'view', run: go('heatmap') },
  { label: t('Densities'), icon: 'view', run: go('densities') },
  { label: t('Signals'), icon: 'view', run: go('signals') } satisfies Command,
  { label: t('Setups'), icon: 'view', run: go('setups') } satisfies Command,
  { label: t('Chart only'), icon: 'expand', hint: 'Alt F', run: toggleFocus },
  { label: t('Vertical frame for recording a video'), icon: 'camera', hint: 'Alt V', run: toggleClip },
  {
    label: t('In the frame: record it to a video file'),
    icon: 'camera',
    hint: 'R',
    run: () => {
      if (currentView() !== 'clip') toggleClip();
      // the permission prompt needs the frame on screen; give the view a moment to switch
      setTimeout(() => clip.toggleRecording(), 300);
    },
  },
  { label: t('Show or hide the pair list'), icon: 'sidebar', hint: 'Alt L', run: () => layout.toggleList() },
  { label: t('Show or hide the feeds under the chart'), icon: 'dock', hint: 'Alt B', run: () => layout.toggleDock() },
  { label: t('All columns in the list'), icon: 'columns', run: () => screener.setWide(!screener.wide) },
  ...Object.keys(INTERVALS).map((tf, i): Command => ({
    label: t('Timeframe {tf}', { tf }),
    icon: 'indicators',
    hint: String(i + 1),
    run: () => chart.setTimeframe(tf),
  })),
  { label: t('Save the chart as a picture'), icon: 'camera', hint: 'Alt S', run: saveSnapshot },
  { label: t('Keyboard shortcuts'), icon: 'keyboard', hint: '?', run: showKeys },
  { label: t('Settings'), icon: 'gear', hint: ',', run: () => settings.open() },
  {
    label: t('Copy a link to this chart'),
    icon: 'link',
    run: () => void navigator.clipboard?.writeText(shareLink()),
  },
  { label: lang === 'tr' ? 'Switch to English' : 'Türkçeye geç', icon: 'translate', run: () => setLang(lang === 'tr' ? 'en' : 'tr') },
]);
document.getElementById('cmd-btn')!.addEventListener('click', () => palette.toggle());
mountGlossary();
tourOnce();
void mountPush();
const settings = new Settings(tourOnce);

mountTypeToSearch(palette);
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    palette.toggle();
    return;
  }
  const target = e.target instanceof HTMLElement ? e.target : null;
  if (target?.matches('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key.toLowerCase() === 'v' || (e.key === 'Escape' && currentView() === 'clip')) {
    toggleClip();
    return;
  }
  if (e.key.toLowerCase() === 'r' && currentView() === 'clip') {
    clip.toggleRecording();
    return;
  }
  if (e.key === 'Escape' && 'focus' in document.body.dataset) {
    setFocus(false);
    return;
  }
  if (e.key.toLowerCase() === 'f') {
    toggleFocus();
    return;
  }
  if (e.key.toLowerCase() === 's') {
    saveSnapshot();
    return;
  }
  if (e.key === '?') {
    showKeys();
    return;
  }
  if (e.key.toLowerCase() === 'l') {
    layout.toggleList();
    return;
  }
  if (e.key.toLowerCase() === 'b') {
    layout.toggleDock();
    return;
  }
  if (e.key === ',') {
    settings.open();
    return;
  }
  const timeframe = Object.keys(INTERVALS)[Number(e.key) - 1];
  if (timeframe && e.key.length === 1) chart.setTimeframe(timeframe);
});

if (STANDALONE) {
  // no server behind this page: no stored signals, so nothing to show in that section
  document.body.dataset.mode = 'lite';
  document.getElementById('st-source')!.textContent = t('Binance USDT-M, demo running in your browser');
}
let streaming = false;
let summary: { stop(): void } | null = null;
const stream = () => {
  if (streaming) return;
  streaming = true;
  summary?.stop();
  // a hidden tab lets the stream go after a minute, unless an alert waits or a recording runs
  startFeed(market, () => alerts.armed > 0 || document.body.hasAttribute('data-recording')).catch(() => {
    const status = document.getElementById('st-conn')!;
    status.dataset.state = 'reconnecting';
    status.textContent = t('Binance cannot be reached from this network');
    // only the demo can fail here: it asks Binance from the visitor's browser, and Binance does not
    // serve every country and network (the United States gets 451)
    feed.unreachable(t('This demo reads Binance straight from your browser, and Binance cannot be reached from this network or country. The full version gets the data on its server and works from anywhere.'));
  });
};
if (!STANDALONE && document.body.dataset.phone === 'feed') {
  // The phone's live feed needs the events, not every field of every pair twice a second: it
  // polls the summary, and the stream starts once the full terminal or a chart is opened.
  summary = pollSummary(market);
  new MutationObserver(() => {
    if (document.body.dataset.phone !== 'feed') stream();
  }).observe(document.body, { attributes: true, attributeFilter: ['data-phone'] });
} else {
  stream();
}
watchVenues(market);
hit('app');
