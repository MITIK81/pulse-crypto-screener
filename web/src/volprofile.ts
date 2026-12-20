// Hacim profili (16.12, user's request): how much traded at each price over the last `look` candles.
// Each candle's volume is spread evenly over the price bins its high-low range covers (candle data
// has no per-price volume). POC = the fullest bin; the value area is the 70% of the volume around
// it, grown bin by bin towards the fuller neighbour; thin bins are under 25% of the POC.

export interface ProfileBar { high: number; low: number; volume: number }
export interface Profile {
  bins: Array<{ lo: number; hi: number; mid: number; vol: number }>;
  poc: number;
  vah: number;
  val: number;
  max: number;
  thin: number[];
}

export function volumeProfile(bars: ProfileBar[], look = 200, nBins = 36, area = 0.7): Profile | null {
  const src = bars.slice(-look).filter((b) => b.high >= b.low && b.volume > 0);
  if (src.length < 10) return null;
  const top = Math.max(...src.map((b) => b.high)), bot = Math.min(...src.map((b) => b.low));
  if (!(top > bot)) return null;
  const step = (top - bot) / nBins;
  const vol = new Array<number>(nBins).fill(0);
  for (const b of src) {
    const a = Math.min(nBins - 1, Math.floor((b.low - bot) / step));
    const z = Math.min(nBins - 1, Math.floor((b.high - bot) / step));
    const share = b.volume / (z - a + 1);
    for (let k = a; k <= z; k++) vol[k] += share;
  }
  const bins = vol.map((v, k) => ({ lo: bot + k * step, hi: bot + (k + 1) * step, mid: bot + (k + 0.5) * step, vol: v }));
  let pi = 0;
  for (let k = 1; k < nBins; k++) if (vol[k] > vol[pi]) pi = k;
  const total = vol.reduce((s, v) => s + v, 0);
  let lo = pi, hi = pi, sum = vol[pi];
  while (sum < total * area && (lo > 0 || hi < nBins - 1)) {
    const down = lo > 0 ? vol[lo - 1] : -1, up = hi < nBins - 1 ? vol[hi + 1] : -1;
    if (up >= down) sum += vol[++hi]; else sum += vol[--lo];
  }
  const thin = bins.filter((b) => b.vol < vol[pi] * 0.25 && b.mid > bins[lo].lo && b.mid < bins[hi].hi).map((b) => b.mid);
  return { bins, poc: bins[pi].mid, vah: bins[hi].hi, val: bins[lo].lo, max: vol[pi], thin };
}

export interface ProfileRead { verdict: 'AL' | 'SAT' | 'BEKLE'; why: string }

/** A rule-based reading of where price sits against the profile (16.12, user's request), not advice:
 *  the last 3 closes all above the value area = accepted higher → AL; all below = SAT; otherwise
 *  (inside, or just poking out) BEKLE, with the nearer edge named. */
export function profileRead(p: Profile, closes: number[]): ProfileRead {
  const last3 = closes.slice(-3), c = closes.at(-1)!;
  if (last3.length === 3 && last3.every((x) => x > p.vah)) return { verdict: 'AL', why: 'fiyat 3 mumdur değer alanının üstünde: yukarıda kabul görüyor' };
  if (last3.length === 3 && last3.every((x) => x < p.val)) return { verdict: 'SAT', why: 'fiyat 3 mumdur değer alanının altında: aşağıda kabul görüyor' };
  if (c > p.vah) return { verdict: 'BEKLE', why: 'değer alanının üstüne yeni çıktı: 3 mum kapanış teyidi bekleniyor' };
  if (c < p.val) return { verdict: 'BEKLE', why: 'değer alanının altına yeni indi: 3 mum kapanış teyidi bekleniyor' };
  const pos = c >= p.poc ? 'POC üstünde, VAH direnç' : 'POC altında, VAL destek';
  return { verdict: 'BEKLE', why: `fiyat değer alanının içinde (${pos}): yatay bölge` };
}

/** the latest reading of the chart on screen, for the card under the live volume box; null = study off */
export const profileCard: { read: (ProfileRead & { poc: number; vah: number; val: number }) | null } = { read: null };
