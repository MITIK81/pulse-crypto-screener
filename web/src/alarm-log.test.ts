import { describe, expect, it, vi } from 'vitest';

vi.mock('./storage', () => ({ load: (_k: string, d: unknown) => d, save: () => {} }));
const { ago, alarmEvents, alarmKind, alarmTarget, logAlarm } = await import('./alarm-log');

// the headings exactly as the alarm modules write them
const CASES: Array<[string, string, string, string]> = [
  ['★★★ ₿ BTC Ana Sinyal: 1s ▲ LONG', 'ana', 'BTCUSDT', '1h'],
  ['★★☆ Ξ ETH Ana Sinyal 3/4: 15dk ▼ SHORT hazırlanıyor', 'ana', 'ETHUSDT', '15m'],
  ['③ 3 Zaman AL TETİĞİ: SOL · 1s / 15dk / 5dk ▲', 'mtf', 'SOLUSDT', ''],
  ['Trend ▼ SAT: RIVER 1s', 'tgf', 'RIVERUSDT', '1h'],
  ['⭐ Çoklu onay 4/5: BTC 4s ▲ AL', 'cf', 'BTCUSDT', '4h'],
  ['3. Dalga Teyit: XRP 30dk ▲ AL', 'w3', 'XRPUSDT', '30m'],
  ['Yeni Pulse Setup: ADA 15dk ▲ LONG', 'setup', 'ADAUSDT', '15m'],
  ['EW yeni dalga 3: BTC 1s ▲', 'ewr', 'BTCUSDT', '1h'],
  ['④ Smart trail 4/4: BTC 1s ▲ AL', 'sm4', 'BTCUSDT', '1h'],
  ['★★★ 🧱 BOS + emir bloğu + FVG ★: BTC 4s ▼ SAT', 'smc', 'BTCUSDT', '4h'],
  ['🗜 Sıkışma kırılımı: BTC 1g ▲ AL', 'sq', 'BTCUSDT', '1d'],
  ['🧲 Duvardan sekme: BTC 5dk ▲ AL', 'wall', 'BTCUSDT', '5m'],
  ['〰 MACD uyumsuzluk AL: BTC 1s ▲ boğa ★★ RSI 31', 'md', 'BTCUSDT', '1h'],
  ['〰 RSI boğa uyumsuzluğu + MACD ✓: BTC 5dk ▲', 'div', 'BTCUSDT', '5m'],
  ['⚡ RSI-2 geri çekilme LONG: BTC 4s', 'rsi2', 'BTCUSDT', '4h'],
  ['📈 RSI aşırı satımdan çıktı · AL: BTC 1s', 'rsi', 'BTCUSDT', '1h'],
  ['📐 Çekiç AL ★★: BTC 15dk', 'pat', 'BTCUSDT', '15m'],
  ['①②① 121 formasyonu D bölgesi: BTC 1g ▲ AL', 'p121', 'BTCUSDT', '1d'],
  ['Fırsat 80: BTC 1s ▲ AL', 'fr', 'BTCUSDT', '1h'],
  ['Aşırı pozitif fonlama: 1000PEPE', 'flow', '1000PEPEUSDT', ''],
  ['Zayıf yükseliş: BTC', 'flow', 'BTCUSDT', ''],
];

describe('alarm log', () => {
  it.each(CASES)('%s', (text, id, symbol, tf) => {
    expect(alarmKind(text)).toBe(id);
    expect(alarmTarget(text)).toEqual({ symbol, tf });
  });
  it('takes the coin from the toast itself when the heading has none', () => {
    expect(alarmKind('⛔ BTC stop oldu')).toBe('pos');
    expect(alarmKind('🎯 BTC TP1 geldi · stop girişe çekildi')).toBe('pos');
    expect(alarmKind('BTC 70000 seviyesine yükseldi')).toBe('fiyat');
    expect(alarmTarget('BTC 70000 seviyesine yükseldi', ['BTCUSDT'])).toEqual({ symbol: 'BTCUSDT', tf: '' });
    expect(alarmTarget('x', ['ETHUSDT|4h'])).toEqual({ symbol: 'ETHUSDT', tf: '4h' });
    expect(alarmKind('bilinmeyen')).toBe('diger');
  });
  it('keeps the newest first, up to 400', () => {
    for (let i = 0; i < 405; i++) logAlarm('tgf', { text: String(i), detail: '', dir: 1, symbol: '', tf: '' });
    expect(alarmEvents()).toHaveLength(400);
    expect(alarmEvents()[0].text).toBe('404');
  });
  it('says the time since in words', () => {
    expect(ago(20_000)).toBe('az önce');
    expect(ago(12 * 60_000)).toBe('12 dk önce');
    expect(ago(125 * 60_000)).toBe('2 sa 5 dk önce');
    expect(ago(50 * 3_600_000)).toBe('2 gün 2 sa önce');
  });
});
