// What the "Kaydet" menu and the little file service behind it (kayit-sunucu.ts) share: the name of a saved copy and which copies are kept.

export interface Ozet { cizim: number; takip: number; alarm: number }
export interface Kayit extends Ozet { ad: string; at: number; elle: boolean }

const NAME = /^(\d{13})_(oto|elle)_c(\d{1,6})-p(\d{1,6})-a(\d{1,6})\.json$/;
export const kayitAdi = (at: number, elle: boolean, o: Ozet) => `${at}_${elle ? 'elle' : 'oto'}_c${o.cizim}-p${o.takip}-a${o.alarm}.json`;

export function kayitOku(ad: string): Kayit | null {
  const m = NAME.exec(ad);
  return m && { ad, at: Number(m[1]), elle: m[2] === 'elle', cizim: Number(m[3]), takip: Number(m[4]), alarm: Number(m[5]) };
}

/** Automatic copies to delete: the newest 10 stay, then the last of each hour for a day and of each day for 60 days. Those saved by hand always stay. */
export function fazlalar(all: Kayit[], now: number): string[] {
  const seen = new Set<string>();
  return all.filter((k) => !k.elle).sort((a, b) => b.at - a.at).filter((k, i) => {
    const age = now - k.at, day = `g${Math.floor((k.at + 3 * 3600e3) / 86400e3)}`, hour = `s${Math.floor(k.at / 3600e3)}`;
    const keep = i < 10 || (age < 86400e3 && !seen.has(hour)) || (age < 60 * 86400e3 && !seen.has(day));
    seen.add(day).add(hour);
    return !keep;
  }).map((k) => k.ad);
}
