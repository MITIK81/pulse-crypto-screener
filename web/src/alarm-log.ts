// The log behind "Alarm Merkezi" (18.12, user's request): which alarm rang, for which coin and how long ago.
// Almost every alarm shows a toast, so the toast stack is watched in one place and each toast is recognised by its
// heading; the few that show no toast (the two big cards, tape ★★★, Risk) call logAlarm themselves. A toast nobody
// recognises is still kept, under "Diğer", so a new alarm is never lost.

import { load, save } from './storage';

export interface AlarmKind { id: string; name: string; icon: string; color: string; key?: string; match?: RegExp }
/** `key`: the alarm's own on/off switch; `match`: how its toast begins. Order matters: the first match wins. */
export const ALARMS: AlarmKind[] = [
  { id: 'trend', name: 'Trend Tarama', icon: '📡', color: '#ff6a1a', key: 'tt.alarm' },
  { id: 'uclu', name: 'Üçlü Tarama', icon: '⚡', color: '#3d6bff', key: 'ut.alarm' },
  { id: 'ana', name: 'Ana Sinyal', icon: '₿', color: '#f7931a', key: 'btcSig', match: /Ana Sinyal/ },
  { id: 'mtf', name: '3 Zaman tetiği', icon: '③', color: '#00a5c8', key: 'mtfAlarm', match: /3 Zaman/ },
  { id: 'tgf', name: 'Trend Gücü AL/SAT', icon: '📈', color: '#12a150', key: 'tgfAlarm', match: /^Trend [▲▼]/ },
  { id: 'tgf7', name: 'RSI 7 · 2s/4s/1g AL/SAT/DİP/TEPE', icon: '⑦', color: '#8fa3bf', key: 'tgf7Alarm', match: /^RSI 7 [▲▼]/ },
  { id: 'tgf3', name: 'RSI 3 · 2s/4s/1g AL/SAT', icon: '③', color: '#ffb347', key: 'tgf3Alarm', match: /^RSI 3 [▲▼]/ },
  { id: 'cf', name: 'Çoklu onay', icon: '⭐', color: '#c99700', key: 'cfAlarm', match: /Çoklu onay/ },
  { id: 'w3', name: '3. Dalga', icon: '🌊', color: '#d4213d', key: 'w3.alarm', match: /^3\. Dalga/ },
  { id: 'setup', name: 'Pulse Setup', icon: '✦', color: '#e0559a', key: 'setupAlarm', match: /Pulse Setup|\bsetup\b/i },
  { id: 'ewr', name: 'EW yeni dalga', icon: '〽', color: '#7d5bff', key: 'ewrAlarm', match: /EW yeni dalga/ },
  { id: 'sm4', name: 'Smart trail 4/4', icon: '④', color: '#0f9d8a', key: 'sm4Alarm', match: /Smart trail/ },
  { id: 'smc', name: 'Emir bloğu (SMC)', icon: '🧱', color: '#b5562b', key: 'smcAlarm', match: /emir bloğu/ },
  { id: 'sq', name: 'Sıkışma kırılımı', icon: '🗜', color: '#5c7cfa', key: 'sqAlarm', match: /Sıkışma kırılımı/ },
  { id: 'wall', name: 'Duvardan sekme', icon: '🧲', color: '#9b3fd1', key: 'wallAlarm', match: /Duvardan sekme/ },
  { id: 'md', name: 'MACD uyumsuzluk', icon: '〰', color: '#2f8fdb', key: 'mdAlarm', match: /MACD uyumsuzluk/ },
  { id: 'kume', name: 'Likidasyon kümesi AL/SAT', icon: '🔥', color: '#d9662b', key: 'kumeAlarm', match: /^🔥 Likidasyon kümesi/ },
  { id: 'cel', name: 'OBV / hacim çelişkisi', icon: '📦', color: '#1f9aa8', key: 'celAlarm', match: /^📦 Hacim-fiyat çelişkisi/ },
  { id: 'mkes', name: 'MACD kesişimi', icon: '🔀', color: '#2a9fd6', key: 'macdAlarm', match: /^🔀 MACD kesişimi/ },
  { id: 'div', name: 'RSI uyumsuzluk', icon: '〰', color: '#c2459b', key: 'divAlarm', match: /RSI (boğa|ayı) uyumsuzluğu/ },
  { id: 'rsi2', name: 'RSI-2 geri çekilme', icon: '⚡', color: '#6f8f1f', key: 'rs.r2alarm', match: /RSI-2/ },
  { id: 'rsi', name: 'RSI bölge çıkışı', icon: '📉', color: '#3a9d5d', key: 'rs.alarm', match: /RSI aşırı/ },
  { id: 'pat', name: 'Formasyon Avcısı', icon: '📐', color: '#a8701a', key: 'patAlarm', match: /^📐/ },
  { id: 'p121', name: '121 formasyonu', icon: '①', color: '#4f6f8f', key: 'p121Alarm', match: /121 formasyonu/ },
  { id: 'pos', name: 'Takip: hedef / stop', icon: '🎯', color: '#1f9e6e', key: 'fr.alarm', match: /TP\d geldi|stop oldu|başa baş kapandı/ },
  { id: 'rrs', name: 'R:R Sistem', icon: '📊', color: '#6f7cff', key: 'rr.alarm', match: /^📊 R:R [▲▼]/ },
  { id: 'st', name: 'Supertrend', icon: '📈', color: '#2ee6a0', key: 'st.alarm', match: /^📈 Supertrend [▲▼]/ },
  { id: 'darvas', name: 'Darvas kutuları', icon: '📦', color: '#ffc24d', key: 'dv.alarm', match: /^📦 Darvas [▲▼]/ },
  { id: 'emas', name: 'EMA 8/21/55 şeridi', icon: '🎗', color: '#d2638a', key: 'emasAlarm', match: /^🎗 EMA şeridi [▲▼]/ },
  { id: 'pvh', name: 'Pivot High (Wave Navigator)', icon: '🔺', color: '#c0476b', key: 'pivotHighAlarm', match: /^🔺 Pivot High/ },
  { id: 'pvl', name: 'Pivot Low (Wave Navigator)', icon: '🔻', color: '#2f9e78', key: 'pivotLowAlarm', match: /^🔻 Pivot Low/ },
  { id: 'gf', name: 'Günün fırsatları', icon: '🎯', color: '#e0a21a', key: 'gf.alarm', match: /^🎯 Günün fırsatı/ },
  { id: 'fr', name: 'Fırsatlar', icon: '💡', color: '#d08700', key: 'fr.alarm', match: /^Fırsat \d/ },
  { id: 'para', name: 'Para uyumsuzluğu', icon: '💵', color: '#0e9fb5', key: 'paraAlarm', match: /Para (giriyor|çıkıyor), fiyat/ },
  { id: 'donus', name: 'Üçlü dönüş (MACD, Bollinger, RSI)', icon: '🔱', color: '#b5489e', key: 'paraAlarm', match: /^🔱/ },
  { id: 'on', name: 'Yeni trend yaklaşıyor', icon: '⏳', color: '#0fa3b1', key: 'paraAlarm', match: /trendi yaklaşıyor/ },
  { id: 'geri', name: 'Geri test', icon: '↩', color: '#3c9d6b', key: 'paraAlarm', match: /Geri test (yapılıyor|tamam)/ },
  { id: 'evre', name: 'Trend evresi', icon: '🧭', color: '#c79a1b', key: 'paraAlarm', match: /TREND (BAŞLANGICI|SONU)/ },
  { id: 'kirilim', name: 'Ana trend kırılımı', icon: '⚡', color: '#d9a400', key: 'paraAlarm', match: /Ana trend kırıldı/ },
  { id: 'flow', name: 'Fonlama ve OI', icon: '💰', color: '#2b8a9e', key: 'flowAlarm', match: /fonlama:|^(Zayıf|Güçlü) (yükseliş|düşüş):/ },
  { id: 'tape', name: 'Sinyal akışı ★★★', icon: '★', color: '#b8860b' },
  { id: 'risk', name: 'Risk ve duyuru', icon: '⛔', color: '#c0392b' },
  { id: 'cizgi', name: 'Çizgi alarmı', icon: '✏', color: '#1b8fb3', match: /^✏ Çizgi alarmı/ },
  { id: 'fiyat', name: 'Fiyat alarmı', icon: '🔔', color: '#6c5ce7', match: /yükseldi$|düştü$| rose to | fell to |вырос|упал/ },
  { id: 'diger', name: 'Diğer', icon: '•', color: '#66708a' },
];

export interface AlarmEvent { id: string; at: number; text: string; detail: string; dir: number; symbol: string; tf: string }
const KEEP = 400;
const TF: Record<string, string> = { '5dk': '5m', '15dk': '15m', '30dk': '30m', '1s': '1h', '2s': '2h', '4s': '4h', '1g': '1d' };
const isTf = (s: string) => /^(5m|15m|30m|1h|2h|4h|1d)$/.test(s);

export const alarmKind = (text: string) => ALARMS.find((a) => a.match?.test(text))?.id ?? 'diger';

/** Coin and timeframe of a heading such as "📐 Çekiç AL ★★: BTC 1s"; `data` is what the toast carries for its click. */
export function alarmTarget(text: string, data: string[] = []): { symbol: string; tf: string } {
  let symbol = '', tf = '';
  for (const v of data) {
    const [s, t = ''] = v.split('|');
    if (/^\S+USDT$/.test(s)) { symbol = s; if (isTf(t)) tf = t; }
  }
  const words = (text.split(/:\s+/)[1] ?? '').split(/[\s·]+/);
  if (!symbol && words[0] && !TF[words[0]]) symbol = `${words[0]}USDT`;
  if (!symbol) { const m = text.match(/(\S+) Ana Sinyal/); if (m) symbol = `${m[1]}USDT`; }
  // "1s / 15dk / 5dk" names three charts, not one
  if (!tf && !/ \/ /.test(text)) tf = TF[words.find((w) => TF[w]) ?? ''] ?? '';
  return { symbol, tf };
}

let events = load<AlarmEvent[]>('alarm.log', []);
export const alarmEvents = () => events;

export function logAlarm(id: string, e: Omit<AlarmEvent, 'id' | 'at'>) {
  events = [{ id, at: Date.now(), ...e }, ...events].slice(0, KEEP);
  save('alarm.log', events);
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('alarm-log'));
}

export function ago(ms: number): string {
  const m = Math.floor(ms / 60_000), h = Math.floor(m / 60);
  if (m < 1) return 'az önce';
  if (m < 60) return `${m} dk önce`;
  if (h < 24) return m % 60 ? `${h} sa ${m % 60} dk önce` : `${h} sa önce`;
  return `${Math.floor(h / 24)} gün ${h % 24 ? `${h % 24} sa ` : ''}önce`;
}

/** Writes down every toast as it appears. The "+n daha" lines only count the rest and are skipped. */
export function watchToasts(box: HTMLElement) {
  new MutationObserver((list) => {
    for (const n of list.flatMap((r) => [...r.addedNodes])) {
      if (!(n instanceof HTMLElement) || !n.classList.contains('toast')) continue;
      const text = n.querySelector('b')?.textContent?.trim() ?? '';
      if (!text || /^\+\d+ /.test(text)) continue;
      logAlarm(alarmKind(text), {
        text, detail: n.querySelector('span')?.textContent?.trim() ?? '', dir: n.classList.contains('up') ? 1 : n.classList.contains('down') ? -1 : 0,
        ...alarmTarget(text, Object.values(n.dataset) as string[]),
      });
    }
  }).observe(box, { childList: true });
}
