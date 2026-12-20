// Görsel alarm for a new Pulse Setup: the screen flashes in the trade's colour, hearts and
// sparkles float up, and a large card with the pair slides in, then everything fades by itself
// (about 6 s) or on a click. Honours reduced motion: then only the card shows, without movement.

export function setupFlash(title: string, detail: string, dir: number, theme: 'romance' | 'mehter' | 'triple' | 'btc' = 'romance', kicker = '✦ Yeni Pulse Setup ✦', seals: string[] = []) {
  const up = dir > 0;
  const el = document.createElement('div');
  el.className = `sfx ${up ? 'up' : 'down'} ${theme === 'btc' ? 'triple btc' : theme}`;
  const strong = theme === 'triple' || theme === 'btc';
  // lightning bolts + neon edge for the confirmed alarms (17.12, user: strong green up, red neon down, lightning)
  const bolts = strong ? `<div class="sfx-bolts">${Array.from({ length: 6 }, (_, i) => `<svg viewBox="0 0 40 120" style="left:${8 + i * 16 + Math.round(Math.random() * 6)}%;animation-delay:${(0.15 + i * 0.37 + Math.random() * 0.2).toFixed(2)}s;height:${Math.round(180 + Math.random() * 200)}px"><path d="M24 0 L6 64 L20 64 L10 120 L36 46 L21 46 L32 0Z"/></svg>`).join('')}</div><div class="sfx-neon"></div>` : '';
  const bits = Array.from({ length: 26 }, (_, i) => {
    const glyph = (theme === 'mehter' ? ['☾', '★', '✦', '⚑', '☪'] : theme === 'btc' ? ['₿', '✦', '⚡', '★', '₿'] : theme === 'triple' ? ['★', '✦', '◆', '✧', '⚡'] : ['❤', '✦', '❀', '✧', '♥'])[i % 5];
    const style = `left:${Math.round(Math.random() * 100)}%;animation-delay:${(Math.random() * 1.6).toFixed(2)}s;animation-duration:${(3 + Math.random() * 2.5).toFixed(2)}s;font-size:${Math.round(14 + Math.random() * 26)}px`;
    return `<i style="${style}">${glyph}</i>`;
  }).join('');
  el.innerHTML = `<div class="sfx-flash"></div>${bolts}<div class="sfx-bits">${bits}</div>
    <div class="sfx-card"><div class="sfx-kicker">${kicker}</div><div class="sfx-title">${title}</div><div class="sfx-detail">${detail}</div>${seals.length ? `<div class="sfx-seals">${seals.map((s) => `<span>${s}</span>`).join('')}</div>` : ''}</div>`;
  document.body.appendChild(el);
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 800); };
  el.addEventListener('click', close);
  setTimeout(close, 6500);
}
