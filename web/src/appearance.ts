// Görünüm: colour themes and typefaces the user picks in the 🎨 Arka plan menu (chart-bg.ts).
// A theme only overrides the CSS variables in styles.css :root. The chart reads those variables
// when it is built, so a change saves the choice and reloads the page. apply() runs first thing
// in main.ts, before anything is drawn.

import '@fontsource-variable/manrope';
import '@fontsource-variable/inter';
import '@fontsource-variable/nunito';
import '@fontsource-variable/plus-jakarta-sans';
import { load, save } from './storage';

type Vars = Record<string, string>;
export interface Theme { id: string; name: string; swatch: [string, string, string]; vars: Vars; light?: boolean }

export const THEMES: Theme[] = [
  { id: 'gece', name: 'Gece (klasik)', swatch: ['#070708', '#1b1c20', '#ffffff'], vars: {} },
  {
    id: 'lacivert', name: 'Lacivert ve Altın', swatch: ['#0a1224', '#16233f', '#e8c06a'],
    vars: { '--bg-0': '#070d1a', '--bg-1': '#0a1224', '--bg-2': '#111c33', '--bg-3': '#1a2744', '--rule': '#17233d', '--rule-soft': '#111b30', '--rule-strong': '#2a3a5c', '--ink': '#e6e9f2', '--ink-2': '#a3acc2', '--ink-3': '#7f8aa6', '--accent': '#e8c06a', '--accent-soft': 'rgba(232,192,106,.4)' },
  },
  {
    id: 'zumrut', name: 'Zümrüt', swatch: ['#06130f', '#10251e', '#4fe0a8'],
    vars: { '--bg-0': '#040c09', '--bg-1': '#06130f', '--bg-2': '#0c1d17', '--bg-3': '#13291f', '--rule': '#11241c', '--rule-soft': '#0c1a14', '--rule-strong': '#1f3d31', '--ink': '#e1efe8', '--ink-2': '#9dbcaf', '--ink-3': '#7c9e90', '--accent': '#4fe0a8', '--accent-soft': 'rgba(79,224,168,.35)' },
  },
  {
    id: 'mor', name: 'Mor Akşam', swatch: ['#110c1c', '#221a35', '#b99cf0'],
    vars: { '--bg-0': '#0b0812', '--bg-1': '#110c1c', '--bg-2': '#191228', '--bg-3': '#231a37', '--rule': '#1f1830', '--rule-soft': '#171125', '--rule-strong': '#3a2d57', '--ink': '#ebe5f7', '--ink-2': '#ab9fc7', '--ink-3': '#8a7eaa', '--accent': '#b99cf0', '--accent-soft': 'rgba(185,156,240,.38)' },
  },
  {
    id: 'kahve', name: 'Sıcak Kahve', swatch: ['#15100c', '#2a2018', '#f0b46c'],
    vars: { '--bg-0': '#0e0b08', '--bg-1': '#15100c', '--bg-2': '#1e1712', '--bg-3': '#2a2018', '--rule': '#241c15', '--rule-soft': '#1a1410', '--rule-strong': '#3e3125', '--ink': '#f1e8de', '--ink-2': '#bfae9b', '--ink-3': '#9c8a77', '--accent': '#f0b46c', '--accent-soft': 'rgba(240,180,108,.38)' },
  },
  {
    id: 'gunduz', name: 'Gündüz (açık)', light: true, swatch: ['#f6f7f9', '#e4e7ec', '#2453d6'],
    vars: { '--bg-0': '#eef0f4', '--bg-1': '#f8f9fb', '--bg-2': '#eceff3', '--bg-3': '#e1e5ec', '--bg-sel': 'rgba(36,83,214,.08)', '--rule': '#dde1e8', '--rule-soft': '#e8ebf0', '--rule-strong': '#c4cad5', '--ink': '#161a22', '--ink-2': '#4b5363', '--ink-3': '#646d7d', '--up': '#0f9d68', '--down': '#d8324a', '--accent': '#2453d6', '--accent-soft': 'rgba(36,83,214,.3)', '--ind-amber': '#c98a00', '--ind-violet': '#7c4dde', '--ind-orange': '#d9680f', '--ind-blue': '#1a7fd1' },
  },
];

export const FONTS: Array<[string, string]> = [
  ['manrope', '"Manrope Variable"'],
  ['onest', '"Onest Variable"'],
  ['inter', '"Inter Variable"'],
  ['nunito', '"Nunito Variable"'],
  ['jakarta', '"Plus Jakarta Sans Variable"'],
];
const FONT_NAMES: Record<string, string> = { manrope: 'Manrope', onest: 'Onest (eski)', inter: 'Inter', nunito: 'Nunito', jakarta: 'Plus Jakarta' };

export function apply() {
  const theme = THEMES.find((t) => t.id === load('theme', 'lacivert')) ?? THEMES[0];
  const root = document.documentElement;
  for (const [k, v] of Object.entries(theme.vars)) root.style.setProperty(k, v);
  root.style.colorScheme = theme.light ? 'light' : 'dark';
  document.body.dataset.theme = theme.id;
  const font = FONTS.find(([id]) => id === load('font', 'manrope')) ?? FONTS[0];
  root.style.setProperty('--f-ui', `${font[1]}, system-ui, -apple-system, "Segoe UI", sans-serif`);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.vars['--bg-0'] ?? '#070708');
}

/** One folded row of the 🎨 Arka plan menu (18.12: the separate palette button left the top bar). */
export function lookRow(): string {
  const theme = load('theme', 'lacivert');
  const font = load('font', 'manrope');
  return `<details class="lk-box"><summary>🖌 Tema ve yazı tipi</summary>
      <div class="bg-t">Tema</div><div class="lk-grid">${THEMES.map((t) => `<button type="button" data-theme="${t.id}" class="lk-pick${t.id === theme ? ' on' : ''}"><span class="lk-sw">${t.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span>${t.name}</button>`).join('')}</div>
      <div class="bg-t">Yazı tipi</div><div class="lk-grid">${FONTS.map(([id, family]) => `<button type="button" data-font="${id}" class="lk-pick${id === font ? ' on' : ''}" style="font-family:${family}">${FONT_NAMES[id]}</button>`).join('')}</div>
      <div class="lk-note">Seçim kaydedilir, sayfa kendini yeniler.</div></details>`;
}

/** Saves the theme or typeface of a clicked button; the chart reads its colours when built, so the page reloads. */
export function pickLook(b: HTMLElement) {
  if (b.dataset.theme) save('theme', b.dataset.theme);
  if (b.dataset.font) save('font', b.dataset.font);
  location.reload();
}
