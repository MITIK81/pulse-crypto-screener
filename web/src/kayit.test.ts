import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it } from 'vitest';
import { ozet, topla, yerlestir } from './kayit';
import { fazlalar, kayitAdi, kayitOku, type Kayit } from './kayit-ortak';
import { kayitSunucu } from './kayit-sunucu';

function store(init: Record<string, string>, limit = Infinity) {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => { if (v.length > limit) throw new Error('quota'); m.set(k, v); }, all: () => Object.fromEntries(m) };
}
const zero = { cizim: 0, takip: 0, alarm: 0 };

it('collects everything of the terminal, also pairs with other letters, and counts it', () => {
  const d = topla(store({ 'pulse.draw.BTCUSDT': '[1,2]', 'pulse.draw.币安人生USDT': '[1]', 'pulse.fr.positions': '[{}]', 'pulse.alerts': '[1]', 'pulse.lineAlarms': '[1]', 'pulse.kayit.son': '5', other: '1' }));
  expect(Object.keys(d)).toHaveLength(5);
  expect(ozet(d)).toEqual({ cizim: 3, takip: 1, alarm: 2 });
});

it('a restore replaces the data, and one that does not fit changes nothing', () => {
  const s = store({ 'pulse.a': '1', 'pulse.kayit.son': '5', other: '1' });
  yerlestir(s, { b: [2] });
  expect(s.all()).toEqual({ 'pulse.b': '[2]', 'pulse.kayit.son': '5', other: '1' });
  const small = store({ 'pulse.a': '1' }, 3);
  expect(() => yerlestir(small, { b: 1, c: 'far too long' })).toThrow();
  expect(small.all()).toEqual({ 'pulse.a': '1' });
});

it('keeps the newest, one an hour, one a day and all saved by hand', () => {
  const now = Date.UTC(2026, 11, 18, 12), all: Kayit[] = [];
  for (let m = 0; m < 90 * 24 * 6; m++) { const at = now - m * 600e3; all.push(kayitOku(kayitAdi(at, m === 12000, zero))!); }
  const gone = new Set(fazlalar(all, now)), left = all.filter((k) => !gone.has(k.ad));
  expect(left.slice(0, 10)).toEqual(all.slice(0, 10));
  expect(left.some((k) => k.elle)).toBe(true);
  expect(left.length).toBeGreaterThan(80);
  expect(left.length).toBeLessThan(100);
  expect(kayitOku('../../x.json')).toBeNull();
});

it('the file service stores and returns copies, only for the page itself', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kayit-')), handle = kayitSunucu(dir);
  const server = createServer((q, r) => void handle(q, r, () => r.end('next')));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, h = { 'x-fettah': '1' }, ad = kayitAdi(Date.now(), true, { ...zero, cizim: 4 });
  try {
    expect((await fetch(`${url}/kayit/liste`)).status).toBe(403);
    expect((await fetch(`${url}/kayit/liste`, { headers: { ...h, 'sec-fetch-site': 'cross-site' } })).status).toBe(403);
    expect((await fetch(`${url}/kayit/dosya/${ad}`, { method: 'PUT', headers: h, body: '{"app":"x"}' })).status).toBe(400);
    expect((await fetch(`${url}/kayit/dosya/${ad}`, { method: 'PUT', headers: h, body: '{"app":"pulse","data":{"a":"ğ"}}' })).status).toBe(200);
    expect((await (await fetch(`${url}/kayit/liste`, { headers: h })).json()).kayitlar).toMatchObject([{ ad, cizim: 4, elle: true }]);
    expect((await (await fetch(`${url}/kayit/dosya/${ad}`, { headers: h })).json()).data).toEqual({ a: 'ğ' });
    expect((await fetch(`${url}/kayit/dosya/..%2F..%2Fx.json`, { headers: h })).status).toBe(404);
    await fetch(`${url}/kayit/ses/btc`, { method: 'PUT', headers: { ...h, 'x-ad': encodeURIComponent('şarkı.mp3') }, body: 'abc' });
    expect((await (await fetch(`${url}/kayit/sesler`, { headers: h })).json()).btc).toMatchObject({ ad: 'şarkı.mp3', boy: 3 });
    expect(await (await fetch(`${url}/kayit/ses/btc`, { headers: h })).text()).toBe('abc');
    expect((await readdir(dir)).sort()).toEqual([ad, 'sesler'].sort());
    expect(await (await fetch(`${url}/app/`)).text()).toBe('next');
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
