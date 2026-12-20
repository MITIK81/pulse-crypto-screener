// "Arka plan" (18.12, user's request): the background of every chart (terminal, 3 Zaman, grid): plain colours, two-colour
// blends, richer mixes, or the user's own colours. The charts themselves are transparent; the colour is a CSS variable
// on their boxes, so a choice shows at once without a reload.

import type { IChartApi } from 'lightweight-charts';
import { lookRow, pickLook } from './appearance';
import { load, save } from './storage';
import { setStrength, toggleWatermark, watermarkRow } from './watermark';

export type Shape = 'duz' | 'dikey' | 'capraz' | 'yatay' | 'daire' | 'karisik';
/** `dim` 0–80: how much black lies over the colours, so that candles stay readable on a bright choice */
export interface Bg { shape: Shape; colors: string[]; dim?: number }

const ANGLE: Partial<Record<Shape, number>> = { dikey: 180, capraz: 135, yatay: 90 };
/** centres of the soft spots of a mix, in % of the box */
const SPOTS = [[12, 12], [88, 18], [72, 92], [18, 88]];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const shade = (hex: string, dim = 0) => `#${rgb(hex).map((v) => Math.round(v * (1 - dim / 100)).toString(16).padStart(2, '0')).join('')}`;
const valid = (b: Bg | null): b is Bg => !!b && Array.isArray(b.colors) && b.colors.length > 0 && b.colors.every((c) => /^#[0-9a-f]{6}$/i.test(c));

export function bgCss(b: Bg): string {
  const c = b.colors.map((x) => shade(x, b.dim));
  if (b.shape === 'duz' || c.length === 1) return c[0];
  if (b.shape === 'daire') return `radial-gradient(circle at 50% 45%, ${c.join(', ')})`;
  if (b.shape === 'karisik') return [...c.slice(1).map((x, i) => `radial-gradient(circle at ${SPOTS[i % 4][0]}% ${SPOTS[i % 4][1]}%, ${x}, ${x}00 60%)`), c[0]].join(', ');
  return `linear-gradient(${ANGLE[b.shape]}deg, ${c.join(', ')})`;
}

/** The colour the buttons take from the background: the hue of its liveliest colour; null for greys, black and white. */
export function keyOf(b: Bg): string | null {
  const best = b.colors.map((c) => {
    const [r, g, bl] = rgb(c), max = Math.max(r, g, bl), d = max - Math.min(r, g, bl);
    const h = !d ? 0 : max === r ? ((g - bl) / d + 6) % 6 : max === g ? (bl - r) / d + 2 : (r - g) / d + 4;
    return { d, h: Math.round(h * 60) % 360 };
  }).sort((x, y) => y.d - x.d)[0];
  return best.d < 20 ? null : `hsl(${best.h} 58% 45%)`;
}

/** Light backgrounds need dark axis text. */
export function isLight(b: Bg): boolean {
  const lum = b.colors.map((x) => { const [r, g, bl] = rgb(shade(x, b.dim)); return 0.299 * r + 0.587 * g + 0.114 * bl; });
  return lum.reduce((a, v) => a + v, 0) / lum.length > 140;
}

/** The same background for the saved picture of the chart; null = the theme's own. */
export function paintBg(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const b = current();
  if (!b) return;
  const c = b.colors.map((v) => shade(v, b.dim));
  const fill = (style: string | CanvasGradient) => { ctx.fillStyle = style; ctx.fillRect(x, y, w, h); };
  const stops = (g: CanvasGradient) => { c.forEach((v, i) => g.addColorStop(i / Math.max(1, c.length - 1), v)); return g; };
  const far = (px: number, py: number) => Math.hypot(Math.max(px, w - px), Math.max(py, h - py));
  if (b.shape === 'duz' || c.length === 1) return fill(c[0]);
  if (b.shape === 'daire') return fill(stops(ctx.createRadialGradient(x + w / 2, y + h * 0.45, 0, x + w / 2, y + h * 0.45, far(w / 2, h * 0.45))));
  if (b.shape === 'karisik') {
    fill(c[0]);
    c.slice(1).map((v, i) => ({ v, i })).reverse().forEach(({ v, i }) => {
      const px = w * SPOTS[i % 4][0] / 100, py = h * SPOTS[i % 4][1] / 100;
      const g = ctx.createRadialGradient(x + px, y + py, 0, x + px, y + py, far(px, py));
      g.addColorStop(0, v); g.addColorStop(0.6, `${v}00`);
      fill(g);
    });
    return;
  }
  const a = ANGLE[b.shape]! * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2, cx = x + w / 2, cy = y + h / 2;
  fill(stops(ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half)));
}

export const PRESETS: Array<[string, Array<[string, Bg]>]> = [
  ['Düz renkler', ([['Siyah', '#000000'], ['Antrasit', '#15171c'], ['Gece mavisi', '#0a1430'], ['Petrol', '#06232b'], ['Koyu yeşil', '#08211a'], ['Mürdüm', '#1f0d2b'], ['Bordo', '#2a0a14'], ['Kahve', '#211710'], ['Beyaz', '#f5f7fa']] as const)
    .map(([n, c]): [string, Bg] => [n, { shape: 'duz', colors: [c] }])],
  ['Çift renk geçişler', ([['Gece', 'dikey', '#14285c', '#05070f'], ['Okyanus', 'dikey', '#03344a', '#04101f'], ['Zümrüt', 'capraz', '#0b4034', '#050f14'], ['Mor gece', 'capraz', '#3a1763', '#0a0a1c'], ['Gün batımı', 'dikey', '#1a1440', '#4a1a2c'], ['Yakut', 'capraz', '#4d0f22', '#100812'], ['Altın', 'capraz', '#3d2c0a', '#0d0b0a'], ['Çelik', 'dikey', '#2a3444', '#0c1016'], ['Sahne ışığı', 'daire', '#20386e', '#04060d']] as const)
    .map(([n, s, a, b]): [string, Bg] => [n, { shape: s, colors: [a, b] }])],
  ['Karışık geçişler', ([['Kuzey ışığı', '#050b1c', '#0c5a4c', '#3b1d74', '#0a3c66'], ['Galaksi', '#07051a', '#4a1470', '#12307e', '#6a1245'], ['Lav', '#120608', '#6b1a0c', '#571034', '#4a3208'], ['Derin deniz', '#021018', '#07506a', '#0a2f73', '#065246'], ['Akşamüstü', '#140b24', '#63223f', '#5a3512', '#27206b'], ['Orman', '#04100b', '#14502a', '#0a4146', '#3a4710'], ['Şeker', '#130a20', '#611b58', '#17457a', '#54247c'], ['Duman', '#0b0d11', '#333a46', '#1f2938', '#3b3540']] as const)
    .map(([n, ...c]): [string, Bg] => [n, { shape: 'karisik', colors: [...c] }])],
];

const charts = new Set<IChartApi>();

function current(): Bg | null {
  const b = load<Bg | null>('chartBg', null);
  return valid(b) ? b : null;
}

/** Kılavuz çizgileri (18.12, user's request): the level lines behind the candles, off unless switched on. */
const gridOn = () => load<boolean>('chartGrid', false);
const gridLabel = () => `▦ Kılavuz çizgileri: ${gridOn() ? 'Açık' : 'Kapalı'}`;

function paintChart(chart: IChartApi) {
  const b = current();
  const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink-3').trim();
  try {
    chart.applyOptions({ grid: { horzLines: { visible: gridOn() } }, layout: { background: { color: 'transparent' }, textColor: b ? (isLight(b) ? '#2b3240' : '#b9c2d4') : ink } });
  } catch {
    charts.delete(chart); // the chart was taken down since
  }
}

/** A new chart follows the chosen background from here on. */
export function followBg(chart: IChartApi) {
  charts.add(chart);
  paintChart(chart);
}

function apply() {
  const b = current();
  if (b) document.documentElement.style.setProperty('--chart-bg', bgCss(b));
  else document.documentElement.style.removeProperty('--chart-bg');
  const key = b && keyOf(b);
  if (key) document.body.style.setProperty('--key', key);
  else document.body.style.removeProperty('--key');
  charts.forEach(paintChart);
}

const SHAPES: Array<[Shape, string]> = [['dikey', '↓ Yukarıdan aşağı'], ['yatay', '→ Soldan sağa'], ['capraz', '↘ Çapraz'], ['daire', '◎ Ortadan dışa'], ['karisik', '✦ Karışık'], ['duz', '■ Düz']];

/** One menu, opened by a button on each of the three pages that show charts. */
export function mountChartBg() {
  apply();
  const menu = document.createElement('div');
  menu.className = 'bg-menu';
  menu.hidden = true;
  const own = () => load<Bg>('chartBgOwn', { shape: 'capraz', colors: ['#14285c', '#3a1763', '#0c5a4c'], dim: 20 });
  const all = PRESETS.flatMap(([, list]) => list.map(([, b]) => b));
  const draw = () => {
    const now = JSON.stringify(current()), o = own();
    let k = 0;
    menu.innerHTML = `<div class="bg-h"><b>🎨 Grafik arka planı</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <button type="button" class="bg-theme${now === 'null' ? ' on' : ''}" data-bg="-1">↺ Temanın kendi rengi</button>
      ${watermarkRow()}
      <button type="button" class="wm-toggle gl-toggle${gridOn() ? ' on' : ''}" aria-pressed="${gridOn()}">${gridLabel()}</button>
      ${lookRow()}
      ${PRESETS.map(([title, list]) => `<div class="bg-t">${title}</div><div class="bg-grid">${list.map(([name, b]) => `<button type="button" data-bg="${k++}" class="${JSON.stringify(b) === now ? 'on' : ''}"><i style="background:${bgCss(b)}"></i>${name}</button>`).join('')}</div>`).join('')}
      <div class="bg-t">Kendi renklerin</div>
      <div class="bg-own">${o.colors.map((c, i) => `<label>${i + 1}. renk<input type="color" data-own="${i}" value="${c}"></label>`).join('')}
        <label class="bg-wide">Geçiş<select>${SHAPES.map(([id, n]) => `<option value="${id}"${id === o.shape ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="bg-wide">Koyuluk<input type="range" min="0" max="80" step="5" value="${o.dim ?? 0}"></label>
        <button type="button" class="bg-use">Kendi renklerimi uygula</button></div>`;
  };
  document.body.append(menu);

  const useOwn = () => {
    const b: Bg = {
      shape: menu.querySelector('select')!.value as Shape,
      colors: [...menu.querySelectorAll<HTMLInputElement>('[data-own]')].map((i) => i.value),
      dim: Number(menu.querySelector<HTMLInputElement>('.bg-own [type=range]')!.value),
    };
    save('chartBgOwn', b);
    save('chartBg', b);
    apply();
    menu.querySelectorAll('.on:not(.wm-toggle, .lk-pick)').forEach((x) => x.classList.remove('on'));
  };
  menu.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.classList.contains('wm-power')) setStrength(Number(input.value));
    else useOwn();
  });
  menu.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.classList.contains('bg-x')) { menu.hidden = true; return; }
    if (b.classList.contains('lk-pick')) { pickLook(b); return; }
    if (b.classList.contains('gl-toggle')) {
      save('chartGrid', !gridOn());
      apply();
      b.textContent = gridLabel();
      b.classList.toggle('on', gridOn());
      b.setAttribute('aria-pressed', String(gridOn()));
      return;
    }
    if (b.classList.contains('wm-toggle')) { toggleWatermark(b); return; }
    if (b.classList.contains('bg-use')) { useOwn(); return; }
    save('chartBg', all[Number(b.dataset.bg)] ?? null);
    apply();
    menu.querySelectorAll('.on:not(.wm-toggle, .lk-pick)').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
  });
  document.addEventListener('click', () => { menu.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.hidden = true; });
  window.addEventListener('hashchange', () => { menu.hidden = true; });

  const button = (place: (b: HTMLElement) => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn bg-btn';
    b.title = 'Arka plan, filigran, kılavuz çizgileri, tema ve yazı tipi';
    b.innerHTML = '🎨<span> Arka plan</span>';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!menu.hidden) { menu.hidden = true; return; }
      draw();
      menu.hidden = false;
      const r = b.getBoundingClientRect();
      menu.style.top = `${r.bottom + 6}px`;
      menu.style.maxHeight = `${innerHeight - r.bottom - 16}px`;
      menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    });
    place(b);
  };
  button((b) => document.getElementById('share-btn')?.before(b));
  button((b) => document.getElementById('mt-arm')?.before(b));
  button((b) => document.getElementById('g-meta')?.before(b));
}
