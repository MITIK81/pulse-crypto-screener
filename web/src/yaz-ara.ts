// Type a coin's name over the chart, as in TradingView (18.12, user's request): the first letter opens the search with it already typed.
// The one-letter shortcuts that were on the same keys (B, S, L, T …) moved to Alt + letter on that page; elsewhere they stay as they were.

import type { Palette } from './palette';
import { currentView } from './views';

/** What a key means over the chart: the letter that starts a search, the shortcut behind Alt, or nothing of ours. */
export function keyMeaning(e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; repeat?: boolean }): 'search' | 'shortcut' | null {
  if (e.ctrlKey || e.metaKey || e.repeat || !/^\p{L}$/u.test(e.key)) return null;
  return e.altKey ? 'shortcut' : 'search';
}

export function mountTypeToSearch(palette: Palette) {
  let passing = false;
  window.addEventListener('keydown', (e) => {
    if (passing || currentView() !== 'screener' || document.querySelector('dialog[open]')) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target?.matches('input, select, textarea') || target?.isContentEditable) return;
    const meaning = keyMeaning(e);
    if (!meaning) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (meaning === 'search') { palette.type(e.key); return; }
    passing = true;
    (target ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: e.key, shiftKey: e.shiftKey, bubbles: true }));
    passing = false;
  }, true);
}
