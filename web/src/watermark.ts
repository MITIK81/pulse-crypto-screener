// "Filigran" (18.12, user's request): the key and the name FETTAH, faint, behind the candles of the main chart.
// Switched on and off, and made fainter or stronger, in the 🎨 Arka plan menu. The saved picture carries it too.

import { load, save } from './storage';

const GOLD = '#f2c14e';
const KEY = 'M6.2 10.3l1.7 1.7-1.7 1.7-1.7-1.7zM11.2 9.7h1.5v1.3H23v2h-.2v4.6h-2.2V13h-1.5v3.4h-1.9V13h-4.5v1.3h-1.5z';
const MIN = 4, MAX = 40, USUAL = 12;

export const isOn = () => load<boolean>('watermark', true) !== false;
/** strength in %, kept inside the range of the slider */
export function strength(): number {
  const v = Number(load<unknown>('watermarkPower', USUAL));
  return Number.isFinite(v) ? Math.min(MAX, Math.max(MIN, v)) : USUAL;
}

function apply() {
  document.body.toggleAttribute('data-nowm', !isOn());
  document.documentElement.style.setProperty('--wm', String(strength() / 100));
}

/** The mark is drawn once, large, and only scaled after that: the same picture stands behind the chart and in the saved image. */
const W = 2400, H = 620, FONT = '900 330px "Unbounded Variable", sans-serif';
let mark: HTMLCanvasElement | null = null;

const gold = (ctx: CanvasRenderingContext2D, top: number, bottom: number) => {
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  ([[0, '#fff0b8'], [0.3, GOLD], [0.55, '#b9801f'], [0.75, '#ffdc7d'], [1, '#c98f2b']] as const).forEach(([at, c]) => g.addColorStop(at, c));
  return g;
};

/** An eight-pointed star: two squares, one turned by 45 degrees. */
function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  for (const turn of [0, Math.PI / 4]) {
    ctx.beginPath();
    for (let k = 0; k < 4; k++) ctx.lineTo(x + r * Math.cos(turn + (k * Math.PI) / 2), y + r * Math.sin(turn + (k * Math.PI) / 2));
    ctx.closePath();
    ctx.stroke();
  }
}

/** A line with a star in the middle and leafy curls running out to both sides. */
function border(ctx: CanvasRenderingContext2D, x: number, y: number, half: number, up: 1 | -1) {
  ctx.lineWidth = 6;
  star(ctx, x, y, 30);
  ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
  for (const side of [1, -1]) {
    ctx.beginPath(); ctx.moveTo(x + side * 44, y); ctx.lineTo(x + side * half, y); ctx.stroke();
    for (let d = 100, n = 0; d < half - 40; d += 92, n++) {
      const cx = x + side * d, v = n % 2 ? up : -up, size = 30 - n * 1.2;
      ctx.beginPath(); ctx.moveTo(cx - side * 34, y);
      ctx.bezierCurveTo(cx, y, cx + side * size, y + v * size * 0.5, cx + side * size * 0.5, y + v * size);
      ctx.bezierCurveTo(cx + side * 2, y + v * size * 1.3, cx - side * 12, y + v * size * 0.7, cx + side * 5, y + v * size * 0.55);
      ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx + side * 52, y + v * 13, 15, 6, side * v * 0.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath(); ctx.arc(x + side * (half + 12), y, 11, 0, Math.PI * 2); ctx.fill();
  }
}

function draw(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // the name: gold, engraved with a lattice of stars, inside a solid rim
  const left = 580, right = W - 30, mid = H / 2;
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const box = ctx.measureText('FETTAH'), cap = box.actualBoundingBoxAscent, fit = Math.min(1, (right - left) / box.width);
  ctx.save();
  ctx.translate((left + right) / 2, mid + (cap * fit) / 2);
  ctx.scale(fit, fit);
  ctx.fillStyle = gold(ctx, -cap, 0);
  ctx.fillText('FETTAH', 0, 0);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineWidth = 3.5;
  const half = box.width / 2, step = 54;
  for (let x = -half; x <= half + step; x += step) {
    for (let y = -cap; y <= step; y += step) {
      star(ctx, x, y, 24);
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + step / 2, y + step / 2, 5, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  // the rim is cut to the inside of the letters on a sheet of its own, so that the lattice never breaks their edges
  const sheet = document.createElement('canvas');
  sheet.width = W;
  sheet.height = H;
  const rim = sheet.getContext('2d')!;
  rim.font = FONT;
  rim.textAlign = 'center';
  rim.lineJoin = 'round';
  rim.translate((left + right) / 2, mid + (cap * fit) / 2);
  rim.scale(fit, fit);
  rim.strokeStyle = gold(rim, -cap, 0);
  rim.lineWidth = 24;
  rim.strokeText('FETTAH', 0, 0);
  rim.globalCompositeOperation = 'destination-in';
  rim.fillText('FETTAH', 0, 0);
  ctx.drawImage(sheet, 0, 0);
  ctx.fillStyle = ctx.strokeStyle = gold(ctx, 40, H - 40);
  border(ctx, (left + right) / 2, mid - (cap * fit) / 2 - 88, 780, 1);
  border(ctx, (left + right) / 2, mid + (cap * fit) / 2 + 88, 780, -1);
  // the key in a medallion
  const cx = 280, r = 226;
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.arc(cx, mid, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, mid, r - 46, 0, Math.PI * 2); ctx.stroke();
  for (let k = 0; k < 24; k++) {
    const a = (k * Math.PI) / 12, px = cx + (r - 23) * Math.cos(a), py = mid + (r - 23) * Math.sin(a);
    if (k % 2) { ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2); ctx.fill(); } else star(ctx, px, py, 16);
    ctx.beginPath(); ctx.arc(cx + (r + 16) * Math.cos(a), mid + (r + 16) * Math.sin(a), 15, a - Math.PI / 2, a + Math.PI / 2); ctx.stroke();
  }
  ctx.translate(cx, mid);
  ctx.scale(14.5, 14.5);
  ctx.translate(-1.1, -0.45); ctx.rotate(-Math.PI / 4); ctx.translate(-12, -12);
  ctx.fillStyle = ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(6.2, 12, 4.2, 0, Math.PI * 2); ctx.stroke();
  ctx.fill(new Path2D(KEY));
  ctx.restore();
}

/** Put behind the canvases of a freshly built chart; the box clips it and lets the mouse through. */
export function addWatermark(box: HTMLElement) {
  apply();
  if (!mark) {
    const made = mark = document.createElement('canvas');
    made.width = W;
    made.height = H;
    draw(made);
    // the lettering may still be on its way
    void document.fonts.load(FONT, 'FETTAH').then(() => draw(made)).catch(() => undefined);
  }
  const el = document.createElement('div');
  el.className = 'wm';
  el.setAttribute('aria-hidden', 'true');
  el.append(mark);
  box.prepend(el);
}

/** The same mark in the saved picture, at the place and size it has on the screen. */
export function paintWatermark(ctx: CanvasRenderingContext2D, box: HTMLElement, top: number, scale: number) {
  const shown = box.querySelector<HTMLCanvasElement>('.wm canvas');
  if (!isOn() || !shown) return;
  const o = box.getBoundingClientRect(), m = shown.getBoundingClientRect();
  if (!m.width) return;
  ctx.save();
  ctx.globalAlpha = strength() / 100;
  ctx.drawImage(shown, (m.left - o.left) * scale, top + (m.top - o.top) * scale, m.width * scale, m.height * scale);
  ctx.restore();
}

const label = () => `🔑 FETTAH filigranı: ${isOn() ? 'Açık' : 'Kapalı'}`;

/** The row of the 🎨 Arka plan menu. */
export const watermarkRow = () => `<div class="wm-row"><button type="button" class="wm-toggle${isOn() ? ' on' : ''}" aria-pressed="${isOn()}">${label()}</button>
  <label>Belirginlik<input type="range" class="wm-power" min="${MIN}" max="${MAX}" step="2" value="${strength()}"></label></div>`;

export function toggleWatermark(btn: HTMLElement) {
  save('watermark', !isOn());
  apply();
  btn.textContent = label();
  btn.classList.toggle('on', isOn());
  btn.setAttribute('aria-pressed', String(isOn()));
}

export function setStrength(v: number) {
  save('watermarkPower', v);
  apply();
}
