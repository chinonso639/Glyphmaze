// Endless climb: an ever-taller maze built out of chunks as you climb. Each chunk is
// generated from a seed and has to pass the same static checks as the hand-checked
// stages (winnable, no dead-end traps, no drones patrolling a corridor you must use,
// no spike-cube squeezes) before it is added, so the climb never becomes impossible.
//
// Chunks are stacked vertically and joined by a 1-wide shaft: the top row of chunk k
// is the bottom row of chunk k+1, and its single opening sits right under the next
// chunk's start cell. In each chunk's own map that opening is the exit 'E'.
import { analyse } from './analyse';
import { DIRS, type Dir, type GameState, SERPENT_START, SERPENT_WAKE, type Tile, type Pickup, ENEMY_SPEED, parseLevel } from './engine';

export const WORLD_W = 15;
export const CHUNK_H = 24;
export const MAX_CHUNKS = 120;
export const WORLD_ROWS = CHUNK_H + (MAX_CHUNKS - 1) * (CHUNK_H - 1);

type P = [number, number];
const K = (x: number, y: number) => `${x},${y}`;

function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// difficulty for chunk k: starts gentle, grows steadily, then levels off
export function chunkSpec(k: number) {
  return {
    slides: Math.min(11 + k, 22),
    cubes: k < 1 ? 0 : Math.min(1 + Math.floor(k / 2), 4),
    drones: k < 2 ? 0 : Math.min(1 + Math.floor((k - 2) / 3), 3),
    pulses: k < 3 ? 0 : Math.min(1 + Math.floor((k - 3) / 2), 4),
    stubs: k < 1 ? 0 : Math.min(1 + Math.floor(k / 3), 4),
    lean: Math.max(0.95, +(1.6 - k * 0.04).toFixed(2)),
  };
}

type Spec = ReturnType<typeof chunkSpec>;

// One attempt at a chunk whose start is at column sx. Returns the map (with 'S' at
// the bottom and 'E' at the top of the exit shaft) or null if it fails a check.
export function makeChunk(sp: Spec, sx: number, R: () => number): string[] | null {
  const W = WORLD_W, H = CHUNK_H;
  const ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
  const g: string[][] = Array.from({ length: H }, () => Array(W).fill('#'));
  const reserved = new Set<string>();
  const lanes = new Set<string>();
  const order = new Map<string, number>();
  const interior = (x: number, y: number) => x >= 1 && y >= 1 && x <= W - 2 && y <= H - 2;
  const stops: P[] = [];
  const slides: { from: P; dir: Dir; len: number }[] = [];
  let cubes = 0;

  const start: P = [sx, H - 2];
  let cur: P = start;
  g[cur[1]][cur[0]] = ' ';
  order.set(K(...cur), 0);
  reserved.add(K(sx, H - 3)); // the shaft below arrives here, so it must stop here
  stops.push(cur);
  let last: Dir | null = null;
  let tick = 1;

  for (let made = 0, tries = 0; made < sp.slides && tries < 300; tries++) {
    let opts = Object.values(DIRS).filter((d) => !last || d.dx !== -last.dx || d.dy !== -last.dy);
    if (!last) opts = [DIRS.left, DIRS.right]; // leave the start sideways
    const weights = opts.map((d) => (last && d.dx === last.dx && d.dy === last.dy ? 0.3 : 1) * (d.dy === -1 ? 1.7 : d.dy === 1 ? 0.55 : 1.2));
    let pick = R() * weights.reduce((a, b) => a + b, 0);
    let dir = opts[0];
    for (let i = 0; i < opts.length; i++) { pick -= weights[i]; if (pick <= 0) { dir = opts[i]; break; } }
    const L = ri(2, dir.dx ? W - 3 : 8);
    const cells: P[] = [];
    let ok = true;
    for (let i = 1; i <= L; i++) {
      const c: P = [cur[0] + dir.dx * i, cur[1] + dir.dy * i];
      if (!interior(...c) || reserved.has(K(...c)) || lanes.has(K(...c))) { ok = false; break; }
      cells.push(c);
    }
    if (!ok) continue;
    const end = cells[cells.length - 1];
    const beyond: P = [end[0] + dir.dx, end[1] + dir.dy];
    if (g[beyond[1]]?.[beyond[0]] !== '#') continue;
    for (const c of cells) if (g[c[1]][c[0]] === '#') { g[c[1]][c[0]] = ' '; order.set(K(...c), tick++); }
    reserved.add(K(...beyond));
    const behind: P = [beyond[0] + dir.dx, beyond[1] + dir.dy];
    if (cubes < sp.cubes && interior(...beyond) && interior(...behind) && !reserved.has(K(...behind)) && R() < 0.45) {
      g[beyond[1]][beyond[0]] = 'B';
      cubes++;
      for (let i = 1; i <= 2; i++) {
        const c: P = [beyond[0] + dir.dx * i, beyond[1] + dir.dy * i];
        if (!interior(...c) || reserved.has(K(...c))) break;
        if (g[c[1]][c[0]] === '#') { g[c[1]][c[0]] = ' '; order.set(K(...c), tick++); }
      }
    }
    slides.push({ from: cur, dir, len: L });
    cur = end;
    stops.push(cur);
    last = dir;
    made++;
  }
  if (slides.length < sp.slides * 0.75 || cubes < sp.cubes - 1) return null;

  // the exit shaft rises straight up from the highest stop
  const top = stops.slice(1).reduce((a, b) => (b[1] < a[1] || (b[1] === a[1] && R() < 0.5) ? b : a));
  if (top[1] > H * 0.4) return null;
  for (let y = top[1] - 1; y >= 1; y--) {
    if (reserved.has(K(top[0], y)) && g[y][top[0]] !== '#') return null;
    if (g[y][top[0]] === '#') { g[y][top[0]] = ' '; order.set(K(top[0], y), tick++); }
    else if (g[y][top[0]] === 'B') return null;
  }
  g[0][top[0]] = 'E';
  g[start[1]][start[0]] = 'S';
  const stopSet = new Set(stops.map((p) => K(...p)));

  // drones on short lanes crossing long slides
  let drones = 0;
  for (const sl of [...slides].sort(() => R() - 0.5)) {
    if (drones >= sp.drones) break;
    if (sl.len < 4) continue;
    const m: P = [sl.from[0] + sl.dir.dx * Math.ceil(sl.len / 2), sl.from[1] + sl.dir.dy * Math.ceil(sl.len / 2)];
    if (g[m[1]][m[0]] !== ' ') continue;
    const px = sl.dir.dy, py = sl.dir.dx;
    const lane: P[] = [];
    let fine = true;
    for (const t of [-2, -1, 1, 2]) {
      const c: P = [m[0] + px * t, m[1] + py * t];
      if (!interior(...c) || g[c[1]][c[0]] !== '#' || reserved.has(K(...c))) { fine = false; break; }
      lane.push(c);
    }
    for (const t of [-3, 3]) if (g[m[1] + py * t]?.[m[0] + px * t] !== '#') fine = false;
    if (!fine) continue;
    for (const c of lane) { g[c[1]][c[0]] = ' '; lanes.add(K(...c)); }
    reserved.add(K(m[0] + px * 3, m[1] + py * 3));
    reserved.add(K(m[0] - px * 3, m[1] - py * 3));
    g[lane[0][1]][lane[0][0]] = px ? 'h' : 'v';
    drones++;
  }
  if (drones < sp.drones) return null;

  // spike stubs beside some stops
  let stubs = 0;
  for (const st of [...stops.slice(1)].sort(() => R() - 0.5)) {
    if (stubs >= sp.stubs) break;
    for (const d of Object.values(DIRS).sort(() => R() - 0.5)) {
      const c: P = [st[0] + d.dx, st[1] + d.dy];
      if (!interior(...c) || g[c[1]][c[0]] !== '#' || reserved.has(K(...c)) || c[0] === top[0]) continue;
      g[c[1]][c[0]] = '^';
      reserved.add(K(...c));
      stubs++;
      break;
    }
  }

  // pulse spikes on cells you slide through
  const pass = [...order.keys()].filter((k) => !stopSet.has(k) && !lanes.has(k));
  let pulses = 0;
  for (const k of pass.sort(() => R() - 0.5)) {
    if (pulses >= sp.pulses) break;
    const [x, y] = k.split(',').map(Number);
    if (g[y][x] !== ' ') continue;
    g[y][x] = 'x';
    pulses++;
  }

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === ' ' && !lanes.has(K(x, y))) g[y][x] = '.';
  let map = g.map((r) => r.join(''));

  let a = analyse(map);
  if (a.badDots.length) {
    const bad = new Set(a.badDots);
    map = map.map((r, y) => r.split('').map((c, x) => (bad.has(K(x, y)) ? ' ' : c)).join(''));
    a = analyse(map);
  }
  if (!a.winnable || a.traps.length || a.blockers.length || a.squeezes.length || a.cubeTiming.length || a.badDots.length) return null;

  // a coin now and then, on a dot you have to go out of your way for
  if (R() < 0.6) {
    const dotCells: P[] = [];
    map.forEach((r, y) => r.split('').forEach((c, x) => { if (c === '.' && !stopSet.has(K(x, y))) dotCells.push([x, y]); }));
    if (dotCells.length) {
      const [x, y] = dotCells[Math.floor(R() * dotCells.length)];
      map[y] = map[y].slice(0, x) + 'c' + map[y].slice(x + 1);
    }
  }
  return map;
}

// The live world: one big GameState that grows upward a chunk at a time.
export type World = { s: GameState; chunks: number; nextSx: number; seed: number; attempt: number }; // attempt: next try for the chunk being built

const chunkTop = (k: number) => WORLD_ROWS - CHUNK_H - k * (CHUNK_H - 1);
export const chunkOfRow = (y: number) => Math.max(0, Math.floor((WORLD_ROWS - CHUNK_H - y + CHUNK_H - 2) / (CHUNK_H - 1)));

const MAX_ATTEMPTS = 4000;

// One seeded attempt at chunk k (null if it failed a check). Deterministic per attempt,
// so the attempts can be spread over several frames without changing the result.
function tryChunk(k: number, sx: number, seed: number, attempt: number) {
  const base = chunkSpec(k);
  // if a spec turns out to be hard to satisfy, ease off a little rather than stall
  const ease = Math.floor(attempt / 400);
  const sp = { ...base, drones: Math.max(0, base.drones - ease), cubes: Math.max(0, base.cubes - ease), slides: Math.max(8, base.slides - ease * 2) };
  const map = makeChunk(sp, sx, mulberry(seed * 7919 + k * 104729 + attempt));
  return map ? { map, lean: base.lean } : null;
}

export function generateChunk(k: number, sx: number, seed: number) {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const c = tryChunk(k, sx, seed, attempt);
    if (c) return c;
  }
  throw new Error(`could not build chunk ${k}`);
}

export function newWorld(seed: number): World {
  const W = WORLD_W, H = WORLD_ROWS;
  const blank = parseLevel({ name: 'Endless', map: ['#'] });
  const s: GameState = {
    ...blank,
    cols: W, rows: H,
    tiles: Array.from({ length: H }, () => Array<Tile>(W).fill('wall')),
    pickups: Array.from({ length: H }, () => Array<Pickup | null>(W).fill(null)),
    enemies: [], cubes: [], totalDots: 0,
  };
  const sx = 2 + Math.floor(mulberry(seed)() * (W - 4));
  const w: World = { s, chunks: 0, nextSx: sx, seed, attempt: 0 };
  for (let i = 0; i < AHEAD + 1; i++) addChunk(w, generateChunk(i, w.nextSx, seed));
  const startY = chunkTop(0) + CHUNK_H - 2;
  s.player = { x: sx, y: startY, dir: null, t: 0 };
  s.endless = {
    path: [{ x: sx, y: startY }], serpent: { h: SERPENT_START, wake: SERPENT_WAKE },
    wisps: [], nextWisp: 0, startY, height: 0, wispSeed: seed % 1000,
  };
  return w;
}

function addChunk(w: World, built: { map: string[]; lean: number }) {
  const k = w.chunks;
  const { s } = w;
  const top = chunkTop(k);
  const last = k === MAX_CHUNKS - 1;
  const { map, lean } = built;
  // the bottom row belongs to the chunk below (it holds that chunk's exit opening)
  for (let r = 0; r < CHUNK_H - 1; r++) {
    const y = top + r;
    for (let x = 0; x < WORLD_W; x++) {
      const ch = map[r][x];
      let tile: Tile = 'floor';
      let pick: Pickup | null = null;
      switch (ch) {
        case '#': tile = 'wall'; break;
        case '.': pick = 'dot'; s.totalDots++; break;
        case 'c': pick = 'coin'; break;
        case '^': tile = 'spike'; break;
        case 'x': tile = 'pulse'; break;
        case 'E': tile = last ? 'exit' : 'floor'; if (!last) w.nextSx = x; break;
        case 'B': tile = 'cube'; s.cubes.push({ x, y, lean: 0, firedAt: -99, limit: lean }); break;
        case 'h': s.enemies.push({ x, y, dir: DIRS.right, t: 0, speed: ENEMY_SPEED }); break;
        case 'v': s.enemies.push({ x, y, dir: DIRS.down, t: 0, speed: ENEMY_SPEED }); break;
      }
      s.tiles[y][x] = tile;
      s.pickups[y][x] = pick;
    }
  }
  w.chunks++;
  s.pickupVersion++;
}

// Keep at least two chunks of maze above the player. Returns true if the world grew.
const AHEAD = 3; // chunks of maze kept ready above the player
const now = () => globalThis.performance?.now?.() ?? Date.now();

// Keep chunks of maze ready above the player. Building one can take a few ms, so the game
// passes a time budget: attempts are spread over frames and only rushed if the player is
// about to run out of maze. Returns true if the world grew.
export function growWorld(w: World, budgetMs = Infinity) {
  let grew = false;
  const t0 = now();
  while (w.chunks < MAX_CHUNKS && chunkOfRow(w.s.player.y) + AHEAD >= w.chunks) {
    const urgent = chunkOfRow(w.s.player.y) + 1 >= w.chunks;
    if (!urgent && now() - t0 > budgetMs) break;
    const built = tryChunk(w.chunks, w.nextSx, w.seed, w.attempt++);
    if (built) { addChunk(w, built); w.attempt = 0; grew = true; }
    else if (w.attempt >= MAX_ATTEMPTS) throw new Error(`could not build chunk ${w.chunks}`);
  }
  if (grew) {
    // forget hazards far below: the serpent is down there anyway
    const cut = w.s.player.y + CHUNK_H * 2;
    w.s.enemies = w.s.enemies.filter((e) => e.y < cut);
  }
  return grew;
}
