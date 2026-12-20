// The alarm signal the user clicked (17.12): the chart puts an AL/SAT label on its candle and draws its
// entry, stop and targets. Matched by candle time and close, so it shows only on the right pair and timeframe.

export interface FocusSignal { time: number; close: number; dir: 1 | -1; label: string; entry: number; stop: number; targets: number[] }

export let focus: FocusSignal | null = null;

/** Remember the signal and turn the studies it is built on on, through the indicator menu. */
export function focusSignal(s: FocusSignal, studies: string[]) {
  focus = s;
  document.dispatchEvent(new CustomEvent('pulse:enable-studies', { detail: studies }));
}
