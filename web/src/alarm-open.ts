// A click on an alarm card (18.12, user's request): the chart opens on the coin and the timeframe the alarm rang for, with
// the indicator behind it switched on. One place for every alarm, whatever its own click did before.

import { alarmKind, alarmTarget } from './alarm-log';
import type { StudyId } from './studies';

/** The indicators each kind of alarm (alarm-log.ts) stands on. Kinds left out have none of their own. */
const STUDIES_OF: Record<string, StudyId[]> = {
  trend: ['tgf'], uclu: ['tgf'], mtf: ['tgf'], tgf: ['tgf'], tgf7: ['tgf7'], rrs: ['rrs'], st: ['st'], darvas: ['darvas'], dtt: ['dtt'], rngf: ['rngf'], ott: ['ott'], emas: ['emas'], pvh: ['wpro'], pvl: ['wpro'], cf: ['tgf', 'ewr', 'setups'], w3: ['ewr'], ewr: ['ewr'], setup: ['setups'],
  sm4: ['smart'], smc: ['ms', 'ob', 'fvg'], sq: ['squeeze'], md: ['mdv'], mkes: ['macdp'], cel: ['para'], kume: ['liqy'], div: ['div'], rsi2: ['rsi2'], rsi: ['rsi'], pat: ['pat'], p121: ['p121'],
  donus: ['donus', 'bb', 'rsi', 'macd'], kirilim: ['tgf'], on: ['tgf'], geri: ['tgf'], para: ['para'], evre: ['evre'], fr: ['fibo', 'macd'], flow: ['oi', 'fund'],
};

export function alarmStudies(id: string, words = ''): StudyId[] {
  // Ana Sinyal rings on one of three triggers and names it on the card
  if (id === 'ana') return /sıkışma/i.test(words) ? ['squeeze'] : /uyumsuz/i.test(words) ? ['div'] : ['ms', 'ob'];
  return STUDIES_OF[id] ?? [];
}

export interface AlarmOpen { id: string; symbol: string; tf: string; studies: StudyId[] }

export function readCard(text: string, detail: string, data: string[]): AlarmOpen {
  const id = alarmKind(text), { symbol, tf } = alarmTarget(text, data);
  // funding and open interest are read on the hour
  return { id, symbol, tf: tf || (id === 'flow' ? '1h' : ''), studies: alarmStudies(id, `${text} ${detail}`) };
}

export function switchOn(studies: StudyId[]) {
  if (studies.length) document.dispatchEvent(new CustomEvent('pulse:enable-studies', { detail: studies }));
}

export function mountAlarmOpen(box: HTMLElement, open: (a: AlarmOpen) => void) {
  box.addEventListener('click', (e) => {
    const el = e.target as HTMLElement, card = el.closest<HTMLElement>('.toast');
    if (!card || el.closest('.toast-x')) return;
    const a = readCard(card.querySelector('b')?.textContent?.trim() ?? '', [...card.querySelectorAll('span')].map((s) => s.textContent).join(' '), Object.values(card.dataset) as string[]);
    // after the card's own click, which may know the coin only
    if (a.symbol) setTimeout(() => open(a));
  }, true);
}
