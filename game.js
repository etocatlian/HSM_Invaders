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

// pace: enemy speed. fire: how often they shoot. dive: how often they dive.
// tough: waves of extra toughness, added to the usual climb.
const LEVELS = {
  easy: { pace: 0.75, fire: 0.6, dive: 0.4, tough: -2 },
  medium: { pace: 1, fire: 1, dive: 1, tough: 0 },
  hard: { pace: 1.4, fire: 2.2, dive: 2.5, tough: 4 },
};
const BOSS_EVERY = 5;

// Units take one to three hits. The screen colour shows how many are left.
const POINTS = [50, 100, 200];
const SCREENS = ['#d9f0e4', '#ffc24d', '#ff7a5c'];
const MAKERS = {
  nshield: { spark: '#8d979e' },
  luna: { spark: '#2443c4' },
};

// The Marvell card crosses above the fleet from right to left. The crossing takes the same time
// on every screen, so it glides slower on a narrow phone. It pays 10 times the wave's best unit.
const MARVELL = { crossing: 7, first: [5, 11], again: [14, 24], bonus: 10, spark: '#e8855c' };

// The Utimaco Marketing Distortion Field: seconds of full power, and seconds to recharge.
const FIELD = { drain: 8, refill: 18, rx: 94, ry: 80 };
const BUZZWORDS = ['Market leading!', 'Future proof!', 'Best in class!', 'Synergy!', 'Next generation!', 'Paradigm shift!', 'Award winning!', 'Seamless!'];

const PICKUPS = {
  tenant: { label: 'Multi-tenant', color: '#1d62b5', time: 9 },
  tps: { label: 'High TPS', color: '#0c7f86', time: 9 },
  pqc: { label: 'PQC shield', color: '#a33b76', time: 0 },
};

// Field size in game units. It follows the screen's shape and is fixed during a run.
let W = 960, H = 600, scale = 1, backdrop = null;

// Desktops play on a wide field, phones on a tall one with bigger, fewer units. Tablets follow
// the way they are held. Adding #phone or #desktop to the address previews either layout.
// zeroize is the number of kills that charge the blast. calm marks a field too narrow to dodge full
// fire: the fleet shoots less there, and the rack drops one or two cards with a gap to slip through.
const LAYOUTS = {
  desktop: { cols: () => (W >= 940 ? 7 : 6), pitch: 120, zeroize: 18, field: a => [Math.round(clamp(600 * a, 800, 1200)), 600] },
  tablet: { cols: () => 4, pitch: 114, zeroize: 14, field: a => [540, Math.round(clamp(540 / a, 700, 900))] },
  phone: { cols: () => 2, pitch: 0, unit: 1.2, zeroize: 10, calm: 0.6, field: a => [400, Math.round(clamp(400 / a, 540, 900))] },
};
let layout = LAYOUTS.desktop;

function detectLayout(aspect) {
  const forced = location.hash.slice(1);
  if (forced === 'phone' || forced === 'desktop') return LAYOUTS[forced];
  if (!touchFirst) return LAYOUTS.desktop;
  if (Math.min(screen.width, screen.height) < 600) return LAYOUTS.phone;
  return aspect < 1 ? LAYOUTS.tablet : LAYOUTS.desktop;
}

const state = { mode: 'title', time: 0, wave: 1, score: 0, best: 0, level: 'medium' };
const input = { left: false, right: false, fire: false, pointerX: null };

// Each level keeps its own best score. Medium uses the key from before levels existed.
const bestKey = () => (state.level === 'medium' ? 'hsm-invaders-best' : `hsm-invaders-best-${state.level}`);
function load(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function save(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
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
    enemies: [], shots: [], cards: [], pickups: [], sparks: [], floats: [], boss: null, cheer: null, marvell: null, marvellIn: 0, topPoints: 50,
    group: { x: 0, y: 0, phase: 0, amp: 0, total: 1 },
    player: { x: W / 2, y: H - 42, w: 124, h: 30, cool: 0, safe: 0, chsms: CHSMS, shield: false, tenant: 0, tps: 0 },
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
  state.cards = [];
  state.boss = null;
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
  const rows = paired ? Math.max(4, f.rows) : f.rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (!paired && !f.has(c, r, mid)) continue;
    const [gap, shift] = paired ? f.pair(r) : [pitch, f.rows === 3 && r % 2 && W >= 900 ? 20 : 0];
    const tough = Math.floor((n - 1 + LEVELS[state.level].tough) / 2) - r;
    const hp = clamp(tough, 0, 2) + 1;
    state.enemies.push({
      maker: (r + n) % 2 ? 'nshield' : 'luna', hp, max: hp, w: 104 * size, h: 30 * size, scale: size,
      hx: (c - mid) * gap + shift, hy: r * 44 * size,
      x: 0, y: -100, mode: 'rank', t: rand(0, 9), flash: 0,
    });
  }
  const reach = Math.max(...state.enemies.map(e => Math.abs(e.hx))) + 52 * size;
  state.topPoints = Math.max(...state.enemies.map(e => POINTS[e.max - 1]));
  state.marvellIn = rand(...MARVELL.first);
  state.group = { x: W / 2, y: -rows * 44 * size, phase: 0, amp: Math.max(16, W / 2 - reach - 14), total: state.enemies.length };
  p.safe = Math.max(p.safe, 1);
  say(`Wave ${n}`);
}

function say(text) { state.banner = text; state.bannerTime = 1.8; }

function startGame() {
  fit(true);
  resetWorld();
  state.score = 0;
  state.mode = 'play';
  startWave(1);
  hidePanel();
  sfx('start');
}

function showTitle() {
  state.mode = 'title';
  resetWorld();
  startWave(1);
  state.banner = '';
  showPanel('HSM Invaders', 'The nShields and Lunas are leaving their racks. Slide your u.trust into place and answer with blue diamonds.', 'Play', false);
}

/* ---------- Simulation ---------- */

function update(dt) {
  state.time += dt;
  const p = state.player;
  if (state.mode === 'title') autopilot(p);
  movePlayer(p, dt);
  updateField(dt);
  moveGroup(dt);
  if (state.boss) moveBoss(state.boss, dt);
  if (state.mode === 'play') moveMarvell(dt);
  if (state.cheer) updateCheer(state.cheer, dt);
  moveShots(dt);
  moveCards(p, dt);
  movePickups(p, dt);

  for (const s of state.sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 260 * dt; s.life -= dt; }
  state.sparks = state.sparks.filter(s => s.life > 0);
  for (const f of state.floats) { f.y -= 34 * dt; f.life -= dt; }
  state.floats = state.floats.filter(f => f.life > 0);
  state.bannerTime -= dt;
  state.shake = Math.max(0, state.shake - dt * 2.5);
  state.blast = Math.max(0, state.blast - dt * 1.6);

  if (state.mode === 'title') {
    if (state.enemies.length < 4) startWave(1 + Math.floor(Math.random() * 4)), state.banner = '';
    return;
  }
  if (!state.enemies.length && !state.boss) {
    if (!state.nextWave) {
      state.nextWave = CHEER_TIME;
      addScore(100 * state.wave);
      state.cards = [];
      state.cheer = { ...nextCheer(), t: 0 };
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
  return { text, clip };
}
function updateCheer(c, dt) {
  const before = c.t;
  c.t += dt;
  if (before < 0.55 && c.t >= 0.55) { speak(c); $('live').textContent = c.text; }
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
  p.x = clamp(p.x, p.w / 2 + 4, W - p.w / 2 - 4);
  p.safe -= dt; p.tenant -= dt; p.tps -= dt; p.cool -= dt;
  if ((input.fire || state.mode === 'title') && p.cool <= 0) {
    p.cool = state.mode === 'title' ? 0.55 : p.tps > 0 ? 0.13 : 0.27;
    const muzzle = p.y - p.h / 2 - 8;
    for (const vx of p.tenant > 0 ? [-120, 0, 120] : [0]) state.shots.push({ x: p.x, y: muzzle, vx, vy: -620 });
    sfx('fire');
  }
}

function moveGroup(dt) {
  const g = state.group, lv = LEVELS[state.level];
  const alive = state.enemies.length;
  if (!alive) return;
  const thin = 1 - alive / g.total;
  g.phase += dt * lv.pace * (0.55 + state.wave * 0.03 + thin * 0.8);
  const top = state.mode === 'title' ? 40 : 96; // room for the Marvell card
  if (g.y < top) g.y = Math.min(top, g.y + 190 * dt);
  else if (state.mode === 'play') g.y += dt * lv.pace * (3.5 + state.wave * 0.7) * (1 + thin * 2);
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
      e.y += (170 + state.wave * 8) * lv.pace * dt;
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
  if (state.mode !== 'play' || g.y < top) return;

  if (breached) { g.y = top; say('Rack breach'); hurt(true); }
  const rank = state.enemies.filter(e => e.mode === 'rank');
  if (!rank.length) return;
  if (Math.random() < dt * lv.fire * (layout.calm || 1) * (0.55 + state.wave * 0.12)) {
    const e = rank[Math.floor(Math.random() * rank.length)];
    attack(e);
  }
  const divers = state.enemies.length - rank.length;
  if (divers < 1 + state.wave * lv.dive / 4 && Math.random() < dt * lv.dive * (0.08 + state.wave * 0.035)) {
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
    fan = rage > 0.5 ? 2 : 1;
    spread = 130;
  }
  for (let i = 0; i < fan; i++) throwCard(b.x, b.y + b.h / 2, (i - (fan - 1) / 2) * spread, 215 * lv.pace);
}

function moveMarvell(dt) {
  const m = state.marvell;
  if (!m) {
    if (!state.enemies.length || (state.marvellIn -= dt) > 0) return;
    state.marvell = { x: W + 70, y: 36, w: 128, h: 42, fire: 0.9 };
    sfx('glide');
    return;
  }
  m.x -= (W + 140) / MARVELL.crossing * dt;
  if (m.x < -70) { state.marvell = null; state.marvellIn = rand(...MARVELL.again); return; }
  const lv = LEVELS[state.level];
  if (!state.enemies.length || (m.fire -= dt * lv.fire) > 0 || m.x < 20 || m.x > W - 20) return;
  m.fire = 1.3;
  state.cards.push({ kind: 'chip', x: m.x, y: m.y + 26, vx: rand(-45, 45), vy: (190 + state.wave * 8) * lv.pace, w: 17, h: 17, a: 0, va: 2 });
  sfx('card');
}

function hitMarvell() {
  const m = state.marvell, points = state.topPoints * MARVELL.bonus;
  state.marvell = null;
  state.marvellIn = rand(...MARVELL.again);
  burst(m.x - 30, m.y, 14, MARVELL.spark);
  burst(m.x + 30, m.y, 14, '#1d6b45');
  addScore(points);
  state.floats.push({ x: m.x, y: m.y + 8, text: `+${points.toLocaleString()}`, life: 1.6 });
  sfx('bonus');
}

// nShields throw tumbling smart cards. Lunas drop PED keys, faster and aimed at the player.
function attack(e) {
  const speed = (190 + state.wave * 8) * LEVELS[state.level].pace;
  if (e.maker === 'nshield') { throwCard(e.x + 8, e.y + 18, rand(-30, 30), speed); return; }
  state.cards.push({ kind: 'key', x: e.x, y: e.y + 18, vx: clamp((state.player.x - e.x) * 0.22, -60, 60), vy: speed * 1.2, w: 11, h: 24, a: 0, va: 0 });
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
    if (state.marvell && hits(s, state.marvell)) { s.gone = true; hitMarvell(); continue; }
    const b = state.boss;
    if (b && hits(s, b)) { s.gone = true; hitBoss(b, 1, s.x, s.y); }
  }
  state.shots = state.shots.filter(s => !s.gone && s.y > -20 && s.x > -20 && s.x < W + 20);
  state.enemies = state.enemies.filter(e => e.hp > 0);
}

function damage(e, n) {
  e.hp -= n; e.flash = 0.1;
  if (e.hp > 0) { burst(e.x, e.y, 4, '#fff'); sfx('hit'); return; }
  burst(e.x, e.y, 14, MAKERS[e.maker].spark);
  sfx('break');
  if (state.mode !== 'play') return;
  state.charge = Math.min(layout.zeroize, state.charge + 1);
  const points = POINTS[e.max - 1] * (e.mode === 'dive' ? 2 : 1);
  addScore(points);
  state.floats.push({ x: e.x, y: e.y, text: `+${points}`, life: 0.8 });
  state.sinceDrop++;
  if (state.sinceDrop > 11 || Math.random() < 0.05) {
    state.sinceDrop = 0;
    const kinds = Object.keys(PICKUPS);
    state.pickups.push({ x: e.x, y: e.y, w: 34, h: 34, kind: kinds[Math.floor(Math.random() * kinds.length)] });
  }
}

function hitBoss(b, n, x, y) {
  b.hp -= n; b.flash = 0.06;
  burst(x, y, 4, '#fff');
  sfx('hit');
  if (b.hp > 0) return;
  for (let i = 0; i < 6; i++) burst(b.x + rand(-55, 55), b.y + rand(-80, 80), 14, i % 2 ? MAKERS.luna.spark : MAKERS.nshield.spark);
  addScore(2500);
  state.floats.push({ x: b.x, y: b.y, text: '+2500', life: 1.6 });
  state.boss = null;
  state.cards = [];
  state.shake = 1;
  if (state.player.chsms < CHSMS) state.player.chsms++;
  sfx('zeroize');
}

function moveCards(p, dt) {
  for (const c of state.cards) {
    c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.va * dt;
    if (state.field && inField(c)) { c.gone = true; buzz(c.x, c.y); }
    else if (hits(c, p)) { c.gone = true; hurt(); }
  }
  state.cards = state.cards.filter(c => !c.gone && c.y < H + 30);
}

function movePickups(p, dt) {
  for (const k of state.pickups) {
    k.y += 120 * dt;
    if (!hits(k, p)) continue;
    k.gone = true;
    const def = PICKUPS[k.kind];
    if (k.kind === 'pqc') p.shield = true; else p[k.kind] = def.time;
    state.floats.push({ x: p.x, y: p.y - 34, text: def.label, life: 1.3 });
    sfx('pickup');
  }
  state.pickups = state.pickups.filter(k => !k.gone && k.y < H + 30);
}

function hurt(unblockable) {
  const p = state.player;
  if (state.mode !== 'play' || ((p.safe > 0 || state.field) && !unblockable)) return;
  state.shake = 1;
  p.safe = 2;
  if (p.shield && !unblockable) { p.shield = false; burst(p.x, p.y, 16, PICKUPS.pqc.color); sfx('hit'); return; }
  p.chsms--;
  burst(p.x, p.y, 22, BLUE);
  sfx('hurt');
  if (p.chsms > 0) return;
  const record = state.score > state.best;
  saveBest();
  state.mode = 'over';
  state.field = false;
  showPanel('Tamper detected', `You reached wave ${state.wave} with ${state.score.toLocaleString()} points.\n${record ? 'That is a new best score.' : `Your best is ${state.best.toLocaleString()}.`}`, 'Play again', true);
}

function zeroize() {
  if (state.mode !== 'play' || state.charge < layout.zeroize) return;
  state.blast = 1;
  state.shake = 1;
  state.cards = [];
  sfx('zeroize');
  for (const e of state.enemies) if (e.y > 0) damage(e, 2);
  state.enemies = state.enemies.filter(e => e.hp > 0);
  if (state.marvell) hitMarvell();
  if (state.boss) hitBoss(state.boss, 10, state.boss.x, state.boss.y);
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
function drawUtrust(c, x, y, p) {
  c.save();
  c.translate(x - 62, y - 15);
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
  diamonds(p.chsms).forEach((fill, i) => {
    const x = 84 + i * 6;
    diamond(c, x, 13, 2.4, 3.6, '#1d3fae');
    c.save();
    c.beginPath(); c.rect(x - 2.4, 9, p.chsms === 1 && i === 0 ? 4.8 : 4.8 * fill, 8); c.clip();
    diamond(c, x, 13, 2.4, 3.6, p.chsms === 1 ? '#ff5a4d' : '#fff');
    c.restore();
  });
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

function drawFace(c, e, x, y, w, h) {
  box(c, x, y, w, h, 1.5, e.off ? '#14161a' : SCREENS[clamp(e.hp, 1, 3) - 1]);
  if (e.off) return;
  const blink = !calm && e.t % 4 < 0.14;
  const look = clamp((state.player.x - e.x) / 160, -1, 1) * 1.5;
  const mid = x + w / 2;
  c.fillStyle = '#1c1f26';
  for (const lean of [1, -1]) {
    const ex = mid - lean * 5;
    c.fillRect(ex - 2 + look, y + (blink ? 9 : 7), 4, blink ? 1.4 : 5.5);
    c.beginPath();
    c.moveTo(ex - 4, y + 4.5 - lean * 1.8); c.lineTo(ex + 4, y + 4.5 + lean * 1.8);
    c.lineTo(ex + 4, y + 6.5 + lean * 1.8); c.lineTo(ex - 4, y + 6.5 - lean * 1.8);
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

// The boss: an open rack of five units that go dark as it takes damage.
function drawBoss(c, b) {
  box(c, b.x - 64, b.y - 86, 128, 172, 5, b.flash > 0 ? '#fff' : '#241f2b');
  box(c, b.x - 51, b.y - 74, 102, 148, 2, '#0f0c13');
  const lit = Math.ceil(b.hp / b.max * 5);
  for (let i = 0; i < 5; i++) {
    const off = i >= lit;
    drawEnemy(c, { x: b.x, y: b.y - 58 + i * 29, maker: i % 2 ? 'luna' : 'nshield', hp: 3, off, t: b.t + i, flash: 0, scale: 0.94 });
  }
  for (const s of [-57.5, 57.5]) for (let i = 0; i < 7; i++) disc(c, b.x + s, b.y - 72 + i * 24, 2, '#8d849b');
}

// Marvell: a PCIe card seen from above. Steel bracket leading, copper finned heatsink, gold edge contacts.
function drawMarvell(c, { x, y }) {
  c.save();
  c.translate(x, y);
  c.translate(-68, -20);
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
  box(c, 37, 7, 82, 19, 2, '#23272b');
  c.fillStyle = '#fff';
  c.font = '800 16px Saira, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('Marvell', 78, 17.5);
  c.restore();
}

function drawCard(c, k) {
  c.save();
  c.translate(k.x, k.y);
  if (k.kind === 'chip') {
    for (const p of [-5, 0, 5]) {
      box(c, p - 1.2, -11, 2.4, 22, 0.5, '#d99a1c');
      box(c, -11, p - 1.2, 22, 2.4, 0.5, '#d99a1c');
    }
    box(c, -8, -8, 16, 16, 1.5, '#14583a');
    box(c, -4.5, -4.5, 9, 9, 1, '#e8855c');
    c.restore();
    return;
  }
  if (k.kind === 'key') {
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

function drawPickup(c, k) {
  const { color } = PICKUPS[k.kind];
  diamond(c, k.x, k.y, 21, 21, '#fff');
  diamond(c, k.x, k.y, 17.5, 17.5, color);
  if (k.kind === 'tenant') for (const d of [-6, 0, 6]) diamond(c, k.x + d, k.y + Math.abs(d) * 0.4, 2.6, 4.5, '#fff');
  if (k.kind === 'tps') for (const d of [-5, 0, 5]) diamond(c, k.x, k.y + d, 5, 3, '#fff');
  if (k.kind === 'pqc') { diamond(c, k.x, k.y, 9, 9, '#fff'); diamond(c, k.x, k.y, 5.5, 5.5, color); }
}

// The congratulating u.trust: a close-up with its display as the face, and a speech bubble.
function drawCheer(c, { text, t }) {
  const smile = clamp((t - 0.35) / 0.35, 0, 1);
  const talking = t > 0.55 && t < 0.55 + 0.35 + text.length * 0.062;
  const bob = calm ? 0 : Math.sin(t * 5) * 3;
  const z = Math.min(1.9, (W - 24) / 190);
  c.save();
  c.globalAlpha = clamp(t / 0.45, 0, 1) * clamp((CHEER_TIME - t) / 0.4, 0, 1);
  c.translate(W / 2, H * 0.46);
  const glow = c.createRadialGradient(0, 20, 20, 0, 20, 190 * z);
  glow.addColorStop(0, 'rgb(255 255 255 / .95)'); glow.addColorStop(1, 'rgb(255 255 255 / 0)');
  c.fillStyle = glow;
  c.fillRect(-W / 2, -H * 0.46, W, H);
  c.font = `800 ${W < 700 ? 27 : 36}px Saira, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const tw = Math.min(W - 60, c.measureText(text).width), top = -52 * z - 36;
  c.beginPath();
  c.roundRect(-tw / 2 - 20, top - 30, tw + 40, 60, 14);
  c.moveTo(46 * z, top + 26); c.lineTo(38 * z, top + 54); c.lineTo(18 * z, top + 26);
  c.fillStyle = BLUE;
  c.fill();
  c.fillStyle = '#fff';
  c.fillText(text, 0, top + 2, W - 60);

  c.translate(0, bob);
  c.scale(z, z);
  if (!calm) c.rotate(Math.sin(t * 5) * 0.02);
  box(c, -84, 44 - bob / z, 168, 6, 3, 'rgb(16 32 44 / .18)');
  box(c, -92, -34, 184, 72, 6, '#14181c');
  box(c, -92, -34, 184, 6, 4, '#59646d');
  for (const x of [-88, 83]) box(c, x, -22, 5, 48, 2.5, '#8c98a1');
  box(c, -77, -20, 66, 46, 4, '#2b3238');
  for (let i = 0; i < 8; i++) for (let k = 0; k < 11; k++) disc(c, -73 + k * 5.6 + (i % 2) * 2.6, -15 + i * 5.2, 1.5, '#0b0d0f');
  c.fillStyle = '#fff';
  c.font = '800 18px Saira, sans-serif';
  c.fillText('u.trust', -44, 4);
  box(c, -5, -24, 82, 54, 5, '#8c98a1');
  box(c, -2, -21, 76, 48, 3, '#2f5cf0');
  // Face: diamond eyes that turn into happy arcs, rosy cheeks, and a mouth that moves while talking.
  c.strokeStyle = '#fff';
  c.lineWidth = 3.6;
  c.lineCap = 'round';
  for (const x of [20, 52]) {
    if (smile < 0.5) { diamond(c, x, -6, 4.5, 6, '#fff'); continue; }
    c.beginPath(); c.arc(x, -3, 6.5, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
    disc(c, x + (x < 36 ? -8 : 8), 6, 3.4, 'rgb(255 170 200 / .75)');
  }
  const open = talking ? 3 + Math.abs(Math.sin(t * 17)) * 9 : 5;
  c.fillStyle = '#fff';
  c.beginPath();
  c.moveTo(36 - 7 - 6 * smile, 9);
  c.quadraticCurveTo(36, 9 + smile, 36 + 7 + 6 * smile, 9);
  c.quadraticCurveTo(36, 9 + (open + 7) * smile + 2, 36 - 7 - 6 * smile, 9);
  c.fill();
  c.stroke();
  c.restore();
}

// A bright cold aisle in one-point perspective, painted once per resize.
function paintBackdrop() {
  const s = scale;
  const cv = document.createElement('canvas');
  cv.width = canvas.width; cv.height = canvas.height;
  const c = cv.getContext('2d');
  c.scale(s, s);
  const vx = W / 2, vy = H * 0.46;
  const X = (side, z) => vx + side * (W / 2) / z;
  const Y = (v, z) => vy + v * (v < 0 ? vy : H - vy) / z;
  const quad = (pts, fill) => {
    c.fillStyle = fill;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fill();
  };
  c.fillStyle = '#eef6fa'; c.fillRect(0, 0, W, H);
  const far = 4.6;
  quad([[0, H], [X(-1, far), Y(1, far)], [X(1, far), Y(1, far)], [W, H]], '#c4dbe7');
  c.strokeStyle = '#dcebf3';
  c.lineWidth = 2;
  for (let i = -4; i <= 4; i++) { c.beginPath(); c.moveTo(X(i / 4, 1), H); c.lineTo(X(i / 4, far), Y(1, far)); c.stroke(); }
  for (let z = 1.12; z < far; z *= 1.24) { c.beginPath(); c.moveTo(X(-1, z), Y(1, z)); c.lineTo(X(1, z), Y(1, z)); c.stroke(); }
  for (let z = 1.15; z < far; z *= 1.5) quad([[X(-0.3, z), Y(-1, z)], [X(0.3, z), Y(-1, z)], [X(0.3, z * 1.25), Y(-1, z * 1.25)], [X(-0.3, z * 1.25), Y(-1, z * 1.25)]], '#fff');
  quad([[X(-1, far), Y(-1, far)], [X(1, far), Y(-1, far)], [X(1, far), Y(1, far)], [X(-1, far), Y(1, far)]], '#f8fcfe');
  diamond(c, vx, vy, W / far * 0.2, W / far * 0.2, '#a9cfe3');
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
    diamond(c, x * W, y * H, r, r, '#e3f1f8');
  }
  // A light veil keeps the play area calm behind the sprites.
  c.fillStyle = '#e6f2f8';
  c.fillRect(0, 0, W, H);
  backdrop = cv;
}

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(backdrop, 0, 0);
  const jolt = calm ? 0 : state.shake * 5;
  ctx.setTransform(scale, 0, 0, scale, rand(-jolt, jolt) * scale, rand(-jolt, jolt) * scale);
  const p = state.player;

  for (const s of state.shots) {
    diamond(ctx, s.x, s.y + 13, 3, 14, 'rgb(29 98 181 / .28)');
    diamond(ctx, s.x, s.y, 7.5, 7.5, BLUE);
  }
  for (const e of state.enemies) drawEnemy(ctx, e);
  if (state.marvell) drawMarvell(ctx, state.marvell);
  if (state.boss) drawBoss(ctx, state.boss);
  for (const k of state.cards) drawCard(ctx, k);
  for (const k of state.pickups) drawPickup(ctx, k);

  if (state.mode !== 'over') {
    box(ctx, p.x - 58, p.y + 17, 116, 5, 2.5, 'rgb(16 32 44 / .22)');
    ctx.globalAlpha = p.safe > 0 && state.mode === 'play' ? (calm ? 0.6 : 0.55 + 0.45 * Math.sin(state.time * 24)) : 1;
    drawUtrust(ctx, p.x, p.y, p);
    ctx.globalAlpha = 1;
    if (p.shield) for (let i = 0; i < 12; i++) {
      const a = state.time * 1.4 + i * TAU / 12;
      diamond(ctx, p.x + Math.cos(a) * 76, p.y + Math.sin(a) * 28, 4.5, 4.5, PICKUPS.pqc.color);
    }
    if (state.field) drawField(ctx, p);
    [['tenant', 0], ['tps', 6]].forEach(([k, dy]) => {
      if (p[k] > 0) box(ctx, p.x - 60, p.y + 19 + dy, 120 * p[k] / PICKUPS[k].time, 4, 2, PICKUPS[k].color);
    });
  }
  for (const s of state.sparks) {
    ctx.globalAlpha = Math.min(1, s.life * 3);
    diamond(ctx, s.x, s.y, s.size, s.size, s.color);
  }
  ctx.globalAlpha = 1;
  if (state.blast > 0) {
    const r = (1 - state.blast) * (W + H);
    ctx.strokeStyle = BLUE;
    ctx.globalAlpha = state.blast * 0.7;
    ctx.lineWidth = 26 * state.blast;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r, p.y); ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r, p.y);
    ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (state.cheer) drawCheer(ctx, state.cheer);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 18px Saira, sans-serif';
  ctx.fillStyle = '#10202c';
  for (const f of state.floats) ctx.fillText(f.text, clamp(f.x, 60, W - 60), f.y);
  if (state.bannerTime > 0 && state.banner && state.mode === 'play') {
    ctx.globalAlpha = Math.min(1, state.bannerTime * 2);
    ctx.font = `800 ${W < 700 ? 46 : 60}px Saira, sans-serif`;
    ctx.fillText(state.banner, W / 2, H * 0.62, W - 32);
    ctx.globalAlpha = 1;
  }
}

/* ---------- Page: HUD, panel, sizing ---------- */

const shown = {};
function setText(id, value) {
  if (shown[id] === value) return;
  shown[id] = value;
  $(id).textContent = value;
}
function hud() {
  fieldHud();
  setText('score', state.score.toLocaleString());
  setText('best', Math.max(state.best, state.score).toLocaleString());
  setText('wave', state.wave);
  const n = state.player.chsms;
  if (shown.chsms !== n) {
    setText('chsms', n);
    $('chsms').classList.toggle('last', n === 1);
    diamonds(n).forEach((f, i) => $('gauge').children[i].style.setProperty('--fill', n === 1 ? 0 : f));
    $('gauge').classList.toggle('last', n === 1);
  }
  const fill = state.charge / layout.zeroize;
  if (shown.fill !== fill) {
    shown.fill = fill;
    $('zeroize').style.setProperty('--fill', fill);
    $('zeroize').classList.toggle('ready', fill === 1);
  }
}

function fieldHud() {
  const power = Math.round(state.energy * 100) / 100;
  if (shown.power === power && shown.field === state.field) return;
  shown.power = power;
  shown.field = state.field;
  const b = $('field');
  b.style.setProperty('--fill', power);
  b.classList.toggle('on', state.field);
  b.setAttribute('aria-pressed', state.field);
}

function showPanel(title, text, action, solid) {
  $('title').textContent = title;
  $('text').textContent = text;
  $('play').textContent = action;
  $('keys').textContent = touchFirst
    ? 'Drag to move and fire. Tap the buttons for the Distortion Field and Zeroize.'
    : 'Arrow keys or mouse to move, Space or click to fire, F for the Distortion Field, Z to zeroize, P to pause.';
  $('panel').classList.toggle('solid', solid);
  $('levels').hidden = state.mode === 'paused';
  $('panel').classList.toggle('title', state.mode === 'title');
  $('panel').hidden = false;
  $('zeroize').disabled = $('field').disabled = true;
  $('pause').disabled = state.mode !== 'paused';
  $('play').focus({ preventScroll: true });
}
function hidePanel() {
  $('panel').hidden = true;
  $('zeroize').disabled = $('field').disabled = false;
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

// On phones all four buttons sit under the field, in reach of a thumb.
function placeControls() {
  const phone = layout === LAYOUTS.phone;
  (phone ? $('powers') : $('system')).append($('sound'), $('pause'));
  if (document.body.classList.toggle('phone', phone)) document.body.append($('powers'));
  else document.querySelector('header').insertBefore($('powers'), $('system'));
}

function checkTurn() {
  const sideways = touchFirst && layout === LAYOUTS.phone && innerWidth > innerHeight && (screen.orientation?.type || '').startsWith('landscape');
  $('turn').hidden = !sideways;
  if (sideways && state.mode === 'play') togglePause();
}

function fit(reshape) {
  const box = canvas.parentElement.getBoundingClientRect();
  const aspect = box.width / Math.max(1, box.height);
  if (reshape) {
    layout = detectLayout(aspect);
    [W, H] = layout.field(aspect);
    placeControls();
  }
  const css = Math.min(box.width / W, box.height / H);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = `${W * css}px`;
  canvas.style.height = `${H * css}px`;
  canvas.width = Math.max(1, Math.round(W * css * dpr));
  canvas.height = Math.max(1, Math.round(H * css * dpr));
  scale = canvas.width / W;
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
  glide: ['sine', 300, 620, 0.6, 0.07],
  bonus: ['triangle', 420, 1680, 0.5, 0.13],
  zeroize: ['sawtooth', 900, 40, 0.8, 0.13],
};
function sfx(name) {
  if (!audio || !soundOn || (state.mode === 'title' && name !== 'pickup')) return;
  const [type, from, to, secs, vol] = SOUNDS[name];
  const t = audio.currentTime;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + secs);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + secs);
  osc.connect(gain).connect(output);
  osc.start(t);
  osc.stop(t + secs);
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
  if (soundOn && hush.paused) hush.play().catch(() => {});
}

// Browsers start sound only from a tap, click or key press, and iPhones suspend it again after a
// call, a lock or a switch to another app. So every tap checks that it is still running.
function wakeAudio() {
  try {
    // By default an iPhone's Silent mode mutes this kind of sound. The game has its own sound button.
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

async function speak(cheer) {
  if (!audio || !soundOn) return;
  try {
    const bytes = Uint8Array.from(atob(cheer.clip), ch => ch.charCodeAt(0));
    const buffer = await audio.decodeAudioData(bytes.buffer);
    if (!soundOn || state.cheer !== cheer) return;
    const voice = audio.createBufferSource(), gain = audio.createGain();
    voice.buffer = buffer;
    gain.gain.value = 0.36;
    voice.connect(gain).connect(output);
    voice.start();
  } catch { /* the caption still shows */ }
}

function toggleSound() {
  soundOn = !soundOn;
  $('sound').querySelector('span').textContent = soundOn ? 'Sound on' : 'Sound off';
  $('sound').setAttribute('aria-pressed', soundOn);
  if (!soundOn) hush?.pause();
  if (soundOn) sfx('pickup'); // a chirp confirms that sound works
}

/* ---------- Input ---------- */

const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'fire', ArrowUp: 'fire' };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyM' && !e.repeat) toggleSound();
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) togglePause();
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
  return (e.clientX - r.left) / r.width * W;
};
let finger = null;
canvas.addEventListener('pointerdown', e => {
  if (state.mode !== 'play') return;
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
$('play').addEventListener('click', () => {
  if (state.mode === 'paused') togglePause(); else startGame();
});
// Act on press, not click: a second finger never produces a click while the first one drags.
for (const [id, act] of [['zeroize', zeroize], ['field', toggleField], ['sound', toggleSound], ['pause', togglePause]]) {
  $(id).addEventListener('pointerdown', e => { e.preventDefault(); act(); });
  $(id).addEventListener('click', e => { if (e.detail === 0) act(); }); // keyboard and assistive tech
  $(id).addEventListener('pointerup', () => $(id).blur());
}
addEventListener('blur', () => { if (state.mode === 'play') togglePause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) hush?.pause(); if (document.hidden && state.mode === 'play') togglePause(); });
new ResizeObserver(() => {
  const title = state.mode === 'title';
  fit(title);
  if (title) showTitle();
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
    if (state.mode === 'play' || (state.mode === 'title' && !calm)) update(STEP);
  }
  draw();
  hud();
  requestAnimationFrame(frame);
}
addEventListener('hashchange', () => { if (state.mode === 'title') { fit(true); showTitle(); } });

setLevel(load('hsm-invaders-level'));
fit(true);
showTitle();
checkTurn();
if (calm) for (let i = 0; i < 240; i++) update(STEP); // a settled still for the title
requestAnimationFrame(frame);
