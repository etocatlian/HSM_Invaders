'use strict';
// The music of the chase on the home page: the galloping finale of Rossini's overture to William Tell (1829),
// arranged here for the 8-bit band in music.js. One section for each run of the chase, all equally long,
// with a full stop in between. Written in C and played in E, the key of the original, and slower than orchestras
// play it, so the chase is easy to follow. Two steps are one hoofbeat, eight steps are a bar.
const GALLOP = {
  bpm: 130, up: 4,
  pause: 0.8, // seconds of rest after every section
  loud: 2.1,  // brings it level with the other themes
  chords: 'C C C G C C G C',
  tune: `G4 G4 | G4 . G4 G4 G4 . G4 . | C5 . D5 . E5 . G4 G4 | G4 . G4 G4 C5 . E5 . | D5 . B4 . G4 . G4 G4
    | G4 . G4 G4 G4 . G4 . | C5 . D5 . E5 . C5 E5 | G5 - - - - F5 E5 D5 | C5 . E5 . C5 -`,
  sections: [
    { duty: 0.25, lead: 0.022, drums: 1 },             // the nShield: just the band
    { duty: 0.5, lead: 0.022, low: 0.008, drums: 1 },  // the Luna: rounder
    { duty: 0.25, lead: 0.021, low: 0.015, drums: 2 }, // the Marvell: heavier
    { // The u.trust's revenge: everyone plays, and the tune runs into the big ending.
      duty: 0.25, lead: 0.022, low: 0.012, high: 0.009, harmony: 0.011, drums: 3,
      chords: 'C C G C CGCG CGCG C C',
      tune: `G4 G4 | G4 . G4 G4 G4 . G4 . | C5 . D5 . E5 . C5 E5 | G5 - - - - F5 E5 D5 | C5 . E5 . C5 . G4 B4
        | C5 . B4 . C5 . B4 . | C5 . B4 . C5 . B4 B4 | C5 . C5 C5 E5 . C5 C5 | C5 - - - - -`,
    },
  ],
};
const PICKUP = 2; // steps before the first full bar

// One section as notes like in music.js, counted in seconds from its first note.
function gallopSection({ duty, lead, low = 0, high = 0, harmony = 0, drums, chords = GALLOP.chords, tune = GALLOP.tune }) {
  const step = 15 / GALLOP.bpm, up = GALLOP.up, notes = [], add = (part, k, steps, note, loud) => notes.push([part, k * step, steps * step, note, loud * GALLOP.loud]);
  const steps = tune.replaceAll('|', ' ').trim().split(/\s+/), bars = chords.split(' ');
  const end = steps.findLastIndex(name => name !== '-'); // the last note, a full stop for the whole band
  const chordAt = k => { // a bar holds one chord, or four single letters, one for each hoofbeat
    const bar = bars[Math.max(0, Math.floor((k - PICKUP) / 8))];
    return chordTones(bar.length === 4 ? bar[Math.floor(((k - PICKUP) % 8) / 2)] : bar);
  };
  steps.forEach((name, k) => {
    const chord = chordAt(k), beat = (k - PICKUP + 8) % 8, ending = k >= end;
    if (name !== '.' && name !== '-') {
      let hold = 1;
      while (steps[k + hold] === '-') hold++;
      const n = midi(name), long = hold - (hold > 1 ? 0.15 : 0.22);
      add('lead', k, long, n + up, lead);
      if (low) add('harmony', k, long, n - 12 + up, low);
      if (high) add('harmony', k, long, n + 12 + up, high);
      if (harmony) { // the next chord note below the tune
        let h = n - 3;
        while (!chord.some(c => (h - c) % 12 === 0)) h--;
        add('harmony', k, long, h + up, harmony);
      }
    }
    if (k < PICKUP) { // a drum roll into the first bar
      if (drums > 1) for (const q of [0, 0.5]) add('snare', k + q, 0.5, 0, 0.014 + k * 0.004);
      return;
    }
    // Bass on the beat, the chord after it. Together they are the horse.
    if (beat % 4 === 0 && k <= end) {
      const root = chord[0] + 36 + (chord[0] < 4 ? 12 : 0) + up;
      add('bass', k, ending ? 3.5 : 1.7, root - (beat && !ending && drums < 3 ? 5 : 0), drums > 1 ? 0.06 : 0.05);
      add('kick', k, 1, 0, 0.055);
    } else if (beat % 4 === 2 && !ending) for (const c of chord) add('arp', k, 0.9, c + 60 + up, 0.0085);
    if (ending) {
      if (k === end) for (const c of chord) add('harmony', k, 3.5, c + 60 + up, 0.009);
      if (k === end) add('snare', k, 2, 0, 0.034);
    } else {
      if (beat % 4 === 2) add('snare', k, 0.9, 0, 0.024);
      if (beat % 4 === 3) add('snare', k, 0.6, 0, drums > 1 ? 0.015 : 0.009);
      if (drums > 2) add('hat', k, 0.4, 0, beat % 2 ? 0.006 : 0.01);
      else if (beat % 2 === 0) add('hat', k, 0.4, 0, 0.007);
    }
  });
  return { notes: notes.sort((a, b) => a[1] - b[1]), length: steps.length * step, duty };
}
const GALLOP_SECTIONS = GALLOP.sections.map(gallopSection);

// Plays along with the chase. where() says which run it is and how many seconds of it have passed.
function playGallop(audio, output, where) {
  const band = makeBand(audio, output, { echo: 0.12 });
  let run = -1, start = 0, at = 0;
  return {
    theme: 'gallop', name: 'chase',
    tick() {
      const now = audio.currentTime, { pass, clock } = where(), { notes, duty } = GALLOP_SECTIONS[pass % GALLOP_SECTIONS.length];
      const started = now - clock + 0.06;
      if (pass !== run) { run = pass; start = started; at = 0; }
      else if (Math.abs(started - start) > 0.1) start = started; // back in step after a hiccup
      for (; at < notes.length && start + notes[at][1] < now + 0.2; at++) {
        const t = start + notes[at][1];
        if (t > now - 0.05) band.play(notes[at], Math.max(t, now), duty);
      }
    },
    ...musicLevel(audio, band.mix),
  };
}
