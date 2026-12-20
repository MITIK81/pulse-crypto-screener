// Big chart (18.12, user's request): a double click in the middle of the chart gives it the whole width, the feeds and the
// pair list go away; the next double click brings them back. Unlike "chart only" (F) the top menu stays.
// Remembered in this browser.

import { load, save } from './storage';

/** The price or an indicator pane, not the price scale (narrow) or the time scale (low). */
export function inMiddle(canvas: { w: number; h: number }, chart: { w: number }): boolean {
  return canvas.w > chart.w * 0.5 && canvas.h > 40;
}

export function mountBigChart() {
  const chart = document.getElementById('chart')!;
  const hint = document.createElement('div');
  hint.className = 'big-hint';
  hint.hidden = true;
  chart.parentElement!.append(hint);
  let timer = 0;
  const apply = (on: boolean) => {
    if (on) document.body.dataset.big = '';
    else delete document.body.dataset.big;
  };
  // a press that draws, or takes a drawing, is not half of a double click
  let busy = [false, false];
  chart.parentElement!.addEventListener('pointerdown', () => {
    busy = [busy[1], chart.classList.contains('drawing') || chart.style.cursor !== ''];
  }, true);
  chart.addEventListener('dblclick', (e) => {
    const at = e.target;
    if (busy[0] || busy[1] || !(at instanceof HTMLCanvasElement)) return;
    if (document.body.dataset.view !== 'screener' || 'focus' in document.body.dataset) return;
    if (!inMiddle({ w: at.clientWidth, h: at.clientHeight }, { w: chart.clientWidth })) return;
    const on = !('big' in document.body.dataset);
    save('bigChart', on);
    apply(on);
    hint.textContent = 'Küçültmek için grafiğe çift basın';
    hint.hidden = !on;
    clearTimeout(timer);
    timer = window.setTimeout(() => { hint.hidden = true; }, 2500);
  });
  apply(load('bigChart', false));
}
