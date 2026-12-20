// "💾 Kaydet" (18.12, user's request): drawings, followed positions, alarms, lists and settings live in the browser and would go with its
// site data. This keeps dated copies: as files on the computer through kayit-sunucu.ts, and in a database of the browser when that is not running.

import { allSounds, putSound } from './custom-sound';
import { fazlalar, kayitAdi, kayitOku, type Kayit, type Ozet } from './kayit-ortak';
import { load, save } from './storage';

const PREFIX = 'pulse.', OWN = 'pulse.kayit.';
type Data = Record<string, unknown>;
type Store = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

export function topla(store: Store): Data {
  const out: Data = {};
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key?.startsWith(PREFIX) || key.startsWith(OWN)) continue;
    try { out[key.slice(PREFIX.length)] = JSON.parse(store.getItem(key)!); } catch { /* not ours */ }
  }
  return out;
}

const size = (v: unknown) => (Array.isArray(v) ? v.length : 0);
export const ozet = (d: Data): Ozet => ({
  cizim: Object.keys(d).filter((k) => k.startsWith('draw.')).reduce((n, k) => n + size(d[k]), 0),
  takip: size(d['fr.positions']),
  alarm: size(d.alerts) + size(d.lineAlarms),
});

/** What the user made by hand; a change here is saved within seconds, the rest with the next copy. */
const onemli = (d: Data) => JSON.stringify(Object.keys(d).filter((k) => /^(draw\.|alerts$|lineAlarms$|watchlists?$|studies$|dock\.fav$)/.test(k)).sort().map((k) => [k, d[k]])
  .concat([['p', ((d['fr.positions'] as Array<{ symbol?: string; entry?: number; closedAt?: number }> | undefined) ?? []).map((p) => [p.symbol, p.entry, p.closedAt])]]));

/** Puts a copy back in place of what is there; if it does not fit, everything is as before. */
export function yerlestir(store: Store, data: Data) {
  const now = new Map<string, string>();
  for (let i = 0; i < store.length; i++) { const k = store.key(i)!; if (k.startsWith(PREFIX) && !k.startsWith(OWN)) now.set(k, store.getItem(k)!); }
  const clear = () => { for (let i = store.length - 1; i >= 0; i--) { const k = store.key(i)!; if (k.startsWith(PREFIX) && !k.startsWith(OWN)) store.removeItem(k); } };
  try {
    clear();
    for (const [k, v] of Object.entries(data)) if (!k.startsWith('kayit.')) store.setItem(PREFIX + k, JSON.stringify(v));
  } catch (e) {
    clear();
    now.forEach((v, k) => store.setItem(k, v));
    throw e;
  }
}

const ask = (path: string, init: RequestInit = {}) => fetch(`/kayit/${path}`, { ...init, headers: { 'x-fettah': '1', ...init.headers } });
async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await ask(path, init);
  if (!r.ok || !r.headers.get('content-type')?.includes('json')) throw new Error(`kayıt ${r.status}`);
  return r.json() as Promise<T>;
}

function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, fail) => {
    const open = indexedDB.open('fettah-kayit', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('k');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('k', mode), req = run(tx.objectStore('k'));
      tx.oncomplete = () => { open.result.close(); ok(req.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); fail(tx.error); };
    };
  });
}

const when = (at: number) => new Date(at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export class KayitMenu {
  private readonly btn = document.createElement('button');
  private readonly menu = document.createElement('div');
  private list: Array<Kayit & { disk: boolean }> = [];
  private folder = '';
  private note = '';
  private asked = '';
  private last = '';
  private lastAll = '';
  private lastAt = 0;
  private busy: Promise<unknown> = Promise.resolve();
  /** A browser with no copy yet while the disk has some: it must not save its emptiness over them before the user has chosen. */
  private fresh = load('kayit.son', 0) === 0;

  constructor() {
    const { btn, menu } = this;
    btn.type = 'button'; btn.id = 'kayit-btn'; btn.className = 'btn ka-btn'; btn.textContent = '💾 Kaydet'; btn.title = 'Çizimlerin, takiplerin, alarmların ve ayarların kaydı';
    menu.className = 'bg-menu tg-menu ka-menu'; menu.hidden = true;
    document.body.append(menu);
    document.getElementById('settings-btn')!.before(btn);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll<HTMLElement>('.bg-menu').forEach((m) => { if (m !== menu) m.hidden = true; });
      menu.hidden = !menu.hidden;
      if (menu.hidden) return;
      this.note = ''; this.asked = '';
      this.draw();
      void this.refresh().then(() => this.draw());
      const r = btn.getBoundingClientRect();
      menu.style.top = `${r.bottom + 6}px`;
      menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
      menu.style.right = 'auto';
    });
    menu.addEventListener('click', (e) => { e.stopPropagation(); void this.press((e.target as HTMLElement).closest<HTMLElement>('button')); });
    document.addEventListener('click', () => { menu.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.hidden = true; });
    void navigator.storage?.persist?.().catch(() => false);
    void this.start();
  }

  // the test browser of the assistant would otherwise leave its empty copies among the user's
  private auto() { return load('kayit.oto', !/Electron|Claude/.test(navigator.userAgent)); }

  private async start() {
    await this.refresh();
    if (this.fresh && this.list.length && this.auto()) this.offer(this.list[0]);
    else this.fresh = false;
    setInterval(() => void this.tick(), 10_000);
  }

  /** Every 10 seconds: a change made by hand is saved at once, anything else every 5 minutes. */
  private async tick() {
    if (this.fresh || !this.auto()) return;
    const data = topla(localStorage), mine = onemli(data);
    if (mine === this.last && Date.now() - this.lastAt < 300_000) return;
    await this.store(false, data).catch(() => undefined);
  }

  private store(byHand: boolean, data = topla(localStorage)): Promise<boolean> {
    const job = this.busy.then(async () => {
      const at = Date.now(), all = JSON.stringify(data), mine = onemli(data);
      if (!byHand && all === this.lastAll) { this.lastAt = at; return true; }
      const ad = kayitAdi(at, byHand, ozet(data)), text = JSON.stringify({ app: 'pulse', version: 1, saved: new Date(at).toISOString(), data });
      let disk = true;
      try {
        await json(`dosya/${ad}`, { method: 'PUT', body: text });
        await this.sounds();
      } catch {
        disk = false;
        await idb('readwrite', (s) => s.put(text, ad));
        const names = (await idb('readonly', (s) => s.getAllKeys())).map((k) => kayitOku(String(k))).filter((k): k is Kayit => !!k);
        for (const old of fazlalar(names, at)) await idb('readwrite', (s) => s.delete(old));
      }
      this.last = mine; this.lastAll = all; this.lastAt = at;
      save('kayit.son', at);
      this.btn.classList.add('ok');
      setTimeout(() => this.btn.classList.remove('ok'), 1500);
      if (!this.menu.hidden) { await this.refresh(); this.draw(); }
      return disk;
    });
    this.busy = job.catch(() => undefined);
    return job;
  }

  /** The user's own alarm music, once per file. */
  private async sounds() {
    const there = await json<Record<string, { ad: string; boy: number }>>('sesler');
    for (const [slot, f] of await allSounds()) {
      if (there[slot]?.ad === f.name && there[slot].boy === f.size) continue;
      await json(`ses/${slot}`, { method: 'PUT', body: f, headers: { 'x-ad': encodeURIComponent(f.name), 'content-type': f.type || 'application/octet-stream' } });
    }
  }

  private async refresh() {
    const disk = await json<{ klasor: string; kayitlar: Kayit[] }>('liste').catch(() => null);
    const here = (await idb('readonly', (s) => s.getAllKeys()).catch(() => [])).map((k) => kayitOku(String(k))).filter((k): k is Kayit => !!k);
    this.folder = disk?.klasor ?? '';
    this.list = [...(disk?.kayitlar ?? []).map((k) => ({ ...k, disk: true })), ...here.map((k) => ({ ...k, disk: false }))].sort((a, b) => b.at - a.at);
  }

  private async restore(ad: string) {
    const k = this.list.find((x) => x.ad === ad);
    if (!k) return;
    const file = k.disk ? await json<{ app?: string; data?: Data }>(`dosya/${ad}`) : (JSON.parse(await idb('readonly', (s) => s.get(ad))) as { app?: string; data?: Data });
    if (file.app !== 'pulse' || !file.data || typeof file.data !== 'object') throw new Error('kayıt okunamadı');
    // what is here now is kept first, so a wrong choice can be undone
    if (!this.fresh) await this.store(true);
    if (k.disk) {
      const have = new Map(await allSounds());
      for (const [slot, f] of Object.entries(await json<Record<string, { ad: string; tur: string }>>('sesler'))) {
        if (!have.has(slot)) await putSound(slot, new File([await (await ask(`ses/${slot}`)).blob()], f.ad, { type: f.tur }));
      }
    }
    yerlestir(localStorage, file.data);
    save('kayit.son', Date.now());
    location.reload();
  }

  private async press(b: HTMLElement | null) {
    if (!b) return;
    if (b.classList.contains('bg-x')) { this.menu.hidden = true; return; }
    try {
      if (b.classList.contains('tg-power')) {
        const disk = await this.store(true);
        this.fresh = false;
        this.note = disk ? '✅ Kaydedildi: bilgisayarınızdaki klasöre yazıldı.' : '✅ Kaydedildi: şimdilik yalnız bu tarayıcının içine.';
        await this.refresh();
      } else if (b.dataset.k === 'oto') save('kayit.oto', !this.auto());
      else if (b.dataset.ad) {
        if (this.asked === b.dataset.ad) { await this.restore(b.dataset.ad); return; }
        this.asked = b.dataset.ad;
      }
    } catch {
      this.note = '⚠ Olmadı. Şu anki verileriniz olduğu gibi duruyor.';
    }
    this.draw();
  }

  private draw() {
    const on = this.auto(), son = load('kayit.son', 0);
    this.menu.innerHTML = `<div class="bg-h"><b>💾 Kaydet</b><button type="button" class="bg-x" aria-label="Kapat">×</button></div>
      <button type="button" class="tg-power on">💾 ŞİMDİ KAYDET</button>
      ${this.note ? `<p class="ka-note" role="status">${this.note}</p>` : ''}
      <div class="tg-row"><button type="button" data-k="oto" class="${on ? 'on' : ''}" aria-pressed="${on}">${on ? '🔄 Otomatik kayıt açık' : '⏸ Otomatik kayıt kapalı'}</button></div>
      <p class="ka-s">Son kayıt: <b>${son ? when(son) : 'henüz yok'}</b></p>
      <p class="ka-s">${this.folder ? '🖥 Kayıt yeri: bilgisayarınızdaki <b class="ka-dir"></b>' : '⚠ Dosyaya kayıt için programı bir kez kapatıp açın. Şimdilik bu tarayıcının içine kaydediliyor.'}</p>
      <div class="bg-t">Kayıtlar (geri yüklemek için basın)</div>
      <div class="ka-list">${this.list.slice(0, 40).map((k) => `<button type="button" data-ad="${k.ad}" class="${this.asked === k.ad ? 'sor' : ''}">${this.asked === k.ad ? '↩ Bu kayda dönülsün mü? Onay için tekrar basın' : `<b>${k.elle ? '💾' : '🔄'} ${when(k.at)}</b><small>${k.cizim} çizim · ${k.takip} takip · ${k.alarm} alarm</small>`}</button>`).join('') || '<small>Henüz yok.</small>'}</div>`;
    const dir = this.menu.querySelector('.ka-dir');
    if (dir) dir.textContent = this.folder;
  }

  /** A browser that lost its data (or a new one) while the folder still has it. */
  private offer(k: Kayit) {
    const card = document.createElement('div');
    card.className = 'ka-offer';
    card.setAttribute('role', 'alertdialog');
    card.innerHTML = `<b>💾 Kayıtlı verileriniz bulundu</b><p>${when(k.at)} · ${k.cizim} çizim · ${k.takip} takip · ${k.alarm} alarm</p><div><button type="button" class="btn ka-yes">↩ Geri yükle</button><button type="button" class="btn">Böyle devam et</button></div>`;
    const [yes, no] = card.querySelectorAll('button');
    yes.addEventListener('click', () => void this.restore(k.ad).catch(() => { yes.textContent = '⚠ Olmadı, tekrar deneyin'; }));
    no.addEventListener('click', () => { this.fresh = false; card.remove(); });
    document.body.append(card);
  }
}
