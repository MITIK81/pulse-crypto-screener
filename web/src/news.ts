// Haberler ve topluluk (16.12, user's request). Three free sources the browser can read directly:
// Binance's own announcements (delistings, new listings, maintenance, news), the Crypto Fear & Greed
// index (alternative.me) and CoinGecko's most searched coins. X and Reddit cannot be read for free,
// Gate.io's announcements refuse programs, CoinGecko news is paid: none of those.
// Titles come from outside: they are shown as text, never as HTML.

import type { RiskWarning } from './risk';

export interface Article { id: number; title: string; at: number; url: string; kind: 'delist' | 'listing' | 'maintenance' | 'news' }
export interface Mood { value: number; label: string }

export const CATALOGS: Array<{ id: number; kind: Article['kind'] }> = [
  { id: 161, kind: 'delist' }, { id: 48, kind: 'listing' }, { id: 157, kind: 'maintenance' }, { id: 49, kind: 'news' },
];
export const KIND_LABEL: Record<Article['kind'], string> = { delist: 'Listeden çıkarma', listing: 'Yeni listeleme', maintenance: 'Bakım', news: 'Haber' };
const MOOD_TR: Record<string, string> = { 'Extreme Fear': 'Aşırı korku', Fear: 'Korku', Neutral: 'Nötr', Greed: 'Açgözlülük', 'Extreme Greed': 'Aşırı açgözlülük' };

export const news = {
  articles: [] as Article[],
  mood: null as Mood | null,
  trending: [] as string[],
  at: 0,
  failed: [] as string[],
};

/** Does an announcement title name this coin? Whole words only, and not one-letter names. */
export function mentions(title: string, coin: string): boolean {
  if (coin.length < 2) return false;
  const esc = coin.replace(/[^A-Z0-9]/g, '');
  return new RegExp(`(^|[^A-Z0-9])${esc}([^A-Z0-9]|$)`).test(title.toUpperCase());
}

/** Warnings for one pair from the news, the mood and the trending list. now: for the 7-day window. */
export function newsWarnings(symbol: string, articles: Article[], mood: Mood | null, trending: string[], now = Date.now()): RiskWarning[] {
  const coin = symbol.replace(/USDT$/, '').replace(/^1000+/, '');
  const out: RiskWarning[] = [];
  const recent = articles.filter((a) => now - a.at <= 7 * 86_400_000 && mentions(a.title, coin));
  const delist = recent.find((a) => a.kind === 'delist');
  if (delist) out.push({ key: 'delist', weight: 3, text: `📰 Binance listeden çıkarma duyurusu: “${trTitle(delist.title)}”` });
  const other = recent.find((a) => a.kind !== 'delist');
  if (other) out.push({ key: 'news', weight: other.kind === 'maintenance' ? 1 : 2, text: `📰 ${KIND_LABEL[other.kind]}: “${trTitle(other.title)}”` });
  if (trending.includes(coin)) out.push({ key: 'trend', weight: 1, text: '🔥 CoinGecko\'da en çok arananlar arasında: ani ilgi, sert hareket olabilir' });
  if (mood && (mood.value <= 10 || mood.value >= 90)) out.push({ key: 'mood', weight: 1, text: `Piyasa ruh hâli ${mood.label} (${mood.value}/100): sert ve ani hareketler olabilir` });
  return out;
}

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

interface BinanceList { data: { catalogs: Array<{ articles: Array<{ id: number; code: string; title: string; releaseDate: number }> }> } }

export async function refreshNews() {
  const failed: string[] = [];
  const lists = await Promise.all(CATALOGS.map(async (c) => {
    try {
      const d = await json<BinanceList>(`https://www.binance.com/bapi/composite/v1/public/cms/article/list/query?type=1&catalogId=${c.id}&pageNo=1&pageSize=15`);
      return (d.data.catalogs[0]?.articles ?? []).map((a): Article => ({
        id: a.id, title: String(a.title), at: a.releaseDate, kind: c.kind,
        url: `https://www.binance.com/en/support/announcement/detail/${encodeURIComponent(a.code)}`,
      }));
    } catch {
      failed.push('Binance');
      return [];
    }
  }));
  const articles = lists.flat().sort((a, b) => b.at - a.at);
  if (articles.length) news.articles = articles;
  try {
    const d = await json<{ data: Array<{ value: string; value_classification: string }> }>('https://api.alternative.me/fng/?limit=1');
    const v = d.data[0];
    news.mood = { value: Number(v.value), label: MOOD_TR[v.value_classification] ?? v.value_classification };
  } catch {
    failed.push('Korku/Açgözlülük');
  }
  try {
    const d = await json<{ coins: Array<{ item: { symbol: string } }> }>('https://api.coingecko.com/api/v3/search/trending');
    news.trending = d.coins.map((c) => String(c.item.symbol).toUpperCase());
  } catch {
    failed.push('CoinGecko');
  }
  news.failed = [...new Set(failed)];
  news.at = Date.now();
}

// Turkish titles (16.12, user's request): Binance titles follow a few fixed patterns; these are
// rewritten by rule (no translation service). A title no rule covers keeps its English text.
const TR_RULES: Array<[RegExp, string]> = [
  [/^Binance (?:Futures |Margin |Spot )?Will Delist (.+?) on (\d{4}-\d{2}-\d{2})\.?$/i, '$1 $2 tarihinde Binance listesinden çıkarılacak'],
  [/^Binance (Margin|Margin And Loans|Futures|Spot|Earn|Convert)?\s*Will Delist (.+?) on (\d{4}-\d{2}-\d{2})\.?$/i, 'Binance $1 $2 listeden çıkaracak ($3)'],
  [/^Binance Margin Will Delist (.+)$/i, 'Binance Marjin $1 paritelerini listeden çıkaracak'],
  [/^Binance Futures Will Delist (.+)$/i, 'Binance Vadeli $1 sözleşmelerini listeden çıkaracak'],
  [/^Binance Will Delist (.+)$/i, 'Binance $1 listeden çıkaracak'],
  [/^Notice of Removal of (.+)$/i, 'Kaldırma duyurusu: $1'],
  [/^Binance Futures Will Launch (?:USDⓈ-M )?(.+?) Perpetual Contracts?(.*)$/i, 'Binance Vadeli $1 sürekli sözleşmelerini açıyor$2'],
  [/^Binance Will List (.+)$/i, 'Binance $1 listeleyecek'],
  [/^Binance Will Add (.+?) on (.+)$/i, 'Binance $1 ekliyor: $2'],
  [/^Binance Ceased Support for Deposits and Withdrawals of (.+?)(?: via (.+))?$/i, 'Binance $1 yatırma ve çekme desteğini durdurdu'],
  [/^Binance Will Suspend Deposits and Withdrawals (?:on|of|for) (.+)$/i, 'Binance $1 için yatırma ve çekmeleri durduracak'],
  [/^(.+?) Scheduled (?:System )?(?:Integration )?(?:Upgrade|Maintenance) on (.+)$/i, '$1: $2 tarihinde planlı bakım'],
  [/^(.+?) Service Maintenance(.*)$/i, '$1 hizmet bakımı$2'],
  [/^Binance Will Support the (.+?) Network Upgrade(.*)$/i, 'Binance $1 ağ güncellemesini destekleyecek$2'],
];
const TR_WORDS: Array<[RegExp, string]> = [
  [/\bPerpetual Contracts?\b/gi, 'sürekli sözleşme'], [/\bMaintenance\b/gi, 'bakım'], [/\bUpgrade\b/gi, 'güncelleme'],
  [/\bAnnouncement\b/gi, 'duyuru'], [/\bLimited-Time\b/gi, 'sınırlı süreli'], [/\bNew\b/g, 'Yeni'], [/\bOffers?\b/gi, 'teklif'],
  [/\bWill Delist\b/gi, 'listeden çıkaracak'], [/\bWill Add\b/gi, 'ekleyecek'], [/\bAdds\b/g, 'ekliyor'],
  [/\bEarn Up to\b/gi, 'en fazla'], [/\bThis Week[’']s\b/gi, 'bu haftanın'], [/\bWith\b/g, 'ile'], [/\bMultiple\b/gi, 'birden çok'],
  [/\bTrading Pairs\b/gi, 'işlem çiftleri'], [/\bCollateral Assets?\b/gi, 'teminat varlığı'], [/\bTokenized Securities\b/gi, 'tokenleştirilmiş menkul kıymet'],
  [/\bUpdates on Tick Size for\b/gi, 'Fiyat adımı güncellemesi:'], [/\bMargin And Loans\b/gi, 'Marjin ve Kredi'], [/\bas\b/g, 'olarak'],
  [/\band\b/g, 've'], [/\bon (\d{4}-\d{2}-\d{2})\b/gi, '($1)'], [/\bFutures\b/g, 'Vadeli'], [/\bService\b/g, 'hizmet'], [/\bWill List\b/gi, 'listeleyecek'], [/\bWill Launch\b/gi, 'başlatacak'],
  [/\bWill Support\b/gi, 'destekleyecek'], [/\bWill Suspend\b/gi, 'durduracak'], [/\bDeposits and Withdrawals\b/gi, 'yatırma ve çekmeler'],
];
/** the title in Turkish: a full rule if one fits, else a word-by-word touch-up of the known terms */
export function trTitle(title: string): string {
  for (const [re, to] of TR_RULES) if (re.test(title)) return title.replace(re, to).replace(/\s+/g, ' ').trim();
  let t = title;
  for (const [re, to] of TR_WORDS) t = t.replace(re, to);
  return t;
}
