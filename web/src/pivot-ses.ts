// The sounds of the Pivot alarm (19.12, user's request): one for the top, one for the bottom; a built-in tune or the user's own file.

import { mountSoundPicker, playCustom, soundName } from './custom-sound';
import { playEpic, playMehter, playMelody, playRobot, playRomance, playSoft, playTriad } from './melody';
import { load, save } from './storage';

type Dir = 1 | -1;
type Cal = (audio: AudioContext, dir: number) => void;
export const SESLER: Record<string, [string, Cal]> = {
  yumusak: ['Yumuşak piyano', (a, d) => playSoft(a, d)],
  melodi: ['Kısa melodi', (a, d) => playMelody(a, d)],
  romantik: ['Romantik müzik kutusu', (a, d) => playRomance(a, d)],
  mehter: ['Mehter marşı', (a, d) => playMehter(a, d)],
  epik: ['Epik', (a, d) => playEpic(a, d)],
  uclu: ['Üç nota', (a, d) => playTriad(a, d)],
  robot: ['Robot', (a, d) => playRobot(a, d > 0)],
};
const key = (dir: Dir) => `pivotSes.${dir > 0 ? 'high' : 'low'}`;
export const slot = (dir: Dir) => (dir > 0 ? 'pv-high' : 'pv-low');
/** A key of SESLER, or "dosya" for the user's own file. */
export const pivotSes = (dir: Dir) => load(key(dir), 'yumusak');

/** dir 1 = top (the tune falls), -1 = bottom (it rises). */
export async function pivotCal(dir: Dir, audio: () => AudioContext) {
  const id = pivotSes(dir);
  if (id === 'dosya' && await playCustom(slot(dir))) return;
  try { (SESLER[id] ?? SESLER.yumusak)[1](audio(), -dir); } catch { /* no audio available */ }
}

/** Two rows: the list of sounds, "Dinle", and the picker for an own file. */
export function pivotSesKur(box: HTMLElement) {
  for (const dir of [1, -1] as const) {
    const row = document.createElement('div'), list = document.createElement('select'), dinle = document.createElement('button');
    row.className = 'pv-ses';
    row.innerHTML = `<b>${dir > 0 ? '🔺 Tepe sesi' : '🔻 Dip sesi'}</b>`;
    list.setAttribute('aria-label', dir > 0 ? 'Pivot High alarm sesi' : 'Pivot Low alarm sesi');
    dinle.type = 'button'; dinle.className = 'tg-try'; dinle.textContent = '▶ Dinle';
    row.append(list, dinle);
    box.append(row);
    const ring = () => document.dispatchEvent(new CustomEvent('pivot-dinle', { detail: dir }));
    const paint = async () => {
      const file = await soundName(slot(dir));
      if (!file && pivotSes(dir) === 'dosya') save(key(dir), 'yumusak');
      list.replaceChildren(...Object.entries(SESLER).map(([id, [ad]]) => new Option(ad, id)), ...(file ? [new Option(`🎵 ${file}`, 'dosya')] : []));
      list.value = pivotSes(dir);
    };
    list.addEventListener('change', () => { save(key(dir), list.value); ring(); });
    dinle.addEventListener('click', ring);
    mountSoundPicker(dinle, slot(dir), () => { save(key(dir), 'dosya'); void paint().then(ring); }, dir > 0 ? 'Tepe için kendi müziğin' : 'Dip için kendi müziğin');
    // "↺ Varsayılana dön" deletes the file first, then the list follows
    row.nextElementSibling?.addEventListener('click', (e) => { if ((e.target as HTMLElement).textContent?.startsWith('↺')) { save(key(dir), 'yumusak'); setTimeout(() => void paint(), 300); } });
    void paint();
  }
}
