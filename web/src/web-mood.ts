// What the web says about the open coin right now (18.12, user's request), for the comment card: the fear and greed index,
// the votes of CoinGecko's community, the crowd on Binance, funding, and fresh Binance notices. Only public figures are
// read; none of them enters the measured probability (forecast.ts), because their history could not be checked.

import { positioning } from './api';
import { mentions, news, refreshNews, trTitle } from './news';

const GECKO = 'https://api.coingecko.com/api/v3';
const KNOWN: Record<string, string> = { BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', XRP: 'ripple', BNB: 'binancecoin', DOGE: 'dogecoin', ADA: 'cardano', AVAX: 'avalanche-2', LINK: 'chainlink', LTC: 'litecoin', SUI: 'sui', TRX: 'tron', DOT: 'polkadot' };
const votes = new Map<string, { at: number; up: number | null }>();

/** BTCUSDT → BTC, 1000PEPEUSDT → PEPE */
export const coinOf = (symbol: string) => symbol.replace(/USDT$/, '').replace(/^1000+/, '');

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

/** The exact ticker with the largest market value: many small coins share a ticker. */
export function pickId(coins: Array<{ id: string; symbol: string; market_cap_rank: number | null }>, coin: string): string | null {
  return coins.filter((c) => c.symbol.toUpperCase() === coin).sort((a, b) => (a.market_cap_rank ?? 1e9) - (b.market_cap_rank ?? 1e9))[0]?.id ?? null;
}

/** Share of CoinGecko visitors who feel good about the coin today, in %; asked at most once in 30 minutes per coin. */
async function community(coin: string): Promise<number | null> {
  const hit = votes.get(coin);
  if (hit && Date.now() - hit.at < 1_800_000) return hit.up;
  let up: number | null = null;
  try {
    const id = KNOWN[coin] ?? pickId((await json<{ coins: Array<{ id: string; symbol: string; market_cap_rank: number | null }> }>(`${GECKO}/search?query=${encodeURIComponent(coin)}`)).coins, coin);
    if (id) up = (await json<{ sentiment_votes_up_percentage: number | null }>(`${GECKO}/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`)).sentiment_votes_up_percentage;
  } catch {
    votes.set(coin, { at: Date.now() - 1_500_000, up: hit?.up ?? null }); // busy or out of reach: again in 5 minutes
    return hit?.up ?? null;
  }
  votes.set(coin, { at: Date.now(), up });
  return up;
}

export interface WebMood { fear: { value: number; label: string } | null; community: number | null; longs: number | null; buyers: number | null; funding: number | null; notes: string[] }

const share = (ratio: number | undefined) => (ratio ? (ratio / (1 + ratio)) * 100 : null);
let asked = 0;

export async function webMood(symbol: string, tf: string): Promise<WebMood> {
  const coin = coinOf(symbol);
  // risk-view refreshes the news every 10 minutes; only the first card may have to ask itself
  if (!news.at && Date.now() - asked > 60_000) { asked = Date.now(); await refreshNews().catch(() => undefined); }
  const [up, pos] = await Promise.all([community(coin), positioning(symbol, tf).catch(() => null)]);
  const notes = news.articles.filter((a) => Date.now() - a.at < 7 * 86_400_000 && mentions(a.title, coin)).slice(0, 1).map((a) => trTitle(a.title));
  if (news.trending.includes(coin)) notes.push("CoinGecko'da en çok arananlar arasında");
  return { fear: news.mood, community: up, longs: share(pos?.longShortAccounts.at(-1)?.value), buyers: share(pos?.takerBuySell.at(-1)?.value), funding: pos?.funding.at(-1)?.value ?? null, notes };
}
