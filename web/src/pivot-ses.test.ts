import { beforeEach, describe, expect, it, vi } from 'vitest';

const played: string[] = [];
let file = false;
vi.mock('./melody', () => Object.fromEntries(['playEpic', 'playMehter', 'playMelody', 'playRobot', 'playRomance', 'playSoft', 'playTriad'].map((n) => [n, (_: unknown, d: unknown) => played.push(`${n} ${d}`)])));
vi.mock('./custom-sound', () => ({ mountSoundPicker: () => {}, soundName: async () => null, playCustom: async (s: string) => { if (file) played.push(s); return file; } }));
const kept = new Map<string, unknown>();
vi.mock('./storage', () => ({ load: (k: string, d: unknown) => kept.get(k) ?? d, save: (k: string, v: unknown) => kept.set(k, v) }));
const { pivotCal, SESLER } = await import('./pivot-ses');
const audio = () => ({}) as AudioContext;

describe('the sound of the pivot alarm', () => {
  beforeEach(() => { played.length = 0; kept.clear(); file = false; });
  it('is the soft tune at first: falling for a top, rising for a bottom', async () => {
    await pivotCal(1, audio); await pivotCal(-1, audio);
    expect(played).toEqual(['playSoft -1', 'playSoft 1']);
  });
  it('top and bottom keep their own choice', async () => {
    kept.set('pivotSes.high', 'mehter'); kept.set('pivotSes.low', 'robot');
    await pivotCal(1, audio); await pivotCal(-1, audio);
    expect(played).toEqual(['playMehter -1', 'playRobot true']);
  });
  it('plays the own file only when it is chosen, and never stays silent without it', async () => {
    file = true; await pivotCal(1, audio);
    kept.set('pivotSes.high', 'dosya'); await pivotCal(1, audio);
    file = false; await pivotCal(1, audio);
    expect(played).toEqual(['playSoft -1', 'pv-high', 'playSoft -1']);
  });
  it('every sound in the list rings', async () => {
    for (const id of Object.keys(SESLER)) { kept.set('pivotSes.low', id); await pivotCal(-1, audio); }
    expect(new Set(played).size).toBe(Object.keys(SESLER).length);
  });
});
