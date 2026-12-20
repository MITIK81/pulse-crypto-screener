// The Trend Tarama alarm card (18.12, user's request): a huge card in the middle of the screen with flames along
// its foot and lightning around it, unlike any other alarm here. It stays until it is closed, because the small
// toasts went by unread. The fire calms down after a while. Windows on the user's PC has animations switched off,
// so this card does not follow prefers-reduced-motion: the user asked for the fire, and the page has its own switch.

export interface TrendCard { title: string; tf: string; dir: 1 | -1; price: string; stop: string; stopPct: string; when: string; fire: boolean; open: () => void; theme?: 'uclu'; kicker?: string; sub?: string; priceLabel?: string; target?: string }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const FIRE_MS = 20_000;
const MAX = 12;
let shown: TrendCard[] = [];
let host: HTMLElement | null = null;
let stopFire: (() => void) | null = null;

export function closeTrendCard() {
  stopFire?.();
  stopFire = null;
  host?.remove();
  host = null;
  shown = [];
  document.removeEventListener('keydown', onKey);
}
function onKey(e: KeyboardEvent) { if (e.key === 'Escape') closeTrendCard(); }

/** Shows the labels; while a card is still open the new ones go on top of it and the old ones stay listed. */
export function trendCard(cards: TrendCard[]) {
  if (!cards.length) return;
  const all = [...cards, ...shown].slice(0, MAX);
  closeTrendCard();
  shown = all;
  const [c, ...rest] = all;
  host = document.createElement('div');
  host.className = `ttfx ${c.dir > 0 ? 'up' : 'down'}${c.fire ? '' : ' calm'}${c.theme ? ` ${c.theme}` : ''}`;
  host.innerHTML = `<canvas aria-hidden="true"></canvas><div class="ttfx-card" role="alertdialog" aria-label="Trend Tarama alarmı">
<button type="button" class="ttfx-x" aria-label="Kapat">×</button>
<div class="ttfx-k">${esc(c.kicker ?? '🔥 TREND TARAMA 🔥')}</div>
<div class="ttfx-coin">${esc(c.title)}</div>
<div class="ttfx-dir">${c.dir > 0 ? '▲ AL' : '▼ SAT'}</div>
<div class="ttfx-tf">${esc(c.sub ?? `${c.tf} · Trend Gücü etiketi`)} · ${esc(c.when)}</div>
<div class="ttfx-nums"><span><small>${esc(c.priceLabel ?? 'Etiket fiyatı')}</small>${esc(c.price)}</span><span><small>Stop (${c.dir > 0 ? 'dip' : 'tepe'})</small>${esc(c.stop)} <i>${esc(c.stopPct)}</i></span>${c.target ? `<span><small>Hedef (2R)</small>${esc(c.target)}</span>` : ''}</div>
${rest.length ? `<div class="ttfx-more">${rest.map((r, i) => `<button type="button" data-i="${i + 1}" class="${r.dir > 0 ? 'up' : 'down'}">${r.dir > 0 ? '▲' : '▼'} ${esc(r.title)} <small>${esc(r.tf)}</small></button>`).join('')}</div>` : ''}
<div class="ttfx-act"><button type="button" class="ttfx-go" data-i="0">📈 Grafiği aç</button><button type="button" class="ttfx-close">Kapat</button></div>
<div class="ttfx-note">Alarm tek başına işlem sebebi değildir. Yatırım tavsiyesi değildir.</div></div>`;
  host.addEventListener('click', (e) => {
    const x = e.target as HTMLElement, go = x.closest<HTMLElement>('[data-i]');
    if (go) { const pick = shown[Number(go.dataset.i)]; closeTrendCard(); pick?.open(); }
    else if (x.closest('.ttfx-x, .ttfx-close')) closeTrendCard();
  });
  document.addEventListener('keydown', onKey);
  document.body.append(host);
  if (c.fire) stopFire = burn(host, c.theme ? [270, 190] : c.dir > 0 ? [95, 150] : [0, 42], c.theme ? 205 : c.dir > 0 ? 160 : 25);
}

/** Flames along the foot and sides of the card, sparks, and a bolt every second or so (no strobing). */
function burn(root: HTMLElement, hues: [number, number], boltHue: number): () => void {
  const canvas = root.querySelector('canvas')!, card = root.querySelector<HTMLElement>('.ttfx-card')!, g = canvas.getContext('2d');
  if (!g) return () => {};
  interface P { x: number; y: number; vx: number; vy: number; r: number; life: number; max: number; spark: boolean }
  let parts: P[] = [], raf = 0, last = performance.now(), nextBolt = last + 500, bolt: { pts: Array<[number, number]>; at: number } | null = null;
  const born = last;
  const size = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
  size();
  addEventListener('resize', size);
  const frame = (now: number) => {
    const dt = Math.min(50, now - last) / 16.7, age = now - born, W = canvas.width, b = card.getBoundingClientRect();
    last = now;
    const heat = age < FIRE_MS ? 1 : Math.max(0, 1 - (age - FIRE_MS) / 3000);
    for (let i = 0; i < 12 * heat * dt; i++) {
      const q = Math.random(), side = q < 0.22 ? -1 : q < 0.44 ? 1 : 0, spark = Math.random() < 0.12;
      const x = side ? (side < 0 ? b.left : b.right) + (Math.random() - 0.5) * 26 : b.left + Math.random() * b.width;
      const y = side ? b.top + b.height * (0.35 + Math.random() * 0.65) : b.bottom + 12;
      const max = spark ? 70 + Math.random() * 50 : 40 + Math.random() * 38;
      parts.push({ x, y, vx: (Math.random() - 0.5) * (spark ? 4 : 1.1), vy: -(spark ? 4 + Math.random() * 4 : 2.6 + Math.random() * 3.6), r: spark ? 2 : 22 + Math.random() * 34, life: 0, max, spark });
    }
    g.clearRect(0, 0, W, canvas.height);
    g.globalCompositeOperation = 'lighter';
    parts = parts.filter((p) => (p.life += dt) < p.max);
    for (const p of parts) {
      p.x += (p.vx + Math.sin((p.life + p.r) / 7) * 0.7) * dt;
      p.y += p.vy * dt;
      const k = 1 - p.life / p.max, r = Math.max(1, p.r * (p.spark ? 1 : k));
      const hue = hues[0] + (hues[1] - hues[0]) * k;
      const f = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      f.addColorStop(0, `hsla(${hue},100%,${55 + 20 * k}%,${(p.spark ? 1 : 0.42) * k})`);
      f.addColorStop(1, `hsla(${hue},100%,45%,0)`);
      g.fillStyle = f;
      g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill();
    }
    if (heat === 1 && now > nextBolt) {
      const left = Math.random() < 0.5, pts: Array<[number, number]> = [];
      const x0 = left ? Math.random() * b.left : b.right + Math.random() * (W - b.right), x1 = left ? b.left : b.right, y1 = b.top + Math.random() * b.height * 0.5;
      for (let i = 0; i <= 14; i++) pts.push([x0 + ((x1 - x0) * i) / 14 + (i && i < 14 ? (Math.random() - 0.5) * 60 : 0), (y1 * i) / 14]);
      bolt = { pts, at: now };
      nextBolt = now + 900 + Math.random() * 1400;
    }
    if (bolt) {
      const k = 1 - (now - bolt.at) / 420;
      if (k <= 0) bolt = null;
      else {
        for (const [w, a] of [[14, 0.18], [6, 0.4], [2.2, 1]]) {
          g.strokeStyle = w > 3 ? `hsla(${boltHue},100%,65%,${a * k})` : `rgba(255,255,255,${k})`;
          g.lineWidth = w;
          g.beginPath(); bolt.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
        }
      }
    }
    g.globalCompositeOperation = 'source-over';
    if (heat > 0 || parts.length) raf = requestAnimationFrame(frame);
    else g.clearRect(0, 0, W, canvas.height);
  };
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); };
}
