// The file side of the "Kaydet" menu: the local preview server keeps copies of the terminal's data as files in a folder on this computer.
// Only the page itself, opened from this computer, may talk to it; nothing goes to the internet.

import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';

import { fazlalar, kayitOku, type Kayit } from './kayit-ortak';

const MAX = 30 * 1024 * 1024;
const SLOT = /^[a-z0-9-]{1,40}$/;

async function body(req: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += (part as Buffer).length;
    if (size > MAX) throw new Error('too large');
    parts.push(part as Buffer);
  }
  return Buffer.concat(parts);
}

/** Written beside and renamed, so a power cut never leaves half a file under the real name. */
async function put(path: string, data: Buffer | string) {
  await writeFile(`${path}.yeni`, data);
  await rename(`${path}.yeni`, path);
}

export function kayitSunucu(dir: string) {
  const sounds = join(dir, 'sesler');
  const list = async () => (await readdir(dir)).map(kayitOku).filter((k): k is Kayit => !!k).sort((a, b) => b.at - a.at);
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = (req.url ?? '').split('?')[0];
    if (!path.startsWith('/kayit/')) { next(); return; }
    const send = (code: number, value: unknown) => { res.statusCode = code; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(value)); };
    const site = req.headers['sec-fetch-site'];
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '') || req.headers['x-fettah'] !== '1' || (site && site !== 'same-origin')) { send(403, { hata: 'izin yok' }); return; }
    try {
      await mkdir(sounds, { recursive: true });
      const [, , kind, name = ''] = path.split('/');
      if (kind === 'liste' && req.method === 'GET') { send(200, { klasor: dir, kayitlar: await list() }); return; }
      if (kind === 'dosya' && kayitOku(name)) {
        if (req.method === 'GET') { send(200, JSON.parse(await readFile(join(dir, name), 'utf8'))); return; }
        if (req.method === 'PUT') {
          const text = (await body(req)).toString('utf8');
          if ((JSON.parse(text) as { app?: string }).app !== 'pulse') { send(400, { hata: 'geçersiz' }); return; }
          await put(join(dir, name), text);
          for (const old of fazlalar(await list(), Date.now())) await rm(join(dir, old), { force: true });
          send(200, { tamam: true });
          return;
        }
      }
      if (kind === 'sesler' && req.method === 'GET') {
        const out: Record<string, unknown> = {};
        for (const f of await readdir(sounds)) if (f.endsWith('.json')) out[f.slice(0, -5)] = JSON.parse(await readFile(join(sounds, f), 'utf8'));
        send(200, out);
        return;
      }
      if (kind === 'ses' && SLOT.test(name)) {
        if (req.method === 'GET') { const data = await readFile(join(sounds, `${name}.ses`)); res.setHeader('content-type', 'application/octet-stream'); res.end(data); return; }
        if (req.method === 'PUT') {
          const data = await body(req), file = decodeURIComponent(String(req.headers['x-ad'] ?? 'ses')).slice(0, 200);
          await put(join(sounds, `${name}.ses`), data);
          await put(join(sounds, `${name}.json`), JSON.stringify({ ad: file, tur: String(req.headers['content-type'] ?? ''), boy: data.length }));
          send(200, { tamam: true });
          return;
        }
      }
      send(404, { hata: 'yok' });
    } catch (e) {
      send(500, { hata: e instanceof Error ? e.message : 'hata' });
    }
  };
}
