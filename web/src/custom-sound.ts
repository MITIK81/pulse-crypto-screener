// "Kendi sesini seç": the user picks an audio file of their own for an alarm. The file stays in
// this browser (IndexedDB, it is too large for localStorage) and is never sent anywhere. When the
// alarm rings, the first CLIP_S seconds play with a short fade-out; without a file, the built-in
// tune plays as before.

const DB = 'pulse-sounds';
const STORE = 'files';
const CLIP_S = 15;
const MAX_BYTES = 25 * 1024 * 1024;

function db(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, fail) => {
    const req = run(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
}

const urls = new Map<string, string>();
const names = new Map<string, string | null>();

/** Every file the user picked, by alarm; the "Kaydet" menu copies them. */
export async function allSounds(): Promise<Array<[string, File]>> {
  const keys = (await tx('readonly', (s) => s.getAllKeys())).map(String), files = (await tx('readonly', (s) => s.getAll())) as File[];
  return keys.map((k, i) => [k, files[i]]);
}

export const putSound = (slot: string, file: File) => tx('readwrite', (s) => s.put(file, slot));

export async function soundName(slot: string): Promise<string | null> {
  if (!names.has(slot)) {
    const f = (await tx('readonly', (s) => s.get(slot)).catch(() => undefined)) as File | undefined;
    names.set(slot, f?.name ?? null);
    if (f) urls.set(slot, URL.createObjectURL(f));
  }
  return names.get(slot) ?? null;
}

/** Plays the slot's file if there is one; false means none, so the caller plays its own tune. */
export async function playCustom(slot: string, volume = 0.9): Promise<boolean> {
  if (!(await soundName(slot))) return false;
  const a = new Audio(urls.get(slot));
  a.volume = volume;
  try {
    await a.play();
  } catch {
    return false;
  }
  setTimeout(() => {
    const step = setInterval(() => {
      a.volume = Math.max(0, a.volume - 0.08);
      if (a.volume <= 0.01) { a.pause(); clearInterval(step); }
    }, 100);
  }, (CLIP_S - 1.2) * 1000);
  return true;
}

/** The "🎵 Kendi sesini seç" and "↺" buttons, placed after `anchor`. */
export function mountSoundPicker(anchor: HTMLElement, slot: string, onChange: () => void, label = '🔔 Alarm sesi', before?: HTMLElement | null) {
  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = `${anchor.className} sound-pick`;
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = anchor.className;
  reset.textContent = '↺ Varsayılana dön';
  reset.title = 'Kendi sesini sil, yerleşik melodiye dön';
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'audio/*';
  input.hidden = true;
  const paint = async () => {
    const name = await soundName(slot);
    pick.textContent = name ? `🎵 ${name.length > 22 ? name.slice(0, 20) + '…' : name}` : '🎵 Kendi sesini seç';
    pick.title = name ? `Alarmda çalan dosya: ${name} (ilk ${CLIP_S} sn). Değiştirmek için tıkla.` : 'Bilgisayarından bir ses dosyası seç (yalnızca bu tarayıcıda saklanır)';
    reset.hidden = !name;
  };
  pick.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    if (f.size > MAX_BYTES) { alert('Dosya çok büyük (en fazla 25 MB).'); return; }
    await tx('readwrite', (s) => s.put(f, slot));
    if (urls.has(slot)) URL.revokeObjectURL(urls.get(slot)!);
    urls.delete(slot);
    names.delete(slot);
    await paint();
    onChange();
  });
  reset.addEventListener('click', async () => {
    await tx('readwrite', (s) => s.delete(slot));
    if (urls.has(slot)) URL.revokeObjectURL(urls.get(slot)!);
    urls.delete(slot);
    names.set(slot, null);
    await paint();
  });
  // a bar of its own under the panel header, so it is never squeezed out of a narrow window
  const bar = document.createElement('div');
  bar.className = 'sound-bar';
  bar.innerHTML = `<span class="sound-bar-t">${label}</span><span class="sound-bar-h">Bilgisayarındaki bir ses dosyasını (mp3) seç; alarm gelince ilk 15 saniyesi çalar.</span>`;
  bar.append(pick, reset, input);
  if (before) before.before(bar);
  else (anchor.closest('.p-head, header, .w3-head') ?? anchor.parentElement!).after(bar);
  void paint();
}
