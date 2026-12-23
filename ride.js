'use strict';
// Plays the Ride of the Valkyries, a clip made by tools/valkyries.py. It is large, so it is fetched only once music is wanted.
const RIDE_LOUD = 0.2; // brings it level with the other music
let rideClip; // a promise of the decoded sound
function loadRide(audio) {
  return rideClip ??= new Promise((done, fail) => {
    const script = document.createElement('script');
    script.src = 'valkyries.js';
    script.onload = done; script.onerror = fail;
    document.head.append(script);
  }).then(() => audio.decodeAudioData(Uint8Array.from(atob(VALKYRIES.clip), ch => ch.charCodeAt(0)).buffer))
    .catch(() => { rideClip = undefined; return null; }); // silence now, another try the next time music starts
}
// from: the bar to start at.
function playRide(audio, output, from) {
  const mix = audio.createGain(), trim = audio.createGain(), level = musicLevel(audio, mix);
  let stopped = false, source = null;
  trim.gain.value = RIDE_LOUD;
  trim.connect(mix).connect(output);
  loadRide(audio).then(sound => {
    if (!sound || stopped) return;
    source = audio.createBufferSource();
    source.buffer = sound;
    source.loop = true;
    [source.loopStart, source.loopEnd] = VALKYRIES.loop;
    source.connect(trim);
    source.start(audio.currentTime + 0.05, from * VALKYRIES.bar);
  });
  return {
    theme: 'valkyries', name: 'ride',
    tick() {},
    duck: level.duck,
    stop() { stopped = true; level.stop(); source?.stop(audio.currentTime + 0.5); },
  };
}
