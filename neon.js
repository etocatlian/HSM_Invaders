'use strict';
// Neon Relay, the second theme and the one that plays by default. An original tune in the spirit of late seventies European electronic pop:
// a pulsing sequenced bass, a gritty synth lead, string-machine chords and a steady four-on-the-floor beat.
const NEON = {
  bpm: 124,
  chords: 'A A G D A A G E F#m D A E F#m D Bm E'.split(' '),
  // The lead calls in one bar and a brighter synth answers in the next.
  tune: `E5 E5 . C#5 . A4 . B4 | C#5 . E5 . . . . . | D5 D5 . B4 . G4 . A4 | A4 . D5 . . . . .
    | E5 E5 . C#5 . A4 . B4 | C#5 . A5 . . . . . | G5 . D5 . B4 . D5 . | G#4 . B4 . E5 - - .
    | C#5 - - . F#5 - E5 . | D5 - - . A4 - . . | C#5 - - . E5 - A5 . | G#5 - - . B4 - . .
    | A5 - - . G#5 - F#5 . | F#5 - - . D5 - . . | D5 . D5 F#5 . F#5 B5 . | B5 . G#5 . E5 . . .`.replaceAll('|', ' ').trim().split(/\s+/),
  answer: `. . . . . . . . | . . . . A5 . E5 F#5 | . . . . . . . . | . . . . F#5 . A5 D6
    | . . . . . . . . | . . . . E5 . A5 B5 | . . . . . . . . | . . . . . . B5 G#5
    | . . . . . . . . | . . . . . . F#5 A5 | . . . . . . . . | . . . . . . E5 G#5
    | . . . . . . . . | . . . . . . A5 F#5 | . . . . . . . . | . . . . . B5 G#5 B5`.replaceAll('|', ' ').trim().split(/\s+/),
  // The bass has its own tune, in steps above the root. It is played low and an octave up at the same time.
  bass: [[0, 0, 7, 0, 12, 0, 7, 9], [0, 0, 4, 0, 7, 0, 12, 7]],
};
const NEON_ARRANGEMENTS = {
  game: { level: 0.23, speed: 1, up: 0, lead: 0.025, reply: 0.017, bass: 0.031, sub: 0.05, bite: 0.13, pad: 0.0024, seq: 0.004, echo: 0.1 },
  home: { level: 0.4, speed: 0.84, up: 0, lead: 0.018, reply: 0.012, bass: 0.03, sub: 0.026, bite: 0.07, pad: 0.005, seq: 0.009, echo: 0.3, soft: true },
  scores: { level: 0.23, speed: 1.05, up: 2, lead: 0.024, reply: 0.017, bass: 0.031, sub: 0.05, bite: 0.13, pad: 0.0028, seq: 0.004, echo: 0.14, octave: true, intro: true },
};
// Two bars of build-up for the high scores: the sequencer climbs while a filter opens.
function neonIntro(a) {
  const step = 60 / (NEON.bpm * a.speed) / 2, out = [], root = 45 + a.up;
  for (let q = 0; q < 16; q++) out.push(['bass', q * step / 2, step * 0.42, root + (q % 4 === 2 ? 12 : 0), a.bass * (0.5 + q / 32), 0.2 + q / 16]);
  [0, 4, 7, 12, 7, 12, 16, 19].forEach((n, k) => out.push(['lead', k * step, step * 0.7, 69 + n + a.up, a.lead * 0.9]));
  out.push(['riser', 0, step * 8, 0, 0.02]);
  for (const k of [6, 6.5, 7, 7.5]) out.push(['clap', k * step, 0.12, 0, 0.03]);
  return { notes: out, length: step * 8 };
}
// One bar. drums: the full groove, otherwise the basic beat. quick: tempo factor.
function neonBar(bar, a, { drums, quick }) {
  const step = 60 / (NEON.bpm * a.speed * quick) / 2, out = [], chord = chordTones(NEON.chords[bar]);
  const root = chord[0] + (chord[0] < 4 ? 48 : 36) + a.up;
  for (let k = 0; k < 8; k++) {
    const s = bar * 8 + k, n = NEON.tune[s], at = k * step;
    if (n !== '.' && n !== '-') {
      let hold = 1;
      while (NEON.tune[s + hold] === '-') hold++;
      const secs = (hold - 0.15) * step, note = midi(n) + a.up - (a.soft ? 12 : 0);
      out.push([a.soft ? 'softlead' : 'lead', at, secs, note, a.lead]);
      if (a.octave) out.push(['lead', at, secs, note - 12, a.lead * 0.5]);
    }
    const reply = NEON.answer[s];
    if (reply !== '.') out.push(['reply', at, step * 0.8, midi(reply) + a.up, a.reply]);
    const minor = chord[1] - chord[0] === 3, up = NEON.bass[bar % 2][k];
    const line = minor && up === 4 ? 3 : minor && up === 9 ? 10 : up;
    // The filter breathes over four bars.
    const open = a.soft ? 0.12 : 0.45 + 0.25 * Math.sin(((bar % 4) * 8 + k) / 32 * Math.PI * 2 - Math.PI / 2);
    out.push(['bite', at, step * 0.8, root + 12 + line, a.bite * (k % 2 ? 0.8 : 1)]);
    for (let q = 0; q < (a.soft ? 1 : 2); q++) out.push(['bass', at + q * step / 2, step * 0.4, root + line, a.bass * (q ? 0.7 : 1), open]);
    for (let q = 0; q < 2; q++) out.push(['seq', at + q * step / 2, step * 0.3, chord[[0, 1, 2, 1][(k * 2 + q) % 4]] + 72 + a.up, a.seq * (q ? 0.6 : 1)]);
    // The sub plays between the kicks, so the two take turns instead of piling up.
    if (a.soft ? k % 4 === 0 : k % 2 === 1) out.push(['sub', at, step * (a.soft ? 3.4 : 0.9), root - (root > 45 ? 12 : 0), a.sub]);
    const off = step / 2, hit = (part, loud, secs, note = 0, late = 0) => out.push([part, at + late, secs, note, loud]);
    if (a.soft) { // the home page: a small, light drum machine
      if (k % 4 === 0) hit('kick', 0.09, 0.14);
      if (k % 4 === 2) hit('rim', 0.26, 0.05);
      hit('hat', k % 2 ? 0.15 : 0.1, 0.045);
      if (bar % 4 === 3 && k === 7) hit('rim', 0.18, 0.05, 0, off);
      continue;
    }
    // The basic beat plays from the first bar: kick, a crisp snare on two and four, and steady eighth-note hi-hats.
    if (k % 4 === 0 || k === 3) hit('kick', 0.12, 0.15);
    if (k % 4 === 2) hit('snare', 0.36, 0.15);
    hit('hat', k % 2 ? 0.075 : 0.11, 0.04);
    if (!drums) continue;
    // The full beat: kick on every beat, claps on the snare, sixteenth hi-hats, electronic toms and cymbals.
    if (k % 4 === 2) { hit('kick', 0.12, 0.15); hit('clap', 0.19, 0.13); }
    hit('hat', 0.06, 0.03, 0, off);
    if (k % 4 === 3) hit('open', 0.08, 0.1);
    if (bar % 2 && k === 7) hit('snare', 0.16, 0.08, 0, off);
    if (bar % 4 === 3 && k >= 6) for (const q of [0, 1]) hit('tom', 0.28, 0.16, 67 - (k - 6) * 7 - q * 4, q * off);
    if (bar % 4 === 0 && k === 0) hit('crash', 0.12, 0.8);
  }
  for (const n of chord) out.push(['pad', 0, step * 8, n + (n < 6 ? 60 : 48) + a.up + (n < 6 ? 0 : 12), a.pad]);
  return { notes: out.sort((x, y) => x[1] - y[1]), length: step * 8 };
}

// level brings the theme to the same loudness as the first theme.
function neonBand(audio, output, { echo, level }) {
  const mix = audio.createGain(), trim = audio.createGain(), send = audio.createGain(), delay = audio.createDelay(1), back = audio.createGain();
  trim.gain.value = level;
  mix.connect(trim).connect(output);
  // The drums have their own way out, so their level can be set against everything else.
  const beat = audio.createGain();
  beat.gain.value = 1.8;
  beat.connect(mix);
  send.gain.value = echo; delay.delayTime.value = 60 / NEON.bpm * 0.75; back.gain.value = 0.35;
  send.connect(delay).connect(mix); delay.connect(back).connect(delay);
  // The grit: bass and lead share an overdriven stage.
  const drive = audio.createWaveShaper(), before = audio.createGain(), after = audio.createGain();
  drive.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 2.6));
  drive.oversample = '2x';
  before.gain.value = 9; after.gain.value = 1 / 9 / 1.5;
  before.connect(drive).connect(after).connect(mix);
  const hiss = audio.createBuffer(1, audio.sampleRate, audio.sampleRate), d = hiss.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  let last = 0; // where the lead was, for its slide
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  return {
    mix,
    play([part, , secs, note, loud, open], t) {
      const gain = audio.createGain(), g = gain.gain, end = t + secs;
      const tail = part === 'pad' || part === 'softlead' ? 0.35 : 0.08; // how long it fades. Short ones keep the work low on phones.
      // Once every source of a note has ended the note is unplugged. Otherwise finished notes keep piling up work.
      const outs = [gain];
      let running = 0;
      const watch = source => {
        running++;
        source.onended = () => { if (!--running) for (const o of outs) o.disconnect(); };
        return source;
      };
      const osc = (type, f, detune = 0) => {
        const o = audio.createOscillator();
        o.type = type; o.frequency.value = f; o.detune.value = detune;
        o.start(t); o.stop(end + tail);
        return watch(o);
      };
      const filter = (type, f, q = 0.7) => { const x = audio.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
      const decay = () => { g.setValueAtTime(loud, t); g.exponentialRampToValueAtTime(0.0001, end); };
      // A burst of noise on top of a drum: its skin, beater or wires.
      const slap = (f, share, time) => {
        const n = watch(audio.createBufferSource()), x = audio.createGain();
        outs.push(x);
        n.buffer = hiss; n.loop = true; n.start(t, 0.21); n.stop(t + time + 0.05);
        x.gain.setValueAtTime(loud * share, t); x.gain.exponentialRampToValueAtTime(0.0001, t + time);
        n.connect(filter('bandpass', f, 0.6)).connect(x).connect(beat);
      };
      if (part === 'bass') {
        const f = filter('lowpass', 200, 7), top = 260 + 2600 * open;
        f.frequency.setValueAtTime(top, t); f.frequency.exponentialRampToValueAtTime(180, t + secs * 1.4);
        osc('sawtooth', hz(note), -5).connect(f); osc('sawtooth', hz(note), 6).connect(f);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(loud, t + 0.004); g.setValueAtTime(loud, end - 0.02); g.linearRampToValueAtTime(0, end + 0.03);
        f.connect(gain).connect(before);
      } else if (part === 'lead' || part === 'softlead') {
        const soft = part === 'softlead', f = filter('lowpass', soft ? 1300 : 2600, soft ? 1 : 3), from = last || hz(note);
        const voices = soft ? [osc('triangle', hz(note)), osc('sawtooth', hz(note), 7)] : [osc('sawtooth', hz(note), -7), osc('square', hz(note), 7)];
        const lfo = watch(audio.createOscillator()), depth = audio.createGain();
        lfo.frequency.value = 5.8; depth.gain.setValueAtTime(0, t + 0.12); depth.gain.linearRampToValueAtTime(14, t + 0.4);
        lfo.start(t); lfo.stop(end + tail); lfo.connect(depth);
        for (const v of voices) { v.frequency.setValueAtTime(from, t); v.frequency.exponentialRampToValueAtTime(hz(note), t + 0.045); depth.connect(v.detune); v.connect(f); }
        last = hz(note);
        if (!soft) { f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(1700, t + 0.25); }
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(loud, t + (soft ? 0.05 : 0.008)); g.linearRampToValueAtTime(loud * 0.7, t + 0.15);
        g.setValueAtTime(loud * 0.7, Math.max(t + 0.15, end - 0.03)); g.linearRampToValueAtTime(0, Math.max(t + 0.15, end) + (soft ? 0.25 : 0.06));
        f.connect(gain).connect(soft ? mix : before); gain.connect(send);
      } else if (part === 'sub') {
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(loud, t + 0.012); g.setValueAtTime(loud, end - 0.03); g.linearRampToValueAtTime(0, end);
        osc('sine', hz(note)).connect(gain); osc('triangle', hz(note + 12)).connect(gain); gain.connect(mix);
      } else if (part === 'bite') { // the part of the bass that a phone speaker can play
        const f = filter('bandpass', 750, 0.7);
        osc('square', hz(note), 4).connect(f);
        g.setValueAtTime(loud, t); g.linearRampToValueAtTime(0, end);
        f.connect(gain).connect(mix);
      } else if (part === 'reply') { // the bright synth that answers the lead
        const f = filter('lowpass', 5200, 2);
        f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(1500, end);
        osc('square', hz(note), -4).connect(f); osc('sawtooth', hz(note + 12), 4).connect(f); decay();
        f.connect(gain).connect(mix); gain.connect(send);
      } else if (part === 'tom') {
        const o = osc('sine', hz(note) * 1.8);
        o.frequency.setValueAtTime(hz(note) * 1.8, t); o.frequency.exponentialRampToValueAtTime(hz(note) * 0.8, end);
        decay(); o.connect(gain).connect(beat);
      } else if (part === 'pad') { // three detuned saws, the string machine
        const f = filter('lowpass', 1900);
        for (const c of [-11, 0, 12]) osc('sawtooth', hz(note), c).connect(f);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(loud, t + 0.18); g.setValueAtTime(loud, end - 0.05); g.linearRampToValueAtTime(0, end + 0.3);
        f.connect(gain).connect(mix);
      } else if (part === 'seq') {
        decay();
        osc('square', hz(note)).connect(filter('lowpass', 3000)).connect(gain).connect(mix); gain.connect(send);
      } else if (part === 'kick') {
        const o = osc('sine', 150);
        o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
        decay(); o.connect(gain).connect(beat);
        // The knock of the beater: a phone speaker can't play the deep part of the drum, but it can play this.
        const knock = osc('triangle', 1100), k = audio.createGain();
        outs.push(k);
        knock.frequency.setValueAtTime(1100, t); knock.frequency.exponentialRampToValueAtTime(260, t + 0.05);
        k.gain.setValueAtTime(loud * 1.3, t); k.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
        knock.connect(k).connect(beat);
        slap(2400, 1.6, 0.02);
      } else if (part === 'snare' || part === 'rim') {
        const o = osc('triangle', part === 'rim' ? 820 : 330);
        if (part === 'snare') o.frequency.exponentialRampToValueAtTime(185, t + 0.06);
        decay(); o.connect(gain).connect(beat);
        slap(part === 'rim' ? 2600 : 2800, part === 'rim' ? 0.8 : 1.5, part === 'rim' ? 0.02 : secs);
      } else { // everything made of noise
        const n = watch(audio.createBufferSource());
        n.buffer = hiss; n.loop = true;
        n.start(t, part === 'riser' ? 0 : 0.37); n.stop(end + 0.05);
        const f = part === 'clap' ? filter('bandpass', 1500, 1.2) : part === 'riser' ? filter('bandpass', 400, 2) : filter('highpass', part === 'crash' ? 4200 : 7500);
        if (part === 'riser') { f.frequency.exponentialRampToValueAtTime(7000, end); g.setValueAtTime(0.0001, t); g.exponentialRampToValueAtTime(loud, end); g.linearRampToValueAtTime(0, end + 0.04); }
        else if (part === 'clap') { for (const x of [0, 0.011, 0.022]) { g.setValueAtTime(loud, t + x); g.exponentialRampToValueAtTime(loud * 0.3, t + x + 0.01); } g.setValueAtTime(loud, t + 0.033); g.exponentialRampToValueAtTime(0.0001, end + 0.04); }
        else decay();
        n.connect(f).connect(gain).connect(beat);
      }
    },
  };
}
THEMES.neon = { arrangements: NEON_ARRANGEMENTS, bars: NEON.chords.length, intro: neonIntro, bar: neonBar, band: neonBand };
