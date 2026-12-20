// Açılış: the user asked Pulse to open with Bismillah and the dua for ease. A short overlay with
// the Arabic, the Latin reading and the meaning, read aloud in Emel's voice where the browser
// allows sound (it may need one click first); it fades by itself or on a click.

import '@fontsource/amiri/400.css';
import voice from './assets/bismillah.mp3';
import { load } from './storage';

export function showBismillah() {
  const el = document.createElement('div');
  el.className = 'bsm';
  el.innerHTML = `<div class="bsm-card">
    <div class="bsm-ar" lang="ar" dir="rtl">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّح۪يمِ</div>
    <div class="bsm-tr">Bismillâhirrahmânirrahîm</div>
    <div class="bsm-ar bsm-ar2" lang="ar" dir="rtl">اَللّٰهُمَّ لَا سَهْلَ اِلَّا مَا جَعَلْتَهُ سَهْلًا، وَاَنْتَ تَجْعَلُ الْحَزْنَ اِذَا شِئْتَ سَهْلًا</div>
    <div class="bsm-tr">Allâhümme lâ sehle illâ mâ cealtehû sehlâ, ve ente tec'alü'l-hazne izâ şi'te sehlâ</div>
    <div class="bsm-m">Allah'ım, Senin kolaylaştırdığından başka kolay yoktur. Sen dilersen zoru da kolaylaştırırsın.</div>
    <div class="bsm-amin"><span lang="ar" dir="rtl">آمِين</span> · Âmin</div>
  </div>`;
  document.body.appendChild(el);
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 900); };
  el.addEventListener('click', close);
  setTimeout(close, 12000);
  if (load('bismillahVoice', true)) {
    const a = new Audio(voice);
    a.volume = 0.9;
    a.play().catch(() => {
      // sound before the first click is often blocked: read it on that first click instead
      const once = () => { void a.play().catch(() => {}); document.removeEventListener('pointerdown', once); };
      document.addEventListener('pointerdown', once);
    });
  }
}
