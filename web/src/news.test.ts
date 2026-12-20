import { describe, expect, it } from 'vitest';
import { mentions, newsWarnings, type Article } from './news';

const now = 1_800_000_000_000;
const a = (title: string, kind: Article['kind'], daysAgo = 1): Article => ({ id: 1, title, kind, at: now - daysAgo * 86_400_000, url: '' });

describe('haberler', () => {
  it('matches whole coin names only', () => {
    expect(mentions('Binance Will Delist PNUT on 2026-12-16', 'PNUT')).toBe(true);
    expect(mentions('Binance Will List PNUTS', 'PNUT')).toBe(false);
    expect(mentions('Deposits of Cyber (CYBER) halted', 'CYBER')).toBe(true);
    expect(mentions('Opening soon', 'O')).toBe(false);
  });
  it('a fresh delisting is the heaviest warning; old news is ignored', () => {
    const w = newsWarnings('PNUTUSDT', [a('Binance Will Delist PNUT on 2026-12-16', 'delist'), a('PNUT maintenance', 'maintenance', 10)], null, [], now);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ key: 'delist', weight: 3 });
  });
  it('1000-prefixed pairs, trending and an extreme mood', () => {
    const w = newsWarnings('1000PEPEUSDT', [a('Binance Futures Will Launch PEPE options', 'news')], { value: 6, label: 'Aşırı korku' }, ['PEPE'], now);
    expect(w.map((x) => x.key)).toEqual(['news', 'trend', 'mood']);
  });
});

import { trTitle } from './news';
describe('Türkçe başlık', () => {
  it('rewrites the common Binance patterns', () => {
    expect(trTitle('Binance Will Delist PNUT on 2026-12-16')).toBe('PNUT 2026-12-16 tarihinde Binance listesinden çıkarılacak');
    expect(trTitle('Binance Ceased Support for Deposits and Withdrawals of Cyber (CYBER) via Cyber Mainnet')).toBe('Binance Cyber (CYBER) yatırma ve çekme desteğini durdurdu');
    expect(trTitle('Binance Will List Foo (FOO)')).toBe('Binance Foo (FOO) listeleyecek');
  });
});
