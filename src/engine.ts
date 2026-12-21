import type { LevelDef } from './levels';

export type Dir = { dx: number; dy: number };
export const DIRS: Record<'up' | 'down' | 'left' | 'right', Dir> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

export type Tile = 'wall' | 'floor' | 'spike' | 'pulse' | 'exit' | 'cube' | 'crumble' | 'pit' | 'padu' | 'padd' | 'padl' | 'padr';
export type Pickup = 'dot' | 'star' | 'coin' | 'fruit' | 'beacon'; // fruit: Volt Berry, beacon: Path Beacon

export type Mover = {
  x: number; // current cell
  y: number;
  dir: Dir | null;
  t: number; // progress 0..1 toward next cell
};

export type Enemy = Mover & { speed: number };

// Spike cube: a block you can stop against. Rest next to it for longer than the
// level's lean limit and spikes shoot out of all four sides for CUBE_FIRE seconds.
export type Cube = { x: number; y: number; lean: number; firedAt: number; limit?: number }; // limit overrides the level's lean limit

// Things that happened this frame, for sound and visual effects.
export type GameEvent = {
  type: 'slide' | 'bump' | 'dot' | 'star' | 'coin' | 'fruit' | 'beacon' | 'unguide' | 'die' | 'win' | 'cube' | 'smash' | 'unshield' | 'surge' | 'crumble' | 'fall' | 'pad';
  x: number;
  y: number;
  dir?: Dir;
};

export type GameState = {
  cols: number;
  rows: number;
  tiles: Tile[][];
  pickups: (Pickup | null)[][];
  player: Mover;
  queued: Dir | null;
  enemies: Enemy[];
  cubes: Cube[];
  leanLimit: number; // seconds you can rest beside a spike cube
  totalDots: number;
  dots: number;
  stars: number;
  coins: number;
  time: number;
  shieldUntil: number; // game time the Volt Berry's immortality runs out
  guideUntil: number; // game time the Path Beacon's trail fades
  shieldTime: number; // how long a Volt Berry lasts (longer with shop upgrades)
  guideTime: number; // how long a Path Beacon lasts
  status: 'playing' | 'dead' | 'won';
  trail: { x: number; y: number }[];
  pickupVersion: number; // bumps whenever a pickup is taken
  bump: number; // time of last wall hit, for squash effect
  slideFrom: { x: number; y: number } | null; // where the current slide began
  crumbling: { x: number; y: number; at: number }[]; // cracked floor tiles waiting to fall (game time they go)
  events: GameEvent[];
  endless?: Endless; // only in the endless climb
};

// ---- endless climb: the Surge serpent and wisps ----
// The serpent crawls along the exact cells the player has passed through. It is slow
// while close behind, and speeds up the further it falls back, so stopping is what gets you caught.
export type Serpent = { h: number; wake: number }; // h: head position as an index into path
export type Wisp = { x: number; y: number; born: number; seed: number };
export type Endless = {
  path: { x: number; y: number }[];
  serpent: Serpent;
  wisps: Wisp[];
  nextWisp: number;
  startY: number;
  height: number; // best rows climbed
  wispSeed: number;
  killer?: 'serpent' | 'wisp';
  burstNext: number; // climb height (m) that sets off the next Surge burst
  burstStart: number; // game time the current burst begins (the siren sounds BURST_WARN before)
  burstUntil: number; // game time it ends
};

export const SERPENT_LEN = 14; // body cells drawn behind the head
export const SERPENT_BITE = 3; // the head and this many cells behind it are deadly; the tail is not
export const SERPENT_WAKE = 2.5; // seconds before it starts crawling
export const SERPENT_START = -5; // head starts this many cells below the start, inside the rock
export const WISP_LIFE = 13; // seconds; harmless while fading in/out
export const WISP_FADE = 1;
export const WISP_SPEED = 1.35;

// Every BURST_EVERY metres the Surge sprints for BURST_TIME seconds, after a BURST_WARN warning.
export const BURST_EVERY = 100;
export const BURST_WARN = 1.6;
export const BURST_TIME = 4;
export const BURST_MULT = 1.7;
export const bursting = (s: GameState) => !!s.endless && s.time >= s.endless.burstStart && s.time < s.endless.burstUntil;
export const burstWarning = (s: GameState) => !!s.endless && s.time < s.endless.burstStart && s.endless.burstStart - s.time <= BURST_WARN;

export function serpentSpeed(e: Endless) {
  // climbs with height, and keeps creeping up after the old cap of 7 cells/s instead of flattening out
  const raw = 2.4 + e.height * 0.012;
  const base = raw <= 7 ? raw : 7 + Math.min(2.5, (raw - 7) * 0.25);
  const gap = e.path.length - 1 - e.serpent.h;
  return base + Math.max(0, gap - 20) * 0.4;
}

// position along the path at (fractional) index i; negative indices come up from below the start
export function pathPos(e: Endless, i: number) {
  const P = e.path;
  if (i <= 0) return { x: P[0].x, y: P[0].y - Math.min(i, 0) };
  const a = Math.floor(i);
  if (a >= P.length - 1) return { x: P[P.length - 1].x, y: P[P.length - 1].y };
  const f = i - a;
  return { x: P[a].x + (P[a + 1].x - P[a].x) * f, y: P[a].y + (P[a + 1].y - P[a].y) * f };
}

export function wispAlpha(w: Wisp, time: number) {
  const age = time - w.born;
  return Math.max(0, Math.min(1, age / WISP_FADE, (WISP_LIFE - age) / WISP_FADE));
}

// Volt Berry: eat it and nothing can hurt you for SHIELD_TIME seconds. Drones and wisps
// you touch are smashed, and the serpent can't bite.
export const SHIELD_TIME = 10;
export const shielded = (s: GameState) => s.status === 'playing' && s.time < s.shieldUntil;
export const shieldLeft = (s: GameState) => Math.max(0, s.shieldUntil - s.time);
// Path Beacon: shows a safe way up for GUIDE_TIME seconds (see guide.ts)
export const GUIDE_TIME = 12;
export const guiding = (s: GameState) => s.status === 'playing' && s.time < s.guideUntil;
export const guideLeft = (s: GameState) => Math.max(0, s.guideUntil - s.time);

export const PLAYER_SPEED = 20; // cells / second
export const ENEMY_SPEED = 3.2;
export const PULSE_PERIOD = 2.4; // seconds; lit for the second half
export const CUBE_FIRE = 1.2; // seconds the cube's spikes stay out
export const DEFAULT_LEAN = 1.5;
// Bounce pads: slide onto one and you are flung out along its arrow without stopping.
export const PAD_DIR: Partial<Record<Tile, Dir>> = { padu: DIRS.up, padd: DIRS.down, padl: DIRS.left, padr: DIRS.right };
export const isPad = (t: Tile) => t in PAD_DIR;
// Crumbling floor: it cracks as you step on it and drops away CRUMBLE_DELAY seconds later, leaving a pit.
// A slide crosses it long before then; coming back the same way means falling.
export const CRUMBLE_DELAY = 0.35;
export const crumbleProgress = (s: GameState, x: number, y: number) => {
  const c = s.crumbling.find((n) => n.x === x && n.y === y);
  return c ? 1 - Math.max(0, c.at - s.time) / CRUMBLE_DELAY : 0;
};

export function cubeFiring(c: Cube, time: number) {
  return time - c.firedAt < CUBE_FIRE;
}

export function pulseLit(time: number) {
  return time % PULSE_PERIOD > PULSE_PERIOD / 2;
}

export function parseLevel(def: LevelDef): GameState {
  const rows = def.map.length;
  const cols = Math.max(...def.map.map((r) => r.length));
  const tiles: Tile[][] = [];
  const pickups: (Pickup | null)[][] = [];
  const enemies: Enemy[] = [];
  const cubes: Cube[] = [];
  let player: Mover = { x: 1, y: 1, dir: null, t: 0 };
  let totalDots = 0;

  for (let y = 0; y < rows; y++) {
    const tr: Tile[] = [];
    const pr: (Pickup | null)[] = [];
    for (let x = 0; x < cols; x++) {
      const ch = def.map[y][x] ?? '#';
      let tile: Tile = 'floor';
      let pick: Pickup | null = null;
      switch (ch) {
        case '#': tile = 'wall'; break;
        case '.': pick = 'dot'; totalDots++; break;
        case '*': pick = 'star'; break;
        case 'c': pick = 'coin'; break;
        case '^': tile = 'spike'; break;
        case 'x': tile = 'pulse'; break;
        case 'k': tile = 'crumble'; break;
        case 'u': tile = 'padu'; break;
        case 'd': tile = 'padd'; break;
        case 'l': tile = 'padl'; break;
        case 'r': tile = 'padr'; break;
        case 'E': tile = 'exit'; break;
        case 'B': tile = 'cube'; cubes.push({ x, y, lean: 0, firedAt: -99 }); break;
        case 'S': player = { x, y, dir: null, t: 0 }; break;
        case 'h': enemies.push({ x, y, dir: DIRS.right, t: 0, speed: ENEMY_SPEED }); break;
        case 'v': enemies.push({ x, y, dir: DIRS.down, t: 0, speed: ENEMY_SPEED }); break;
      }
      tr.push(tile);
      pr.push(pick);
    }
    tiles.push(tr);
    pickups.push(pr);
  }

  return {
    cols, rows, tiles, pickups, player, enemies, cubes, leanLimit: def.lean ?? DEFAULT_LEAN, totalDots,
    queued: null, dots: 0, stars: 0, coins: 0, time: 0, shieldUntil: 0, guideUntil: 0, shieldTime: SHIELD_TIME, guideTime: GUIDE_TIME,
    status: 'playing', trail: [], pickupVersion: 0, bump: -1, slideFrom: null, crumbling: [], events: [],
  };
}

export function isWall(s: GameState, x: number, y: number) {
  return x < 0 || y < 0 || x >= s.cols || y >= s.rows || s.tiles[y][x] === 'wall' || s.tiles[y][x] === 'cube';
}

// Everything a slide from (x0,y0) going d passes through, following bounce pads: the cells, the
// direction it ends moving in, and how it ends (spike, exit, an endless pad loop, or just stopping at a wall).
export function slideCells(s: GameState, x0: number, y0: number, d: Dir) {
  const cells: { x: number; y: number }[] = [];
  let x = x0, y = y0, end: 'stop' | 'spike' | 'exit' | 'loop' = 'stop';
  for (let n = 0; !isWall(s, x + d.dx, y + d.dy); n++) {
    if (n > 300) { end = 'loop'; break; }
    x += d.dx; y += d.dy;
    cells.push({ x, y });
    const t = s.tiles[y][x];
    if (t === 'spike') { end = 'spike'; break; }
    if (t === 'exit') { end = 'exit'; break; }
    const pd = PAD_DIR[t];
    if (pd) d = pd;
  }
  return { cells, dir: d, end, x, y };
}

export function moverPos(m: Mover) {
  if (!m.dir) return { x: m.x, y: m.y };
  return { x: m.x + m.dir.dx * m.t, y: m.y + m.dir.dy * m.t };
}

export function swipe(s: GameState, dir: Dir) {
  if (s.status !== 'playing') return;
  if (s.player.dir) {
    s.queued = dir; // buffer one move while sliding
    return;
  }
  tryStart(s, dir);
}

function tryStart(s: GameState, dir: Dir) {
  const p = s.player;
  if (isWall(s, p.x + dir.dx, p.y + dir.dy)) return;
  p.dir = dir;
  s.slideFrom = { x: p.x, y: p.y };
  s.events.push({ type: 'slide', x: p.x, y: p.y, dir });
  p.t = 0;
}

function enterCell(s: GameState) {
  const { x, y } = s.player;
  const pick = s.pickups[y][x];
  if (pick) {
    s.pickups[y][x] = null;
    s.pickupVersion++;
    s.events.push({ type: pick, x, y });
    if (pick === 'dot') s.dots++;
    else if (pick === 'star') s.stars++;
    else if (pick === 'fruit') s.shieldUntil = s.time + s.shieldTime;
    else if (pick === 'beacon') s.guideUntil = s.time + s.guideTime;
    else s.coins++;
  }
  const tile = s.tiles[y][x];
  if (tile === 'crumble' && !s.crumbling.some((c) => c.x === x && c.y === y)) {
    s.crumbling.push({ x, y, at: s.time + CRUMBLE_DELAY });
    s.events.push({ type: 'crumble', x, y });
  }
  const pd = PAD_DIR[tile];
  if (pd && s.player.dir) { s.player.dir = pd; s.events.push({ type: 'pad', x, y, dir: pd }); }
  if (!shielded(s) && (tile === 'spike' || tile === 'pit' || (tile === 'pulse' && pulseLit(s.time)) || nextToFiringCube(s, x, y))) die(s);
  else if (tile === 'exit') { s.status = 'won'; s.events.push({ type: 'win', x, y }); }
}

function adjacent(c: Cube, x: number, y: number) {
  return Math.abs(c.x - x) + Math.abs(c.y - y) === 1;
}

function nextToFiringCube(s: GameState, x: number, y: number) {
  return s.cubes.some((c) => cubeFiring(c, s.time) && adjacent(c, x, y));
}

function die(s: GameState) {
  s.status = 'dead';
  s.events.push({ type: 'die', x: s.player.x, y: s.player.y });
}

const MAX_STEP = 0.02; // longest single simulation step, in seconds
export const MAX_FRAME = 0.25; // longest pause the game catches up on (e.g. after switching apps)

// Advance the game by dt seconds. A slow frame is split into several small steps, so the
// game always runs at real speed: a low frame rate must never turn into slow motion.
export function step(s: GameState, dt: number) {
  const n = Math.ceil(Math.min(dt, MAX_FRAME) / MAX_STEP - 1e-9);
  for (let i = 0; i < n && s.status === 'playing'; i++) stepOnce(s, Math.min(dt, MAX_FRAME) / n);
}

function stepOnce(s: GameState, dt: number) {
  const wasShielded = shielded(s), wasGuiding = guiding(s);
  s.time += dt;
  if (wasShielded && !shielded(s)) s.events.push({ type: 'unshield', x: s.player.x, y: s.player.y });
  if (wasGuiding && !guiding(s)) s.events.push({ type: 'unguide', x: s.player.x, y: s.player.y });

  // --- player ---
  const p = s.player;
  if (p.dir) {
    p.t += PLAYER_SPEED * dt;
    while (p.dir && p.t >= 1) {
      p.x += p.dir.dx;
      p.y += p.dir.dy;
      p.t -= 1;
      s.trail.push({ x: p.x, y: p.y });
      s.endless?.path.push({ x: p.x, y: p.y });
      if (s.trail.length > 5) s.trail.shift();
      enterCell(s);
      if (s.status !== 'playing') { p.dir = null; p.t = 0; return; }
      if (isWall(s, p.x + p.dir.dx, p.y + p.dir.dy)) {
        s.events.push({ type: 'bump', x: p.x, y: p.y, dir: p.dir });
        p.dir = null;
        p.t = 0;
        s.bump = s.time;
        s.slideFrom = null;
        if (s.queued) { const q = s.queued; s.queued = null; tryStart(s, q); }
      }
    }
  } else if (s.trail.length) {
    s.trail.shift();
  }

  // cracked floor drops away
  if (s.crumbling.length) {
    for (const c of s.crumbling) if (s.time >= c.at) {
      s.tiles[c.y][c.x] = 'pit';
      s.events.push({ type: 'fall', x: c.x, y: c.y });
    }
    s.crumbling = s.crumbling.filter((c) => s.tiles[c.y][c.x] === 'crumble');
  }
  if (!p.dir && s.tiles[p.y][p.x] === 'pit' && !shielded(s)) { die(s); return; }

  // standing on pulse spikes when they light up
  if (!p.dir && s.tiles[p.y][p.x] === 'pulse' && pulseLit(s.time) && !shielded(s)) {
    die(s);
    return;
  }

  // --- spike cubes: the lean timer fills while you rest beside one ---
  for (const c of s.cubes) {
    const resting = !p.dir && adjacent(c, p.x, p.y);
    if (resting && !cubeFiring(c, s.time)) {
      c.lean += dt;
      if (c.lean >= (c.limit ?? s.leanLimit)) {
        c.lean = 0;
        c.firedAt = s.time;
        s.events.push({ type: 'cube', x: c.x, y: c.y });
      }
    } else if (!resting) {
      c.lean = 0;
    }
  }
  if (!p.dir && nextToFiringCube(s, p.x, p.y) && !shielded(s)) {
    die(s);
    return;
  }

  // --- enemies: patrol back and forth, turning at walls ---
  for (const e of s.enemies) {
    if (!e.dir) continue;
    if (isWall(s, e.x + e.dir.dx, e.y + e.dir.dy)) {
      e.dir = { dx: -e.dir.dx, dy: -e.dir.dy };
      if (isWall(s, e.x + e.dir.dx, e.y + e.dir.dy)) continue;
    }
    e.t += e.speed * dt;
    if (e.t >= 1) {
      e.x += e.dir.dx;
      e.y += e.dir.dy;
      e.t -= 1;
      if (isWall(s, e.x + e.dir.dx, e.y + e.dir.dy)) {
        e.dir = { dx: -e.dir.dx, dy: -e.dir.dy };
        e.t = 0;
      }
    }
  }

  const pp = moverPos(p);
  if (s.endless && stepEndless(s, s.endless, dt, pp)) { die(s); return; }

  // --- collisions ---
  for (const e of s.enemies) {
    const ep = moverPos(e);
    if (Math.abs(ep.x - pp.x) < 0.6 && Math.abs(ep.y - pp.y) < 0.6) {
      if (shielded(s)) { // smash it
        s.enemies = s.enemies.filter((n) => n !== e);
        s.events.push({ type: 'smash', x: Math.round(ep.x), y: Math.round(ep.y) });
        break;
      }
      die(s);
      return;
    }
  }
}

export function starRating(stars: number) {
  return Math.max(0, Math.min(3, stars));
}

// Moves the serpent and wisps; returns true if one of them got the player.
function stepEndless(s: GameState, e: Endless, dt: number, pp: { x: number; y: number }) {
  e.height = Math.max(e.height, e.startY - s.player.y);
  if (e.height >= e.burstNext) {
    e.burstNext += BURST_EVERY;
    e.burstStart = s.time + BURST_WARN;
    e.burstUntil = e.burstStart + BURST_TIME;
    if (s.time >= e.serpent.wake) s.events.push({ type: 'surge', x: s.player.x, y: s.player.y });
  }
  const sp = e.serpent;
  if (s.time >= sp.wake) {
    sp.h = Math.min(sp.h + serpentSpeed(e) * (bursting(s) ? BURST_MULT : 1) * dt, e.path.length - 1);
    // while you're immortal it can't reach you: it hangs back just behind
    if (shielded(s)) sp.h = Math.min(sp.h, e.path.length - 1 - (SERPENT_BITE + 1.5));
    else for (let i = 0; i <= SERPENT_BITE; i += 0.5) {
      const q = pathPos(e, sp.h - i);
      if (Math.abs(q.x - pp.x) < 0.65 && Math.abs(q.y - pp.y) < 0.65) { e.killer = 'serpent'; return true; }
    }
  }
  // wisps drift straight through the rock toward you, then fade away
  if (e.height > 40 && s.time >= e.nextWisp) {
    const r = (k: number) => { const v = Math.sin(e.wispSeed * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    e.wispSeed++;
    const side = r(1) < 0.5 ? -1 : 1;
    // they drift in from the left or right edge, around your height
    e.wisps.push({ x: side < 0 ? -1.5 : s.cols + 0.5, y: Math.min(s.rows - 2, s.player.y - 3 + Math.floor(r(2) * 7)), born: s.time, seed: e.wispSeed });
    e.nextWisp = s.time + Math.max(4.5, 17 - e.height / 45) + r(3) * 3.5;
  }
  e.wisps = e.wisps.filter((w) => s.time - w.born < WISP_LIFE);
  for (const w of e.wisps) {
    const dx = pp.x - w.x, dy = pp.y - w.y;
    const d = Math.hypot(dx, dy) || 1;
    w.x += (dx / d) * WISP_SPEED * dt;
    w.y += (dy / d) * WISP_SPEED * dt;
    if (wispAlpha(w, s.time) >= 1 && Math.abs(dx) < 0.55 && Math.abs(dy) < 0.55) {
      if (!shielded(s)) { e.killer = 'wisp'; return true; }
      w.born = s.time - WISP_LIFE; // it bursts
      s.events.push({ type: 'smash', x: Math.round(w.x), y: Math.round(w.y) });
    }
  }
  e.wisps = e.wisps.filter((w) => s.time - w.born < WISP_LIFE);
  return false;
}
