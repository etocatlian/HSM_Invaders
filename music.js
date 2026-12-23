'use strict';
// The music, played by the browser from notes. No audio files. This is the first theme, Midnight Keys, in 8-bit style.
// The second one, Neon Relay, is in neon.js.
// Tune: eight steps a bar. '.' is a rest, '-' holds the note before it. '|' only marks the bars.
const THEME = {
  bpm: 116, swing: 0.16,
  chords: 'Am Am D D F G Am E  F G C Am F G E E'.split(/\s+/),
  tune: `A4 . C5 . E5 D5 C5 . | A4 . . E4 G4 . A4 . | F#5 . D5 . A4 C5 D5 . | F#5 E5 D5 . A4 - . .
    | A5 . F5 . C5 E5 F5 . | G5 . D5 . B4 D5 G5 . | E5 - C5 . A4 . C5 . | B4 . G#4 . E5 - . .
    | C6 - A5 . F5 . A5 . | B5 - G5 . D5 . G5 . | G5 . E5 . C5 E5 G5 . | A5 - E5 . C5 - . .
    | F5 . A5 . C6 . A5 . | D5 . G5 . B5 . G5 . | G#5 . B5 . E6 - D6 . | B5 . G#5 . E5 . . .`.replaceAll('|', ' ').trim().split(/\s+/),
};
// speed: against the theme's own tempo. up: semitones. lead, bass, arp and harmony are loudness.
const ARRANGEMENTS = {
  game: { speed: 1, lead: 0.022, duty: 0.25, bass: 0.05, arp: 0.0075, harmony: 0, echo: 0.2, up: 0, len: 0.8 },
  home: { speed: 0.76, lead: 0.02, duty: 0.5, bass: 0.034, arp: 0.009, harmony: 0, echo: 0.45, up: -12, len: 1.5, slow: true },
  scores: { speed: 1.06, lead: 0.02, duty: 0.25, bass: 0.052, arp: 0.007, harmony: 0.011, echo: 0.25, up: 2, len: 0.7, walk: true, intro: true },
};
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = n => NOTE[n[0]] + (n[1] === '#' ? 1 : 0) + 12 * (Number(n.at(-1)) + 1);
const chordTones = name => { const r = NOTE[name[0]] + (name[1] === '#' ? 1 : 0); return [r, r + (name.endsWith('m') ? 3 : 4), r + 7]; };
const stepTime = (a, quick) => 60 / (THEME.bpm * a.speed * quick) / 2;

// Notes are [part, start, seconds, midi note, loudness], with start counted from the start of the bar.
// A little "ta-da" that opens the high score screen, one bar long.
function fanfare(a) {
  const step = stepTime(a, 1), [root, third, fifth] = chordTones('Am').map(n => n + 60 + a.up), out = [];
  [root, third, fifth, root + 12].forEach((n, i) => out.push(['lead', i * step * 0.75, step * 0.7, n, a.lead]));
  for (const n of [third + 12, fifth + 12, root + 24]) out.push(['lead', step * 3, step * 3.4, n, a.lead * 0.6]);
  out.push(['bass', step * 3, step * 3, root - 12, a.bass]);
  return { notes: out, length: step * 8 };
}
// One bar of the theme. drums: with the drums. quick: tempo factor for a tense moment.
function playBar(bar, a, { drums, quick }) {
  const step = stepTime(a, quick), out = [], chord = chordTones(THEME.chords[bar]);
  const root = chord[0] + 36 + (chord[0] < 4 ? 12 : 0);
  for (let k = 0; k < 8; k++) {
    const s = bar * 8 + k, n = THEME.tune[s], at = (k + (k % 2 ? THEME.swing : 0)) * step;
    if (n !== '.' && n !== '-') {
      let hold = 1;
      while (THEME.tune[s + hold] === '-') hold++;
      const secs = (hold - 1 + a.len) * step;
      out.push(['lead', at, secs, midi(n) + a.up, a.lead]);
      if (a.harmony) { // the next chord note below the tune
        let h = midi(n) - 3;
        while (!chord.some(c => (h - c) % 12 === 0)) h--;
        out.push(['harmony', at, secs, h + a.up, a.harmony]);
      }
    }
    // Bass: a bounce between root and octave, a walk up the chord, or two slow notes.
    const up = Math.max(0, a.up);
    if (a.slow) { if (k % 4 === 0) out.push(['bass', at, step * 3.4, root + (k ? 7 : 0), a.bass]); }
    else if (a.walk) { if (k % 2 === 0) out.push(['bass', at, step, root + [0, chord[1] - chord[0], 7, 12][k / 2] + up, a.bass]); }
    else if (k % 2 === 0 || k === 7) out.push(['bass', at, step, root + (k === 7 ? 0 : [0, 12, 7, 12][k / 2]) + up, a.bass]);
    // Arpeggio: the chord sparkling behind the tune.
    if (a.slow) out.push(['arp', at, step * 1.2, chord[[0, 1, 2, 1][k % 4]] + 72, a.arp]);
    else for (let q = 0; q < 2; q++) out.push(['arp', at + q * step / 2, step * 0.4, chord[(s * 2 + q) % 3] + 72 + a.up, a.arp]);
    if (drums) {
      if (k === 0 || k === 4 || (k === 7 && bar % 2)) out.push(['kick', at, 0.11, 0, 0.055]);
      if (k === 2 || k === 6) out.push(['snare', at, 0.09, 0, 0.018]);
      out.push(['hat', at, 0.03, 0, k % 2 ? 0.009 : 0.005]);
    }
  }
  return { notes: out.sort((x, y) => x[1] - y[1]), length: step * 8 };
}

// The instruments. Everything goes through a soft filter so it stays behind the game's own sounds.
function makeBand(audio, output, { echo }) {
  const mix = audio.createGain(), soft = audio.createBiquadFilter();
  soft.type = 'lowpass'; soft.frequency.value = 4800;
  soft.connect(mix).connect(output); // the last stop, so a fade or a quieter moment covers the echo too
  const send = audio.createGain(), delay = audio.createDelay(1), back = audio.createGain();
  send.gain.value = echo; delay.delayTime.value = 0.27; back.gain.value = 0.32;
  send.connect(delay).connect(soft); delay.connect(back).connect(delay);
  const pulse = duty => { // a console-style pulse wave
    const n = 32, re = new Float32Array(n), im = new Float32Array(n);
    for (let i = 1; i < n; i++) re[i] = 2 * Math.sin(Math.PI * i * duty) / (Math.PI * i);
    return audio.createPeriodicWave(re, im, { disableNormalization: false });
  };
  const waves = {};
  const hiss = audio.createBuffer(1, audio.sampleRate * 0.2, audio.sampleRate), d = hiss.getChannelData(0);
  let seed = 1; // the consoles' own trick: noise from a shift register
  for (let i = 0; i < d.length; i++) { if (i % 3 === 0) seed = (seed >> 1) | (((seed ^ (seed >> 1)) & 1) << 14); d[i] = seed & 1 ? 1 : -1; }
  return {
    mix,
    play([part, , secs, note, loud], t, duty) {
      const gain = audio.createGain(), g = gain.gain;
      g.setValueAtTime(0, t);
      let src;
      if (part === 'snare' || part === 'hat') {
        src = audio.createBufferSource(); src.buffer = hiss;
        const f = audio.createBiquadFilter();
        f.type = part === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = part === 'hat' ? 6500 : 1900;
        src.connect(f).connect(gain);
        g.setValueAtTime(loud, t); g.exponentialRampToValueAtTime(0.0001, t + secs);
      } else {
        src = audio.createOscillator();
        if (part === 'kick') {
          src.type = 'triangle'; src.frequency.setValueAtTime(170, t); src.frequency.exponentialRampToValueAtTime(45, t + secs);
          g.setValueAtTime(loud, t); g.exponentialRampToValueAtTime(0.0001, t + secs);
        } else {
          const w = part === 'arp' ? 0.125 : duty;
          if (part === 'bass') src.type = 'triangle'; else src.setPeriodicWave(waves[w] ??= pulse(w));
          src.frequency.value = 440 * 2 ** ((note - 69) / 12);
          if (part === 'lead' && secs > 0.35) { // long notes get a little wobble
            const lfo = audio.createOscillator(), depth = audio.createGain();
            lfo.frequency.value = 5.5; depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(12, t + 0.3);
            lfo.connect(depth).connect(src.detune); lfo.start(t); lfo.stop(t + secs + 0.05);
          }
          g.linearRampToValueAtTime(loud, t + 0.006);
          g.linearRampToValueAtTime(loud * 0.6, t + Math.min(0.09, secs * 0.6));
          g.setValueAtTime(loud * 0.6, t + secs * 0.8);
          g.linearRampToValueAtTime(0, t + secs);
        }
        src.connect(gain);
      }
      gain.connect(soft);
      if (part === 'lead' || part === 'harmony') gain.connect(send);
      src.start(t); src.stop(t + secs + 0.02);
    },
  };
}

// What each theme needs to play. intro is the opening of the high score screen.
const THEMES = {
  keys: { arrangements: ARRANGEMENTS, bars: THEME.chords.length, intro: fanfare, bar: playBar, band: makeBand },
};

const MUSIC_VOLUME = 0.45, UNDER_VOICE = 0.12;
// The volume of a playing piece: sets it, and gives the ways to turn it down.
function musicLevel(audio, mix) {
  const level = mix.gain;
  level.value = MUSIC_VOLUME;
  return {
    duck(secs) { // steps back while the u.trust talks
      const t = audio.currentTime;
      level.setTargetAtTime(UNDER_VOICE, t, 0.06);
      level.setTargetAtTime(MUSIC_VOLUME, t + secs, 0.25);
    },
    stop() {
      const t = audio.currentTime;
      level.cancelScheduledValues(t);
      level.setTargetAtTime(0, t, 0.06);
      setTimeout(() => mix.disconnect(), 600);
    },
  };
}

// Plays one arrangement of a theme until stop(). feel() is asked before every bar: { drums, quick }. from: the first bar.
function playMusic(audio, output, theme, name, feel, from = 0) {
  const { arrangements, bars, ...play } = THEMES[theme], a = arrangements[name], band = play.band(audio, output, a);
  let queue = [], bar = a.intro ? -1 : from, next = audio.currentTime + 0.12;
  return {
    theme, name,
    get bar() { return Math.max(0, bar); },
    // Called on every frame. Notes are handed over just ahead of time, so nothing piles up while the page sleeps.
    tick() {
      const now = audio.currentTime;
      if (now > next + 0.5) { next = now + 0.05; queue = []; } // back from a long break
      if (next < now + 0.3) {
        const { notes, length } = bar < 0 ? play.intro(a) : play.bar(bar, a, feel());
        for (const n of notes) queue.push([next + n[1], n]);
        next += length;
        bar = (bar + 1) % bars;
      }
      while (queue.length && queue[0][0] < now + 0.2) {
        const [t, n] = queue.shift();
        if (t > now - 0.05) band.play(n, Math.max(t, now), a.duty);
      }
    },
    ...musicLevel(audio, band.mix),
  };
}
