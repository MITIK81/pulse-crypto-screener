import { describe, expect, it } from 'vitest';
import { ALARMS } from './alarm-log';
import { alarmStudies, readCard } from './alarm-open';
import { STUDIES } from './studies';

describe('opening the chart from an alarm card', () => {
  const on = (text: string, detail = '', data: string[] = []) => { const a = readCard(text, detail, data); return [a.symbol, a.tf, a.studies.join()]; };
  it('takes the coin, the timeframe and the indicator from the card', () => {
    expect(on('Trend ▲ AL: SOL 15dk')).toEqual(['SOLUSDT', '15m', 'tgf']);
    expect(on('★★★ 🧱 BOS + emir bloğu: ETH 4s ▼ SAT')).toEqual(['ETHUSDT', '4h', 'ms,ob,fvg']);
    expect(on('〰 RSI boğa uyumsuzluğu + MACD ✓: BTC 30dk ▲')).toEqual(['BTCUSDT', '30m', 'div']);
    expect(on('3. Dalga Teyit: XRP 1g ▲ AL')).toEqual(['XRPUSDT', '1d', 'ewr']);
    expect(on('₿ BTC Ana Sinyal: 1s ▲ LONG', 'tetik: Sıkışma kırılımı')).toEqual(['BTCUSDT', '1h', 'squeeze']);
  });
  it('leaves the timeframe alone when the alarm has none', () => {
    expect(on('BTC 45,000 seviyesine yükseldi', '', ['BTCUSDT'])).toEqual(['BTCUSDT', '', '']);
  });
  it('names only indicators that exist', () => {
    const known = new Set(STUDIES.map((s) => s.id));
    for (const a of ALARMS) for (const s of alarmStudies(a.id)) expect(known.has(s), `${a.id}: ${s}`).toBe(true);
  });
});
