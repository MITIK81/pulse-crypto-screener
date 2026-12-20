// Pozisyonlanma kartı: the open interest, long/short, taker and funding panes read together into
// one plain verdict (ALABİLİRSİN / BEKLE / SATABİLİRSİN), with one line per pane saying why.
// The rules are the ones in the user's Fonlama ve OI and Likidasyonlar guides: price and OI moving
// together is a strong move, against each other a weak one; extreme funding or a one-sided crowd
// is a warning, never an entry. Only closed candles of the chart's own timeframe are read.

type Bar = { time: number; close: number };
import type { Point } from './types';

export type Tone = 1 | 0 | -1;
export interface AdviceRow { id: 'oi' | 'ls' | 'taker' | 'fund'; label: string; text: string; tone: Tone; warn?: boolean }
export interface Advice { verdict: 'AL' | 'SAT' | 'BEKLE'; title: string; note: string; rows: AdviceRow[] }
export interface FlowInput { openInterest: Point[]; longShortAccounts: Point[]; longShortTop: Point[]; takerBuySell: Point[]; funding: Point[] }

export const ADVICE_RULE = { look: 12, price: 0.5, oi: 1, lsCrowdLong: 2, lsCrowdShort: 0.8, takerBuy: 1.05, takerSell: 0.95, funding: 0.05, enter: 1.5 };

const pct = (a: number, b: number) => (b - a) / Math.abs(a) * 100;
const last = (p: Point[], upTo: number) => { for (let i = p.length - 1; i >= 0; i--) if (p[i].time <= upTo) return p[i]; return null; };
const fmt = (v: number, d = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;

export function adviseFlow(bars: Bar[], f: FlowInput, want: Set<string>): Advice | null {
  const R = ADVICE_RULE;
  if (bars.length < R.look + 2) return null;
  const closed = bars.slice(0, -1);
  const end = closed[closed.length - 1];
  const start = closed[closed.length - 1 - R.look];
  const pc = pct(start.close, end.close);
  const rows: AdviceRow[] = [];
  let score = 0;
  let warns = 0;

  if (want.has('oi')) {
    const a = last(f.openInterest, start.time), b = last(f.openInterest, end.time);
    if (a && b) {
      const oc = pct(a.value, b.value);
      const head = `${R.look} mumda fiyat ${fmt(pc)}%, OI ${fmt(oc)}%`;
      if (Math.abs(pc) < R.price) rows.push({ id: 'oi', label: 'Açık pozisyon', tone: 0, text: `${head} · fiyat yatay, yön yok` });
      else if (pc > 0 && oc >= R.oi) { score += 1; rows.push({ id: 'oi', label: 'Açık pozisyon', tone: 1, text: `${head} · GÜÇLÜ YÜKSELİŞ, yeni longlar giriyor` }); }
      else if (pc > 0 && oc <= -R.oi) { warns++; rows.push({ id: 'oi', label: 'Açık pozisyon', tone: 0, warn: true, text: `${head} · ZAYIF YÜKSELİŞ, shortlar kapanıyor; long'a geç girme` }); }
      else if (pc < 0 && oc >= R.oi) { score -= 1; rows.push({ id: 'oi', label: 'Açık pozisyon', tone: -1, text: `${head} · GÜÇLÜ DÜŞÜŞ, yeni shortlar giriyor` }); }
      else if (pc < 0 && oc <= -R.oi) { warns++; rows.push({ id: 'oi', label: 'Açık pozisyon', tone: 0, warn: true, text: `${head} · ZAYIF DÜŞÜŞ, longlar kapanıyor; dip yakın olabilir, short'a geç girme` }); }
      else rows.push({ id: 'oi', label: 'Açık pozisyon', tone: 0, text: `${head} · OI kararsız, teyit yok` });
    }
  }

  if (want.has('ls')) {
    const acc = last(f.longShortAccounts, end.time), top = last(f.longShortTop, end.time);
    if (acc) {
      const t = top ? `, büyükler ${top.value.toFixed(2)}` : '';
      if (acc.value >= R.lsCrowdLong) { score -= 0.5; warns++; rows.push({ id: 'ls', label: 'Long/Short', tone: -1, warn: true, text: `hesaplar ${acc.value.toFixed(2)}${t} · kalabalık LONG'da, long sıkışması riski` }); }
      else if (acc.value <= R.lsCrowdShort) { score += 0.5; warns++; rows.push({ id: 'ls', label: 'Long/Short', tone: 1, warn: true, text: `hesaplar ${acc.value.toFixed(2)}${t} · kalabalık SHORT'ta, short sıkışması olabilir` }); }
      else if (top && top.value > acc.value * 1.15) { score += 0.5; rows.push({ id: 'ls', label: 'Long/Short', tone: 1, text: `hesaplar ${acc.value.toFixed(2)}${t} · büyük oyuncular daha çok long'da` }); }
      else if (top && top.value < acc.value / 1.15) { score -= 0.5; rows.push({ id: 'ls', label: 'Long/Short', tone: -1, text: `hesaplar ${acc.value.toFixed(2)}${t} · büyük oyuncular daha çok short'ta` }); }
      else rows.push({ id: 'ls', label: 'Long/Short', tone: 0, text: `hesaplar ${acc.value.toFixed(2)}${t} · denge, belirgin kalabalık yok` });
    }
  }

  if (want.has('taker')) {
    const recent = f.takerBuySell.filter((p) => p.time > closed[closed.length - 7].time && p.time <= end.time);
    if (recent.length) {
      const avg = recent.reduce((s, p) => s + p.value, 0) / recent.length;
      if (avg >= R.takerBuy) { score += 1; rows.push({ id: 'taker', label: 'Alıcı/Satıcı', tone: 1, text: `son 6 mum oranı ${avg.toFixed(2)} · piyasa alıcıları baskın` }); }
      else if (avg <= R.takerSell) { score -= 1; rows.push({ id: 'taker', label: 'Alıcı/Satıcı', tone: -1, text: `son 6 mum oranı ${avg.toFixed(2)} · piyasa satıcıları baskın` }); }
      else rows.push({ id: 'taker', label: 'Alıcı/Satıcı', tone: 0, text: `son 6 mum oranı ${avg.toFixed(2)} · dengede` });
    }
  }

  if (want.has('fund')) {
    const fr = f.funding.length ? f.funding[f.funding.length - 1] : null;
    if (fr) {
      const v = `%${fr.value.toFixed(3).replace('.', ',')}`;
      if (fr.value >= R.funding) { score -= 0.5; warns++; rows.push({ id: 'fund', label: 'Fonlama', tone: -1, warn: true, text: `${v} · AŞIRI pozitif, longlar kalabalık ve pahalı` }); }
      else if (fr.value <= -R.funding) { score += 0.5; warns++; rows.push({ id: 'fund', label: 'Fonlama', tone: 1, warn: true, text: `${v} · AŞIRI negatif, shortlar kalabalık; sıkışma olabilir` }); }
      else rows.push({ id: 'fund', label: 'Fonlama', tone: 0, text: `${v} · normal, kalabalık uyarısı yok` });
    }
  }

  if (!rows.length) return null;
  const tones = rows.map((r) => r.tone);
  const conflict = tones.includes(1) && tones.includes(-1);
  let verdict: Advice['verdict'] = 'BEKLE';
  if (!conflict && score >= R.enter) verdict = 'AL';
  else if (!conflict && score <= -R.enter) verdict = 'SAT';
  const title = verdict === 'AL' ? 'ALABİLİRSİN' : verdict === 'SAT' ? 'SATABİLİRSİN' : 'BEKLE';
  const note = verdict === 'AL'
    ? 'pozisyonlanma long yönünü destekliyor · girişi kendi AL sinyalinle yap, stop koy'
    : verdict === 'SAT'
      ? 'pozisyonlanma short yönünü destekliyor · girişi kendi SAT sinyalinle yap, stop koy'
      : conflict
        ? 'göstergeler birbirine ters · netleşmesini bekle'
        : warns
          ? 'uyarı var, yön teyidi zayıf · yeni pozisyon için acele etme'
          : 'belirgin bir yön yok · sinyal ve teyit bekle';
  return { verdict, title, note, rows };
}
