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
const SEALS = 3;            // lives
const ZEROIZE_COST = 18;    // kills needed to charge the Zeroize blast
const BOSS_EVERY = 5;

// Three nShield models: hit points, score, accent colour on the rack ears.
const MODELS = [
  { hp: 1, points: 50, ear: '#7b4bb0', body: '#4b4356' },
  { hp: 2, points: 100, ear: '#b03a7c', body: '#40384b' },
  { hp: 3, points: 200, ear: '#d4500c', body: '#2f2938' },
];

const PICKUPS = {
  tenant: { label: 'Multi-tenant', color: '#1d62b5', time: 9 },
  tps: { label: 'High TPS', color: '#0c7f86', time: 9 },
  pqc: { label: 'PQC shield', color: '#a33b76', time: 0 },
};

// Field size in game units. It follows the screen's shape and is fixed during a run.
let W = 960, H = 600, scale = 1, backdrop = null;

const state = { mode: 'title', time: 0, wave: 1, score: 0, best: loadBest() };
const input = { left: false, right: false, fire: false, pointerX: null };

function loadBest() {
  try { return Number(localStorage.getItem('hsm-invaders-best')) || 0; } catch { return 0; }
}
function saveBest() {
  if (state.score <= state.best) return;
  state.best = state.score;
  try { localStorage.setItem('hsm-invaders-best', String(state.best)); } catch { /* private mode */ }
}

/* ---------- Setup ---------- */

function resetWorld() {
  Object.assign(state, {
    enemies: [], shots: [], cards: [], pickups: [], sparks: [], floats: [], boss: null,
    group: { x: 0, y: 0, phase: 0, amp: 0, total: 1 },
    player: { x: W / 2, y: H - 42, w: 124, h: 30, cool: 0, safe: 0, seals: SEALS, shield: false, tenant: 0, tps: 0 },
    charge: 0, sinceDrop: 0, shake: 0, blast: 0, banner: '', bannerTime: 0, nextWave: 0,
  });
}

// Each formation decides which cells of a c-by-r grid hold a unit.
const FORMATIONS = [
  { rows: 3, has: () => true },
  { rows: 4, has: (c, r, mid) => Math.abs(c - mid) >= r - 1.6 && Math.abs(c - mid) <= r + 1.6 },
  { rows: 5, has: (c, r) => (c + r) % 2 === 0 },
  { rows: 5, has: (c, r, mid) => Math.abs(c - mid) + Math.abs(r - 2) * 1.2 <= mid + 0.5 },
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
    say('The Security World');
    return;
  }
  const f = FORMATIONS[(n - 1 - Math.floor(n / BOSS_EVERY)) % FORMATIONS.length];
  const cols = W >= 940 ? 7 : W >= 700 ? 6 : 4;
  const pitch = W < 700 ? 108 : 112;
  const mid = (cols - 1) / 2;
  for (let r = 0; r < f.rows; r++) for (let c = 0; c < cols; c++) {
    if (!f.has(c, r, mid)) continue;
    const tough = Math.floor((n - 1) / 2) - r;
    const model = clamp(tough, 0, 2);
    const hp = MODELS[model].hp;
    state.enemies.push({
      model, hp, max: hp, w: 88, h: 26, hx: (c - mid) * pitch + (f.rows === 3 && r % 2 ? 20 : 0), hy: r * 42,
      x: 0, y: -100, mode: 'rank', t: rand(0, 9), flash: 0,
    });
  }
  const reach = Math.max(...state.enemies.map(e => Math.abs(e.hx))) + 44;
  state.group = { x: W / 2, y: -f.rows * 42, phase: 0, amp: Math.max(16, W / 2 - reach - 14), total: state.enemies.length };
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
  showPanel('HSM Invaders', 'The nShields are leaving their racks. Slide your u.trust into place and answer with blue diamonds.', 'Play', false);
}

/* ---------- Simulation ---------- */

function update(dt) {
  state.time += dt;
  const p = state.player;
  if (state.mode === 'title') autopilot(p);
  movePlayer(p, dt);
  moveGroup(dt);
  if (state.boss) moveBoss(state.boss, dt);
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
      state.nextWave = 1.6;
      addScore(100 * state.wave);
      say('Wave cleared');
      sfx('clear');
    } else if ((state.nextWave -= dt) <= 0) {
      state.nextWave = 0;
      startWave(state.wave + 1);
    }
  }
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
  const g = state.group;
  const alive = state.enemies.length;
  if (!alive) return;
  const thin = 1 - alive / g.total;
  g.phase += dt * (0.55 + state.wave * 0.03 + thin * 0.8);
  if (g.y < 40) g.y = Math.min(40, g.y + 190 * dt);
  else if (state.mode === 'play') g.y += dt * (3.5 + state.wave * 0.7) * (1 + thin * 2);
  g.x = W / 2 + Math.sin(g.phase) * g.amp;

  const p = state.player;
  let breached = false;
  for (const e of state.enemies) {
    e.t += dt; e.flash -= dt;
    const hx = g.x + e.hx, hy = g.y + e.hy + Math.sin(e.t * 2) * 3;
    if (e.mode === 'rank') { e.x = hx; e.y = hy; if (hy > H - 105) breached = true; }
    else if (e.mode === 'dive') {
      e.y += (170 + state.wave * 8) * dt;
      e.x += clamp(p.x - e.x, -110, 110) * dt * 0.9 + Math.sin(e.t * 5) * 90 * dt;
      e.x = clamp(e.x, 44, W - 44);
      if (hits(e, p)) { damage(e, 9); hurt(); }
      if (e.y > H + 30) { e.mode = 'return'; e.y = -40; }
    } else {
      e.x += (hx - e.x) * Math.min(1, dt * 3); e.y += (hy - e.y) * Math.min(1, dt * 3);
      if (Math.abs(e.y - hy) < 3 && Math.abs(e.x - hx) < 6) e.mode = 'rank';
    }
  }
  state.enemies = state.enemies.filter(e => e.hp > 0);
  if (state.mode !== 'play' || g.y < 40) return;

  if (breached) { g.y = 40; say('Rack breach'); hurt(true); }
  const rank = state.enemies.filter(e => e.mode === 'rank');
  if (!rank.length) return;
  if (Math.random() < dt * (0.55 + state.wave * 0.12)) {
    const e = rank[Math.floor(Math.random() * rank.length)];
    throwCard(e.x + 18, e.y + 16, rand(-30, 30), 190 + state.wave * 8);
  }
  const divers = state.enemies.length - rank.length;
  if (divers < 1 + state.wave / 4 && Math.random() < dt * (0.08 + state.wave * 0.035)) {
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
  const rage = 1 - b.hp / b.max;
  b.fire = 1.5 - rage * 0.7;
  const fan = 3 + Math.floor(rage * 3) + Math.floor(state.wave / 10);
  for (let i = 0; i < fan; i++) throwCard(b.x, b.y + b.h / 2, (i - (fan - 1) / 2) * 85, 215);
}

function throwCard(x, y, vx, vy) {
  state.cards.push({ x, y, vx, vy, w: 14, h: 20, a: rand(0, TAU), va: rand(-4, 4) });
  sfx('card');
}

const hits = (a, b) => Math.abs(a.x - b.x) * 2 < (a.w || 12) + (b.w || 12) && Math.abs(a.y - b.y) * 2 < (a.h || 16) + (b.h || 16);

function moveShots(dt) {
  for (const s of state.shots) {
    s.x += s.vx * dt; s.y += s.vy * dt;
    const e = state.enemies.find(t => t.hp > 0 && hits(s, t));
    if (e) { s.gone = true; damage(e, 1); continue; }
    const b = state.boss;
    if (b && hits(s, b)) { s.gone = true; hitBoss(b, 1, s.x, s.y); }
  }
  state.shots = state.shots.filter(s => !s.gone && s.y > -20 && s.x > -20 && s.x < W + 20);
  state.enemies = state.enemies.filter(e => e.hp > 0);
}

function damage(e, n) {
  e.hp -= n; e.flash = 0.1;
  if (e.hp > 0) { burst(e.x, e.y, 4, '#fff'); sfx('hit'); return; }
  burst(e.x, e.y, 14, MODELS[e.model].ear);
  sfx('break');
  if (state.mode !== 'play') return;
  state.charge = Math.min(ZEROIZE_COST, state.charge + 1);
  const points = MODELS[e.model].points * (e.mode === 'dive' ? 2 : 1);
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
  for (let i = 0; i < 6; i++) burst(b.x + rand(-55, 55), b.y + rand(-80, 80), 14, MODELS[i % 3].ear);
  addScore(2500);
  state.floats.push({ x: b.x, y: b.y, text: '+2500', life: 1.6 });
  state.boss = null;
  state.cards = [];
  state.shake = 1;
  if (state.player.seals < SEALS) state.player.seals++;
  sfx('zeroize');
}

function moveCards(p, dt) {
  for (const c of state.cards) {
    c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.va * dt;
    if (hits(c, p)) { c.gone = true; hurt(); }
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
  if (state.mode !== 'play' || (p.safe > 0 && !unblockable)) return;
  state.shake = 1;
  p.safe = 2;
  if (p.shield && !unblockable) { p.shield = false; burst(p.x, p.y, 16, PICKUPS.pqc.color); sfx('hit'); return; }
  p.seals--;
  burst(p.x, p.y, 22, BLUE);
  sfx('hurt');
  if (p.seals > 0) return;
  const record = state.score > state.best;
  saveBest();
  state.mode = 'over';
  showPanel('Tamper detected', `You reached wave ${state.wave} with ${state.score.toLocaleString()} points.${record ? '\nThat is a new best score.' : ''}`, 'Play again', true);
}

function zeroize() {
  if (state.mode !== 'play' || state.charge < ZEROIZE_COST) return;
  state.blast = 1;
  state.shake = 1;
  state.cards = [];
  sfx('zeroize');
  for (const e of state.enemies) if (e.y > 0) damage(e, 2);
  state.enemies = state.enemies.filter(e => e.hp > 0);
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
  for (let i = 0; i < SEALS; i++) diamond(c, 84 + i * 6, 13, 2.4, 3.6, i < p.seals ? '#fff' : '#1d3fae');
  disc(c, 110, 14, 7, '#c3ccd2'); disc(c, 110, 14, 2.4, '#14181c');
  for (let i = 0; i < 4; i++) disc(c, 110 + Math.cos(i * TAU / 4) * 4.6, 14 + Math.sin(i * TAU / 4) * 4.6, 1.1, '#14181c');
  // Emitter on the lid, where the diamonds leave.
  box(c, 55, -4, 14, 5, 1, '#14181c');
  diamond(c, 62, -6, 4, 5.5, BLUE);
  c.restore();
}

// An invader: display with eyes, touch wheel, card slot, status LED (blue, or orange once damaged).
function drawNshield(c, e) {
  const m = MODELS[e.model];
  const hurtNow = e.hp < e.max;
  c.save();
  c.translate(e.x, e.y);
  if (e.mode === 'dive') c.rotate(Math.sin(e.t * 5) * 0.16);
  if (e.scale) c.scale(e.scale, e.scale);
  c.translate(-44, -13);
  box(c, 0, 0, 88, 26, 3, e.flash > 0 ? '#fff' : m.ear);
  box(c, 8, 0, 72, 26, 2, e.flash > 0 ? '#fff' : m.body);
  box(c, 8, 0, 72, 2.5, 1, '#8d849b');
  disc(c, 4, 13, 2.2, '#f1ecf6'); box(c, 82.5, 10, 3.5, 6, 1, '#f1ecf6');
  disc(c, 13, 13, 2.6, '#c9c1d4');
  disc(c, 17.5, 6, 1.4, hurtNow ? '#ff8a1f' : '#6d6478');
  box(c, 20, 5, 22, 16, 1.5, e.off ? '#1b1720' : '#d9f0e4');
  if (!e.off) {
    const blink = !calm && e.t % 4 < 0.14;
    const look = clamp((state.player.x - e.x) / 160, -1, 1) * 1.6;
    c.fillStyle = '#221c2a';
    for (const [ex, lean] of [[26, 1], [36, -1]]) {
      c.fillRect(ex - 2 + look, blink ? 13 : 11, 4, blink ? 1.4 : 5.5);
      c.beginPath();
      c.moveTo(ex - 4, 9 - lean * 1.8); c.lineTo(ex + 4, 9 + lean * 1.8);
      c.lineTo(ex + 4, 11 + lean * 1.8); c.lineTo(ex - 4, 11 - lean * 1.8);
      c.fill();
    }
  }
  disc(c, 51, 13, 7.5, '#c9c1d4'); disc(c, 51, 13, 5.6, m.body); disc(c, 51, 13, 3, '#c9c1d4');
  box(c, 61, 11.5, 14, 3, 1, '#0d0a11');
  disc(c, 77, 6, 1.5, e.off ? '#111' : hurtNow ? '#ff8a1f' : '#54b4ff');
  c.restore();
}

// The boss: an open rack of five units that go dark as it takes damage.
function drawBoss(c, b) {
  box(c, b.x - 64, b.y - 86, 128, 172, 5, b.flash > 0 ? '#fff' : '#241f2b');
  box(c, b.x - 51, b.y - 74, 102, 148, 2, '#0f0c13');
  const lit = Math.ceil(b.hp / b.max * 5);
  for (let i = 0; i < 5; i++) {
    drawNshield(c, { x: b.x, y: b.y - 58 + i * 29, model: 2 - i % 3, hp: 1, max: i >= lit ? 2 : 1, mode: 'rank', off: i >= lit, t: b.t + i, flash: 0, scale: 1.05 });
  }
  for (const s of [-57.5, 57.5]) for (let i = 0; i < 7; i++) disc(c, b.x + s, b.y - 72 + i * 24, 2, '#8d849b');
}

function drawCard(c, k) {
  c.save();
  c.translate(k.x, k.y);
  c.rotate(k.a);
  box(c, -8, -11, 16, 22, 2.5, '#d4500c');
  box(c, -4.5, -7, 9, 7, 1.5, '#ffd772');
  c.fillStyle = '#d4500c';
  c.fillRect(-4.5, -4, 9, 1); c.fillRect(-0.5, -7, 1, 7);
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
  for (const e of state.enemies) drawNshield(ctx, e);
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
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 18px Saira, sans-serif';
  ctx.fillStyle = '#10202c';
  for (const f of state.floats) ctx.fillText(f.text, clamp(f.x, 60, W - 60), f.y);
  if (state.bannerTime > 0 && state.banner && state.mode === 'play') {
    ctx.globalAlpha = Math.min(1, state.bannerTime * 2);
    ctx.font = `800 ${W < 700 ? 46 : 60}px Saira, sans-serif`;
    ctx.fillText(state.banner, W / 2, H * 0.62);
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
  const n = state.player.seals;
  setText('score', state.score.toLocaleString());
  setText('best', Math.max(state.best, state.score).toLocaleString());
  setText('wave', state.wave);
  if (shown.sealCount !== n) {
    shown.sealCount = n;
    setText('seals', '◆'.repeat(n) + '◇'.repeat(SEALS - n));
    $('seals').setAttribute('aria-label', n);
  }
  const fill = state.charge / ZEROIZE_COST;
  if (shown.fill !== fill) {
    shown.fill = fill;
    $('zeroize').style.setProperty('--fill', fill);
    $('zeroize').classList.toggle('ready', fill === 1);
  }
}

function showPanel(title, text, action, solid) {
  $('title').textContent = title;
  $('text').textContent = text;
  $('play').textContent = action;
  $('keys').textContent = touchFirst
    ? 'Drag to move and fire. When Zeroize is charged, tap it or tap with a second finger.'
    : 'Arrow keys or mouse to move, Space or click to fire, Z to zeroize, P to pause.';
  $('panel').classList.toggle('solid', solid);
  $('panel').hidden = false;
  $('zeroize').disabled = true;
  $('pause').disabled = state.mode !== 'paused';
  $('play').focus({ preventScroll: true });
}
function hidePanel() {
  $('panel').hidden = true;
  $('zeroize').disabled = false;
  $('pause').disabled = false;
  $('pause').textContent = 'Pause';
  document.activeElement?.blur();
  Object.assign(input, { left: false, right: false, fire: false, pointerX: null });
}

function togglePause() {
  if (state.mode === 'play') {
    state.mode = 'paused';
    showPanel('Paused', 'Your appliance is holding its position.', 'Resume', true);
    $('pause').textContent = 'Resume';
  } else if (state.mode === 'paused') {
    state.mode = 'play';
    hidePanel();
  }
}

function fit(reshape) {
  const box = canvas.parentElement.getBoundingClientRect();
  const aspect = box.width / Math.max(1, box.height);
  if (reshape) {
    if (aspect >= 1) { H = 600; W = Math.round(clamp(600 * aspect, 800, 1200)); }
    else { W = 540; H = Math.round(clamp(540 / aspect, 700, 1100)); }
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

let audio = null, soundOn = true;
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
  zeroize: ['sawtooth', 900, 40, 0.8, 0.13],
};
function sfx(name) {
  if (!audio || !soundOn || state.mode === 'title') return;
  const [type, from, to, secs, vol] = SOUNDS[name];
  const t = audio.currentTime;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + secs);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + secs);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + secs);
}
function wakeAudio() {
  try { audio ??= new AudioContext(); audio.resume().catch(() => {}); } catch { /* no audio device */ }
}
function toggleSound() {
  soundOn = !soundOn;
  $('sound').textContent = soundOn ? 'Sound on' : 'Sound off';
  $('sound').setAttribute('aria-pressed', soundOn);
}

/* ---------- Input ---------- */

const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'fire', ArrowUp: 'fire' };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyM' && !e.repeat) toggleSound();
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) togglePause();
  if (state.mode !== 'play') return;
  if (e.code === 'KeyZ') zeroize();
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

$('play').addEventListener('click', () => {
  wakeAudio();
  if (state.mode === 'paused') togglePause(); else startGame();
});
$('pause').addEventListener('click', togglePause);
$('sound').addEventListener('click', () => { toggleSound(); if (state.mode === 'play') $('sound').blur(); });
$('zeroize').addEventListener('click', () => { zeroize(); $('zeroize').blur(); });
addEventListener('blur', () => { if (state.mode === 'play') togglePause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state.mode === 'play') togglePause(); });
new ResizeObserver(() => {
  const title = state.mode === 'title';
  fit(title);
  if (title) showTitle();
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

fit(true);
showTitle();
if (calm) for (let i = 0; i < 240; i++) update(STEP); // a settled still for the title
requestAnimationFrame(frame);
