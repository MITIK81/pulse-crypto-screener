// The button row shared by the scan pages (Trend Tarama, Üçlü Tarama): alarm on/off, own music for AL and SAT with
// a volume, the fire switch and the two rehearsal buttons. `p` is the page's storage prefix and sound slot.

import { mountSoundPicker, playCustom } from './custom-sound';
import { load, save } from './storage';

export type Tune = (audio: AudioContext, dir: number, volume: number) => void;

/** Wires the row inside `el`; returns the page's chime. */
export function mountScanBar(el: HTMLElement, p: string, tune: Tune, preview: (dir: 1 | -1) => void): (dir: number) => void {
  const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
  let audio: AudioContext | null = null;
  const chime = (dir: number) => {
    const volume = load(`${p}.vol`, 90) / 100;
    void playCustom(dir > 0 ? `${p}-al` : `${p}-sat`, volume).then((played) => {
      if (played) return;
      try { audio ??= new AudioContext(); void audio.resume(); tune(audio, dir, volume); } catch { /* no audio */ }
    });
  };
  const alarm = q('.tt-alarm'), fire = q('.tt-fire');
  const paint = () => {
    const on = load(`${p}.alarm`, true), burning = load(`${p}.fire`, true);
    alarm.textContent = on ? '🔔 Alarm açık' : '🔕 Alarm kapalı';
    alarm.setAttribute('aria-pressed', String(on));
    fire.textContent = burning ? '🔥 Efekt açık' : '🔥 Efekt kapalı';
    fire.setAttribute('aria-pressed', String(burning));
  };
  alarm.addEventListener('click', () => {
    const on = !load(`${p}.alarm`, true);
    save(`${p}.alarm`, on);
    paint();
    if (on && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
  });
  fire.addEventListener('click', () => { save(`${p}.fire`, !load(`${p}.fire`, true)); paint(); });
  q('.tt-try-al').addEventListener('click', () => preview(1));
  q('.tt-try-sat').addEventListener('click', () => preview(-1));
  const music = q('.tt-music'), toggle = q('.tt-music-btn'), vol = q<HTMLInputElement>('.tt-vol');
  toggle.addEventListener('click', () => { music.hidden = !music.hidden; toggle.setAttribute('aria-expanded', String(!music.hidden)); });
  mountSoundPicker(q('.tt-try-al'), `${p}-al`, () => chime(1), '▲ AL müziği', q('.tt-vol-row'));
  mountSoundPicker(q('.tt-try-sat'), `${p}-sat`, () => chime(-1), '▼ SAT müziği', q('.tt-vol-row'));
  vol.value = String(load(`${p}.vol`, 90));
  vol.addEventListener('change', () => { save(`${p}.vol`, Number(vol.value)); chime(1); });
  paint();
  document.addEventListener('pointerdown', () => { audio ??= new AudioContext(); void audio.resume(); }, { once: true });
  return chime;
}
