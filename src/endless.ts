// Endless climb: an ever-taller maze stacked out of ready-made chunks as you climb. The
// chunks come from src/chunkbank.ts, built by scripts/gen-chunks.ts, which only keeps ones
// that pass the same static checks as the stages (winnable, no dead-end traps, no drones
// patrolling a corridor you must use, no spike-cube squeezes).
//
// Chunks are stacked vertically and joined by a 1-wide shaft: the top row of chunk k
// is the bottom row of chunk k+1, and its single opening sits right under the next
// chunk's start cell. In each chunk's own map that opening is the exit 'E'.
import { BANK } from './chunkbank';
import { CHUNK_H, LAST_TIER, WORLD_W, breatherTier, chunkSpec, isBreather, mirrorRow } from './chunkspec';
import { BURST_EVERY, DIRS, type GameState, SERPENT_START, SERPENT_WAKE, LASER_DIR, makeLaser, type Tile, type Pickup, ENEMY_SPEED, parseLevel } from './engine';

import { ZONE_CHUNKS, modsOf } from './zones';

export { WORLD_W };
export const MAX_CHUNKS = 120;
export const FRUIT_CHANCE = 0.4; // share of chunks (after the first) with a Volt Berry
export const BEACON_CHANCE = 0.3; // share of chunks (from the third) with a Path Beacon
export const STASIS_CHANCE = 0.22; // share of chunks (from the sixth) with a Stasis Cell
export const GOLD_COINS = 0.16; // share of dots that are coins in a gold rush
export const WORLD_ROWS = CHUNK_H + (MAX_CHUNKS - 1) * (CHUNK_H - 1);

function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The live world: one big GameState that grows upward a chunk at a time.
export type World = { s: GameState; chunks: number; nextSx: number; seed: number; last: string }; // last: the chunk used most recently

export const chunkTop = (k: number) => WORLD_ROWS - CHUNK_H - k * (CHUNK_H - 1);
export const chunkOfRow = (y: number) => Math.max(0, Math.floor((WORLD_ROWS - CHUNK_H - y + CHUNK_H - 2) / (CHUNK_H - 1)));

export function newWorld(seed: number): World {
  const W = WORLD_W, H = WORLD_ROWS;
  const blank = parseLevel({ name: 'Endless', map: ['#'] });
  const s: GameState = {
    ...blank,
    cols: W, rows: H,
    tiles: Array.from({ length: H }, () => Array<Tile>(W).fill('wall')),
    pickups: Array.from({ length: H }, () => Array<Pickup | null>(W).fill(null)),
    enemies: [], cubes: [], lasers: [], totalDots: 0,
  };
  const sx = 2 + Math.floor(mulberry(seed)() * (W - 4));
  const w: World = { s, chunks: 0, nextSx: sx, seed, last: '' };
  for (let i = 0; i < AHEAD + 1; i++) addChunk(w);
  const startY = chunkTop(0) + CHUNK_H - 2;
  s.player = { x: sx, y: startY, dir: null, t: 0 };
  s.endless = {
    path: [{ x: sx, y: startY }], serpent: { h: SERPENT_START, wake: SERPENT_WAKE },
    wisps: [], nextWisp: 0, startY, height: 0, wispSeed: seed % 1000, burstNext: BURST_EVERY, burstStart: -9, burstUntil: -9,
    mods: {}, flood: null, nextFlood: 250, floods: 0, bonus: 0,
  };
  return w;
}

// A ready-made chunk for level k whose start is at column sx. Chunks are stored for the left
// half only; the right half uses their mirror image, and the middle column uses both.
function pickChunk(w: World, k: number, sx: number, tier: number) {
  const R = mulberry(w.seed * 7919 + k * 104729);
  const mid = (WORLD_W - 1) / 2;
  const flip = sx > mid || (sx === mid && R() < 0.5);
  const options = BANK[Math.min(tier, LAST_TIER)][(flip ? WORLD_W - 1 - sx : sx) - 1];
  let i = Math.floor(R() * options.length);
  if (options[i] === w.last) i = (i + 1) % options.length;
  w.last = options[i];
  return Array.from({ length: CHUNK_H }, (_, y) => {
    const row = w.last.slice(y * WORLD_W, (y + 1) * WORLD_W);
    return flip ? mirrorRow(row) : row;
  });
}

function addChunk(w: World) {
  const k = w.chunks;
  const { s } = w;
  const top = chunkTop(k);
  const last = k === MAX_CHUNKS - 1;
  const calm = isBreather(k);
  const tier = calm ? breatherTier(k) : k;
  const map = pickChunk(w, k, w.nextSx, tier);
  const { lean } = chunkSpec(tier);
  // the bottom row belongs to the chunk below (it holds that chunk's exit opening)
  for (let r = 0; r < CHUNK_H - 1; r++) {
    const y = top + r;
    for (let x = 0; x < WORLD_W; x++) {
      const ch = map[r][x];
      let tile: Tile = 'floor';
      let pick: Pickup | null = null;
      switch (ch) {
        case '#': case '>': case '<': case 'V': tile = 'wall'; break;
        case '.': pick = 'dot'; s.totalDots++; break;
        case 'c': pick = 'coin'; break;
        case '^': tile = 'spike'; break;
        case 'x': tile = 'pulse'; break;
        case 'k': tile = 'crumble'; break;
        case 'u': tile = 'padu'; break;
        case 'd': tile = 'padd'; break;
        case 'l': tile = 'padl'; break;
        case 'r': tile = 'padr'; break;
        case 'E': tile = last ? 'exit' : 'floor'; if (!last) w.nextSx = x; break;
        case 'B': tile = 'cube'; s.cubes.push({ x, y, lean: 0, firedAt: -99, limit: lean }); break;
        case 'h': s.enemies.push({ x, y, dir: DIRS.right, t: 0, speed: ENEMY_SPEED }); break;
        case 'v': s.enemies.push({ x, y, dir: DIRS.down, t: 0, speed: ENEMY_SPEED }); break;
      }
      s.tiles[y][x] = tile;
      s.pickups[y][x] = pick;
    }
  }
  for (let r = 0; r < CHUNK_H - 1; r++) for (let x = 0; x < WORLD_W; x++) {
    const d = LASER_DIR[map[r][x]];
    if (d) s.lasers.push(makeLaser(s, x, top + r, d));
  }
  // a Volt Berry in some chunks, on one of the dots (dots are only ever where you can get to)
  const R = mulberry(w.seed * 31 + k * 977);
  // deeper down berries get a little rarer, but a breather always has one
  if (calm || (k >= 1 && R() < Math.max(0.2, FRUIT_CHANCE - k * 0.006))) {
    const spots: [number, number][] = [];
    for (let y = top; y < top + CHUNK_H - 1; y++) for (let x = 0; x < WORLD_W; x++) if (s.pickups[y][x] === 'dot') spots.push([x, y]);
    if (spots.length) {
      const [x, y] = spots[Math.floor(R() * spots.length)];
      s.pickups[y][x] = 'fruit';
      s.totalDots--;
    }
  }
  if (k >= 2 && R() < BEACON_CHANCE) {
    // low in the chunk, so the trail has the most maze to show
    const spots: [number, number][] = [];
    for (let y = top + 12; y < top + CHUNK_H - 1; y++) for (let x = 0; x < WORLD_W; x++) if (s.pickups[y][x] === 'dot') spots.push([x, y]);
    if (spots.length) {
      const [x, y] = spots[Math.floor(R() * spots.length)];
      s.pickups[y][x] = 'beacon';
      s.totalDots--;
    }
  }
  if (k >= 5 && R() < STASIS_CHANCE) {
    const spots: [number, number][] = [];
    for (let y = top; y < top + CHUNK_H - 1; y++) for (let x = 0; x < WORLD_W; x++) if (s.pickups[y][x] === 'dot') spots.push([x, y]);
    if (spots.length) {
      const [x, y] = spots[Math.floor(R() * spots.length)];
      s.pickups[y][x] = 'stasis';
      s.totalDots--;
    }
  }
  if (modsOf(Math.floor(k / ZONE_CHUNKS)).gold) {
    for (let y = top; y < top + CHUNK_H - 1; y++) for (let x = 0; x < WORLD_W; x++) if (s.pickups[y][x] === 'dot' && R() < GOLD_COINS) { s.pickups[y][x] = 'coin'; s.totalDots--; }
  }
  w.chunks++;
  s.pickupVersion++;
}

// Keep at least two chunks of maze above the player. Returns true if the world grew.
const AHEAD = 2; // chunks of maze kept ready above the player

// Keep chunks of maze ready above the player. Returns true if the world grew.
export function growWorld(w: World) {
  let grew = false;
  while (w.chunks < MAX_CHUNKS && chunkOfRow(w.s.player.y) + AHEAD >= w.chunks) { addChunk(w); grew = true; }
  if (w.s.endless) w.s.endless.mods = modsOf(Math.floor(chunkOfRow(w.s.player.y) / ZONE_CHUNKS));
  if (grew) {
    // forget hazards far below: the serpent is down there anyway
    const cut = w.s.player.y + CHUNK_H * 2;
    w.s.enemies = w.s.enemies.filter((e) => e.y < cut);
    w.s.lasers = w.s.lasers.filter((l) => l.y < cut);
    w.s.cubes = w.s.cubes.filter((c) => c.y < cut);
  }
  return grew;
}
