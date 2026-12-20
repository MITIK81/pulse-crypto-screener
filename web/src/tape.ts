import { logAlarm } from './alarm-log';
import { base, hms, pct, usd } from './format';
import { t } from './i18n';
import { signalDetail, signalTitle } from './signal-text';
import type { Market } from './market';
import { load, save } from './storage';
import type { Signal, TapeItem, TapeKind } from './types';
import { playMelody } from './melody';
import { DIR, FILTER_LABEL, cycleFilter, planText, tapeFilter, verdict, type Verdict } from './tape-confirm';
import { playTriple } from './confirm';
import { base as baseName } from './format';

const KINDS: Record<TapeKind, [string, 'up' | 'down' | 'hot']> = {
  PUMP_1M: [t('Pump 1m'), 'up'],
  PUMP_5M: [t('Pump 5m'), 'up'],
  DUMP_1M: [t('Dump 1m'), 'down'],
  DUMP_5M: [t('Dump 5m'), 'down'],
  VOLUME: [t('Volume'), 'hot'],
  OI_UP: [t('OI up'), 'up'],
  OI_DOWN: [t('OI down'), 'down'],
  LIQ_LONGS: [t('Longs rekt'), 'down'],
  LIQ_SHORTS: [t('Shorts rekt'), 'up'],
};

export const ALERT_TONE: Record<Signal['type'], 'up' | 'down' | 'hot'> = {
  PUMP: 'up', DUMP: 'down', VOLUME: 'hot', OPEN_INTEREST: 'hot', FUNDING: 'hot', LIQUIDATIONS: 'down', WALL: 'hot',
};

const VISIBLE = 80;
const BEEP_GAP_MS = 1_200;

type Row = { time: number; html: string; key: string };

const $ = (id: string) => document.getElementById(id)!;

/**
 * The live feed in the spirit of v1: everything that moves, one line each, newest on top.
 * Curated alerts (the stored, Telegram-grade signals) run in the same stream with an accent edge.
 */
export class Tape {
  private readonly market: Market;
  private readonly onSelect: (symbol: string) => void;
  private sound = load('tapeSound', false); // new key (16.12): the user asked for the tape sound off
  private audio: AudioContext | null = null;
  private lastBeep = 0;

  constructor(market: Market, onSelect: (symbol: string) => void) {
    this.market = market;
    this.onSelect = onSelect;
    market.newTape.on((fresh) => this.render(fresh.map(itemKey), fresh));
    market.newSignals.on((fresh) => this.render(fresh.map((s) => `s${s.id}`), [], fresh));
    $('tape').addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-sym]');
      if (row) this.onSelect(row.dataset.sym!);
    });
    const toggle = $('tape-sound');
    const paint = () => {
      toggle.textContent = this.sound ? t('Sound on') : t('Sound off');
      toggle.setAttribute('aria-pressed', String(this.sound));
    };
    toggle.addEventListener('click', () => {
      this.sound = !this.sound;
      save('tapeSound', this.sound);
      paint();
      if (this.sound) this.beep(880); // also unlocks audio, which browsers allow only after a click
    });
    paint();
    // üçlü teyit filter button, next to the sound toggle
    const fb = document.createElement('button');
    fb.type = 'button';
    fb.className = 'btn ghost tape-filter';
    fb.title = 'Pump/dump/OI/likidasyon satırlarını kontrol eder: BTC 1 saatlik trend + coinin 1 saatlik trendi + son 5dk mum hacmi (20 ort. × 1,5). Üçü uyarsa ★★★';
    fb.textContent = FILTER_LABEL[tapeFilter()];
    fb.addEventListener('click', () => { fb.textContent = FILTER_LABEL[cycleFilter()]; this.render([], []); });
    toggle.before(fb);
    this.render([], []);
  }

  private render(freshKeys: string[], freshTape: TapeItem[], freshSignals: Signal[] = []) {
    const rows: Row[] = [
      ...this.market.tape.flatMap((t) => {
        const mode = tapeFilter();
        if (mode === 'all') return [{ time: t.time, key: itemKey(t), html: tapeRow(t) }];
        const v = verdict(t, (res, item) => this.later(res, item));
        if (mode === 'only' && !v?.all) return [];
        let html = tapeRow(t);
        if (v?.all && v.plan) html = html.replace('</li>', `<span class="tape-plan">${planText(v.plan)}${v.text.includes('dominansı yükseliyor') ? ' · <b class="dom-warn">⚠ dominans ▲ temkin</b>' : v.text.includes('dominansı düşüyor') ? ' · <b class="dom-ok">✅ dominans ▼ destek</b>' : ''}</span></li>`);
        if (v?.wave) html = html.replace('</li>', `<span class="tape-wave">EW ${v.wave}</span></li>`);
        if (v?.all) html = html.replace('class="tape-row', `class="tape-row tri" title="${v.text}`).replace('<span class="s">', '<span class="tri-star">★★★</span><span class="s">');
        else if (v || !DIR[t.kind]) html = html.replace('class="tape-row', `class="tape-row dim"${v ? ` title="${v.text}"` : ''}`);
        return [{ time: t.time, key: itemKey(t), html }];
      }),
      ...this.market.signals.map((s) => ({ time: s.time, key: `s${s.id}`, html: alertRow(s) })),
    ]
      .sort((a, b) => b.time - a.time)
      .slice(0, VISIBLE);
    const fresh = new Set(freshKeys);
    $('tape').innerHTML = rows.length
      ? rows.map((r) => (fresh.has(r.key) ? r.html.replace('class="tape-row', 'class="tape-row enter') : r.html)).join('')
      : `<li class="empty-note">${t('Waiting for the market to move.')}</li>`;
    const minute = this.market.tape.filter((t) => t.time > Date.now() - 60_000).length;
    $('tape-meta').textContent = t('{n} / min', { n: minute });

    if (this.sound && (freshSignals.length || freshTape.some((t) => t.kind.startsWith('PUMP') || t.kind.startsWith('DUMP')))) {
      const up = freshSignals.length ? ALERT_TONE[freshSignals[0].type] !== 'down' : freshTape.some((t) => t.kind.startsWith('PUMP'));
      this.beep(up ? 1046 : 523);
    }
  }

  private pending = 0;
  /** Re-render once after a burst of finished checks. */
  private rung = new Map<string, number>();
  private later(v?: Verdict, item?: TapeItem) {
    // üçlü teyit just found: soft melody (or the user's own music) + Windows notification, once per coin+direction per 15 min
    if (v?.all && item && tapeFilter() !== 'all') {
      const key = `${item.symbol}|${DIR[item.kind]}`;
      if (Date.now() - (this.rung.get(key) ?? 0) > 15 * 60_000) {
        this.rung.set(key, Date.now());
        logAlarm('tape', { text: `★★★ ${baseName(item.symbol)} ${DIR[item.kind]! > 0 ? '▲ LONG' : '▼ SHORT'} (akış)`, detail: v.plan ? planText(v.plan) : v.text, dir: DIR[item.kind]!, symbol: item.symbol, tf: '5m' });
        try { this.audio ??= new AudioContext(); void this.audio.resume(); void playTriple(this.audio, DIR[item.kind]!); } catch { /* no audio */ }
        try {
          if (Notification.permission === 'granted') new Notification(`★★★ ${baseName(item.symbol)} · ${DIR[item.kind]! > 0 ? 'LONG' : 'SHORT'} (akış)`, { body: v.plan ? planText(v.plan) : v.text });
        } catch { /* no notifications */ }
      }
    }
    clearTimeout(this.pending);
    this.pending = window.setTimeout(() => this.render([], []), 400);
  }

  /** A short blip; pitch says up or down. Throttled so a burst is not a siren. */
  private beep(frequency: number) {
    const now = performance.now();
    if (now - this.lastBeep < BEEP_GAP_MS) return;
    this.lastBeep = now;
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
      // MIDI-style tune instead of a blip: rising for good news for price, falling for bad
      playMelody(this.audio, frequency >= 880 ? 1 : -1);
    } catch {
      // no audio available; the tape still works silently
    }
  }
}

const itemKey = (t: TapeItem) => `${t.time}:${t.symbol}:${t.kind}`;

/** A tape item in words: what happened, how much, and whether it is good or bad news for price. */
export function tapeLabel(t: TapeItem): { label: string; value: string; tone: 'up' | 'down' | 'hot' } {
  const [label, tone] = KINDS[t.kind];
  const value =
    t.kind === 'VOLUME' ? `×${t.value.toFixed(1)}` : t.kind.startsWith('LIQ') ? usd(t.value) : pct(t.value, 2);
  return { label, value, tone };
}

export function tapeRow(t: TapeItem) {
  const { label, value, tone } = tapeLabel(t);
  return `<li class="tape-row" data-sym="${t.symbol}"><time>${hms(t.time)}</time><span class="s">${base(t.symbol)}</span><span class="badge ${tone}">${label}</span><span class="v ${tone}">${value}</span></li>`;
}

export function alertRow(s: Signal) {
  return `<li class="tape-row alert" data-sym="${s.symbol}" title="${escape(signalDetail(s))}"><time>${hms(s.time)}</time><span class="s">${base(s.symbol)}</span><span class="badge ${ALERT_TONE[s.type]}">${t('Alert')}</span><span class="v">${escape(signalTitle(s))}</span></li>`;
}

function escape(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
