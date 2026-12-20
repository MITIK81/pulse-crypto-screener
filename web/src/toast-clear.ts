// "Hepsini temizle" (18.12, user's request): when alarms pile up on the screen, one press removes them all, the big
// cards included. Only the screen is emptied: what rang stays in Alarm Merkezi (alarm-log.ts).

import { closeTrendCard } from './trend-fx';

export function mountToastClear(box: HTMLElement) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'toast-clear';
  btn.hidden = true;
  box.prepend(btn);
  const toasts = () => box.querySelectorAll('.toast');
  btn.addEventListener('click', () => {
    toasts().forEach((t) => t.remove());
    closeTrendCard();
    document.querySelectorAll('.sfx').forEach((x) => x.remove());
  });
  new MutationObserver(() => {
    const n = toasts().length;
    btn.hidden = n < 2;
    btn.textContent = `🧹 Hepsini temizle (${n})`;
  }).observe(box, { childList: true });
}
