// A short MIDI-style tune for alarms: lead (square), bass (triangle) and a soft bell on top, run
// through a compressor so it is loud without clipping. Rising tune for a long, falling for a short.

const NOTE = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
// [midi note, start beat, length in beats]
const UP: Array<[number, number, number]> = [[72, 0, .5], [76, .5, .5], [79, 1, .5], [84, 1.5, 1], [79, 2.5, .5], [84, 3, 1.5]];
const DOWN: Array<[number, number, number]> = [[84, 0, .5], [79, .5, .5], [76, 1, .5], [72, 1.5, 1], [76, 2.5, .5], [67, 3, 1.5]];

export function playMelody(audio: AudioContext, dir: number, volume = 0.9) {
  const beat = 0.16;
  const t0 = audio.currentTime + 0.05;
  const comp = audio.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 4;
  const master = audio.createGain();
  master.gain.value = volume;
  comp.connect(master).connect(audio.destination);
  const tone = (type: OscillatorType, freq: number, start: number, len: number, level: number) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.01);
    gain.gain.setValueAtTime(level * 0.8, start + len * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + len);
    osc.connect(gain).connect(comp);
    osc.start(start);
    osc.stop(start + len + 0.02);
  };
  for (const [n, b, l] of dir > 0 ? UP : DOWN) {
    const start = t0 + b * beat;
    const len = l * beat;
    tone('square', NOTE(n), start, len, 0.35);
    tone('sine', NOTE(n + 12), start, len, 0.18);
  }
  // bass on the beat
  const root = dir > 0 ? 48 : 43;
  [0, 1, 2, 3].forEach((b) => tone('triangle', NOTE(b % 2 ? root + 7 : root), t0 + b * beat * 1.1, beat, 0.5));
}

/**
 * A robotic tune for price alerts, different from the wave/setup alarms: fast sawtooth arpeggio
 * steps with a ring-modulated "talking robot" wobble and a low square pulse under it.
 * Up: climbing steps; down: falling steps.
 */
export function playRobot(audio: AudioContext, up: boolean, volume = 0.9) {
  const t0 = audio.currentTime + 0.05;
  const step = 0.09;
  const comp = audio.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.ratio.value = 5;
  const master = audio.createGain();
  master.gain.value = volume;
  comp.connect(master).connect(audio.destination);
  const seq = up ? [60, 67, 72, 67, 72, 79, 84, 84] : [84, 79, 72, 79, 72, 67, 60, 60];
  seq.forEach((n, k) => {
    const start = t0 + k * step;
    const len = k === seq.length - 1 ? step * 3 : step * 0.9;
    const osc = audio.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = NOTE(n);
    // ring modulation: a fast sine multiplies the voice, which is what makes it sound like a robot
    const ring = audio.createGain();
    ring.gain.value = 0;
    const lfo = audio.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 60 + k * 9;
    lfo.connect(ring.gain);
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, start);
    filter.frequency.linearRampToValueAtTime(2600, start + len);
    filter.Q.value = 3;
    const env = audio.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(0.7, start + 0.008);
    env.gain.setValueAtTime(0.6, start + len * 0.75);
    env.gain.exponentialRampToValueAtTime(0.0001, start + len);
    osc.connect(ring).connect(filter).connect(env).connect(comp);
    osc.start(start); lfo.start(start);
    osc.stop(start + len + 0.02); lfo.stop(start + len + 0.02);
  });
  // low square pulses, like a machine ticking under the voice
  [0, 2, 4, 6].forEach((k) => {
    const start = t0 + k * step;
    const osc = audio.createOscillator();
    const env = audio.createGain();
    osc.type = 'square';
    osc.frequency.value = NOTE(up ? 36 : 31);
    env.gain.setValueAtTime(0.25, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + step * 0.8);
    osc.connect(env).connect(comp);
    osc.start(start);
    osc.stop(start + step);
  });
}

/**
 * A romantic tune for new Pulse Setups, unlike every other alarm: a music-box melody over a soft
 * string pad and harp arpeggios, with a short hall reverb. Long plays I–vi–IV–V in D major
 * rising to a high ending; short plays i–VI–III–VII in D minor falling to a low one. ~5 s.
 */
export function playRomance(audio: AudioContext, dir: number, volume = 0.9) {
  const t0 = audio.currentTime + 0.05;
  const out = audio.createDynamicsCompressor();
  out.connect(audio.destination);
  const master = audio.createGain();
  master.gain.value = volume;
  master.connect(out);
  // hall: an impulse of decaying noise
  const verb = audio.createConvolver();
  const len = Math.floor(audio.sampleRate * 2.2);
  const ir = audio.createBuffer(2, len, audio.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  verb.buffer = ir;
  const wet = audio.createGain();
  wet.gain.value = 0.45;
  verb.connect(wet).connect(master);
  const send = (node: AudioNode) => { node.connect(master); node.connect(verb); };
  const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

  const note = (m: number, at: number, dur: number, level: number, kind: 'bell' | 'harp' | 'pad') => {
    const g = audio.createGain();
    const start = t0 + at;
    send(g);
    const oscs: OscillatorNode[] = [];
    if (kind === 'pad') {
      for (const det of [-7, 0, 7]) {
        const o = audio.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz(m);
        o.detune.value = det;
        oscs.push(o);
      }
      const lp = audio.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      oscs.forEach((o) => o.connect(lp));
      lp.connect(g);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(level, start + dur * 0.35);
      g.gain.linearRampToValueAtTime(0.0001, start + dur);
    } else {
      const o = audio.createOscillator();
      o.type = kind === 'bell' ? 'sine' : 'triangle';
      o.frequency.value = hz(m);
      oscs.push(o);
      o.connect(g);
      if (kind === 'bell') {
        // a music-box tine: a bright partial an octave and a fifth up
        const p = audio.createOscillator();
        const pg = audio.createGain();
        p.frequency.value = hz(m) * 3;
        pg.gain.setValueAtTime(level * 0.35, start);
        pg.gain.exponentialRampToValueAtTime(0.0001, start + 0.4);
        p.connect(pg);
        send(pg);
        p.start(start);
        p.stop(start + 0.45);
      }
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(level, start + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    }
    oscs.forEach((o) => { o.start(start); o.stop(start + dur + 0.05); });
  };

  const up = dir > 0;
  // chords as MIDI roots + quality, one per 1.1 s
  const chords = up ? [[62, 0], [59, 1], [55, 0], [57, 0]] : [[62, 1], [58, 0], [53, 0], [60, 0]];
  const third = (q: number) => (q ? 3 : 4);
  const tune = up
    ? [74, 78, 81, 83, 81, 79, 78, 76, 74, 79, 78, 76, 78, 81, 85, 86]
    : [77, 74, 70, 72, 74, 72, 70, 69, 70, 72, 74, 77, 76, 72, 69, 62];
  chords.forEach(([root, q], k) => {
    const at = k * 1.1;
    for (const iv of [0, third(q), 7]) note(root - 12 + iv, at, 1.3, 0.05, 'pad');
    [0, third(q), 7, 12, 7, third(q)].forEach((iv, j) => note(root + iv - 12, at + j * 0.18, 0.9, 0.11, 'harp'));
  });
  tune.forEach((m, i) => note(m, i * 0.275, i === tune.length - 1 ? 2.2 : 0.7, i === tune.length - 1 ? 0.32 : 0.24, 'bell'));
  // the last chord rings out
  const end = chords.length * 1.1;
  const [r, q] = chords[0];
  for (const iv of [0, third(q), 7, 12]) note(r + iv - (up ? 0 : 12), end, 2.4, 0.09, iv === 12 ? 'bell' : 'pad');
}

/**
 * An original mehter-style march for the 3. Dalga alarm (not a copy of any existing song): a
 * zurna-like reed line in makam Hicaz over davul and kös beats ("düm-tek") and a zil crash.
 * Long climbs to the high tonic; short settles on the low one. ~6 s at 112 bpm.
 */
export function playMehter(audio: AudioContext, dir: number, volume = 0.9) {
  const t0 = audio.currentTime + 0.05;
  const out = audio.createDynamicsCompressor();
  out.connect(audio.destination);
  const master = audio.createGain();
  master.gain.value = volume;
  master.connect(out);
  const beat = 60 / 112;
  const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

  // zurna: a nasal sawtooth through a band-pass, with vibrato and a scoop into each note
  const reed = (m: number, at: number, dur: number) => {
    const s = t0 + at;
    const o = audio.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(hz(m) * 0.97, s);
    o.frequency.linearRampToValueAtTime(hz(m), s + 0.05);
    const vib = audio.createOscillator();
    const vg = audio.createGain();
    vib.frequency.value = 6;
    vg.gain.value = hz(m) * 0.012;
    vib.connect(vg).connect(o.frequency);
    const bp = audio.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 1.2;
    const g = audio.createGain();
    g.gain.setValueAtTime(0.0001, s);
    g.gain.linearRampToValueAtTime(0.32, s + 0.03);
    g.gain.setValueAtTime(0.28, s + dur * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
    o.connect(bp).connect(g).connect(master);
    for (const n of [o, vib]) { n.start(s); n.stop(s + dur + 0.05); }
  };
  // davul (düm: deep, tek: dry) and kös (very deep)
  const drum = (at: number, f: number, level: number, len: number) => {
    const s = t0 + at;
    const o = audio.createOscillator();
    o.frequency.setValueAtTime(f * 2, s);
    o.frequency.exponentialRampToValueAtTime(f, s + 0.08);
    const g = audio.createGain();
    g.gain.setValueAtTime(level, s);
    g.gain.exponentialRampToValueAtTime(0.0001, s + len);
    o.connect(g).connect(master);
    o.start(s);
    o.stop(s + len + 0.02);
  };
  const noise = (at: number, level: number, len: number, freq: number) => {
    const s = t0 + at;
    const buf = audio.createBuffer(1, Math.floor(audio.sampleRate * len), audio.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = audio.createBufferSource();
    src.buffer = buf;
    const hp = audio.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = freq;
    const g = audio.createGain();
    g.gain.value = level;
    src.connect(hp).connect(g).connect(master);
    src.start(s);
  };

  // Hicaz on D: D Eb F# G A Bb C D
  const D = 62;
  const H = [0, 1, 4, 5, 7, 8, 10, 12].map((i) => D + i);
  // [scale degree, beats]; an original phrase, two bars of 4/4 twice, then the ending
  const phrase: Array<[number, number]> = [[4, 1], [4, 0.5], [5, 0.5], [4, 1], [3, 1], [2, 0.5], [3, 0.5], [2, 0.5], [1, 0.5], [0, 2]];
  const ending: Array<[number, number]> = dir > 0 ? [[4, 0.5], [5, 0.5], [6, 0.5], [7, 2.5]] : [[3, 0.5], [2, 0.5], [1, 0.5], [0, 2.5]];
  let at = 0;
  for (const [deg, b] of [...phrase, ...phrase.map(([d, x]) => [Math.min(7, d + (dir > 0 ? 1 : 0)), x] as [number, number]), ...ending]) {
    reed(H[deg] + 12, at, b * beat * 0.95);
    at += b * beat;
  }
  const bars = Math.ceil(at / (4 * beat));
  for (let k = 0; k < bars; k++) {
    const b0 = k * 4 * beat;
    drum(b0, 55, 0.9, 0.5); // kös + düm
    drum(b0 + beat, 90, 0.5, 0.15); noise(b0 + beat, 0.25, 0.08, 2000); // tek
    drum(b0 + 2 * beat, 70, 0.7, 0.35); // düm
    drum(b0 + 3 * beat, 90, 0.5, 0.15); noise(b0 + 3 * beat, 0.25, 0.08, 2000); // tek
    drum(b0 + 3.5 * beat, 90, 0.35, 0.12);
    if (k % 2 === 0) noise(b0, 0.18, 0.9, 5000); // zil
  }
  noise(at - 2.5 * beat, 0.3, 1.6, 4000);
  drum(at - 2.5 * beat, 50, 1, 0.9);
}

/**
 * Yumuşak MIDI melodisi (17.12, user's request: ears after surgery, wants it gentle and quiet):
 * a General-MIDI style music box / electric piano in sine + soft triangle, slow attack, low-pass
 * filtered so there are no sharp highs, then a soft-knee limiter so it is loud but has no sharp peaks. ~3.5 s.
 * Long: C major rising arpeggio, short: A minor falling.
 */
export function playSoft(audio: AudioContext, dir: number, volume = 0.9) {
  const t0 = audio.currentTime + 0.05;
  const master = audio.createGain();
  master.gain.value = volume;
  const lp = audio.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1800;
  lp.Q.value = 0.3;
  // loud but gentle (user: wants it loud too): a soft-knee limiter keeps it full without sharp peaks
  const lim = audio.createDynamicsCompressor();
  lim.threshold.value = -14; lim.knee.value = 20; lim.ratio.value = 6; lim.attack.value = 0.02; lim.release.value = 0.3;
  lp.connect(lim).connect(master).connect(audio.destination);
  const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
  const note = (m: number, start: number, len: number, level: number) => {
    for (const [type, mult, amt] of [['sine', 1, 1], ['triangle', 2, 0.18]] as const) {
      const osc = audio.createOscillator();
      const g = audio.createGain();
      osc.type = type;
      osc.frequency.value = hz(m) * mult;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(level * amt, start + 0.06); // soft attack, no click
      g.gain.exponentialRampToValueAtTime(0.0001, start + len);
      osc.connect(g).connect(lp);
      osc.start(start);
      osc.stop(start + len + 0.05);
    }
  };
  // melody (MIDI note numbers) and a quiet pad under it
  const up = [60, 64, 67, 72, 71, 67, 72];
  const down = [69, 67, 64, 60, 62, 59, 57];
  const tune = dir > 0 ? up : down;
  const step = 0.36;
  tune.forEach((m, i) => note(m, t0 + i * step, i === tune.length - 1 ? 1.4 : 0.7, 0.5));
  const pad = dir > 0 ? [48, 55, 64] : [45, 52, 60];
  for (const m of pad) note(m, t0, tune.length * step + 1, 0.12);
}

/**
 * The Trend Tarama tune (18.12): slow war drums under low horns, about 8 s; climbs for AL, sinks for SAT.
 * Kept low and round on purpose (nothing over ~1.4 kHz): the user's ear does not take shrill sounds.
 */
export function playEpic(audio: AudioContext, dir: number, volume = 0.9) {
  const t0 = audio.currentTime + 0.05;
  const out = audio.createGain(), soft = audio.createBiquadFilter(), comp = audio.createDynamicsCompressor();
  out.gain.value = Math.max(0.0001, volume);
  soft.type = 'lowpass';
  soft.frequency.value = 1400;
  soft.connect(comp).connect(out).connect(audio.destination);
  const drum = (at: number, f: number, level: number) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.setValueAtTime(f * 2.2, at);
    o.frequency.exponentialRampToValueAtTime(f, at + 0.09);
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.6);
    o.connect(g).connect(soft);
    o.start(at); o.stop(at + 0.65);
  };
  const horn = (at: number, midi: number, len: number, level: number) => {
    const f = 440 * 2 ** ((midi - 69) / 12);
    for (const [mul, det] of [[1, -5], [1, 5], [0.5, 0]]) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = mul === 1 ? 'sawtooth' : 'sine';
      o.frequency.value = f * mul;
      o.detune.value = det;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(level, at + 0.12);
      g.gain.setValueAtTime(level, at + len * 0.7);
      g.gain.linearRampToValueAtTime(0.0001, at + len);
      o.connect(g).connect(soft);
      o.start(at); o.stop(at + len + 0.05);
    }
  };
  const beat = 0.5;
  for (let i = 0; i < 14; i++) {
    drum(t0 + i * beat, 55, i % 4 === 0 ? 0.9 : 0.5);
    if (i % 4 === 3) drum(t0 + (i + 0.5) * beat, 70, 0.45);
  }
  const line = dir > 0 ? [50, 57, 62, 65, 69] : [62, 58, 57, 53, 50];
  const at = [0, 2, 4, 7, 10], len = [2, 2, 3, 3, 5];
  line.forEach((n, i) => {
    horn(t0 + at[i] * beat, n, len[i] * beat, 0.16);
    horn(t0 + at[i] * beat, n - 12, len[i] * beat, 0.1);
  });
  drum(t0 + 14 * beat, 45, 1);
}

/** The Üçlü Tarama tune (18.12): three answering chords for the three timeframes, warm and round, about 6 s. */
export function playTriad(audio: AudioContext, dir: number, volume = 0.9) {
  const t0 = audio.currentTime + 0.05, out = audio.createGain(), soft = audio.createBiquadFilter(), comp = audio.createDynamicsCompressor();
  out.gain.value = Math.max(0.0001, volume);
  soft.type = 'lowpass';
  soft.frequency.value = 1600;
  soft.connect(comp).connect(out).connect(audio.destination);
  const note = (at: number, midi: number, len: number, level: number, type: OscillatorType) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type;
    o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(level, at + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, at + len);
    o.connect(g).connect(soft);
    o.start(at); o.stop(at + len + 0.05);
  };
  const chords = dir > 0 ? [[48, 55, 64], [53, 60, 69], [55, 62, 71], [60, 67, 76]] : [[57, 64, 72], [53, 60, 69], [50, 57, 65], [45, 52, 60]];
  chords.forEach((c, i) => {
    const at = t0 + i * 1.2, last = i === 3;
    note(at, c[0] - 12, last ? 2.4 : 1.2, 0.4, 'sine');
    // one, two, three: the chord is knocked three times, its top note climbing in
    for (let k = 0; k < 3; k++) c.slice(0, k + 1).forEach((n) => note(at + k * 0.2, n, last ? 2.2 : 0.8, 0.22, 'triangle'));
  });
}
