'use strict';
// Wagner's Ride of the Valkyries (1856), the first 2:22 of the concert piece, as an Atari ST would play it: three square
// waves and nothing else. One plays the tune, one the galloping chords, one the bass. The tune follows the edition at
// flutetunes.com bar by bar. The other two voices are ours.
const RIDE = {
  length: 142, // seconds for all bars, about 100 beats a minute
  // One line a bar: its chord, then the tune as note@start:length. A bar has nine steps.
  score: `
    Bm
    Bm
    Bm
    Bm
    Bm
    Bm
    Bm
    Bm
    Bm
    Bm
    Bm
    Bm F#4@8:0.5
    Bm B4@0:1.5 F#4@1.5:0.5 B4@2:0.5 D5@3:3 B4@6:3
    Bm D5@0:1.5 B4@1.5:0.5 D5@2:0.5 F#5@3:3 D5@6:3
    D F#5@0:1.5 D5@1.5:0.5 F#5@2:0.5 A5@3:3 A4@6:3
    D D5@0:1.5 A4@1.5:0.5 D5@2:0.5 F#5@3:8
    D
    D
    D A4@8:1
    D D5@0:1.5 A4@1.5:0.5 D5@2:0.5 F#5@3:3 D5@6:3
    D F#5@0:1.5 D5@1.5:0.5 F#5@2:0.5 A5@3:3 F#5@6:3
    F#m A5@0:1.5 F#5@1.5:0.5 A5@2:0.5 C#6@3:3 C#5@6:3
    F# F#5@0:1.5 C#5@1.5:0.5 F#5@2:0.5 A#5@3:8
    F#
    F#
    F# F#4@8:0.5
    Em G4@0:1.5 E4@1.5:0.5 G4@2:0.5 B4@3:4 F#5@8:1
    Em G5@0:1.5 E5@1.5:0.5 G5@2:0.5 B5@3:4 F#4@8:1
    C G4@0:1.5 E4@1.5:0.5 G4@2:0.5 C5@3:3 F#4@6:3
    Bm B4@0:1.5 D5@1.5:0.5 F#5@2:0.5 B5@3:8
    Bm F#4@8:1
    Em G4@0:1.5 E4@1.5:0.5 G4@2:0.5 B4@3:4 F#5@8:1
    Em G5@0:1.5 E5@1.5:0.5 G5@2:1 B5@3:4 F#4@8:1
    F# G4@0:1.5 E4@1.5:0.5 G4@2:1 C#5@3:3 F#4@6:3
    B B4@0:1.5 D#5@1.5:0.5 F#5@2:0.5 B5@3:8
    B F#4@8:1
    Bm B4@0:1.5 F#4@1.5:0.5 B4@2:1 D5@3:3 B4@6:3
    Bm D5@0:1.5 B4@1.5:0.5 D5@2:1 F#5@3:3 D5@6:3
    D F#5@0:1.5 D5@1.5:0.5 F#5@2:1 A5@3:3 A4@6:3
    D D5@0:1.5 A4@1.5:0.5 D5@2:1 F#5@3:4 A4@8:1
    D D5@0:1.5 A4@1.5:0.5 D5@2:1 F#5@3:3 D5@6:3
    D F#5@0:1.5 D5@1.5:0.5 F#5@2:1 A5@3:3 F#5@6:3
    F#m A5@0:1.5 F#5@1.5:0.5 A5@2:1 C#6@3:3 C#5@6:3
    F# F#5@0:1.5 C#5@1.5:0.5 F#5@2:1 A#5@3:6
    G+ G5@0:1 D#5@1:1.5 G4@2.5:0.5 B4@3:4
    G+ G5@0:1 D#5@1:1.5 G4@2.5:0.5 B4@3:4 B4@8:0.5 B4@8.5:0.5
    Em E5@0:7 E5@8:0.5 E5@8.5:0.5
    C G5@0:7
    C G5@3:3 C5@6:2 C5@8:1
    C G5@3:4 C5@8:1
    D F#5@0:7 F#5@7:1 F#5@8:1
    D A5@0:6
    G+ G5@0:1 D#5@1:1.5 G4@2.5:0.5 B4@3:3 B5@6:1
    G+ G5@0:1 D#5@1:1.5 G4@2.5:0.5 B4@3:3 B5@6:1
    C G5@0:1 E5@1:1.5 G4@2.5:0.5 C5@3:3 C6@6:1
    C G5@0:1 E5@1:1.5 G4@2.5:0.5 C5@3:3 C6@6:1
    F# F#5@0:8
    F# F#4@8:1
    B B4@0:1.5 F#4@1.5:0.5 B4@2:0.5 D#5@3:3 B4@6:3
    B D#5@0:1.5 B4@1.5:0.5 D#5@2:0.5 F#5@3:3 D#5@6:3
    D#m F#5@0:1.5 D#5@1.5:0.5 F#5@2:0.5 A#5@3:3 A#4@6:3
    D#m D#5@0:1.5 A#4@1.5:0.5 D#5@2:0.5 F#5@3:4 A#4@8:1
    D#m D#5@0:1.5 A#4@1.5:0.5 D#5@2:0.5 F#5@3:3 D#5@6:3
    D#m F#5@0:1.5 D#5@1.5:0.5 F#5@2:0.5 A#5@3:3 F#5@6:3
    F# A#5@0:1.5 F#5@1.5:0.5 A#5@2:0.5 C#6@3:3 C#5@6:3
    F# F#5@0:1.5 C#5@1.5:0.5 F#5@2:0.5 A#5@3:4 F#4@8:1
    E G#4@0:1.5 E4@1.5:0.5 G#4@2:0.5 B4@3:4 F#5@8:0.5
    E G#5@0:1.5 E5@1.5:0.5 G#5@2:0.5 B5@3:4 F#4@8:0.5
    F# G#4@0:1.5 E4@1.5:0.5 G#4@2:0.5 C#5@3:3 F#4@6:3
    B B4@0:1.5 F#4@1.5:0.5 B4@2:0.5 D#5@3:4 F#4@8:0.5
    E G#4@0:1.5 E4@1.5:0.5 G#4@2:0.5 B4@3:4 F#5@8:0.5
    E G#5@0:1.5 E5@1.5:0.5 G#5@2:0.5 B5@3:4 F#4@8:0.5
    F# G#4@0:1.5 E4@1.5:0.5 G#4@2:0.5 C#5@3:3 F#4@6:3
    B B4@0:1.5 F#4@1.5:0.5 B4@2:0.5 D#5@3:1 B4@4.5:0.5 D#5@5:0.5 F#5@6:1 D#5@7.5:0.5 F#5@8:0.5
    B B5@0:4 A#5@4:1 G#5@5:1 F#5@6:1 E5@7:1 D#5@8:1
    B C#5@0:1 B4@1:1 A#4@2:1 G#4@3:1 F#4@4:1 E4@5:1 D#4@6:1 F#4@7:1 B4@8:1
    B B5@0:4 A#5@4:1 G#5@5:1 F#5@6:1 E5@7:1 D#5@8:1
    F# C#5@0:1 B4@1:1 A#4@2:1 G#4@3:1 F#4@4:1 E4@5:1 D#4@6:1 F#4@7:1 B4@8:1
    B B4@0:2 B5@3:2
  `.trim().split('\n').map(line => {
    const [chord, ...tune] = line.trim().split(' ');
    return { chord, tune: tune.map(n => { const [name, at, steps] = n.split(/[@:]/); return [midi(name), Number(at), Number(steps)]; }) };
  }),
};
const RIDE_VOICES = { tune: 0.05, chords: 0.024, bass: 0.034 };
const HORSE = [[0, 1.2], [1.5, 0.4], [2, 0.8]]; // long, short, medium: the gallop, on every beat of three steps

function rideBar(bar) {
  const step = RIDE.length / RIDE.score.length / 9, { chord, tune } = RIDE.score[bar], out = [];
  const add = (part, at, steps, note) => out.push([part, at * step, steps * step, note, RIDE_VOICES[part]]);
  const [root, third, fifth] = chord.endsWith('+') ? chordTones(chord.slice(0, -1)).map((n, i) => n + (i === 2)) : chordTones(chord);
  const low = root + (root < 4 ? 48 : 36), tones = [root, third, fifth].map(n => (n % 12) + (n % 12 < 6 ? 60 : 48)).sort((a, b) => a - b);
  for (const [note, at, steps] of tune) add('tune', at, steps - (steps > 1 ? 0.25 : 0.12), note);
  if (bar < 11) { // F sharp and G in turn, then a run up the scale into the next bar
    for (let k = 0; k < 12; k++) add('tune', k / 2, 0.45, k % 2 ? 79 : 78);
    [66, 67, 69, 71, 73, 74].forEach((note, k) => add('tune', 6 + k / 2, 0.45, note));
  }
  for (let beat = 0; beat < 3; beat++) {
    if (bar > 3) HORSE.forEach(([at, steps], k) => add('chords', beat * 3 + at, steps, tones[(beat + k) % 3]));
    if (bar > 7) add('bass', beat * 3, 2.4, low + (beat === 1 ? 7 : 0));
  }
  return { notes: out.sort((a, b) => a[1] - b[1]), length: step * 9 };
}

// The chip: plain square waves, straight to the speaker, their loudness in steps fifty times a second.
function rideBand(audio, output) {
  const mix = audio.createGain();
  mix.connect(output);
  return {
    mix,
    play([part, , secs, note, loud], t) {
      const osc = audio.createOscillator(), gain = audio.createGain(), g = gain.gain;
      osc.type = 'square';
      osc.frequency.value = 440 * 2 ** ((note - 69) / 12);
      g.setValueAtTime(0, t);
      const end = part === 'tune' ? 0.55 : 0.3; // what is left of a long note
      for (let k = 0; k * 0.02 < secs; k++) {
        const level = Math.round(15 * Math.max(end, 1 - k * (part === 'tune' ? 0.018 : 0.05))) / 15;
        g.setTargetAtTime(loud * level, t + k * 0.02, 0.0015);
        if (level === Math.round(15 * end) / 15) break;
      }
      g.setTargetAtTime(0, t + secs, 0.004);
      osc.connect(gain).connect(mix);
      osc.start(t); osc.stop(t + secs + 0.04);
      osc.onended = () => gain.disconnect();
    },
  };
}
THEMES.valkyries = { arrangements: { ride: {} }, bars: RIDE.score.length, bar: rideBar, band: rideBand };
