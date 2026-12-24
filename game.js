'use strict';
// HSM Invaders: plain canvas, no build step, no dependencies.

const $ = id => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touchFirst = matchMedia('(pointer: coarse)').matches;

const BLUE = '#1d62b5';
const CHSMS = 31;           // lives, shown as three diamonds worth 11, 10 and 10
// How full each diamond is, left to right. They drain from the right.
const diamonds = n => [n / 11, (n - 11) / 10, (n - 21) / 10].map(f => clamp(f, 0, 1));

// pace: enemy speed. fire: how often they shoot. dive: how often they dive. aim: how well they aim, from 0 to 1.
// ahead: how many waves further on the first wave feels. entry: how fast the fleet flies in. eager: it attacks while it does.
// cost: how many cHSMs a hit takes. grace: seconds of safety after it.
// phone: a narrow phone has a smaller fleet and less room to dodge, so it has its own settings. fire: share of the
// fire, rows: extra rows, fan: extra cards per throw of the rack, charge: how much longer Zeroize takes to charge.
const LEVELS = {
  easy: { pace: 0.75, fire: 0.6, dive: 0.4, aim: 0, ahead: 0, entry: 1, eager: false, cost: 1, grace: 2, phone: { fire: 0.6, rows: 0, fan: 0, charge: 1 } },
  medium: { pace: 1.15, fire: 1.7, dive: 1.6, aim: 0.3, ahead: 2, entry: 1.3, eager: true, cost: 2, grace: 2, phone: { fire: 1.3, rows: 1, fan: 0, charge: 1.5 } },
  hard: { pace: 1.6, fire: 3, dive: 3.5, aim: 0.8, ahead: 5, entry: 2, eager: true, cost: 3, grace: 1.3, phone: { fire: 2.2, rows: 2, fan: 1, charge: 2.5 } },
};
// How many kills charge Zeroize. Phone fleets are small, so there the harder levels ask for more.
const fullCharge = () => Math.round(layout.zeroize * (layout.calm ? LEVELS[state.level].phone.charge : 1));
const heat = () => state.wave + LEVELS[state.level].ahead; // what the enemies' speed and fire go by
const BOSS_EVERY = 5;

// Each face matches its maker's main colour. The Luna's blue is a touch lighter so the frown stands out.
const MAKERS = {
  nshield: { hits: 1, points: 50, face: '#d9f0e4', spark: '#8d979e' },
  luna: { hits: 2, points: 100, face: '#4a6ef5', spark: '#2443c4' },
};

// The Marvell card crosses above the fleet from right to left. The crossing takes the same time
// on every screen, so it glides slower on a narrow phone. It pays 10 times as much as a Luna.
const MARVELL = { crossing: 7, again: [2, 4], hits: 3, face: '#e8855c', points: 10 * MAKERS.luna.points, spark: '#e8855c' };
// Its chips blow up at a random height in the lower half of the field. They flash for the last moments before.
// reach: how far the blast goes from the chip's center, in chip sizes, by level.
const BOOM = {
  chip: 22, warn: 0.6, grow: 0.12, hurts: 0.25, lasts: 0.75,
  shades: ['#f0883f', '#f6b283', '#fbd9c0'], // the same orange for each level on How to play
  reach: { phone: { easy: 1, medium: 2, hard: 3 }, wide: { easy: 2, medium: 3, hard: 4 } },
};
const boomReach = (level = state.level) => BOOM.chip * BOOM.reach[layout === LAYOUTS.phone ? 'phone' : 'wide'][level];
// Lunas aim, so they fire less: this share of the turns they get.
const LUNA_FIRE = 0.5;

// The Utimaco Marketing Distortion Field: seconds of full power, and seconds to recharge.
const FIELD = { drain: 8, refill: 18, rx: 94, ry: 80 };
const BUZZWORDS = ['Market leading!', 'Future proof!', 'Best in class!', 'Synergy!', 'Next generation!', 'Paradigm shift!', 'Award winning!', 'Seamless!'];

// time: how long a bonus works, in seconds. every: seconds between shots. Every bonus has a color of its own.
const PICKUPS = {
  tenant: { label: 'Multi-tenant', color: '#1d62b5', time: 9 },
  tps: { label: '5K TPS', color: '#0c7f86', time: 9, every: 0.13 },
  tps40: { label: '40K TPS', color: '#c25400', time: 5, every: 0.025 },
  fips: { label: 'FIPS', color: '#10202c', time: 5 },
  sdk: { label: 'SDK', color: '#8a7400', time: 10 },
  compact: { label: 'Compact', color: '#56656f', time: 10 },
  flare: { label: 'Simulator', color: '#6b3fc9', time: 0 },
  pqc: { label: 'PQC shield', color: '#a33b76', time: 0 },
  spare: { label: 'Upgrade cHSMs', color: '#237a3b', time: 0, gives: 3 },
};
const WIDE = 124; // the u.trust, in game units. Compact halves it.
const TIMED = Object.keys(PICKUPS).filter(k => PICKUPS[k].time);
// The FIPS laser: its width, and how often it bites into a full rack.
const LASER = { w: 16, bite: 0.05 };
// Flares rise from the u.trust, hang in the air and draw in every key.
const FLARES = { count: 7, lasts: 4, pull: 480, size: 16 };

// Field size in game units. It follows the screen's shape and is fixed during a run.
let W = 960, H = 600, scale = 1, backdrop = null;
// Desktops and tablets keep a strip at the left for the two round power buttons. It looks like the rest of the
// field and the u.trust can move into it, below the buttons, but the fleet stays out of it. STRIP is in screen pixels, EDGE in game units.
const STRIP = 120;
let EDGE = 0;

// Desktops play on a wide field, phones on a tall one with bigger, fewer units. Tablets follow
// the way they are held. Adding #phone or #desktop to the address previews either layout.
// zeroize is the number of kills that charge the blast. calm marks a field too narrow to dodge full
// fire: the fleet shoots less there, and the rack drops one or two cards with a gap to slip through.
const LAYOUTS = {
  desktop: { cols: () => (W >= 940 ? 7 : 6), pitch: 120, zeroize: 18, field: a => [Math.round(clamp(600 * a, 800, 1200)), 600] },
  tablet: { cols: () => 4, pitch: 114, zeroize: 14, field: a => [540, Math.round(clamp(540 / a, 700, 900))] },
  phone: { cols: () => 2, pitch: 0, unit: 1.2, zeroize: 10, calm: true, field: a => [400, Math.round(clamp(400 / a, 540, 900))] },
};
let layout = LAYOUTS.desktop;

function detectLayout(aspect) {
  const forced = location.hash.slice(1);
  if (forced === 'phone' || forced === 'desktop') return LAYOUTS[forced];
  if (!touchFirst) return LAYOUTS.desktop;
  if (Math.min(screen.width, screen.height) < 600) return LAYOUTS.phone;
  return aspect < 1 ? LAYOUTS.tablet : LAYOUTS.desktop;
}

const state = { mode: 'title', time: 0, wave: 1, score: 0, racks: 0, best: 0, level: 'medium' };
const input = { left: false, right: false, fire: false, pointerX: null };

// Each level keeps its own best score. Medium uses the key from before levels existed.
const bestKey = () => (state.level === 'medium' ? 'hsm-invaders-best' : `hsm-invaders-best-${state.level}`);
function load(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function save(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
}
// The ten highest scores on this device, best first. Names never leave the browser.
const TOP = 10;
function loadScores() {
  try {
    const list = JSON.parse(load('hsm-invaders-scores'));
    return Array.isArray(list) ? list.filter(s => s && s.score > 0).slice(0, TOP) : [];
  } catch { return []; }
}
// Adds a finished run and returns its entry, or null if it didn't make the list.
function addHighScore(run, list) {
  if (!run.score) return null;
  const entry = { name: state.name || '', score: run.score, racks: run.racks, wave: run.wave, level: run.level, date: new Date().toISOString() };
  const at = list.findIndex(s => s.score < entry.score);
  list.splice(at < 0 ? list.length : at, 0, entry);
  list.length = Math.min(list.length, TOP);
  save('hsm-invaders-scores', JSON.stringify(list));
  return list.includes(entry) ? entry : null;
}
// The high score screen fills the window, after a game ('over') and from the start page ('scores').
// Pressing anywhere closes it, but not at once: players are often still tapping when a game ends.
let openedAt = 0;
function openScores(mode, title, text) {
  state.mode = mode;
  document.body.classList.add('full');
  document.body.classList.remove('ready');
  showPanel(title, text, 'Play', false);
  startDemo();
  openedAt = performance.now();
  setTimeout(() => { if (state.mode === mode) document.body.classList.add('ready'); }, mode === 'over' ? 1500 : 0);
}
const scoresOpen = () => state.mode === 'over' || state.mode === 'scores';
// Behind the scores a small battle goes on by itself.
function startDemo() {
  fit(true);
  resetWorld();
  startWave(1);
  state.banner = '';
  if (calm) for (let i = 0; i < 240; i++) update(STEP); // a settled still
}
function closeScores(calmFor) {
  if (state.mode === 'over' && performance.now() - openedAt < calmFor) return;
  document.body.classList.remove('ready');
  document.activeElement?.blur();
  showTitle();
}
function showScores(list, mine) {
  $('none').hidden = list.length > 0;
  $('scores').tBodies[0].replaceChildren(...list.map((s, i) => {
    const row = document.createElement('tr');
    const cell = text => { const td = row.insertCell(); td.textContent = text; return td; };
    cell(i + 1);
    const name = cell(s === mine ? '' : s.name || 'No name');
    const score = cell(Number(s.score).toLocaleString());
    if (Number.isInteger(s.racks)) { // scores from before the count have none
      const racks = document.createElement('small');
      racks.textContent = `${plural(s.racks, 'rack')} replaced`;
      score.append(racks);
    }
    const day = new Date(s.date);
    cell(isNaN(day) ? '' : day.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }));
    if (s === mine) { // the new entry: filled with the name from the start page, and pressing it edits it
      row.className = 'mine';
      const box = $('name').cloneNode();
      box.id = 'myName';
      box.value = s.name;
      box.enterKeyHint = 'done';
      box.addEventListener('input', () => {
        $('name').value = box.value;
        setName(box.value);
        s.name = state.name;
        save('hsm-invaders-scores', JSON.stringify(list));
      });
      name.append(box);
    }
    return row;
  }));
}

function saveBest() {
  if (state.score <= state.best) return;
  state.best = state.score;
  save(bestKey(), String(state.best));
}
function setLevel(name) {
  state.level = LEVELS[name] ? name : 'medium';
  state.best = Number(load(bestKey())) || 0;
  save('hsm-invaders-level', state.level);
  const choice = document.querySelector(`#levels input[value=${state.level}]`);
  choice.checked = true;
  $('mood').innerHTML = choice.nextElementSibling.outerHTML; // our own inline SVG
  $('mood').setAttribute('aria-label', `Level: ${state.level}`);
}

/* ---------- Setup ---------- */

function resetWorld() {
  Object.assign(state, {
    enemies: [], shots: [], cards: [], booms: [], flares: [], pickups: [], sparks: [], floats: [], boss: null, refit: null, wrecks: [], cheer: null, marvell: null, marvellIn: 0, marvellAt: 0, marvellHp: 0, shards: [], rubble: 0,
    group: { x: 0, y: 0, phase: 0, amp: 0, total: 1 },
    player: { x: W / 2, y: H - 42, w: WIDE, h: 30, cool: 0, safe: 0, chsms: CHSMS, shield: false, beat: 0, bite: 0, ...Object.fromEntries(TIMED.map(k => [k, 0])) },
    field: false, energy: 1, buzz: 0, charge: 0, sinceDrop: 0, shake: 0, blast: 0, banner: '', bannerTime: 0, nextWave: 0,
  });
}

// Each formation decides which cells of a c-by-r grid hold a unit.
// Phones fit two units per row, so there `pair` gives each row's [spacing, sideways shift].
const FORMATIONS = [
  { rows: 3, has: () => true, pair: r => [140, r % 2 ? 18 : -18] },
  { rows: 4, has: (c, r, mid) => Math.abs(c - mid) >= r - 1.6 && Math.abs(c - mid) <= r + 1.6, pair: r => [132 + r * 16, 0] },
  { rows: 5, has: (c, r) => (c + r) % 2 === 0, pair: r => [138, (r - 1.5) * 14] },
  { rows: 5, has: (c, r, mid) => Math.abs(c - mid) + Math.abs(r - 2) * 1.2 <= mid + 0.5, pair: r => [132 + Math.abs(r - 2) * 24, 0] },
];

function startWave(n) {
  state.wave = n;
  state.enemies = [];
  clearAir();
  state.boss = state.refit = null;
  state.marvell = null;
  state.marvellHp = 0; // hits the wave's card still needs, none in a rack wave
  const p = state.player;
  if (n % BOSS_EVERY === 0) {
    const hp = 45 + (n / BOSS_EVERY - 1) * 20;
    state.boss = { x: W / 2, y: -140, w: 128, h: 172, hp, max: hp, t: 0, fire: 2, flash: 0 };
    say('Fully loaded rack');
    return;
  }
  const f = FORMATIONS[(n - 1 - Math.floor(n / BOSS_EVERY)) % FORMATIONS.length];
  const cols = layout.cols(), pitch = layout.pitch;
  const mid = (cols - 1) / 2;
  const size = layout.unit || 1, paired = cols === 2;
  const base = paired ? Math.max(4, f.rows) : f.rows;
  const room = Math.floor((H - 330) / (44 * size)) + 1; // rows that fit with some way left to sink
  const rows = paired ? Math.max(base, Math.min(base + LEVELS[state.level].phone.rows, room)) : base;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (!paired && !f.has(c, r, mid)) continue;
    const [gap, shift] = paired ? f.pair(r) : [pitch, f.rows === 3 && r % 2 && W >= 900 ? 20 : 0];
    const maker = (r + n) % 2 ? 'nshield' : 'luna';
    state.enemies.push({
      maker, hp: MAKERS[maker].hits, w: 104 * size, h: 30 * size, scale: size,
      hx: (c - mid) * gap + shift, hy: r * 44 * size,
      x: 0, y: -100, mode: 'rank', t: rand(0, 9), flash: 0,
    });
  }
  const reach = Math.max(...state.enemies.map(e => Math.abs(e.hx))) + 52 * size;
  // The card first comes at a random point between a third of the fleet gone and the last unit left.
  const third = Math.ceil(state.enemies.length / 3);
  state.marvellAt = state.enemies.length - third - Math.floor(Math.random() * (state.enemies.length - third)); // units left
  state.marvellIn = 0;
  state.marvellHp = MARVELL.hits;
  state.group = { x: W / 2, y: -rows * 44 * size, phase: 0, amp: Math.max(16, W / 2 - reach - 14), total: state.enemies.length };
  p.safe = Math.max(p.safe, 1);
  say(`Wave ${n}`);
}

function say(text) { state.banner = text; state.bannerTime = 1.8; }

function startGame() {
  if (held) addHighScore(held.state, loadScores()); // the waiting run ends here
  held = null;
  document.body.classList.remove('full');
  state.mode = 'play';
  fit(true);
  resetWorld();
  state.score = 0;
  state.racks = 0;
  startWave(1);
  hidePanel();
  sfx('start');
}

// The run waiting behind the home page, if any. The high scores play their demo in the same state,
// so the run is set aside whole: resetWorld replaces every array and object it holds.
let held = null;
function goHome() {
  if (state.mode === 'play' || state.mode === 'paused') {
    saveBest();
    held = { state: { ...state }, layout, W, H };
    showTitle();
  }
}
function resumeHeld() {
  const { name } = state; // may have been changed on the home page
  ({ layout, W, H } = held);
  setLevel(held.state.level);
  Object.assign(state, held.state, { name, mode: 'play' });
  held = null;
  document.body.classList.remove('full');
  placeControls();
  fit(false);
  hidePanel();
}

function showTitle() {
  if (state.mode !== 'title') Object.assign(chase, { pass: 0, clock: 0 });
  state.mode = 'title';
  document.body.classList.add('full'); // every page but the game itself takes the whole window
  fit(true);
  resetWorld();
  state.wave = 1;
  showPanel('HSM Invaders', 'The nShields and Lunas are leaving their racks. Slide your u.trust into place and answer with blue diamonds.', held ? 'Resume' : 'Play', false);
}

/* ---------- Simulation ---------- */

function update(dt) {
  state.time += dt;
  const p = state.player;
  if (scoresOpen()) autopilot(p);
  movePlayer(p, dt);
  updateField(dt);
  moveGroup(dt);
  if (state.boss) moveBoss(state.boss, dt);
  if (state.refit) moveRefit(state.refit, dt);
  moveWrecks(dt);
  if (state.mode === 'play') moveMarvell(dt);
  if (state.cheer) updateCheer(state.cheer, dt);
  moveShots(dt);
  moveLaser(p, dt);
  moveFlares(dt);
  moveCards(p, dt);
  moveBooms(p, dt);
  movePickups(p, dt);
  moveShards(dt);

  for (const s of state.sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 260 * dt; s.life -= dt; }
  state.sparks = state.sparks.filter(s => s.life > 0);
  for (const f of state.floats) { f.y -= 34 * dt; f.life -= dt; }
  state.floats = state.floats.filter(f => f.life > 0);
  state.bannerTime -= dt;
  state.shake = Math.max(0, state.shake - dt * 2.5);
  state.blast = Math.max(0, state.blast - dt * 1.6);

  if (scoresOpen()) {
    if (state.enemies.length < 4) startWave(1 + Math.floor(Math.random() * 4)), state.banner = '';
    return;
  }
  if (!state.enemies.length && !state.boss && !refitting() && !state.marvellHp && !state.rubble) {
    if (!state.nextWave) {
      state.nextWave = greeting.hsm ? CHEER_TIME : 1.6;
      addScore(100 * state.wave);
      clearAir();
      if (greeting.hsm) {
        state.cheer = { ...nextCheer(), t: 0, mood: nextMood() };
        state.cheer.track = silentTrack(state.cheer.text);
        loadVoice(state.cheer);
      }
      sfx('clear');
    } else if ((state.nextWave -= dt) <= 0) {
      state.nextWave = 0;
      state.cheer = null;
      startWave(state.wave + 1);
    }
  }
}

// The u.trust that congratulates the player between waves. Every message is used once before any repeats.
const CHEER_TIME = 3.4;
let cheerBag = [];
function nextCheer() {
  if (!cheerBag.length) cheerBag = CHEERS.map((_, i) => i).sort(() => Math.random() - 0.5);
  const [text, clip] = CHEERS[cheerBag.pop()];
  return { text: withName(text), clip };
}
// "Well done!" becomes "Well done, Alex!" once a name is entered on the start page.
function withName(text) {
  return state.name ? text.replace(/!$/, () => `, ${state.name}!`) : text;
}
// The two switches on the start page: the friendly u.trust after each wave, and its voice. Both start off.
const greeting = { hsm: false, voice: false };
function setGreeting(key, on) {
  greeting[key] = on;
  save(`hsm-invaders-${key}`, on ? 'on' : 'off');
  $('hsm').setAttribute('aria-pressed', greeting.hsm);
  $('voice').setAttribute('aria-pressed', greeting.hsm && greeting.voice); // no u.trust, no voice
}
// The music button on the home page only turns the music on and off. It starts off. The game has its own button.
// The older themes (Foundry, Neon Relay and Midnight Keys, the keys of THEMES) can't be chosen any more, but still play if added here.
const SONGS = { off: 'off', valkyries: 'on' };
let song = 'off', lastSong = 'valkyries', playMusicOn = false;
function setSong(key) {
  song = key;
  if (key !== 'off') lastSong = key;
  save('hsm-invaders-music', key);
  const button = $('music'), label = `Music: ${SONGS[key]}`;
  button.dataset.song = key;
  button.setAttribute('aria-label', label);
  button.title = label;
  showPlayMusic();
}
// Music during a run has its own button, next to the sound effects. It starts off. With music off altogether it is off too.
const playMusicIsOn = () => playMusicOn && song !== 'off';
function setPlayMusic(on) {
  playMusicOn = on;
  save('hsm-invaders-play-music', on ? 'on' : 'off');
  if (on && song === 'off') setSong(lastSong); else showPlayMusic();
}
function togglePlayMusic() { setPlayMusic(!playMusicIsOn()); }
function showPlayMusic() {
  $('tune').querySelector('span').textContent = playMusicIsOn() ? 'Music on' : 'Music off';
  $('tune').setAttribute('aria-pressed', playMusicIsOn());
}
function setName(value) {
  state.name = value.replace(/\s+/g, ' ').trim();
  save('hsm-invaders-name', state.name);
}
function updateCheer(c, dt) {
  const before = c.t;
  c.t += dt;
  if (before < SPEAK_AT && c.t >= SPEAK_AT) { speak(c); $('live').textContent = c.text; }
}

function autopilot(p) {
  input.pointerX = W / 2 + Math.sin(state.time * 0.6) * W * 0.36;
  p.safe = 0;
}

function movePlayer(p, dt) {
  const speed = 430;
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir) { p.x += dir * speed * dt; input.pointerX = null; }
  else if (input.pointerX !== null) p.x += clamp(input.pointerX - p.x, -speed * 1.6 * dt, speed * 1.6 * dt);
  p.x = clamp(p.x, p.w / 2 + 4 - EDGE, W - p.w / 2 - 4);
  p.safe -= dt; p.cool -= dt;
  for (const k of TIMED) p[k] -= dt;
  p.w += clamp(WIDE / (p.compact > 0 ? 2 : 1) - p.w, -400 * dt, 400 * dt); // shrinks and grows back quickly, and so does what can be hit
  if (p.fips > 0) return; // the laser takes the place of the diamonds
  // 40K TPS fires by itself, without a pause.
  if ((input.fire || p.tps40 > 0 || scoresOpen()) && p.cool <= 0) {
    p.cool = scoresOpen() ? 0.55 : p.tps40 > 0 ? PICKUPS.tps40.every : p.tps > 0 ? PICKUPS.tps.every : 0.27;
    const muzzle = p.y - p.h / 2 - 8;
    for (const vx of p.tenant > 0 ? [-120, 0, 120] : [0]) state.shots.push({ x: p.x, y: muzzle, vx, vy: -620 });
    if (p.tps40 <= 0 || (p.beat = (p.beat + 1) % 4) === 0) sfx('fire');
  }
}

function moveGroup(dt) {
  const g = state.group, lv = LEVELS[state.level];
  const alive = state.enemies.length;
  if (!alive) return;
  const thin = 1 - alive / g.total;
  g.phase += dt * lv.pace * (0.55 + heat() * 0.03 + thin * 0.8);
  const top = scoresOpen() ? 40 : 96; // room for the Marvell card
  if (g.y < top) g.y = Math.min(top, g.y + 190 * lv.entry * dt);
  else if (state.mode === 'play') g.y += dt * lv.pace * (3.5 + heat() * 0.7) * (1 + thin * 2);
  g.x = W / 2 + Math.sin(g.phase) * g.amp;

  const p = state.player;
  let breached = false;
  for (const e of state.enemies) {
    e.t += dt; e.flash -= dt;
    const hx = g.x + e.hx, hy = g.y + e.hy + Math.sin(e.t * 2) * 3;
    // The fleet keeps sinking while a unit is away, so its place in the ranks counts, not where it is.
    if (e.mode !== 'dive' && hy > H - 105) breached = true;
    if (e.mode === 'rank') { e.x = hx; e.y = hy; }
    else if (e.mode === 'dive') {
      e.y += (170 + heat() * 8) * lv.pace * dt;
      e.x += clamp(p.x - e.x, -110, 110) * dt * 0.9 + Math.sin(e.t * 5) * 90 * dt;
      e.x = clamp(e.x, e.w / 2, W - e.w / 2);
      if (state.field && inField(e)) { damage(e, 9); buzz(e.x, e.y); }
      else if (hits(e, p)) { damage(e, 9); hurt(); }
      if (e.y > H + 30) { e.mode = 'return'; e.back = 0; e.fromX = e.x; }
    } else {
      // Glide home on a fixed timer: the place is moving, so chasing it might never catch up.
      e.back = Math.min(1, e.back + dt / 1.2);
      const k = e.back * e.back * (3 - 2 * e.back);
      e.x = e.fromX + (hx - e.fromX) * k;
      e.y = -40 + (hy + 40) * k;
      if (e.back === 1) e.mode = 'rank';
    }
  }
  state.enemies = state.enemies.filter(e => e.hp > 0);
  if (state.mode !== 'play' || (g.y < top && !lv.eager)) return;

  if (breached) { g.y = top; say('Rack breach'); hurt(true); }
  const rank = state.enemies.filter(e => e.mode === 'rank' && e.y > 10); // only those on screen
  if (!rank.length) return;
  if (Math.random() < dt * lv.fire * (layout.calm ? lv.phone.fire : 1) * (0.55 + heat() * 0.12)) {
    const e = rank[Math.floor(Math.random() * rank.length)];
    if (e.maker !== 'luna' || Math.random() < LUNA_FIRE) attack(e);
  }
  const divers = state.enemies.filter(e => e.mode !== 'rank').length;
  if (divers < 1 + heat() * lv.dive / 4 && Math.random() < dt * lv.dive * (0.08 + heat() * 0.035)) {
    const e = rank[Math.floor(Math.random() * rank.length)];
    e.mode = 'dive';
    sfx('dive');
  }
}

function moveBoss(b, dt) {
  b.t += dt; b.flash -= dt;
  b.y += (120 + Math.sin(b.t * 1.1) * 22 - b.y) * Math.min(1, dt * 1.6);
  b.x = W / 2 + Math.sin(b.t * 0.7) * (W / 2 - b.w / 2 - 16);
  if ((b.fire -= dt) > 0) return;
  const rage = 1 - b.hp / b.max, lv = LEVELS[state.level];
  b.fire = (1.5 - rage * 0.7) / lv.fire;
  let fan = 3 + Math.floor(rage * 3) + Math.floor(state.wave / 10), spread = 85;
  if (layout.calm) {
    b.fire = (1.7 - rage * 0.4) / Math.sqrt(lv.fire);
    fan = (rage > 0.5 ? 2 : 1) + lv.phone.fan;
    spread = 130;
  }
  for (let i = 0; i < fan; i++) throwCard(b.x, b.y + b.h / 2, (i - (fan - 1) / 2) * spread, 215 * lv.pace);
}

// Every regular wave has one Marvell card. If it gets away it comes back, with the hits it has
// already taken, and the wave goes on until it is shot down.
function moveMarvell(dt) {
  const m = state.marvell, alone = !state.enemies.length;
  if (!m) {
    if (state.boss || !state.marvellHp || state.enemies.length > state.marvellAt) return;
    if (alone) state.marvellIn = Math.min(state.marvellIn, 0.6);
    state.marvellIn -= dt;
    if (state.marvellIn > 0) return;
    if (alone) say('Get the Marvell!');
    state.marvell = { x: W + 70, y: 36, w: 128, h: 42, fire: 0.9, hp: state.marvellHp, t: 0, flash: 0 };
    sfx('glide');
    return;
  }
  m.flash -= dt; m.t += dt;
  m.x -= (W + 140) / MARVELL.crossing * dt;
  if (m.x < -70 - EDGE) { state.marvell = null; state.marvellIn = rand(...MARVELL.again); return; }
  const lv = LEVELS[state.level];
  if ((m.fire -= dt * lv.fire) > 0 || m.x < 20 || m.x > W - 20) return;
  m.fire = 1.3;
  const boom = rand(H / 2, H); // the height it blows up at
  state.cards.push({ kind: 'chip', boom, x: m.x, y: m.y + 26, vx: rand(-45, 45), vy: (190 + heat() * 8) * lv.pace, w: 17, h: 17, a: 0, va: 2 });
  sfx('card');
}

function hitMarvell(n) {
  const m = state.marvell, points = MARVELL.points;
  m.hp -= n; m.flash = 0.1;
  state.marvellHp = Math.max(0, m.hp);
  if (m.hp > 0) { burst(m.x, m.y, 4, '#fff'); sfx('hit'); return; }
  state.marvell = null;
  shatter(m);
  addScore(points);
  state.floats.push({ x: m.x, y: m.y + 8, text: `+${points.toLocaleString()}`, life: 1.6 });
  if (audio && soundOn) explode(audio, output, audio.currentTime);
}

// The card is cut into little triangles once, on a sheet. Each piece then flies off on its own.
const SHARD = { cols: 13, rows: 4, cell: 16, zoom: 3 };
let shardSheet = null;
function cutShards() {
  const { cols, rows, cell, zoom } = SHARD, left = -72, top = -27, cw = 140 / cols, ch = 54 / rows;
  const sheet = document.createElement('canvas'), c = sheet.getContext('2d'), pieces = [];
  sheet.width = cols * 2 * cell * zoom;
  sheet.height = rows * cell * zoom;
  c.scale(zoom, zoom);
  // Shared corners, pushed around a little, so that the pieces look broken and not cut.
  const corners = Array.from({ length: rows + 1 }, (_, y) => Array.from({ length: cols + 1 }, (_, x) =>
    [left + (x + (x % cols ? rand(-0.3, 0.3) : 0)) * cw, top + (y + (y % rows ? rand(-0.3, 0.3) : 0)) * ch]));
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) for (const half of [0, 1]) {
    const tri = half ? [corners[y][x + 1], corners[y + 1][x + 1], corners[y + 1][x]] : [corners[y][x], corners[y][x + 1], corners[y + 1][x]];
    const mx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, my = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
    const sx = (x * 2 + half) * cell, sy = y * cell;
    c.save();
    c.beginPath(); c.rect(sx, sy, cell, cell); c.clip();
    c.translate(sx + cell / 2 - mx, sy + cell / 2 - my);
    c.beginPath(); tri.forEach(([a, b]) => c.lineTo(a, b)); c.clip();
    drawMarvell(c, { x: 0, y: 0, hp: 1, t: 1, look: 0, flash: 0 });
    c.restore();
    pieces.push({ sx: sx * zoom, sy: sy * zoom, dx: mx, dy: my });
  }
  shardSheet = { sheet, pieces };
}
function shatter(m) {
  if (!shardSheet) cutShards();
  const push = calm ? 0.35 : 1;
  for (const s of shardSheet.pieces) {
    const a = Math.atan2(s.dy * 2.6, s.dx) + rand(-0.5, 0.5), v = rand(100, 520) * push;
    state.shards.push({ ...s, x: m.x + s.dx, y: m.y + s.dy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40 * push, a: 0, va: rand(-11, 11) * push, life: rand(1, 1.8), size: rand(0.9, 1.35) });
  }
  burst(m.x, m.y, 16, MARVELL.spark);
  burst(m.x, m.y, 12, '#f2c14b');
  state.shake = Math.max(state.shake, 0.7);
  state.blastAt = { x: m.x, y: m.y };
  state.rubble = 1.1; // the wave ends once the pieces have had their moment
}
function moveShards(dt) {
  state.rubble = Math.max(0, state.rubble - dt);
  for (const s of state.shards) {
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.vy += 300 * dt; s.a += s.va * dt; s.life -= dt;
  }
  state.shards = state.shards.filter(s => s.life > 0);
}
function drawShards(c) {
  const px = SHARD.cell * SHARD.zoom;
  for (const s of state.shards) {
    c.save();
    c.globalAlpha = Math.min(1, s.life * 2.5);
    c.translate(s.x, s.y); c.rotate(s.a); c.scale(s.size, s.size);
    c.drawImage(shardSheet.sheet, s.sx, s.sy, px, px, -SHARD.cell / 2, -SHARD.cell / 2, SHARD.cell, SHARD.cell);
    c.restore();
  }
  // A quick bright ring at the heart of the blast.
  const k = 1 - (state.rubble - 0.8) / 0.3;
  if (state.shards.length && k >= 0 && k < 1) {
    const cx = state.blastAt.x, cy = state.blastAt.y;
    c.globalAlpha = (1 - k) * 0.9;
    disc(c, cx, cy, 20 + k * 70, '#fff3d6');
    c.globalAlpha = 1;
  }
}

// nShields throw tumbling smart cards. Lunas drop PED keys, faster and aimed at the player.
// On the harder levels both aim better: they throw towards where the player is standing.
function attack(e) {
  const { pace, aim } = LEVELS[state.level], speed = (190 + heat() * 8) * pace, key = e.maker === 'luna';
  const vy = key ? speed * 1.2 : speed, off = state.player.x - e.x;
  const exact = off * vy / Math.max(120, state.player.y - e.y);
  const loose = key ? clamp(off * 0.22, -60, 60) : rand(-30, 30);
  const vx = clamp(loose + (exact - loose) * aim, -170, 170);
  if (!key) { throwCard(e.x + 8, e.y + 18, vx, vy); return; }
  state.cards.push({ kind: 'key', x: e.x, y: e.y + 18, vx, vy, w: 11, h: 24, a: 0, va: 0 });
  sfx('card');
}

function throwCard(x, y, vx, vy) {
  state.cards.push({ kind: 'card', x, y, vx, vy, w: 14, h: 20, a: rand(0, TAU), va: rand(-4, 4) });
  sfx('card');
}

function toggleField() {
  if (state.mode !== 'play') return;
  if (!state.field && state.energy < 0.15) return; // needs a little charge to start
  state.field = !state.field;
  sfx(state.field ? 'fieldOn' : 'fieldOff');
}

function updateField(dt) {
  state.buzz -= dt;
  state.energy = clamp(state.energy + (state.field ? -dt / FIELD.drain : dt / FIELD.refill), 0, 1);
  if (state.field && state.energy === 0) { state.field = false; sfx('fieldOff'); }
}

const inField = t => ((t.x - state.player.x) / (FIELD.rx + (t.w > 50 ? 40 : 6))) ** 2 + ((t.y - state.player.y) / (FIELD.ry + 8)) ** 2 < 1;

function buzz(x, y) {
  burst(x, y, 7, '#4fb4ff');
  sfx('zap');
  if (state.buzz > 0) return;
  state.buzz = 0.7;
  state.floats.push({ x, y: y - 24, text: BUZZWORDS[Math.floor(Math.random() * BUZZWORDS.length)], life: 1.1 });
}

const hits = (a, b) => Math.abs(a.x - b.x) * 2 < (a.w || 12) + (b.w || 12) && Math.abs(a.y - b.y) * 2 < (a.h || 16) + (b.h || 16);

function moveShots(dt) {
  for (const s of state.shots) {
    s.x += s.vx * dt; s.y += s.vy * dt;
    const e = state.enemies.find(t => t.hp > 0 && hits(s, t));
    if (e) { s.gone = true; damage(e, 1); continue; }
    if (state.marvell && hits(s, state.marvell)) { s.gone = true; hitMarvell(1); continue; }
    const b = state.boss;
    if (b && hits(s, b)) { s.gone = true; hitBoss(b, 1, s.x, s.y); }
  }
  state.shots = state.shots.filter(s => !s.gone && s.y > -20 && s.x > -20 - EDGE && s.x < W + 20);
  state.enemies = state.enemies.filter(e => e.hp > 0);
}

// The FIPS laser reaches from the u.trust to the top and destroys all it touches, projectiles too.
function moveLaser(p, dt) {
  if (p.fips <= 0 || state.mode !== 'play') return;
  const top = p.y - p.h / 2, touches = t => t.y < top && Math.abs(t.x - p.x) * 2 < LASER.w + t.w;
  for (const c of state.cards) if (touches(c)) { c.gone = true; burst(c.x, c.y, 5, '#2ea8ff'); }
  state.cards = state.cards.filter(c => !c.gone);
  for (const e of state.enemies) if (e.hp > 0 && e.y + e.h / 2 > 0 && touches(e)) damage(e, 9);
  state.enemies = state.enemies.filter(e => e.hp > 0);
  if (state.marvell && touches(state.marvell)) hitMarvell(MARVELL.hits);
  p.bite -= dt;
  if (p.bite > 0) return;
  p.bite = LASER.bite;
  if (state.boss && touches(state.boss)) hitBoss(state.boss, 1, p.x, state.boss.y + state.boss.h / 2); // a full rack takes longer
}

function sendFlares(p) {
  const n = FLARES.count;
  for (let i = 0; i < n; i++) {
    const k = n > 1 ? i / (n - 1) * 2 - 1 : 0; // from left to right
    state.flares.push({ x: p.x, y: p.y - 20, toX: clamp(p.x + k * W * 0.42, 24, W - 24), toY: H * (0.42 + 0.14 * k * k), t: 0, w: FLARES.size, h: FLARES.size });
  }
  sfx('flare');
}
function popKey(c) {
  c.gone = true;
  burst(c.x, c.y, 12, '#c4182c');
  sfx('break');
}
function moveFlares(dt) {
  for (const f of state.flares) {
    f.t += dt;
    const ease = 1 - Math.exp(-3.2 * dt);
    f.x += (f.toX - f.x) * ease; f.y += (f.toY - f.y) * ease;
    if (!calm && Math.random() < dt * 14) state.sparks.push({ x: f.x, y: f.y, vx: rand(-40, 40), vy: rand(-20, 60), life: rand(0.25, 0.5), size: rand(2, 4), color: PICKUPS.flare.color });
  }
  state.flares = state.flares.filter(f => f.t < FLARES.lasts);
  const over = !state.flares.length; // keys still on their way when the last flare goes out blow up as well
  if (over && !state.cards.some(c => c.lured)) return;
  for (const c of state.cards) {
    if (c.kind !== 'key' || (over && !c.lured)) continue;
    if (over) { popKey(c); continue; }
    const f = state.flares.reduce((a, b) => (Math.hypot(a.x - c.x, a.y - c.y) < Math.hypot(b.x - c.x, b.y - c.y) ? a : b));
    const dx = f.x - c.x, dy = f.y - c.y, far = Math.hypot(dx, dy) || 1, turn = 1 - Math.exp(-7 * dt);
    c.lured = true; // it no longer goes for the u.trust
    c.vx += (dx / far * FLARES.pull - c.vx) * turn; c.vy += (dy / far * FLARES.pull - c.vy) * turn;
    c.a = Math.atan2(-c.vx, c.vy);
    if (far <= FLARES.size) popKey(c);
  }
  state.cards = state.cards.filter(c => !c.gone);
}

function damage(e, n) {
  e.hp -= n; e.flash = 0.1;
  if (e.hp > 0) { burst(e.x, e.y, 4, '#fff'); sfx('hit'); return; }
  burst(e.x, e.y, 14, MAKERS[e.maker].spark);
  sfx('break');
  if (state.mode !== 'play') return;
  state.charge = Math.min(fullCharge(), state.charge + 1);
  const points = MAKERS[e.maker].points * (e.mode === 'dive' ? 2 : 1);
  addScore(points);
  state.floats.push({ x: e.x, y: e.y, text: `+${points}`, life: 0.8 });
  state.sinceDrop++;
  if (state.sinceDrop > 11 || Math.random() < 0.05) {
    state.sinceDrop = 0;
    const kinds = Object.keys(PICKUPS).filter(k => k !== 'spare' || state.player.chsms < CHSMS);
    state.pickups.push({ x: e.x, y: e.y, w: 34, h: 34, kind: kinds[Math.floor(Math.random() * kinds.length)] });
  }
}

function hitBoss(b, n, x, y) {
  const units = unitsLeft(b);
  b.hp -= n; b.flash = 0.06;
  for (let i = units - 1; i >= unitsLeft(b); i--) knockOut(b, i);
  burst(x, y, 4, '#fff');
  sfx('hit');
  if (b.hp > 0) return;
  for (let i = 0; i < 6; i++) burst(b.x + rand(-55, 55), b.y + rand(-80, 80), 14, i % 2 ? MAKERS.luna.spark : MAKERS.nshield.spark);
  addScore(2500);
  state.floats.push({ x: b.x, y: b.y, text: '+2500', life: 1.6 });
  state.boss = null;
  startRefit(b);
  clearAir();
  state.shake = 1;
  if (state.player.chsms < CHSMS) state.player.chsms++;
  sfx('zeroize');
}

// A beaten rack is refitted before it leaves. Its slots are empty by then, and five u.trust HSMs take off from the player,
// one after the other, and slam into the empty slots from the bottom up. All times are in seconds.
const REFIT = { first: 0.7, every: 0.6, flight: 0.65, cheer: 0.25, stay: 2, leave: 0.6 };
const SLOTS = 5, slotY = i => -58 + i * 29;
const SCALE = [0, 4, 7, 12, 16]; // each one lands on a higher note
const landing = i => REFIT.first + i * REFIT.every + REFIT.flight;
const refitDone = landing(SLOTS - 1) + REFIT.cheer, refitLeaves = refitDone + REFIT.stay;
const refitting = () => state.refit && state.refit.t < refitLeaves; // the wave goes on until the rack rolls away
function startRefit(b) {
  state.refit = {
    x: b.x, y: b.y, t: 0, sent: 0, seated: 0, jolt: 0, from: [],
  };
}
// Units left in a rack. They are shot out of it one at a time, from the bottom up.
const unitsLeft = b => Math.ceil(Math.max(0, b.hp) / b.max * SLOTS);
function knockOut(b, i) {
  const side = i % 2 ? 1 : -1, maker = rackMaker(i), y = b.y + slotY(i);
  state.wrecks.push({ x: b.x, y, maker, off: true, t: 0, flash: 0, scale: 0.94, vx: side * rand(90, 170), vy: rand(-190, -90), a: 0, va: side * rand(1.5, 3.5), life: 1.4 });
  burst(b.x, y, 14, MAKERS[maker].spark);
  sfx('break');
}
function moveWrecks(dt) {
  for (const w of state.wrecks) { w.x += w.vx * dt; w.y += w.vy * dt; w.vy += 620 * dt; w.a += w.va * dt; w.life -= dt; }
  state.wrecks = state.wrecks.filter(w => w.life > 0);
}
function drawWreck(c, w) {
  c.save();
  c.globalAlpha = Math.min(1, w.life * 1.6);
  c.translate(w.x, w.y); c.rotate(calm ? 0 : w.a);
  drawEnemy(c, { ...w, x: 0, y: 0 });
  c.restore();
}
function moveRefit(f, dt) {
  f.t += dt;
  f.jolt = Math.max(0, f.jolt - dt * 7);
  f.x += (W / 2 - f.x) * Math.min(1, dt * 4);
  if (f.t < refitLeaves) f.y += (122 - f.y) * Math.min(1, dt * 4); else f.y -= dt * 340 / REFIT.leave;
  if (f.sent < SLOTS && f.t >= landing(f.sent) - REFIT.flight) {
    f.from.push({ x: state.player.x, y: state.player.y - 14 });
    f.sent++;
    sfx('launch', 1 + f.sent * 0.1);
  }
  if (f.seated < SLOTS && f.t >= landing(f.seated)) {
    const y = f.y + slotY(SLOTS - 1 - f.seated);
    for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
      state.sparks.push({ x: f.x + side * 50, y, vx: side * rand(60, 330), vy: rand(-110, 60), life: rand(0.25, 0.6), size: rand(3, 7), color: i % 3 ? '#2ea8ff' : BLUE });
    }
    f.jolt = 1;
    const note = 2 ** (SCALE[f.seated] / 12);
    sfx('seat');           // the clunk of the latch,
    sfx('charge', note);   // the current rushing in,
    sfx('ping', note);     // and a bell with its shimmer
    sfx('ping', note * 2.01, 0.09);
    sfx('ping', note * 3, 0.18);
    if (++f.seated === SLOTS) f.last = true;
  }
  if (f.last && f.t >= refitDone) {
    f.last = false;
    state.racks++;
    say(`${plural(state.racks, 'rack')} replaced`);
    rackFanfare();
    for (let i = 0; i < 40; i++) state.sparks.push({ x: f.x + rand(-60, 60), y: f.y + rand(-80, 80), vx: rand(-260, 260), vy: rand(-280, 40), life: rand(0.5, 1), size: rand(4, 9), color: ['#2ea8ff', BLUE, '#ffc928'][i % 3] });
  }
  if (f.t > refitLeaves + REFIT.leave) state.refit = null;
}

function moveCards(p, dt) {
  for (const c of state.cards) {
    c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.va * dt;
    if (state.field && inField(c)) { c.gone = true; buzz(c.x, c.y); }
    else if (!c.lured && hits(c, p)) {
      c.gone = true;
      if (c.boom) blowUp(c, true);
      hurt();
    }
    else if (c.boom && c.y >= c.boom) {
      c.gone = true;
      blowUp(c);
    }
  }
  state.cards = state.cards.filter(c => !c.gone && c.y < H + 30);
}

// Every chip ends in a blast. spent: this one can't hurt, for a chip that hit the u.trust itself or a wave that is over.
function blowUp(chip, spent = false) {
  state.booms.push({ x: chip.x, y: chip.y, r: boomReach(), t: 0, spent });
  for (const color of ['#ff7a1a', '#ffc928', '#14583a']) burst(chip.x, chip.y, 9, color);
  state.shake = Math.max(state.shake, 0.4);
  sfx('boom');
}
// The blast hurts once, while it opens up, and only where it can be seen.
const boomSize = b => b.r * Math.min(1, b.t / BOOM.grow);
function moveBooms(p, dt) {
  for (const b of state.booms) {
    b.t += dt;
    if (b.spent || b.t > BOOM.hurts) continue;
    const dx = Math.max(0, Math.abs(b.x - p.x) - p.w / 2), dy = Math.max(0, Math.abs(b.y - p.y) - p.h / 2);
    if (Math.hypot(dx, dy) < boomSize(b)) { b.spent = true; hurt(); }
  }
  state.booms = state.booms.filter(b => b.t < BOOM.lasts);
}
// Nothing in the air can hurt any more. Open blasts finish fading, and chips still falling go off harmlessly.
function clearAir() {
  for (const b of state.booms) b.spent = true;
  for (const c of state.cards) if (c.boom) blowUp(c, true);
  state.cards = [];
}

function movePickups(p, dt) {
  for (const k of state.pickups) {
    if (p.sdk > 0) { // straight at the u.trust
      const dx = p.x - k.x, dy = p.y - k.y, far = Math.max(1, Math.hypot(dx, dy)), go = Math.min(far, 460 * dt);
      k.x += dx / far * go; k.y += dy / far * go;
    } else k.y += 120 * dt;
    if (!hits(k, p)) continue;
    k.gone = true;
    const def = PICKUPS[k.kind];
    let text = def.label;
    if (k.kind === 'pqc') p.shield = true;
    else if (k.kind === 'flare') sendFlares(p);
    else if (k.kind === 'spare') {
      const gain = Math.min(def.gives, CHSMS - p.chsms);
      p.chsms += gain;
      if (gain) text += ` +${gain}`;
    } else p[k.kind] = def.time;
    state.floats = state.floats.filter(f => !f.pill); // one name at a time: a new catch takes the place of the last
    state.floats.push({ x: p.x, y: p.y - 52, text, pill: def.color, life: 0.5 });
    sfx('pickup');
  }
  state.pickups = state.pickups.filter(k => !k.gone && k.y < H + 30);
}

function hurt(unblockable) {
  const p = state.player;
  if (state.mode !== 'play' || ((p.safe > 0 || state.field) && !unblockable)) return;
  state.shake = 1;
  const { cost, grace } = LEVELS[state.level], lost = Math.min(cost, p.chsms);
  p.safe = grace;
  if (p.shield && !unblockable) { p.shield = false; burst(p.x, p.y, 16, PICKUPS.pqc.color); sfx('hit'); return; }
  p.chsms -= lost;
  if (cost > 1) state.floats.push({ x: p.x, y: p.y - 40, text: `-${lost} cHSM${lost > 1 ? 's' : ''}`, life: 1.3 });
  burst(p.x, p.y, 22, BLUE);
  sfx('hurt');
  if (p.chsms > 0) return;
  const record = state.score > state.best;
  saveBest();
  const list = loadScores();
  showScores(list, addHighScore(state, list));
  state.field = false;
  openScores('over', 'Tamper detected', `You reached wave ${state.wave} with ${state.score.toLocaleString()} points.\n${record ? 'That is a new best score.' : `Your best is ${state.best.toLocaleString()}.`}`);
}

// The whole unit is on screen.
const inView = e => e.x - e.w / 2 >= -EDGE && e.x + e.w / 2 <= W && e.y - e.h / 2 >= 0 && e.y + e.h / 2 <= H;
function zeroize() {
  if (state.mode !== 'play' || state.charge < fullCharge()) return;
  state.blast = 1;
  state.shake = 1;
  clearAir();
  sfx('zeroize');
  for (const e of state.enemies) if (inView(e)) damage(e, e.hp);
  state.enemies = state.enemies.filter(e => e.hp > 0);
  // The Marvell and a full rack stay unharmed. They have to be shot.
  state.charge = 0; // the blast does not recharge itself
}

function addScore(n) { state.score += n; }

function burst(x, y, n, color) {
  for (let i = 0; i < n; i++) {
    state.sparks.push({ x, y, vx: rand(-190, 190), vy: rand(-220, 80), life: rand(0.3, 0.75), size: rand(3, 8), color });
  }
}

/* ---------- Drawing ---------- */

function box(c, x, y, w, h, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}
function disc(c, x, y, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}
function diamond(c, x, y, rx, ry, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(x, y - ry); c.lineTo(x + rx, y); c.lineTo(x, y + ry); c.lineTo(x - rx, y);
  c.closePath();
  c.fill();
}

// The player: black 1U chassis, perforated grille, USB ports, blue display, round keypad.
// The half-width model that Compact brings: name on top, cHSMs below it.
function drawCompact(c, x, y, p) {
  c.save();
  c.translate(x, y - 15);
  c.scale(p.w / (WIDE / 2), 1);
  box(c, -31, 0, 62, 30, 3, '#14181c');
  box(c, -31, 0, 62, 3, 2, '#59646d');
  box(c, -29, 5, 3, 20, 1.5, '#8c98a1');
  box(c, 26, 5, 3, 20, 1.5, '#8c98a1');
  c.fillStyle = '#fff';
  c.font = '800 13px Saira, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('u.trust', 0, 10.5);
  box(c, -12, 17, 24, 10, 1.5, '#2f5cf0');
  drawCount(c, -6, 22, p);
  box(c, -7, -4, 14, 5, 1, '#14181c');
  diamond(c, 0, -6, 4, 5.5, BLUE);
  c.restore();
}
// The three little diamonds on the display, from the given spot to the right.
function drawCount(c, left, y, p) {
  diamonds(p.chsms).forEach((fill, i) => {
    const x = left + i * 6;
    diamond(c, x, y, 2.4, 3.6, '#1d3fae');
    c.save();
    c.beginPath(); c.rect(x - 2.4, y - 4, 4.8 * (p.chsms === 1 && i === 0 ? 1 : fill), 8); c.clip();
    diamond(c, x, y, 2.4, 3.6, p.chsms === 1 ? '#ff5a4d' : '#fff');
    c.restore();
  });
}
function drawUtrust(c, x, y, p) {
  if (p.w < WIDE * 0.75) { drawCompact(c, x, y, p); return; }
  c.save();
  c.translate(x, y - 15);
  c.scale(p.w / WIDE, 1);
  c.translate(-WIDE / 2, 0);
  box(c, 0, 0, 124, 30, 3, '#14181c');
  box(c, 0, 0, 124, 3, 2, '#59646d');
  box(c, 2, 5, 3, 20, 1.5, '#8c98a1');
  box(c, 119, 5, 3, 20, 1.5, '#8c98a1');
  disc(c, 13, 15, 5, '#39424a'); disc(c, 13, 15, 2.4, '#0b0d0f');
  box(c, 21, 5, 47, 20, 2, '#2b3238');
  for (let r = 0; r < 4; r++) for (let i = 0; i < 11; i++) disc(c, 25 + i * 3.9 + (r % 2) * 1.6, 8 + r * 4.7, 1.1, '#0b0d0f');
  c.fillStyle = '#fff';
  c.font = '800 13px Saira, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('u.trust', 44.5, 15);
  box(c, 71, 7, 5, 7, 1, '#8c98a1'); box(c, 71, 16, 5, 7, 1, '#8c98a1');
  box(c, 79, 6, 22, 14, 1.5, '#2f5cf0');
  drawCount(c, 84, 13, p);
  disc(c, 110, 14, 7, '#c3ccd2'); disc(c, 110, 14, 2.4, '#14181c');
  for (let i = 0; i < 4; i++) disc(c, 110 + Math.cos(i * TAU / 4) * 4.6, 14 + Math.sin(i * TAU / 4) * 4.6, 1.1, '#14181c');
  // Emitter on the lid, where the diamonds leave.
  box(c, 55, -4, 14, 5, 1, '#14181c');
  diamond(c, 62, -6, 4, 5.5, BLUE);
  c.restore();
}

// Both makers share one layout trick: the display is the face, the name sits on the grille.
function drawEnemy(c, e) {
  c.save();
  c.translate(e.x, e.y);
  if (e.mode === 'dive') c.rotate(Math.sin(e.t * 5) * 0.16);
  if (e.scale) c.scale(e.scale, e.scale);
  c.translate(-52, -15);
  if (e.maker === 'luna') drawLuna(c, e); else drawNshield(c, e);
  if (e.flash > 0) { c.globalAlpha = 0.75; box(c, 0, 0, 104, 30, 3, '#fff'); }
  c.restore();
}

function drawName(c, text, x, size) {
  c.fillStyle = '#fff';
  c.font = `800 ${size}px Saira, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x, 16);
}

function drawFace(c, e, x, y, w, h, { face } = MAKERS[e.maker]) {
  box(c, x, y, w, h, 1.5, e.off ? '#14161a' : face);
  if (e.off) return;
  const blink = !calm && !e.awake && e.t % 4 < 0.14; // awake: eyes always open, for a picture people study
  const look = e.look ?? Math.round(clamp((state.player.x - e.x) / 150, -1, 1)); // the player is down left, below or down right
  const mid = x + w / 2;
  if (e.scared) {
    // Brows up in the middle, wide eyes with small pupils and a wavering mouth.
    const shake = calm ? 0 : Math.sin(e.t * 26) * 0.35;
    for (const lean of [1, -1]) {
      const ex = mid - lean * 4.7 + look * 0.8, by = y + 2.3;
      c.fillStyle = '#1c1f26';
      c.beginPath();
      c.moveTo(ex - 3.4, by + lean * 1.3 - 0.8); c.lineTo(ex + 3.4, by - lean * 1.3 - 0.8);
      c.lineTo(ex + 3.4, by - lean * 1.3 + 0.8); c.lineTo(ex - 3.4, by + lean * 1.3 + 0.8);
      c.fill();
      box(c, ex - 3.7, y + 4.1, 7.4, 7.2, 2.4, '#1c1f26');
      box(c, ex - 2.8, y + 5, 5.6, 5.4, 1.8, '#fff');
      box(c, ex - 1.1 + look * 1.4 + shake, y + 6.6, 2.2, 2.6, 0.5, '#1c1f26');
    }
    c.strokeStyle = '#1c1f26';
    c.lineWidth = 1.3;
    c.beginPath();
    for (let i = 0; i < 5; i++) c.lineTo(mid + look * 0.8 - 4 + i * 2, y + 13.5 + (i % 2 ? 0.8 : -0.8) + (i % 2 ? shake : -shake));
    c.stroke();
    return;
  }
  c.fillStyle = '#1c1f26';
  for (const lean of [1, -1]) {
    const ex = mid - lean * 5 + look * 2.4;
    c.fillRect(ex - 2, y + (blink ? 10.4 : 8.4), 4, blink ? 1.4 : 5.5);
    // The brows lean the same way, and the one on that side presses down harder.
    const bx = ex - look * 1.1, by = y + 5.2 - look * lean * 1.1, tip = lean * (1.8 - look * lean * 0.5);
    c.beginPath();
    c.moveTo(bx - 4, by - tip); c.lineTo(bx + 4, by + tip);
    c.lineTo(bx + 4, by + 2 + tip); c.lineTo(bx - 4, by + 2 - tip);
    c.fill();
  }
}

// nShield: silver faceplate, thumbscrews, black glossy panel with display and touch wheel, vents.
function drawNshield(c, e) {
  box(c, 0, 0, 104, 30, 2, '#aab3b8');
  box(c, 0, 0, 104, 3, 1.5, '#d9dfe2');
  box(c, 0, 27, 104, 3, 1.5, '#7f8a90');
  disc(c, 4, 15, 3.4, '#22262a'); disc(c, 100, 15, 3.4, '#22262a');
  box(c, 9, 4, 43, 22, 2, '#15171b');
  drawFace(c, e, 11, 7, 21, 16);
  disc(c, 42, 14, 7, '#4a525a'); disc(c, 42, 14, 5.4, '#15171b'); disc(c, 42, 14, 2.6, '#8e989f');
  box(c, 36, 23, 12, 1.4, 0.7, '#8e989f');
  disc(c, 50, 6.5, 1.1, e.off ? '#333' : '#54b4ff');
  box(c, 53.5, 5, 43, 20, 1.5, '#3c4348');
  for (let i = 0; i < 10; i++) for (const y of [7, 21]) box(c, 56 + i * 3.9, y, 2.4, 2.4, 0.4, '#1d2124');
  drawName(c, 'nShield', 75, 11);
}

// Luna: black bezel with a key lock at each end, blue mesh and a swept silver top edge.
function drawLuna(c, e) {
  box(c, 0, 2, 104, 28, 3, '#17191d');
  box(c, 39, 6, 48, 20, 1.5, '#2443c4');
  for (let r = 0; r < 5; r++) for (let i = 0; i < 12; i++) disc(c, 42 + i * 3.8 + (r % 2) * 1.9, 9 + r * 3.8, 0.8, '#162a86');
  c.fillStyle = '#c3cbd0';
  c.beginPath();
  c.moveTo(0, 4); c.quadraticCurveTo(0, 0, 4, 0); c.lineTo(100, 0); c.quadraticCurveTo(104, 0, 104, 4);
  c.lineTo(88, 4); c.bezierCurveTo(74, 4, 72, 9.5, 58, 9); c.bezierCurveTo(48, 8.5, 48, 4, 38, 4);
  c.closePath();
  c.fill();
  box(c, 6, 28.5, 92, 1.5, 0.7, '#8e989f');
  for (const x of [7.5, 96]) {
    disc(c, x, 16, 5, '#c3cbd0'); disc(c, x, 16, 3.6, '#7f8a90');
    box(c, x - 0.7, 13.6, 1.4, 4.8, 0.5, '#17191d');
  }
  drawFace(c, e, 15, 8, 21, 16);
  drawName(c, 'Luna', 63, 12.5);
}

// The boss: an open rack of five units that are shot out of it one by one.
const rackMaker = i => (i % 2 ? 'luna' : 'nshield');
function drawRack(c, b, frame) {
  box(c, b.x - 64, b.y - 86, 128, 172, 5, frame);
  box(c, b.x - 51, b.y - 74, 102, 148, 2, '#0f0c13');
}
function drawSlot(c, b, i) { // empty: just the two rails
  for (const s of [-51, 45]) box(c, b.x + s, b.y + slotY(i) + 9, 6, 3, 1, '#4a4254');
}
function drawScrews(c, b) {
  for (const s of [-57.5, 57.5]) for (let i = 0; i < 7; i++) disc(c, b.x + s, b.y - 72 + i * 24, 2, '#8d849b');
}
function drawBoss(c, b) {
  drawRack(c, b, b.flash > 0 ? '#fff' : '#241f2b');
  for (let i = 0, left = unitsLeft(b); i < SLOTS; i++) {
    if (i < left) drawEnemy(c, { x: b.x, y: b.y + slotY(i), maker: rackMaker(i), hp: 3, t: b.t + i, flash: 0, scale: 0.94 });
    else drawSlot(c, b, i);
  }
  drawScrews(c, b);
}
// A u.trust made for the rack: the name on the grille, and a display that wakes up smiling. on: from dark to fully awake.
function drawRackUtrust(c, x, y, size, turn, on, t) {
  c.save();
  c.translate(x, y); c.rotate(turn); c.scale(size * 0.94, size * 0.94);
  box(c, -52, -14, 104, 28, 3, '#14181c');
  box(c, -52, -14, 104, 3, 2, '#59646d');
  for (const s of [-50, 47]) box(c, s, -9, 3, 18, 1.5, '#8c98a1');
  box(c, -43, -9, 50, 18, 2, '#2b3238');
  for (let r = 0; r < 4; r++) for (let i = 0; i < 12; i++) disc(c, -40 + i * 3.9 + (r % 2) * 1.6, -6 + r * 4.2, 1.1, on > 0.5 ? '#27508f' : '#0b0d0f');
  c.fillStyle = '#fff';
  c.font = '800 13px Saira, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('u.trust', -18, 0.5);
  box(c, 11, -10, 33, 20, 2.5, '#8c98a1');
  box(c, 12.5, -8.5, 30, 17, 1.5, '#1b2a55');
  if (on > 0) {
    c.globalAlpha = Math.min(1, on);
    box(c, 12.5, -8.5, 30, 17, 1.5, '#2f5cf0');
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.lineCap = 'round';
    const hop = Math.abs(Math.sin(t * 6)) * 1.2;
    c.beginPath();
    for (const e of [21, 34]) { c.moveTo(e - 3, -1.5 - hop); c.quadraticCurveTo(e, -6.5 - hop, e + 3, -1.5 - hop); }
    c.moveTo(23, 2.5); c.quadraticCurveTo(27.5, 7.5, 32, 2.5);
    c.stroke();
  }
  c.restore();
}
// The moment a unit locks in: the slot flares up white, then blue, light shoots out of both sides, and a diamond
// shockwave runs outward. k: 0 to 1.
function drawLanding(c, x, y, k) {
  if (k >= 1) return;
  const fade = (1 - k) ** 2, out = 1 - (1 - k) ** 3;
  c.save();
  c.translate(x, y);
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, `rgb(120 215 255 / ${0.95 * fade})`);
  glow.addColorStop(0.45, `rgb(46 168 255 / ${0.55 * fade})`);
  glow.addColorStop(1, 'rgb(46 168 255 / 0)');
  c.save(); c.scale(125, 62); disc(c, 0, 0, 1, glow); c.restore();
  if (!calm) {
    const reach = 60 + out * 110; // the beams
    const beam = c.createLinearGradient(-reach, 0, reach, 0);
    beam.addColorStop(0, 'rgb(46 168 255 / 0)'); beam.addColorStop(0.5, `rgb(255 255 255 / ${fade})`); beam.addColorStop(1, 'rgb(46 168 255 / 0)');
    c.fillStyle = beam;
    c.fillRect(-reach, -5 * (1 - k), reach * 2, 10 * (1 - k));
    for (const late of [0, 0.18]) { // the shockwave, twice
      const q = clamp((k - late) / (1 - late), 0, 1), w = 50 + (1 - (1 - q) ** 3) * 95, h = w * 0.62;
      if (!q) continue;
      c.globalAlpha = (1 - q) * 0.9;
      c.strokeStyle = late ? '#8fdcff' : '#2ea8ff'; c.lineWidth = 7 * (1 - q) + 1;
      c.beginPath(); c.moveTo(0, -h); c.lineTo(w, 0); c.lineTo(0, h); c.lineTo(-w, 0); c.closePath(); c.stroke();
    }
  }
  c.globalAlpha = Math.max(0, 1 - k * 2.6);
  box(c, -51, -14, 102, 28, 3, '#fff');
  c.globalAlpha = (1 - k) * 0.9;
  c.strokeStyle = '#7fd6ff'; c.lineWidth = 3;
  c.strokeRect(-50, -14, 100, 28);
  c.restore();
}
function drawRefit(c, f) {
  const done = f.t >= refitDone, dy = calm ? 0 : f.jolt * 4, rack = { x: f.x, y: f.y + dy };
  if (done && f.t < refitLeaves + REFIT.leave) { // a blue glow around the finished rack
    c.globalAlpha = 0.25 + 0.15 * Math.sin(f.t * 8) * (calm ? 0 : 1);
    box(c, rack.x - 72, rack.y - 94, 144, 188, 11, '#2ea8ff');
    c.globalAlpha = 1;
  }
  drawRack(c, rack, done ? BLUE : '#241f2b');
  for (let i = 0; i < SLOTS; i++) drawSlot(c, rack, i);
  for (let n = 0; n < f.seated; n++) {
    drawRackUtrust(c, rack.x, rack.y + slotY(SLOTS - 1 - n), 1, 0, (f.t - landing(n)) * 5, f.t + n * 0.25);
  }
  drawScrews(c, rack);
  for (let n = 0; n < f.seated; n++) drawLanding(c, rack.x, rack.y + slotY(SLOTS - 1 - n), (f.t - landing(n)) / 0.75);
  for (let n = f.seated; n < f.sent; n++) { // on their way: a wide curve with a full turn, growing, and then the slam
    if (calm) continue;
    const k = clamp(1 - (landing(n) - f.t) / REFIT.flight, 0, 1), side = n % 2 ? 1 : -1, from = f.from[n];
    const fly = clamp(k / 0.72, 0, 1), ease = fly * fly * (3 - 2 * fly), slam = clamp((k - 0.8) / 0.2, 0, 1) ** 2;
    const x = from.x + (rack.x - from.x) * ease + side * Math.sin(ease * Math.PI) * Math.min(110, W * 0.22);
    const y = from.y + (rack.y + slotY(SLOTS - 1 - n) - from.y) * ease;
    for (let i = 1; i < 5; i++) { // blue streak behind it
      const q = clamp(ease - i * 0.05, 0, 1);
      c.globalAlpha = (1 - fly) * (0.5 - i * 0.09);
      diamond(c, from.x + (rack.x - from.x) * q + side * Math.sin(q * Math.PI) * Math.min(110, W * 0.22), from.y + (y - from.y) * (ease ? q / ease : 0), 14 - i * 2, 14 - i * 2, '#2ea8ff');
    }
    c.globalAlpha = 1;
    drawRackUtrust(c, x, y, 0.4 + ease * 1.1 - slam * 0.5, side * (1 - ease) * TAU, 0, f.t);
  }
}

// Marvell: a PCIe card seen from above. Steel bracket leading, copper finned heatsink, gold edge contacts.
function drawMarvell(c, m) {
  c.save();
  c.translate(m.x - 68, m.y - 20);
  box(c, 8, 3, 126, 31, 1.5, '#1d6b45');
  box(c, 34, 33, 13, 6, 0.8, '#1d6b45'); box(c, 50, 33, 40, 6, 0.8, '#1d6b45');
  for (let i = 0; i < 4; i++) box(c, 35.2 + i * 3, 34, 1.9, 5, 0.3, '#f2c14b');
  for (let i = 0; i < 13; i++) box(c, 51.2 + i * 3, 34, 1.9, 5, 0.3, '#f2c14b');
  box(c, 3, -5, 5, 47, 1, '#c3cbd0'); box(c, 3, -5, 1.6, 47, 0.8, '#eef2f4'); box(c, -2, -5, 8, 3, 1, '#c3cbd0');
  box(c, 8, 7, 13, 11, 1, '#c3cbd0'); box(c, 10, 9.5, 8, 6, 0.6, '#3c4348');
  disc(c, 13, 27, 3, '#f2c14b'); disc(c, 13, 27, 1.5, '#8a5a14');
  box(c, 24, 1, 108, 31, 1.5, '#b4532f');
  for (let i = 0; i < 8; i++) { box(c, 24, 2 + i * 3.8, 108, 2.4, 0.5, '#e8855c'); box(c, 24, 2 + i * 3.8, 108, 0.8, 0.3, '#ffb491'); }
  for (const [a, b] of [[29, 6], [127, 6], [29, 27], [127, 27]]) disc(c, a, b, 1.8, '#5b2714');
  box(c, 35, 6, 86, 21, 2, '#23272b');
  drawFace(c, m, 38, 8.5, 21, 16, MARVELL);
  c.fillStyle = '#fff';
  c.font = '800 15px Saira, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('Marvell', 90, 17.5);
  if (m.flash > 0) { c.globalAlpha = 0.6; box(c, 8, 1, 126, 33, 2, '#fff'); }
  c.restore();
}

// A flash, then a jagged fireball that burns out inside the ring that marks how far the blast reaches.
function drawBoom(c, b) {
  const size = boomSize(b), k = b.t / BOOM.lasts, left = 1 - k;
  const star = (r, inner, turn, color) => {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < 20; i++) {
      const a = turn + i * Math.PI / 10, d = r * (i % 2 ? inner : 1 - 0.12 * (i % 3));
      c.lineTo(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d);
    }
    c.fill();
  };
  c.globalAlpha = 0.3 * left;
  disc(c, b.x, b.y, size, '#ff8a3c');
  c.globalAlpha = Math.min(1, left * 2.2);
  star(size * (1 - 0.15 * k), 0.66, 0.2, '#e8400c');
  star(size * 0.8 * (1 - 0.45 * k), 0.62, 0.5, '#ff9a1f');
  star(size * 0.56 * (1 - 0.8 * k), 0.6, 0.1, '#ffe14d');
  if (b.t < 0.1) disc(c, b.x, b.y, size, '#fffbe6');
  c.strokeStyle = '#c23c00';
  c.lineWidth = 3;
  c.beginPath(); c.arc(b.x, b.y, size, 0, TAU); c.stroke();
  c.globalAlpha = 1;
}
function drawCard(c, k) {
  c.save();
  c.translate(k.x, k.y);
  if (k.kind === 'chip') {
    for (const p of [-5, 0, 5]) {
      box(c, p - 1.2, -11, 2.4, 22, 0.5, '#d99a1c');
      box(c, -11, p - 1.2, 22, 2.4, 0.5, '#d99a1c');
    }
    const lit = k.boom && k.boom - k.y < k.vy * BOOM.warn && (calm || (k.boom - k.y) / k.vy % 0.16 < 0.09); // about to blow up
    box(c, -8, -8, 16, 16, 1.5, lit ? '#d3201f' : '#14583a');
    box(c, -4.5, -4.5, 9, 9, 1, lit ? '#fff' : '#e8855c');
    c.restore();
    return;
  }
  if (k.kind === 'key') {
    c.rotate(k.a);
    box(c, -3.5, 2, 7, 11, 1, '#8e989f');
    box(c, -2, 9, 1.4, 2, 0, '#17191d'); box(c, 0.6, 9, 1.4, 2, 0, '#17191d');
    box(c, -6.5, -13, 13, 17, 3, '#c4182c');
    disc(c, 0, -8, 2.2, '#fff');
    c.restore();
    return;
  }
  c.rotate(k.a);
  box(c, -8, -11, 16, 22, 2.5, '#d4500c');
  box(c, -4.5, -7, 9, 7, 1.5, '#ffd772');
  c.fillStyle = '#d4500c';
  c.fillRect(-4.5, -4, 9, 1); c.fillRect(-0.5, -7, 1, 7);
  c.restore();
}

// A glowing dome of diamonds around the player. It flickers when power runs low.
function drawField(c, p) {
  const t = calm ? 0 : state.time;
  const low = state.energy < 0.25 && !calm ? 0.65 + 0.35 * Math.sin(t * 26) : 1;
  const rx = FIELD.rx + Math.sin(t * 5) * 2.5, ry = FIELD.ry + Math.cos(t * 6) * 2.5;
  c.save();
  c.globalAlpha = low;
  c.translate(p.x, p.y);
  c.save();
  c.scale(rx, ry);
  const glow = c.createRadialGradient(0, 0, 0.55, 0, 0, 1.28);
  glow.addColorStop(0, 'rgb(79 180 255 / .1)');
  glow.addColorStop(0.55, 'rgb(40 140 255 / .55)');
  glow.addColorStop(0.68, 'rgb(40 140 255 / .4)');
  glow.addColorStop(1, 'rgb(40 140 255 / 0)');
  disc(c, 0, 0, 1.28, glow);
  c.restore();
  for (const [width, color] of [[7, 'rgb(79 180 255 / .75)'], [2.5, '#fff']]) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = i / 72 * TAU, k = 1 + Math.sin(a * 9 + t * 7) * 0.018;
      c.lineTo(Math.cos(a) * rx * k, Math.sin(a) * ry * k);
    }
    c.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU - t * 0.9, size = 4 + Math.sin(t * 4 + i * 2) * 1.6;
    diamond(c, Math.cos(a) * rx * 0.86, Math.sin(a) * ry * 0.86, size, size, i % 2 ? '#fff' : BLUE);
  }
  c.restore();
}

// A four-pointed star.
function drawSpark(c, x, y, size, color) {
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * TAU / 8, far = i % 2 ? size * 0.36 : size; c.lineTo(x + Math.sin(a) * far, y - Math.cos(a) * far); }
  c.fill();
}
function drawFlare(c, f) {
  const left = Math.min(1, (FLARES.lasts - f.t) * 2), size = FLARES.size * (calm ? 1 : 1 + Math.sin(f.t * 16 + f.toX) * 0.18);
  c.globalAlpha = 0.28 * left;
  disc(c, f.x, f.y, size * 1.5, PICKUPS.flare.color);
  c.globalAlpha = left;
  drawSpark(c, f.x, f.y, size, PICKUPS.flare.color);
  drawSpark(c, f.x, f.y, size * 0.55, '#fff');
  c.globalAlpha = 1;
}
function drawLaser(c, p) {
  const top = p.y - p.h / 2 - 8, wide = LASER.w * (calm ? 1 : 1 + Math.sin(state.time * 40) * 0.1);
  for (const [w, color] of [[wide * 2.2, 'rgb(46 168 255 / .25)'], [wide, '#1478e6'], [wide * 0.25, '#e8f6ff']]) box(c, p.x - w / 2, -20, w, top + 20, w / 2, color);
  diamond(c, p.x, top, 11, 11, '#1478e6');
}
// The name of a bonus, in its own color, for a moment after it is caught.
function drawPill(c, f) {
  c.save();
  c.font = '800 19px Saira, sans-serif';
  const w = c.measureText(f.text).width + 28, x = clamp(f.x, w / 2 + 6 - EDGE, W - w / 2 - 6);
  c.globalAlpha = Math.min(1, f.life * 10);
  c.translate(x, f.y);
  if (!calm) { const pop = 1 + 0.16 * Math.max(0, f.life - 0.38) / 0.12; c.scale(pop, pop); }
  box(c, -w / 2 - 2, -18, w + 4, 36, 18, '#fff');
  box(c, -w / 2, -16, w, 32, 16, f.pill);
  c.fillStyle = '#fff';
  c.fillText(f.text, 0, 1);
  c.restore();
}

function drawPickup(c, k) {
  const { color } = PICKUPS[k.kind];
  diamond(c, k.x, k.y, 21, 21, '#fff');
  diamond(c, k.x, k.y, 17.5, 17.5, color);
  if (k.kind === 'tenant') for (const d of [-6, 0, 6]) diamond(c, k.x + d, k.y + Math.abs(d) * 0.4, 2.6, 4.5, '#fff');
  if (k.kind === 'tps') for (const d of [-5, 0, 5]) diamond(c, k.x, k.y + d, 5, 3, '#fff');
  if (k.kind === 'tps40') { box(c, k.x - 2.5, k.y - 11, 5, 22, 2.5, '#fff'); for (const d of [-7, 7]) box(c, k.x + d - 1.2, k.y - 5, 2.4, 10, 1.2, '#fff'); }
  if (k.kind === 'fips') { box(c, k.x - 3.5, k.y - 11, 7, 17, 1, '#2ea8ff'); box(c, k.x - 1.2, k.y - 11, 2.4, 17, 1, '#fff'); box(c, k.x - 6, k.y + 6, 12, 3.5, 1, '#fff'); }
  if (k.kind === 'compact') for (const d of [-1, 1]) { // two arrows push in on a bar
    c.fillStyle = '#fff';
    c.beginPath(); c.moveTo(k.x + d * 3.5, k.y); c.lineTo(k.x + d * 10, k.y - 5.5); c.lineTo(k.x + d * 10, k.y + 5.5); c.fill();
    box(c, k.x - 1.2, k.y - 8, 2.4, 16, 1.2, '#fff');
  }
  if (k.kind === 'sdk') {
    c.strokeStyle = '#fff'; c.lineWidth = 2.6; c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(k.x - 4, k.y - 5); c.lineTo(k.x - 9, k.y); c.lineTo(k.x - 4, k.y + 5);
    c.moveTo(k.x + 4, k.y - 5); c.lineTo(k.x + 9, k.y); c.lineTo(k.x + 4, k.y + 5);
    c.stroke();
  }
  if (k.kind === 'flare') for (const [x, y, size] of [[0, -6, 5], [-7, 2, 3.6], [7, 2, 3.6], [0, 7, 2.4]]) drawSpark(c, k.x + x, k.y + y, size, '#fff');
  if (k.kind === 'pqc') { diamond(c, k.x, k.y, 9, 9, '#fff'); diamond(c, k.x, k.y, 5.5, 5.5, color); }
  if (k.kind === 'spare') { box(c, k.x - 7.5, k.y - 2, 15, 4, 1, '#fff'); box(c, k.x - 2, k.y - 7.5, 4, 15, 1, '#fff'); }
}

// The congratulating u.trust: a close-up with its display as the face, and a speech bubble.
// The mouth, bounce and sparkles follow the loudness of the voice itself (see mouthTrack).
const SPEAK_AT = 0.55;
function drawCheer(c, { text, t, track, mood }) {
  const said = t - SPEAK_AT, length = track.length / 60;
  const { open, wide } = track[Math.floor(said * 60)] || { open: 0, wide: 0.6 };
  const done = clamp((said - length) / 0.25, 0, 1); // the big grin once it has finished talking
  const move = calm ? 0 : 1;
  const z = Math.min(1.9, (W - 24) / 190);
  const pop = clamp(t / 0.45, 0, 1);
  c.save();
  c.globalAlpha = pop * clamp((CHEER_TIME - t) / 0.4, 0, 1);
  c.translate(W / 2, H * 0.46);
  const glow = c.createRadialGradient(0, 20, 20, 0, 20, 190 * z);
  glow.addColorStop(0, 'rgb(255 255 255 / .95)'); glow.addColorStop(1, 'rgb(255 255 255 / 0)');
  c.fillStyle = glow;
  c.fillRect(-W / 2 - EDGE, -H * 0.46, W + EDGE, H);

  // The bubble pops up as the first word is spoken.
  c.save();
  const top = -52 * z - 42, k = clamp((said + 0.05) / 0.22, 0, 1), spring = move ? k * (1 + 0.5 * Math.sin(k * Math.PI) * (1 - k)) : k;
  c.translate(38 * z, top + 54); c.scale(spring, spring); c.translate(-38 * z, -top - 54);
  c.font = `800 ${W < 700 ? 27 : 36}px Saira, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const tw = Math.min(W - 60, c.measureText(text).width);
  c.beginPath();
  c.roundRect(-tw / 2 - 20, top - 30, tw + 40, 60, 14);
  c.moveTo(46 * z, top + 26); c.lineTo(38 * z, top + 54); c.lineTo(18 * z, top + 26);
  c.fillStyle = BLUE;
  c.fill();
  c.fillStyle = '#fff';
  c.fillText(text, 0, top + 2, W - 60);
  c.restore();

  c.scale(z, z);
  box(c, -84 + open * 5, 46, 168 - open * 10, 6, 3, 'rgb(16 32 44 / .18)');
  // Sparkles fly out of the sides when it finishes.
  if (move && done > 0) for (let i = 0; i < 10; i++) {
    const q = clamp((said - length) / 0.8, 0, 1), side = i % 2 ? 1 : -1, a = (i / 10 - 0.5) * 1.5;
    shape(c, mood.bits, side * (94 + Math.cos(a) * 34 * q), Math.sin(a) * 60 * q - 6, 9 * (1 - q * q), mood.bits === 'heart' ? '#ff6f9f' : i % 3 && mood.bits === 'diamond' ? BLUE : '#ffb91f', q * side);
  }
  // Every syllable gives the box a hop, a stretch and a tilt, and it does a happy wiggle at the end.
  const wiggle = Math.sin(clamp((said - length) / 0.7, 0, 1) * Math.PI * 4) * (1 - clamp((said - length) / 0.7, 0, 1));
  const [slide, tilt, hop] = said > 0 && said < length ? DANCES[mood.dance](said) : [0, 0, 0];
  c.translate(move * slide, move * (-open * 7 - hop + Math.sin(t * 4) * 1.5));
  c.translate(0, 38); c.scale(1 - move * open * 0.03, 1 + move * open * 0.08); c.translate(0, -38);
  c.rotate(move * (tilt + wiggle * 0.06));
  drawFriend(c, t, { open, wide, done, talking: said > 0 && said < length, said, mood });
  c.restore();
}

// The friendly u.trust: a bigger box whose whole display is its face.
function drawFriend(c, t, face) {
  const { open } = face;
  box(c, -92, -34, 184, 72, 6, '#14181c');
  box(c, -92, -34, 184, 6, 4, '#59646d');
  for (const x of [-88, 83]) box(c, x, -22, 5, 48, 2.5, '#8c98a1');
  // The speaker grille lights up with the voice.
  box(c, -77, -20, 66, 46, 4, '#2b3238');
  for (let i = 0; i < 8; i++) for (let j = 0; j < 11; j++) {
    const near = 1 - Math.hypot(j - 5, (i - 3.5) * 1.3) / 7;
    disc(c, -73 + j * 5.6 + (i % 2) * 2.6, -15 + i * 5.2, 1.5, open * 1.3 > 1 - near ? '#3465c4' : '#0b0d0f');
  }
  c.fillStyle = '#fff';
  c.font = '800 18px Saira, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('u.trust', -44, 4);
  box(c, -5, -24, 82, 54, 5, '#8c98a1');
  box(c, -2, -21, 76, 48, 3, '#2f5cf0');
  drawHappyFace(c, t, face);
}

// Every wave uses the next of these routines, so the same one never comes twice in a row.
// talk: eyes while it speaks. end: eyes once it has finished. grin: the last mouth.
// bits: what flies out at the end. dance: how the box moves with each syllable.
const MOODS = [
  { talk: 'shiny', end: 'wink', grin: 'open', bits: 'diamond', dance: 'tilt' },
  { talk: 'heart', end: 'arc', grin: 'open', bits: 'heart', dance: 'sway' },
  { talk: 'arc', end: 'squeeze', grin: 'tongue', bits: 'diamond', dance: 'hop' },
  { talk: 'star', end: 'star', grin: 'open', bits: 'star', dance: 'nod' },
  { talk: 'curious', end: 'arc', grin: 'cat', bits: 'heart', dance: 'lean' },
  { talk: 'winks', end: 'shiny', grin: 'cat', bits: 'star', dance: 'tilt' },
];
let moodCount = Math.floor(Math.random() * MOODS.length);
const nextMood = () => MOODS[moodCount++ % MOODS.length];

const SHAPES = {
  diamond: (c, r) => { c.moveTo(0, -r); c.lineTo(r, 0); c.lineTo(0, r); c.lineTo(-r, 0); },
  heart: (c, r) => { c.moveTo(0, r); c.bezierCurveTo(-r * 1.7, -r * 0.2, -r * 0.8, -r * 1.5, 0, -r * 0.45); c.bezierCurveTo(r * 0.8, -r * 1.5, r * 1.7, -r * 0.2, 0, r); },
  star: (c, r) => { for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.48 : r; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } },
};
function shape(c, kind, x, y, r, color, turn = 0) {
  c.save();
  c.translate(x, y); c.rotate(turn);
  c.beginPath();
  SHAPES[kind](c, r);
  c.closePath();
  c.fillStyle = color;
  c.fill();
  c.restore();
}

// The box's own dance, as [sideways, tilt, extra hop], while it talks.
const DANCES = {
  tilt: s => [0, Math.sin(s * 6.5) * 0.045, 0],
  sway: s => [Math.sin(s * 5) * 7, Math.sin(s * 5) * 0.03, 0],
  hop: s => [0, 0, Math.abs(Math.sin(s * 7)) * 7],
  nod: s => [0, 0, Math.sin(s * 9) * 3],
  lean: s => [Math.sin(s * 2.4) * 4, Math.sin(s * 2.4) * 0.07, 0],
};

function drawEye(c, kind, x, y, side, { t, open }) {
  const move = calm ? 0 : 1;
  c.save();
  c.translate(x, y);
  c.lineWidth = 3.6;
  const beat = 1 + open * 0.16;
  if (kind === 'shiny' || kind === 'curious') {
    const wide = kind === 'curious';
    c.scale((wide ? 1.12 : 1) + open * 0.08, (wide ? 1.12 : 1) + open * 0.14);
    disc(c, 0, 0, 8, '#fff');
    const lookX = move * (wide ? Math.cos(t * 4.2) * 2.6 : Math.sin(t * 3.1) * 1.8), lookY = move * (wide ? Math.sin(t * 4.2) * 2 : -open * 1.2);
    diamond(c, lookX, lookY, 5.4, 6, '#10204f');
    disc(c, lookX + 1.8, lookY - 2, 1.7, '#fff');
  } else if (kind === 'heart') {
    c.scale(beat, beat);
    shape(c, 'heart', 0, 0, 8.5, '#ff7fae');
    disc(c, -3, -3, 1.6, '#fff');
  } else if (kind === 'star') {
    c.scale(beat, beat);
    shape(c, 'star', 0, 0, 10, '#ffd24d', move * Math.sin(t * 5) * 0.35);
    disc(c, -1.5, -2, 1.5, '#fff');
  } else {
    c.beginPath();
    if (kind === 'arc') c.arc(0, 3, 7, Math.PI * 1.1, Math.PI * 1.9);
    else if (kind === 'squeeze') { c.moveTo(-side * 5, -5); c.lineTo(side * 5, 0); c.lineTo(-side * 5, 5); } // > <
    else { c.moveTo(-6, 1); c.lineTo(6, 1); }
    c.stroke();
  }
  c.restore();
}

function drawHappyFace(c, t, { open, wide, done, talking, said, mood }) {
  const move = calm ? 0 : 1;
  const blink = move && !done && (t % 0.95) < 0.11 && t > 0.3;
  const lift = -move * open * 2.5;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = '#fff';
  [18, 54].forEach((x, i) => {
    const y = -5 + lift, side = i ? -1 : 1;
    let kind = done > 0.4 ? mood.end : mood.talk;
    if (kind === 'wink') kind = i === 1 && t % 0.9 < 0.45 ? 'shut' : 'arc';
    if (kind === 'winks') kind = talking && Math.floor(said * 2.6) % 2 === i ? 'arc' : 'shiny'; // left, right, left
    if (blink && (kind === 'shiny' || kind === 'curious')) kind = 'shut';
    drawEye(c, kind, x, y, side, { t, open });
    const alpha = c.globalAlpha;
    c.globalAlpha = alpha * (0.55 + 0.45 * Math.max(open, done));
    c.beginPath();
    c.ellipse(x + (i ? 11 : -11), 8 + lift, 4.6, 3, 0, 0, TAU);
    c.fillStyle = '#ff9fc4';
    c.fill();
    c.globalAlpha = alpha;
  });
  if (done > 0.4 && mood.grin === 'cat') { // a little w-shaped smile
    c.lineWidth = 3;
    c.beginPath();
    c.arc(30.5, 9, 5.5, Math.PI * 0.95, 0, true);
    c.arc(41.5, 9, 5.5, Math.PI, Math.PI * 0.05, true);
    c.stroke();
    return;
  }
  // The mouth: small and round for "oo", wide for "ee", and a big open grin at the end.
  const gape = Math.max(open * 13, done * 11), half = done ? 9 + done * 4 : talking ? 5 + wide * 7 : 9;
  const y = 8;
  const mouth = new Path2D();
  mouth.moveTo(36 - half, y);
  mouth.quadraticCurveTo(36, y + (talking ? -open * 2 : 2.5) + (gape < 1 ? 4 : 0), 36 + half, y);
  mouth.bezierCurveTo(36 + half * 0.9, y + 3 + gape * 1.25, 36 - half * 0.9, y + 3 + gape * 1.25, 36 - half, y);
  mouth.closePath();
  c.fillStyle = '#10204f';
  c.fill(mouth);
  if (gape > 3) {
    c.save();
    c.clip(mouth);
    c.beginPath();
    c.ellipse(36, y + 3 + gape, half * 0.65, gape * 0.42, 0, 0, TAU);
    c.fillStyle = '#ff7fae';
    c.fill();
    c.restore();
  }
  c.lineWidth = 2.6;
  c.stroke(mouth);
  if (done > 0.4 && mood.grin === 'tongue') { // cheeky: the tongue sticks out over the lip
    const wag = move * Math.sin(t * 9) * 1.2;
    c.beginPath();
    c.roundRect(32 + wag, y + 7, 10, 11, [2, 2, 5, 5]);
    c.fillStyle = '#ff7fae';
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = '#d9517f';
    c.beginPath(); c.moveTo(37 + wag, y + 9); c.lineTo(37 + wag, y + 14); c.stroke();
  }
}

// Turns a voice clip into mouth positions, 60 a second. open: loudness, 0 to 1.
// wide: 0 for low, round sounds and 1 for bright, wide ones, judged by how often the wave crosses zero.
function mouthTrack(samples, rate) {
  const hop = rate / 60, raw = [];
  for (let i = 0; i + hop < samples.length; i += hop) {
    let sum = 0, turns = 0;
    for (let j = Math.floor(i); j < i + hop; j++) { sum += samples[j] ** 2; if (samples[j] * samples[j + 1] < 0) turns++; }
    raw.push({ level: Math.sqrt(sum / hop), wide: clamp((turns * 30 - 700) / 1500, 0, 1) });
  }
  const loud = Math.max(0.01, ...raw.map(r => r.level));
  let open = 0, wide = 0.5;
  return raw.map(r => {
    const aim = clamp((r.level / loud - 0.12) * 1.45, 0, 1);
    open += (aim - open) * (aim > open ? 0.6 : 0.42);
    wide += (r.wide - wide) * 0.3;
    return { open, wide };
  });
}
// Until the clip is decoded, or if it can't be, the mouth still moves about once per syllable.
const silentTrack = text => Array.from({ length: Math.round(text.length * 4.2) }, (_, i) => ({ open: Math.abs(Math.sin(i / 6)) * 0.9, wide: 0.5 + 0.5 * Math.sin(i / 11) }));

// A bright cold aisle in one-point perspective, painted once per resize.
function paintBackdrop() {
  const s = scale, wide = W + EDGE;
  const cv = document.createElement('canvas');
  cv.width = canvas.width; cv.height = canvas.height;
  const c = cv.getContext('2d');
  c.scale(s, s);
  const vx = wide / 2, vy = H * 0.46;
  const X = (side, z) => vx + side * (wide / 2) / z;
  const Y = (v, z) => vy + v * (v < 0 ? vy : H - vy) / z;
  const quad = (pts, fill) => {
    c.fillStyle = fill;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fill();
  };
  c.fillStyle = '#eef6fa'; c.fillRect(0, 0, wide, H);
  const far = 4.6;
  quad([[0, H], [X(-1, far), Y(1, far)], [X(1, far), Y(1, far)], [wide, H]], '#c4dbe7');
  c.strokeStyle = '#dcebf3';
  c.lineWidth = 2;
  for (let i = -4; i <= 4; i++) { c.beginPath(); c.moveTo(X(i / 4, 1), H); c.lineTo(X(i / 4, far), Y(1, far)); c.stroke(); }
  for (let z = 1.12; z < far; z *= 1.24) { c.beginPath(); c.moveTo(X(-1, z), Y(1, z)); c.lineTo(X(1, z), Y(1, z)); c.stroke(); }
  for (let z = 1.15; z < far; z *= 1.5) quad([[X(-0.3, z), Y(-1, z)], [X(0.3, z), Y(-1, z)], [X(0.3, z * 1.25), Y(-1, z * 1.25)], [X(-0.3, z * 1.25), Y(-1, z * 1.25)]], '#fff');
  quad([[X(-1, far), Y(-1, far)], [X(1, far), Y(-1, far)], [X(1, far), Y(1, far)], [X(-1, far), Y(1, far)]], '#f8fcfe');
  diamond(c, vx, vy, wide / far * 0.2, wide / far * 0.2, '#a9cfe3');
  for (const side of [-1, 1]) {
    for (let z = 1, i = 0; z < far - 0.1; z *= 1.29, i++) {
      const z2 = Math.min(far, z * 1.27);
      const panel = (a, b, v1, v2, fill) => quad([[X(side, a), Y(v1, a)], [X(side, b), Y(v1, b)], [X(side, b), Y(v2, b)], [X(side, a), Y(v2, a)]], fill);
      panel(z, z2, -0.82, 0.96, i % 2 ? '#b5d0de' : '#adcad9');
      const a = z + (z2 - z) * 0.12, b = z2 - (z2 - z) * 0.12;
      for (let u = 0; u < 15; u++) {
        const v = -0.76 + u * 0.112;
        panel(a, b, v, v + 0.084, (u * 7 + i * 5) % 4 === 0 ? '#93b7ca' : '#9fc0d1');
        const lz = a + (b - a) * 0.18;
        disc(c, X(side, lz), Y(v + 0.042, lz), 2.4 / z, (u * 5 + i * 3) % 5 ? '#4a9fd0' : '#fff');
      }
    }
  }
  c.globalAlpha = 0.45;
  for (const [x, y, r] of [[0.13, 0.2, 90], [0.21, 0.36, 40], [0.07, 0.42, 26], [0.88, 0.62, 80], [0.8, 0.78, 34], [0.95, 0.42, 30]]) {
    diamond(c, x * wide, y * H, r, r, '#e3f1f8');
  }
  // A light veil keeps the play area calm behind the sprites.
  c.fillStyle = '#e6f2f8';
  c.fillRect(0, 0, wide, H);
  backdrop = cv;
}

/* ---------- How to play: an arcade-style tour of the invaders, projectiles, bonuses and powers ---------- */

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const worth = d => `${plural(d.hits, 'hit')}, ${d.points.toLocaleString()} points`;
const keyHint = key => (touchFirst ? '' : ` (${key})`);
const GUIDE = {
  shoot: [
    { maker: 'nshield', name: 'nShield', facts: worth(MAKERS.nshield), throws: 'card', note: 'Throws smart cards' },
    { maker: 'luna', name: 'Luna', facts: worth(MAKERS.luna), throws: 'key', note: 'Aims its keys at you' },
    { maker: 'marvell', name: 'Marvell', facts: worth(MARVELL), throws: 'chip', note: 'Drops explosive chips' },
  ],
  move: [
    [drawMoveIcon, touchFirst ? 'Drag to move' : 'Arrow keys or mouse', touchFirst ? ['Your Utimaco u.trust HSM', 'auto-fires for as long', 'as you drag'] : ['Hold Space or the mouse', 'button to fire']],
    [drawCountIcon, `${CHSMS} cHSMs`, ['Lose them all and', 'the game is over']],
  ],
  catch: [
    ['tenant', `Three shots at once for ${PICKUPS.tenant.time} seconds`],
    ['tps', `Rapid fire for ${PICKUPS.tps.time} seconds`],
    ['tps40', `Fires nonstop for ${PICKUPS.tps40.time} seconds`],
    ['fips', `Laser destroys all it hits for ${PICKUPS.fips.time} seconds`],
    ['sdk', `Bonuses fly to you for ${PICKUPS.sdk.time} seconds`],
    ['compact', `Half as wide for ${PICKUPS.compact.time} seconds, harder to hit`],
    ['flare', 'Flares draw in all keys and destroy them'],
    ['pqc', 'Absorbs one hit'],
    ['spare', `Gives back up to ${PICKUPS.spare.gives} lost cHSMs`],
  ],
  use: [
    [drawFieldIcon, `Utimaco Marketing Distortion Field${keyHint('F')}`, `Destroys projectiles for ${FIELD.drain} seconds`],
    [drawZeroizeIcon, `Zeroize${keyHint('Z')}`, 'Clears nShields and Lunas. Kills charge it'],
  ],
};
// The tour has two pages: moving and the enemies, then bonuses and powers. Phones stack the parts of a page,
// wide screens put them in two columns. Each part gives its heading, its first row and the distance between rows.
const GUIDE_TALL = { move: [34, 92, 67], shoot: [226, 275, 78] };
const GUIDE_TALL_2 = { h: 652, catch: [38, 80, 46], use: [498, 542, 52], foot: 632 };
const GUIDE_WIDE = { h: 600, move: [48, 104, 92], shoot: [48, 104, 111.3], use: [48, 106, 76], catch: [48, 102, 51], foot: 570 };

function drawMoveIcon(c) {
  drawUtrust(c, 0, 0, { ...state.player, w: WIDE }); // as wide as the HSMs below it, also with Compact on in a waiting run
}
function drawCountIcon(c) {
  for (const x of [-27, 0, 27]) diamond(c, x, 0, 12, 16.5, BLUE);
}
function drawFieldIcon(c) {
  c.scale(0.28, 0.28);
  drawUtrust(c, 0, 0, state.player);
  drawField(c, { x: 0, y: 0 });
}
function drawZeroizeIcon(c, t) {
  c.strokeStyle = BLUE;
  for (let i = 0; i < 3; i++) {
    const k = ((calm ? 0 : t * 0.7) + i / 3) % 1, r = 5 + k * 20;
    c.globalAlpha = 1 - k * 0.8;
    c.lineWidth = 4 - k * 2.5;
    c.beginPath();
    c.moveTo(0, -r); c.lineTo(r, 0); c.lineTo(0, r); c.lineTo(-r, 0);
    c.closePath();
    c.stroke();
  }
}

function drawGuide(c, t, page) {
  const tall = W < 700, g = !tall ? GUIDE_WIDE : page === 1 ? GUIDE_TALL : GUIDE_TALL_2;
  c.fillStyle = 'rgb(232 243 249 / .8)';
  c.fillRect(0, 0, W, H);
  // Short screens shrink the whole page. Taller ones only spread its rows.
  const size = tall ? GUIDE_TALL_2.h : g.h;
  let z = Math.min(1, H / size), at = y => y * H / z / size;
  const foot = at((tall ? GUIDE_TALL_2 : g).foot) * z;
  // Both pages fill the same space. On a tall screen the first one takes its top and bottom from the second. Its last
  // row stays right above the blasts, which don't shrink with the page, and only the rows above that one spread.
  const levels = Object.keys(LEVELS), actual = layout === LAYOUTS.phone ? 1 : 0.9, last = g.shoot && g.shoot[1] + 2 * g.shoot[2];
  const blasts = page === 1 ? 2 * actual * Math.max(...levels.map(boomReach)) : 0;
  if (tall && page === 1) {
    const [, second, gap] = GUIDE_TALL_2.use, top = at(GUIDE_TALL_2.catch[0]) * z, bottom = (at(second + gap) + 17) * z;
    z = Math.min(1, (bottom - top - blasts) / (last + 42 - g.move[0]));
    at = y => top / z + (y - g.move[0]) / (last - g.move[0]) * ((bottom - blasts - top) / z - 42);
  }
  const mid = W / 2 / z;
  c.save();
  c.scale(z, z);
  const apart = clamp(mid - 400, 0, 30); // wider screens keep the two columns further apart
  // Neither page is as wide as its columns, so a small shift puts what is seen in the middle.
  const nudge = page === 1 ? (layout === LAYOUTS.phone ? -3.5 : tall ? -4 : -11.5) : tall ? -2.5 : -18;
  const left = mid - nudge - (tall ? 190 : 395 + apart), right = tall ? left : mid - nudge + (page === 1 ? -10.5 : 5) + apart;

  const write = (text, x, y, size, weight = 800, color = '#10202c', align = 'left') => {
    c.font = `${weight} ${size}px Saira, sans-serif`;
    c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle';
    c.fillText(text, x, y, align === 'left' ? 304 : 360);
  };
  // Runs paint(progress) from the given moment on, inside its own saved state.
  const from = (start, length, paint) => {
    if (t < start) return;
    c.save();
    paint(1 - (1 - clamp((t - start) / length, 0, 1)) ** 3);
    c.restore();
  };
  const fade = (start, paint) => from(start, 0.35, k => { c.globalAlpha = k; paint(); });
  const heading = (start, text, x, y) => fade(start, () => write(text, x, at(y), 25, 800, BLUE)); // level with the left edge of the text below it

  const row = (start, x, y, icon, name, what) => {
    from(start, 0.4, k => { c.translate(x + 30, y); c.scale(k * 0.9, k * 0.9); icon(c, t); });
    fade(start + 0.25, () => { write(name, x + 66, y - 10, 18); write(what, x + 66, y + 11, 15, 500, '#3b5261'); });
  };
  const rows = (start, part, x, list) => list.forEach((item, i) => row(start + i * 0.25, x, at(part[1] + i * part[2]), ...item));
  if (page === 1) {
    heading(0.1, 'Move', left + 158, g.move[0]);
    GUIDE.move.forEach(([icon, name, notes], i) => { // laid out like the HSMs below
      const start = 0.3 + i * 0.35, y = at(g.move[1] + i * g.move[2]), top = y - 1 - notes.length * 9;
      from(start, 0.4, k => { c.translate(left + 72, y); c.scale(k, k); icon(c, t); });
      fade(start + 0.25, () => { write(name, left + 158, top, 20); notes.forEach((note, n) => write(note, left + 158, top + 20 + n * 18, 15, 500, '#3b5261')); });
    });
    heading(1, 'Shoot', right + 158, g.shoot[0]);
    GUIDE.shoot.forEach((who, i) => {
      const start = 1.2 + i * 0.95, y = at(g.shoot[1] + i * g.shoot[2]), tx = right + 158;
      from(start, 0.6, k => {
        const x = right + 72 + (1 - k) * (W / z - right + 60);
        if (k < 0.98) for (let n = 1; n < 6; n++) {
          c.globalAlpha = 0.35 - n * 0.055;
          diamond(c, x + 70 + n * 24, y, 8 - n, 8 - n, (MAKERS[who.maker] || MARVELL).spark);
        }
        c.globalAlpha = 1;
        c.translate(x, y + (calm ? 0 : Math.sin(t * 2.4 + i) * 2));
        if (who.maker === 'marvell') drawMarvell(c, { x: 0, y: 0, hp: MARVELL.hits, t: t + i, awake: true });
        else drawEnemy(c, { x: 0, y: 0, maker: who.maker, hp: MAKERS[who.maker].hits, t: t + i, flash: 0, scale: 1.2, awake: true });
      });
      fade(start + 0.4, () => write(who.name, tx, y - 18, 22));
      fade(start + 0.55, () => write(who.facts, tx, y + 2, 16, 600));
      fade(start + 0.7, () => write(who.note, tx, y + 20, 15, 500, '#3b5261'));
      from(start + 0.7, 0.4, k => { // what it throws
        c.globalAlpha = k;
        c.translate(right + (tall ? 353 : 348), y - (1 - k) * 60);
        c.scale(1.45, 1.45);
        drawCard(c, { kind: who.throws, x: 0, y: 0, a: who.throws === 'card' ? 0.35 : 0 });
      });
    });

    // The blasts of the three levels at their real size, one inside the other, around a chip.
    // They start where the HSMs do, right below the Marvell, which drops the chips.
    const below = blasts / z, big = below / 2, x = right + 9.6 + big, y = at(last) + 42 + big;
    const lx = Math.max(right + 158, x + big + 16); // in line with the names of the HSMs, where there is room
    fade(4.05, () => { // the tops of the letters are level with the top of the circles
      c.font = '800 18px Saira, sans-serif'; c.textBaseline = 'middle';
      write('Chip blast radius', lx, y - big + c.measureText('C').actualBoundingBoxAscent, 18, 800, '#c23c00');
    });
    for (let i = levels.length - 1; i >= 0; i--) fade(4.25 + (levels.length - 1 - i) * 0.25, () => {
      const r = actual * boomReach(levels[i]) / z, turn = [0.8, 0.27, -0.34][i]; // where on its circle each line starts
      const px = x + r * Math.cos(turn), py = y + r * Math.sin(turn), ly = y + big * (0.71 - i * 0.52);
      disc(c, x, y, r, BOOM.shades[i]);
      c.strokeStyle = '#c23c00'; c.lineWidth = 1.5;
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
      c.beginPath(); c.moveTo(px, py); c.lineTo(lx - 7, ly); c.stroke();
      disc(c, px, py, 3, '#c23c00');
      write(`${levels[i][0].toUpperCase() + levels[i].slice(1)} - 1 hit = ${plural(LEVELS[levels[i]].cost, 'cHSM')}`, lx, ly, 16, 600);
    });
    fade(4.95, () => {
      c.translate(x, y);
      c.scale(actual / z, actual / z);
      for (const p of [-5, 0, 5]) { // a white edge, or its gold pins get lost on the orange
        box(c, p - 2.2, -12, 4.4, 24, 1, '#fff');
        box(c, -12, p - 2.2, 24, 4.4, 1, '#fff');
      }
      drawCard(c, { kind: 'chip', x: 0, y: 0 });
    });
  } else {
    // One part after the other: Catch is the upper one on tall screens, Use the left one on wide screens.
    const lots = GUIDE.catch.length * 0.25, [first, second] = tall ? [0.1, lots + 0.5] : [1.2, 0.1];
    heading(first, 'Catch', right + 66, g.catch[0]);
    rows(first + 0.2, g.catch, right, GUIDE.catch.map(([kind, what]) => [() => drawPickup(c, { kind, x: 0, y: 0 }), PICKUPS[kind].label, what]));
    heading(second, 'Use', left + 66, g.use[0]);
    rows(second + 0.2, g.use, left, GUIDE.use);
  }

  for (const n of [1, 2]) diamond(c, mid + (n - 1.5) * 22, foot / z, 6, 6, n === page ? BLUE : '#a9c3d4'); // which page this is
  c.restore();
}
function openGuide() {
  state.mode = 'guide';
  $('panel').hidden = true;
  document.body.classList.add('full');
  fit(true);
  turnGuide(1);
}
function turnGuide(page, seen) {
  state.page = page;
  state.guide = calm || seen ? 60 : 0; // with reduced motion, or on the way back, the finished page shows at once
  $('live').textContent = (page === 1
    ? ['How to play, page 1 of 2.', ...GUIDE.move.map(([, name, what]) => `${name}: ${what.join(' ')}.`), ...GUIDE.shoot.map(w => `${w.name}: ${w.facts}. ${w.note}.`),
      'Chips flash, then explode. The harder the level, the bigger the blast.', `One hit costs ${Object.entries(LEVELS).map(([name, l]) => `${plural(l.cost, 'cHSM')} on ${name}`).join(', ')}.`, 'Press anywhere for the next page.']
    : ['Page 2 of 2.', ...GUIDE.catch.map(([kind, what]) => `Catch ${PICKUPS[kind].label}: ${what}.`),
      ...GUIDE.use.map(([, name, what]) => `${name}: ${what}.`), 'Press anywhere to go back.']).join(' ');
}
// A press on the first page opens the second, and a press on the second goes back to the home page.
function pressGuide() { if (state.page === 1) turnGuide(2); else closeGuide(); }
// The pages also turn like those of a book. A swipe past the first or the last one goes back to the home page.
function swipeGuide(left) {
  const page = state.page + (left ? 1 : -1);
  if (page === 1 || page === 2) turnGuide(page, !left); else closeGuide();
}
function closeGuide() {
  $('live').textContent = '';
  showTitle();
}

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(backdrop, 0, 0);
  if (state.mode === 'guide') { ctx.setTransform(scale, 0, 0, scale, 0, 0); drawGuide(ctx, state.guide, state.page); return; }
  if (state.mode === 'title') return; // a quiet background for the buttons and the chase
  if (scoresOpen()) drawDemo(); else drawWorld(ctx);
}

// Behind the high scores the demo keeps its colors but is very light, and it fades out completely around
// the text and buttons. The mask holds that soft-edged area and is only redrawn when the page has moved.
const mask = document.createElement('canvas');
let maskFor = '';
function measureMask() {
  const field = canvas.getBoundingClientRect(), k = canvas.width / field.width;
  const seen = [...$('panel').children].map(e => e.getBoundingClientRect()).filter(r => r.width && r.height);
  if (!seen.length) return;
  const x = (Math.min(...seen.map(r => r.left)) - field.left) * k, y = (seen[0].top - field.top) * k;
  const w = (Math.max(...seen.map(r => r.right)) - field.left) * k - x, h = (Math.max(...seen.map(r => r.bottom)) - field.top) * k - y;
  const now = [canvas.width, canvas.height, x, y, w, h].map(Math.round).join();
  if (now === maskFor) return;
  maskFor = now;
  mask.width = canvas.width;
  mask.height = canvas.height;
  const c = mask.getContext('2d'), far = canvas.width * 2;
  c.shadowColor = '#000';
  c.shadowBlur = 22 * k;
  c.shadowOffsetX = far; // only the soft shadow lands on the mask
  for (let i = 0; i < 2; i++) c.fillRect(x - far - 8 * k, y - 4 * k, w + 16 * k, h + 8 * k);
}

const demo = document.createElement('canvas');
function drawDemo() {
  if (demo.width !== canvas.width || demo.height !== canvas.height) { demo.width = canvas.width; demo.height = canvas.height; }
  const c = demo.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  c.clearRect(0, 0, demo.width, demo.height);
  drawWorld(c);
  measureMask();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'destination-out';
  c.drawImage(mask, 0, 0);
  ctx.globalAlpha = 0.3;
  ctx.drawImage(demo, 0, 0);
  ctx.globalAlpha = 1;
}

function drawWorld(c) {
  const jolt = calm ? 0 : state.shake * 5;
  c.setTransform(scale, 0, 0, scale, (EDGE + rand(-jolt, jolt)) * scale, rand(-jolt, jolt) * scale);
  const p = state.player;

  for (const s of state.shots) {
    diamond(c, s.x, s.y + 13, 3, 14, 'rgb(29 98 181 / .28)');
    diamond(c, s.x, s.y, 7.5, 7.5, BLUE);
  }
  for (const e of state.enemies) drawEnemy(c, e);
  if (state.marvell) drawMarvell(c, state.marvell);
  if (state.boss) drawBoss(c, state.boss);
  for (const w of state.wrecks) drawWreck(c, w);
  if (state.refit) drawRefit(c, state.refit);
  for (const b of state.booms) drawBoom(c, b);
  if (p.fips > 0 && state.mode !== 'title') drawLaser(c, p);
  for (const f of state.flares) drawFlare(c, f);
  for (const k of state.cards) drawCard(c, k);
  for (const k of state.pickups) drawPickup(c, k);

  box(c, p.x - p.w / 2 + 4, p.y + 17, p.w - 8, 5, 2.5, 'rgb(16 32 44 / .22)');
  c.globalAlpha = p.safe > 0 && state.mode === 'play' ? (calm ? 0.6 : 0.55 + 0.45 * Math.sin(state.time * 24)) : 1;
  drawUtrust(c, p.x, p.y, p);
  c.globalAlpha = 1;
  if (p.shield) for (let i = 0; i < 12; i++) {
    const a = state.time * 1.4 + i * TAU / 12;
    diamond(c, p.x + Math.cos(a) * 76, p.y + Math.sin(a) * 28, 4.5, 4.5, PICKUPS.pqc.color);
  }
  if (state.field) drawField(c, p);
  TIMED.filter(k => p[k] > 0).forEach((k, i) => box(c, p.x - p.w / 2 + 2, p.y + 18.5 + i * 4, (p.w - 4) * p[k] / PICKUPS[k].time, 3, 1.5, PICKUPS[k].color));
  for (const s of state.sparks) {
    c.globalAlpha = Math.min(1, s.life * 3);
    diamond(c, s.x, s.y, s.size, s.size, s.color);
  }
  c.globalAlpha = 1;
  if (state.blast > 0) {
    const r = (1 - state.blast) * (W + H);
    c.strokeStyle = BLUE;
    c.globalAlpha = state.blast * 0.7;
    c.lineWidth = 26 * state.blast;
    c.beginPath();
    c.moveTo(p.x, p.y - r); c.lineTo(p.x + r, p.y); c.lineTo(p.x, p.y + r); c.lineTo(p.x - r, p.y);
    c.closePath();
    c.stroke();
    c.globalAlpha = 1;
  }
  drawShards(c);
  if (state.cheer) drawCheer(c, state.cheer);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '800 18px Saira, sans-serif';
  c.fillStyle = '#10202c';
  for (const f of state.floats) if (f.pill) drawPill(c, f); else c.fillText(f.text, clamp(f.x, 60 - EDGE, W - 60), f.y);
  if (state.bannerTime > 0 && state.banner && state.mode === 'play') {
    c.globalAlpha = Math.min(1, state.bannerTime * 2);
    c.font = `800 ${W < 700 ? 46 : 60}px Saira, sans-serif`;
    c.fillText(state.banner, W / 2, H * 0.62, W - 32);
    c.globalAlpha = 1;
  }
}

// The chase on the home page, in the spirit of the breaks in old maze games.
// Each pass runs the opposite way to the one before. In the last one the u.trust turns the tables.
const CHASES = [['nshield'], ['luna'], ['marvell'], ['nshield', 'luna', 'marvell']];
const CHASE = { tall: 76, floor: 70, friend: 0.56, step: 120, gap: 170 }; // tall: the strip's height, which sets the size of everything in it
const SCARED = { talk: 'curious', end: 'curious', grin: 'open' }, PROUD = { talk: 'star', end: 'star', grin: 'open' };
const chase = { pass: 0, clock: 0 }; // clock: seconds into this run

const chaseWidth = () => $('chase').clientWidth / $('chase').clientHeight * CHASE.tall;
// Every run lasts as long as its section of the music, on any screen. Then the strip stays empty for a moment.
const runTime = () => GALLOP_SECTIONS[chase.pass % CHASES.length].length;
function moveChase(dt) {
  chase.clock += dt;
  if (chase.clock >= runTime() + GALLOP.pause) { chase.clock = 0; chase.pass++; }
}
function drawChase() {
  const page = $('chase'), c = page.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(page.clientWidth * dpr), h = Math.round(page.clientHeight * dpr);
  if (!w || !h) return;
  if (page.width !== w || page.height !== h) { page.width = w; page.height = h; }
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, w, h);
  c.scale(h / CHASE.tall, h / CHASE.tall);

  const pass = calm ? CHASES.length - 1 : chase.pass, run = chase.clock / runTime(); // reduced motion: a still picture
  if (run > 1 && !calm) return;
  const width = chaseWidth(), turn = pass % CHASES.length, who = CHASES[turn], brave = turn === CHASES.length - 1;
  const way = pass % 2 ? -1 : 1, t = state.time, move = calm ? 0 : 1;
  const train = CHASE.gap + (who.length - 1) * CHASE.step;
  const lead = calm ? (width + train) / 2 : -75 + run * (width + train + 150);
  // Along the run, measured from the edge they come in by. The one behind keeps nearly catching up.
  const at = d => (way > 0 ? d : width - d);
  const lunge = move * Math.sin(run * 15) * 13;
  const friend = brave ? lead - train + lunge : lead;
  const foe = i => (brave ? lead - i * CHASE.step : lead - CHASE.gap - i * CHASE.step + lunge);

  const runner = (d, bob, scared, paint) => {
    const x = at(d), lift = 3 + move * Math.sin(t * 2.4 + bob) * 3; // the same gentle wobble as on How to play
    c.save();
    box(c, x - 46 + lift, CHASE.floor, 92 - lift * 2, 4, 2, 'rgb(16 32 44 / .2)');
    c.translate(x, CHASE.floor - 22 - lift);
    if (scared) for (let i = 0; i < 3; i++) { // drops of sweat fly off behind
      const k = move * (t * 1.7 + i / 3 + bob) % 1;
      c.globalAlpha = 1 - k;
      disc(c, -way * (44 + k * 24), -20 - i * 5 - Math.sin(k * Math.PI) * 9, 2.6, '#3f9be8');
    }
    c.globalAlpha = 1;
    c.rotate(move * way * (0.05 + Math.sin(t * 2.4 + bob + 1) * 0.03)); // leaning into the run
    paint();
    c.restore();
  };
  who.forEach((maker, i) => runner(foe(i), i * 1.3, brave, () => {
    const e = { x: 0, y: 3, maker, t: t + i, flash: 0, look: way }; // hunting: eyes on the u.trust ahead
    if (brave) Object.assign(e, { look: -way, scared: true });      // fleeing: frightened, eyes back over the shoulder
    if (maker === 'marvell') { c.scale(0.88, 0.88); drawMarvell(c, e); } else drawEnemy(c, e);
  }));
  runner(friend, 0.6, !brave, () => {
    c.scale(CHASE.friend, CHASE.friend);
    const munch = move * Math.abs(Math.sin(t * 9));
    drawFriend(c, t, { open: brave ? 0.4 + munch * 0.6 : munch * 0.8, wide: brave ? 1 : 0.1, done: brave ? 1 : 0, talking: true, said: t, mood: brave ? PROUD : SCARED });
  });
}

/* ---------- Page: HUD, panel, sizing ---------- */

const shown = {};
function setText(id, value) {
  if (shown[id] === value) return;
  shown[id] = value;
  $(id).textContent = value;
}
function hud() {
  const run = held ? held.state : state;
  fieldHud(run);
  setText('score', run.score.toLocaleString());
  setText('best', Math.max(run.best, run.score).toLocaleString());
  setText('racks', run.racks);
  setText('wave', run.wave);
  const n = run.player.chsms;
  if (shown.chsms !== n) {
    setText('chsms', n);
    $('chsms').classList.toggle('last', n === 1);
    diamonds(n).forEach((f, i) => $('gauge').children[i].style.setProperty('--fill', n === 1 ? 0 : f));
    $('gauge').classList.toggle('last', n === 1);
  }
  const fill = run.charge / fullCharge();
  if (shown.fill !== fill) {
    shown.fill = fill;
    $('zeroize').style.setProperty('--fill', fill);
    $('zeroize').classList.toggle('ready', fill === 1);
  }
}

function fieldHud(run) {
  const power = Math.round(run.energy * 100) / 100;
  if (shown.power === power && shown.field === run.field) return;
  shown.power = power;
  shown.field = run.field;
  const b = $('field');
  b.style.setProperty('--fill', power);
  b.classList.toggle('on', run.field);
  b.setAttribute('aria-pressed', run.field);
}

function showPanel(title, text, action, solid) {
  $('title').textContent = title;
  $('text').textContent = text;
  $('play').textContent = action;
  $('keys').textContent = state.mode === 'title'
    ? 'TAKE THE BAD HSMs OUT OF THE DATA CENTER'
    : touchFirst ? 'Drag to move and fire. Tap the buttons for the Distortion Field and Zeroize.'
      : 'Arrow keys or mouse to move, Space or click to fire, F for the Distortion Field, Z to zeroize, P to pause.';
  $('panel').classList.toggle('solid', solid);
  $('levels').hidden = state.mode !== 'title';
  $('scores').hidden = !scoresOpen();
  $('scores').caption.hidden = state.mode === 'scores'; // the title already says it
  $('start').hidden = scoresOpen();
  $('panel').classList.toggle('over', scoresOpen());
  $('guide').hidden = $('top').hidden = $('greet').hidden = $('chase').hidden = state.mode !== 'title';
  $('panel').classList.toggle('title', state.mode === 'title');
  $('panel').hidden = false;
  $('new').hidden = !(held && state.mode === 'title');
  $('start').classList.toggle('three', !$('new').hidden);
  $('home').disabled = $('tune').disabled = state.mode === 'title'; // the home page has its own music button
  $('zeroize').disabled = $('field').disabled = true;
  $('pause').disabled = state.mode !== 'paused';
  if (document.activeElement !== $('name')) $('play').focus({ preventScroll: true });
}
function hidePanel() {
  $('panel').hidden = true;
  $('zeroize').disabled = $('field').disabled = $('home').disabled = $('tune').disabled = false;
  $('pause').disabled = false;
  labelPause('Pause');
  document.activeElement?.blur();
  Object.assign(input, { left: false, right: false, fire: false, pointerX: null });
}

function labelPause(text) {
  $('pause').querySelector('span').textContent = text;
  $('pause').classList.toggle('held', text === 'Resume');
}

function togglePause() {
  if (state.mode === 'play') {
    state.mode = 'paused';
    showPanel('Paused', 'Your appliance is holding its position.', 'Resume', true);
    labelPause('Resume');
  } else if (state.mode === 'paused') {
    state.mode = 'play';
    hidePanel();
  }
}

// On desktops and tablets the two power buttons are at the left of the field, well above the u.trust, the rest in the header.
// On phones the four buttons used in play sit under the field, in reach of a thumb. Home stays out of the way at the top.
function placeControls() {
  const phone = layout === LAYOUTS.phone;
  (phone ? $('powers') : $('system')).append($('sound'), $('tune'), $('pause'));
  (phone ? document.querySelector('header') : $('system')).append($('home'));
  if (document.body.classList.toggle('phone', phone)) document.body.append($('powers'));
  else $('panel').before($('powers'));
}

function checkTurn() {
  const sideways = touchFirst && layout === LAYOUTS.phone && innerWidth > innerHeight && (screen.orientation?.type || '').startsWith('landscape');
  $('turn').hidden = !sideways;
  if (sideways && state.mode === 'play') togglePause();
}

function fit(reshape) {
  const box = canvas.parentElement.getBoundingClientRect();
  const strip = () => (layout === LAYOUTS.phone || !(state.mode === 'play' || state.mode === 'paused') ? 0 : STRIP);
  if (reshape) {
    layout = detectLayout(box.width / Math.max(1, box.height));
    [W, H] = layout.field((box.width - strip()) / Math.max(1, box.height));
    placeControls();
  }
  const css = Math.min((box.width - strip()) / W, box.height / H);
  EDGE = strip() / css;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = `${(W + EDGE) * css}px`;
  canvas.style.height = `${H * css}px`;
  canvas.width = Math.max(1, Math.round((W + EDGE) * css * dpr));
  canvas.height = Math.max(1, Math.round(H * css * dpr));
  scale = canvas.width / (W + EDGE);
  $('powers').style.setProperty('--left', `${(box.width - (W + EDGE) * css) / 2}px`);
  $('powers').style.setProperty('--bottom', `${(box.height - H * css) / 2 + 122 * css}px`); // well clear of the u.trust and its Distortion Field
  paintBackdrop();
}

/* ---------- Sound: short synthesised effects ---------- */

let audio = null, output = null, soundOn = true;
const SOUNDS = { // [wave, start Hz, end Hz, seconds, volume]
  fire: ['triangle', 1250, 520, 0.09, 0.07],
  hit: ['square', 300, 210, 0.05, 0.05],
  break: ['sawtooth', 260, 50, 0.2, 0.09],
  card: ['sine', 420, 250, 0.12, 0.05],
  dive: ['sine', 760, 210, 0.5, 0.05],
  pickup: ['triangle', 520, 1400, 0.22, 0.1],
  hurt: ['sawtooth', 190, 38, 0.55, 0.16],
  clear: ['triangle', 390, 980, 0.45, 0.1],
  start: ['triangle', 240, 760, 0.3, 0.1],
  fieldOn: ['sine', 180, 920, 0.5, 0.13],
  fieldOff: ['sine', 700, 130, 0.4, 0.1],
  zap: ['triangle', 1700, 380, 0.08, 0.06],
  boom: ['sawtooth', 320, 42, 0.32, 0.11],
  glide: ['sine', 300, 620, 0.6, 0.07],
  flare: ['sine', 260, 1500, 0.5, 0.09],
  launch: ['triangle', 420, 1300, 0.4, 0.05],
  seat: ['square', 420, 90, 0.12, 0.08],
  charge: ['sawtooth', 180, 1500, 0.28, 0.045],
  ping: ['triangle', 523, 520, 0.45, 0.08],
  zeroize: ['sawtooth', 900, 40, 0.8, 0.13],
  horn: ['sawtooth', 523, 523, 0.13, 0.05],
  chord: ['sawtooth', 523, 523, 1.7, 0.055],
  bell: ['triangle', 523, 523, 0.6, 0.045],
  thump: ['triangle', 520, 60, 0.35, 0.16],
};
function sfx(name, pitch = 1, wait = 0) { // pitch: 2 is an octave up
  if (!audio || !soundOn || ((state.mode === 'title' || scoresOpen()) && name !== 'pickup')) return;
  const [type, from, to, secs, vol] = SOUNDS[name];
  const t = audio.currentTime + wait;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from * pitch, t);
  osc.frequency.exponentialRampToValueAtTime(to * pitch, t + secs);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + secs);
  osc.connect(gain).connect(output);
  osc.start(t);
  osc.stop(t + secs);
}
// The rack is full: three quick horn calls, then a big held chord over a drum hit, with bells running up on top.
function rackFanfare() {
  const at = n => 2 ** (n / 12); // semitones above C
  for (const t of [0, 0.12, 0.24]) for (const n of [-5, 0, 4]) sfx('horn', at(n), t);
  for (const n of [0, 4, 7, 12]) sfx('chord', at(n), 0.4);
  sfx('chord', at(-12), 0.4);
  sfx('thump', 1, 0.4);
  [12, 16, 19, 24, 28, 31, 36].forEach((n, i) => sfx('bell', at(n), 0.5 + i * 0.07));
  if (soundOn) music?.duck(1.8);
}
// The Marvell's own sound: a crack, a deep thump, and then the pieces tinkling down.
let rumble = null;
function explode(audio, output, t) {
  if (!rumble) {
    rumble = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const d = rumble.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const part = (source, vol, at, secs) => {
    const gain = audio.createGain();
    gain.gain.setValueAtTime(vol, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + secs);
    source.connect(gain).connect(output);
  };
  const noise = audio.createBufferSource(), dark = audio.createBiquadFilter();
  noise.buffer = rumble;
  dark.type = 'lowpass';
  dark.frequency.setValueAtTime(7000, t);
  dark.frequency.exponentialRampToValueAtTime(160, t + 0.75);
  noise.connect(dark);
  part(dark, 0.3, t, 0.85);
  noise.start(t); noise.stop(t + 0.9);
  const tone = (type, from, to, at, secs, vol) => {
    const osc = audio.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + secs);
    part(osc, vol, at, secs);
    osc.start(at); osc.stop(at + secs);
  };
  tone('triangle', 210, 38, t, 0.5, 0.26);
  for (let i = 0; i < 16; i++) {
    const at = t + 0.12 + (i / 16) ** 1.3 * 1.1 + rand(0, 0.05), hz = 1500 * 2 ** (Math.floor(rand(0, 9)) / 5);
    tone(i % 3 ? 'triangle' : 'square', hz, hz * 0.94, at, rand(0.05, 0.13), (i % 3 ? 0.05 : 0.018) * (1 - i / 22));
  }
}
// A quarter second of silence, looped through an ordinary media element on touch devices. Phones that
// lack navigator.audioSession then treat the game like a video, so Silent mode doesn't mute it.
let hush = null;
function keepAudible() {
  if (!touchFirst || document.hidden) return;
  if (!hush) {
    const rate = 8000, n = rate / 4, wav = new DataView(new ArrayBuffer(44 + n));
    const text = (at, str) => [...str].forEach((ch, i) => wav.setUint8(at + i, ch.charCodeAt(0)));
    text(0, 'RIFF'); wav.setUint32(4, 36 + n, true); text(8, 'WAVEfmt '); wav.setUint32(16, 16, true);
    wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, rate, true); wav.setUint32(28, rate, true);
    wav.setUint16(32, 1, true); wav.setUint16(34, 8, true); text(36, 'data'); wav.setUint32(40, n, true);
    for (let i = 0; i < n; i++) wav.setUint8(44 + i, 128);
    hush = new Audio(URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
    hush.loop = true;
  }
  if ((soundOn || song !== 'off') && hush.paused) hush.play().catch(() => {});
}

// Browsers start sound only from a tap, click or key press, and iPhones suspend it again after a
// call, a lock or a switch to another app. So every tap checks that it is still running.
function wakeAudio() {
  try {
    // By default an iPhone's Silent mode mutes this kind of sound. The game has its own sound buttons.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      const boost = audio.createGain(), limit = audio.createDynamicsCompressor();
      boost.gain.value = 2.6; // loud enough for phone speakers; the limiter stops it clipping
      boost.connect(limit).connect(audio.destination);
      output = boost;
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
    keepAudible();
  } catch { /* no audio device */ }
}
for (const type of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, wakeAudio, true);

// Decodes the clip while the u.trust fades in, and takes the mouth movements from it.
async function loadVoice(cheer) {
  if (!audio) return;
  try {
    const bytes = Uint8Array.from(atob(cheer.clip), ch => ch.charCodeAt(0));
    cheer.voice = await audio.decodeAudioData(bytes.buffer);
    cheer.track = mouthTrack(cheer.voice.getChannelData(0), cheer.voice.sampleRate);
  } catch { /* the caption still shows, and the mouth keeps its silent track */ }
}
function speak(cheer) {
  if (!audio || !soundOn || !greeting.voice || !cheer.voice) return;
  const voice = audio.createBufferSource(), gain = audio.createGain();
  voice.buffer = cheer.voice;
  gain.gain.value = 0.5;
  voice.connect(gain).connect(output);
  voice.start();
  music?.duck(cheer.voice.duration);
}

// The Ride of the Valkyries plays on every page, but in the game only if the player turns it on there. It runs on from one
// page to the next, and after a pause it goes on where it stopped.
// Not used any more, but still here: the chase's own music ('chase') and the older themes with their versions for each page.
let music = null, musicBar = 0;
const TUNES = { title: 'ride', guide: 'ride', play: 'ride', over: 'ride', scores: 'ride' };
const GRAND = 58; // the bar where the ride turns to B major. The end of a game starts there.
// The full drums join once half the fleet is gone, or for a rack. The last three cHSMs make it hurry.
const musicFeel = () => (state.mode === 'play'
  ? { drums: !!(state.boss || state.refit) || state.enemies.length <= state.group.total / 2, quick: state.player.chsms <= 3 ? 1.12 : 1 }
  : { drums: scoresOpen(), quick: 1 });
function updateMusic() {
  const wanted = state.mode === 'play' ? playMusicIsOn() : song !== 'off';
  const tune = wanted && audio?.state === 'running' ? TUNES[state.mode] : undefined;
  if (music?.name !== tune || (tune && tune !== 'chase' && music.theme !== song)) {
    if (music) { musicBar = music.bar ?? 0; music.stop(); }
    music = !tune ? null : tune === 'chase' ? playGallop(audio, output, () => chase)
      : playMusic(audio, output, song, tune, musicFeel, state.mode === 'over' ? GRAND : musicBar);
  }
  music?.tick();
}

// The sound effects and the voice. The music has its own buttons.
function toggleSound() {
  soundOn = !soundOn;
  $('sound').querySelector('span').textContent = soundOn ? 'Effects on' : 'Effects off';
  $('sound').setAttribute('aria-pressed', soundOn);
  if (!soundOn && song === 'off') hush?.pause();
  if (soundOn) sfx('pickup'); // a chirp confirms that sound works
}

/* ---------- Input ---------- */

const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'fire', ArrowUp: 'fire' };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches?.('input[type=text]')) { // typing, not playing
    if (e.code === 'Enter' && !e.isComposing) { if (e.target === $('name')) playOrResume(); else e.target.blur(); }
    return;
  }
  // Keys used to steer and shoot wait longer, because they may still be held down from the game.
  if (scoresOpen()) { if (!e.repeat && !['Tab', 'ShiftLeft', 'ShiftRight'].includes(e.code)) { e.preventDefault(); closeScores(KEYS[e.code] ? 3000 : 1500); } return; }
  if (state.mode === 'guide') { e.preventDefault(); if (!e.repeat) pressGuide(); return; }
  if (e.code === 'KeyM' && !e.repeat) toggleSound();
  if (e.code === 'KeyN' && !e.repeat && !$('tune').disabled) togglePlayMusic();
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) togglePause();
  if (e.code === 'KeyH' && !e.repeat) goHome();
  if (state.mode !== 'play') return;
  if (e.code === 'KeyZ') zeroize();
  if (e.code === 'KeyF' && !e.repeat) toggleField();
  if (KEYS[e.code]) { input[KEYS[e.code]] = true; e.preventDefault(); }
});
addEventListener('keyup', e => {
  if (!KEYS[e.code]) return;
  input[KEYS[e.code]] = false;
  if (state.mode === 'play') e.preventDefault();
});

const fieldX = e => {
  const r = canvas.getBoundingClientRect();
  return (e.clientX - r.left) / r.width * (W + EDGE) - EDGE;
};
const nearPowers = e => {
  const r = $('powers').getBoundingClientRect(), slack = 14;
  return e.clientX < r.right + slack && e.clientY > r.top - slack && e.clientY < r.bottom + slack;
};
let finger = null;
canvas.addEventListener('pointerdown', e => {
  if (state.mode !== 'play') return;
  if (EDGE && e.pointerType !== 'mouse' && nearPowers(e)) return; // a finger that just missed a power button
  if (finger !== null && finger !== e.pointerId) { zeroize(); return; } // second finger
  finger = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  input.pointerX = fieldX(e);
  input.fire = true;
});
canvas.addEventListener('pointermove', e => { if (state.mode === 'play' && (finger === null || finger === e.pointerId)) input.pointerX = fieldX(e); });
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => {
  if (finger !== e.pointerId) return;
  finger = null;
  input.fire = false;
});

$('levels').addEventListener('change', e => setLevel(e.target.value));
function playOrResume() {
  if (state.mode === 'paused') togglePause(); else if (held) resumeHeld(); else startGame();
}
$('play').addEventListener('click', playOrResume);
$('new').addEventListener('click', startGame);
$('guide').addEventListener('click', openGuide);
$('name').addEventListener('input', e => setName(e.target.value));
// The voice keeps its own setting while the u.trust is off. Choosing the voice then brings both back.
$('hsm').addEventListener('click', () => setGreeting('hsm', !greeting.hsm));
$('voice').addEventListener('click', () => {
  const on = !(greeting.hsm && greeting.voice);
  if (on) setGreeting('hsm', true);
  setGreeting('voice', on);
});
$('music').addEventListener('click', () => {
  const songs = Object.keys(SONGS);
  setSong(songs[(songs.indexOf(song) + 1) % songs.length]);
});
$('top').addEventListener('click', () => {
  showScores(loadScores());
  openScores('scores', 'High scores', '');
});
// Close on click, not press, so the same tap can't land on a button of the start page.
// A press that began before the scores were ready, or that only leaves the name box, doesn't count.
let pressCounts = true;
const page = document.querySelector('main');
let swipe = null, swiped = false;
page.addEventListener('pointerdown', e => {
  swiped = false;
  if (e.isPrimary) swipe = state.mode === 'guide' ? { x: e.clientX, y: e.clientY } : null;
  pressCounts = !scoresOpen() || (document.activeElement?.id !== 'myName' && document.body.classList.contains('ready'));
}, true);
page.addEventListener('pointerup', e => {
  if (!swipe || !e.isPrimary) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  swipe = null;
  if (state.mode !== 'guide' || Math.abs(dx) < 40 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
  swiped = true; // the click that may follow must not turn another page or land on the home page
  swipeGuide(dx < 0);
}, true);
page.addEventListener('pointercancel', () => { swipe = null; }, true);
page.addEventListener('click', e => {
  if (swiped) { swiped = false; e.preventDefault(); e.stopPropagation(); }
  else if (state.mode === 'guide') { e.stopPropagation(); pressGuide(); }
  else if (e.target.closest('.mine td:nth-child(2)')) $('myName').focus(); // anywhere on the name edits it
  else if (scoresOpen()) {
    e.stopPropagation();
    if (pressCounts) closeScores(1500); else if (document.activeElement?.id === 'myName') document.activeElement.blur();
  }
}, true);
// Act on press, not click: a second finger never produces a click while the first one drags.
for (const [id, act] of [['zeroize', zeroize], ['field', toggleField], ['sound', toggleSound], ['tune', togglePlayMusic], ['pause', togglePause], ['home', goHome]]) {
  $(id).addEventListener('pointerdown', e => { e.preventDefault(); act(); });
  $(id).addEventListener('click', e => { if (e.detail === 0) act(); }); // keyboard and assistive tech
  $(id).addEventListener('pointerup', () => $(id).blur());
}
addEventListener('blur', () => { if (state.mode === 'play') togglePause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) hush?.pause(); if (document.hidden && state.mode === 'play') togglePause(); });
new ResizeObserver(() => {
  const title = state.mode === 'title';
  if (title) showTitle();
  else fit(state.mode === 'guide' || scoresOpen());
  checkTurn();
}).observe(canvas.parentElement);

/* ---------- Loop ---------- */

const STEP = 1 / 120;
let last = 0, bank = 0;
function frame(now) {
  bank += Math.min(0.1, (now - last) / 1000);
  last = now;
  while (bank >= STEP) {
    bank -= STEP;
    if (state.mode === 'guide') { state.guide += STEP; state.time += STEP; }
    if (state.mode === 'title') { moveChase(STEP); if (!calm) state.time += STEP; }
    if (state.mode === 'play' || (scoresOpen() && !calm)) update(STEP);
  }
  draw();
  if (state.mode === 'title') drawChase();
  hud();
  updateMusic();
  requestAnimationFrame(frame);
}
addEventListener('hashchange', () => { if (state.mode === 'title') showTitle(); });

setName(load('hsm-invaders-name') || '');
$('name').value = state.name;
// Everything starts off, on Medium. When these defaults last changed (version 4), the saved music and level were
// dropped once for everyone. The u.trust and voice switches count since version 2.
const settings = Number(load('hsm-invaders-settings')), current = settings >= 4;
save('hsm-invaders-settings', '4');
for (const key of Object.keys(greeting)) setGreeting(key, settings >= 2 && load(`hsm-invaders-${key}`) === 'on');
setLevel(current ? load('hsm-invaders-level') : 'medium');
const savedSong = load('hsm-invaders-music');
setPlayMusic(current && load('hsm-invaders-play-music') === 'on');
setSong(current && savedSong && savedSong !== 'off' ? 'valkyries' : 'off'); // someone who had an older theme on keeps music
showTitle();
checkTurn();
requestAnimationFrame(frame);
