'use strict';
// Foundry, the theme that plays by default: an original industrial piece. Mostly rhythm: heavy machine drums, struck metal,
// steam, and a distorted bass that grinds around one note.
const FOUNDRY = {
  bpm: 116,
  // Sixteenth steps, one string a bar. Bass digits are semitones above the root (c is 12), x a hit, X a hard one.
  riffs: {
    a: '0.00c.000.00103.',
    b: '0.00c.000.0c6.51',
    c: '0.0.c00.0.016.5.',
    d: '3.33f.333.334.6.',
  },
  order: 'a a a b a a c b d d a b a c a b'.split(' '),
  anvil: ['...x..x....x..x.', '...x..x...x.x..X'],
  pipe: ['......X.......x.', '..x...X...x...X.'],
};
const FOUNDRY_ARRANGEMENTS = {
  game: { level: 0.036, speed: 1, up: 0, bass: 0.3, drive: 5, beat: 1, stab: 0.05 },
  home: { level: 0.066, speed: 0.8, up: 0, bass: 0.2, drive: 2.5, beat: 0.9, stab: 0.03, soft: true },
  scores: { level: 0.036, speed: 1.06, up: 2, bass: 0.3, drive: 6, beat: 1, stab: 0.06, siren: 0.05, intro: true },
};
// Two bars of machine start-up for the high scores: slow blows that close in, under rising steam.
function foundryIntro(a) {
  const step = 60 / (FOUNDRY.bpm * a.speed) / 4, out = [['steam', 0, step * 31, 1, 0.3]];
  for (const k of [0, 8, 16, 20, 24, 26, 28, 29, 30, 31]) out.push(['kick', k * step, 0, 0, 1], [k < 24 ? 'pipe' : 'snare', k * step, 0, 0, 0.6]);
  for (let k = 0; k < 32; k += 2) out.push(['bass', k * step, step * 1.6, 40 + a.up, a.bass * 0.8, k / 32]);
  return { notes: out.sort((x, y) => x[1] - y[1]), length: step * 32 };
}
// One bar. drums: the full machine, otherwise the plain, still heavy, beat. quick: tempo factor.
function foundryBar(bar, a, { drums, quick }) {
  const step = 60 / (FOUNDRY.bpm * a.speed * quick) / 4, out = [], riff = FOUNDRY.riffs[FOUNDRY.order[bar]], last = bar % 4 === 3;
  const hit = (part, k, loud, note = 0) => out.push([part, k * step, 0, note, loud * a.beat]);
  for (let k = 0; k < 16; k++) {
    if (riff[k] !== '.' && !(a.soft && k % 4 === 3)) {
      const open = 0.35 + 0.3 * Math.sin((bar % 8 * 16 + k) / 128 * Math.PI * 2 - 1.5) + (k % 4 ? 0 : 0.2);
      out.push(['bass', k * step, step * (riff[k + 1] === '.' ? 1.7 : 0.85), 40 + a.up + parseInt(riff[k], 36), a.bass, a.soft ? open * 0.4 : open]);
    }
    if (k % 4 === 0 && !(a.soft && k % 8)) hit('kick', k, 1);
    if (k % 8 === 4) hit('snare', k, a.soft ? 0.6 : 0.95);
    if (k % 4 === 2) hit('hat', k, 0.3);
    const pipe = FOUNDRY.pipe[drums ? bar % 2 : 0][k];
    if (pipe !== '.') hit('pipe', k, pipe === 'X' ? 0.55 : 0.32, bar % 4 > 1 ? -3 : 0);
    if (a.soft || !drums) continue;
    if (k === 7 || k === 10) hit('kick', k, 0.75);
    if (last && k > 11) hit(k % 2 ? 'kick' : 'snare', k, 0.8);
    if (k % 4 !== 2) hit('hat', k, k % 2 ? 0.14 : 0.2);
    const anvil = FOUNDRY.anvil[bar % 2][k];
    if (anvil !== '.') hit('anvil', k, anvil === 'X' ? 0.5 : 0.3, k % 8 === 3 ? 5 : 0);
  }
  if (bar % 2) out.push(['steam', 12 * step, step * 4, 0, 0.13 * a.beat]);
  // The only bits of tune: a sour two-note stab, and a far-off alarm on the high scores.
  if (last || (drums && bar % 4 === 1)) for (const k of last ? [0, 3, 6] : [10]) for (const n of [0, 1, 7]) out.push(['stab', k * step, step * 2, 52 + a.up + n, a.stab]);
  if (a.siren && bar % 4 > 1) for (const k of [0, 8]) out.push(['siren', k * step, step * 7, 76 + a.up + (k ? 1 : 0), a.siren]);
  return { notes: out.sort((x, y) => x[1] - y[1]), length: step * 16 };
}

// The drums are worked out once as short recordings. Playing one back costs a phone almost nothing.
let foundryKit;
function makeFoundryKit(audio) {
  if (foundryKit) return foundryKit;
  const rate = 44100, { sin, exp, tanh, PI } = Math, noise = () => Math.random() * 2 - 1;
  const make = (secs, wave) => {
    const buffer = audio.createBuffer(1, Math.ceil(secs * rate), rate), d = buffer.getChannelData(0);
    let top = 0;
    for (let i = 0; i < d.length; i++) { d[i] = wave(i / rate, i) * Math.min(1, (d.length - i) / 400); top = Math.max(top, Math.abs(d[i])); }
    for (let i = 0; i < d.length; i++) d[i] /= top;
    return buffer;
  };
  // Struck metal: overtones that don't fit together, the high ones dying first.
  const metal = (f, fade) => t => tanh(1.8 * [1, 1.51, 2.07, 2.74, 3.76, 4.93].reduce((s, r, i) => s + sin(2 * PI * f * r * t + i) * exp(-t * fade * (1 + i * 0.35)) / (1 + i * 0.3), 0) + noise() * 1.5 * exp(-t * 260));
  let grain = 0, slow = 0, before = 0;
  return foundryKit = {
    kick: make(0.34, t => tanh(4 * sin(2 * PI * (46 * t + 4.6 * (1 - exp(-t * 30)))) * exp(-t * 8)) * 0.8
      + tanh(3 * sin(2 * PI * (260 * t + 13 * (1 - exp(-t * 70))))) * exp(-t * 26) * 1.1 + noise() * exp(-t * 180) * 0.7),
    // The snare holds every value for three samples, like an old sampler, and is cut off hard.
    snare: make(0.24, (t, i) => { if (i % 3 === 0) grain = noise(); return tanh(3 * (grain * exp(-t * 9) + sin(2 * PI * (185 * t + 2 * (1 - exp(-t * 60)))) * exp(-t * 16))); }),
    hat: make(0.07, t => { const n = noise(), out = n - before; before = n; return out * exp(-t * 60); }),
    anvil: make(0.4, metal(870, 11)),
    pipe: make(0.6, metal(337, 7)),
    steam: make(1, () => { slow += (noise() - slow) * 0.6; return slow; }),
  };
}

function foundryBand(audio, output, { level, drive }) {
  const kit = makeFoundryKit(audio), mix = audio.createGain(), trim = audio.createGain();
  trim.gain.value = level;
  mix.connect(trim).connect(output);
  // The dirt: everything pitched goes through a folding distortion. It turns the deep bass into a growl that small speakers can play.
  const dirt = audio.createWaveShaper(), into = audio.createGain(), cut = audio.createBiquadFilter(), growl = audio.createBiquadFilter(), pump = audio.createGain();
  dirt.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = (i / 1024 - 1) * drive; return 0.8 * Math.tanh(x) + 0.28 * Math.sin(x * 2.7) + 0.1 * Math.abs(Math.tanh(x)); });
  dirt.oversample = '2x';
  into.gain.value = 1.6;
  cut.type = 'lowpass'; cut.frequency.value = 4200;
  growl.type = 'peaking'; growl.frequency.value = 850; growl.Q.value = 0.8; growl.gain.value = 6;
  const floor = audio.createGain();
  floor.gain.value = 0.34; // the bass stays under the drums
  into.connect(dirt).connect(cut).connect(growl).connect(pump).connect(floor).connect(mix);
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  return {
    mix,
    play([part, , secs, note, loud, open], t) {
      const gain = audio.createGain(), g = gain.gain;
      let running = 0;
      // Finished notes are unplugged, or they keep piling up work.
      const run = (source, end) => { running++; source.start(t); source.stop(end); source.onended = () => { if (!--running) gain.disconnect(); }; return source; };
      if (kit[part]) {
        const s = audio.createBufferSource();
        s.buffer = kit[part];
        if (part === 'steam') {
          const f = audio.createBiquadFilter(), end = t + secs;
          f.type = 'bandpass'; f.Q.value = 0.8;
          f.frequency.setValueAtTime(note ? 500 : 6000, t); f.frequency.exponentialRampToValueAtTime(note ? 6000 : 1800, end);
          g.setValueAtTime(note ? 0.001 : loud, t); g.exponentialRampToValueAtTime(note ? loud : 0.001, end);
          s.loop = true;
          run(s, end + 0.02).connect(f).connect(gain).connect(mix);
          return;
        }
        s.playbackRate.value = 2 ** (note / 12);
        g.value = loud;
        run(s, t + 1).connect(gain).connect(mix);
        if (part === 'kick') { // the bass makes way for every kick
          pump.gain.setValueAtTime(0.3, t); pump.gain.linearRampToValueAtTime(1, t + 0.13);
        }
        return;
      }
      const end = t + secs, f = audio.createBiquadFilter();
      f.type = 'lowpass';
      const osc = (type, n, cents = 0) => { const o = audio.createOscillator(); o.type = type; o.frequency.value = hz(n); o.detune.value = cents; return run(o, end + 0.05); };
      g.setValueAtTime(0, t); g.linearRampToValueAtTime(loud, t + 0.004); g.setValueAtTime(loud, end - 0.015); g.linearRampToValueAtTime(0, end + 0.02);
      if (part === 'bass') {
        f.Q.value = 11;
        f.frequency.setValueAtTime(350 + 2600 * open, t); f.frequency.exponentialRampToValueAtTime(170 + 260 * open, end);
        osc('sawtooth', note, -9).connect(f); osc('square', note - 12, 6).connect(f); osc('sawtooth', note, 14).connect(f);
        f.connect(gain).connect(into);
      } else if (part === 'stab') {
        f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(500, end);
        osc('sawtooth', note, 8).connect(f);
        f.connect(gain).connect(into);
      } else { // siren
        const o = osc('square', note);
        o.frequency.setValueAtTime(hz(note - 1), t); o.frequency.linearRampToValueAtTime(hz(note), t + secs * 0.5);
        f.type = 'bandpass'; f.frequency.value = 1100;
        g.linearRampToValueAtTime(0, end + 0.04);
        o.connect(f).connect(gain).connect(mix);
      }
    },
  };
}
THEMES.foundry = { arrangements: FOUNDRY_ARRANGEMENTS, bars: FOUNDRY.order.length, intro: foundryIntro, bar: foundryBar, band: foundryBand };
