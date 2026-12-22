// Plays the endless climb with the real engine (serpent, wisps, drones, pulses, cubes)
// the way a careful human might: plans a route to the top of the built maze, and before
// every swipe waits until the move is safe. Adds a reaction delay after each landing.
// Reports how high it gets, to tune the serpent so a steady player can keep climbing.
// Run: node --import ./scripts/ts-resolve.mjs --experimental-strip-types scripts/endless-bot.ts [runs] [react]
import { newWorld, growWorld, chunkOfRow } from '../src/endless.ts';
import { newScore, updateScore } from '../src/hype.ts';
import { step, swipe, isWall, inBeam, laserState, slideCells, DIRS, type GameState, type Dir } from '../src/engine.ts';

const DT = 1 / 60;
const runs = Number(process.argv[2] ?? 6), REACT = Number(process.argv[3] ?? 0.35), LIMIT = 400;
const K = (x: number, y: number) => y * 100 + x;

function plan(s: GameState): Dir[] | null {
  // BFS over (stop, crumbling tiles already crossed): spikes and fallen floor are deadly, and a crumble can be crossed once
  const sx = s.player.x, sy = s.player.y;
  const bit = new Map<number, number>();
  const bitOf = (k: number) => { let b = bit.get(k); if (b === undefined) { b = bit.size % 30; bit.set(k, b); } return 1 << b; };
  type N = { x: number; y: number; m: number; prev: number; d: Dir };
  const nodes: N[] = [{ x: sx, y: sy, m: 0, prev: -1, d: DIRS.up }];
  const seen = new Set([`${K(sx, sy)}|0`]);
  let best = 0;
  for (let i = 0; i < nodes.length && nodes.length < 8000; i++) {
    const { x: x0, y: y0, m: m0 } = nodes[i];
    for (const d of Object.values(DIRS)) {
      if (isWall(s, x0 + d.dx, y0 + d.dy)) continue;
      const r = slideCells(s, x0, y0, d);
      let m = m0, dead = r.end === 'spike' || r.end === 'loop';
      for (const c of r.cells) {
        const t = s.tiles[c.y][c.x];
        if (t === 'pit') { dead = true; break; }
        if (t === 'crumble') { const b = bitOf(K(c.x, c.y)); if (m & b) { dead = true; break; } m |= b; }
      }
      const x = r.x, y = r.y;
      if (dead || s.tiles[y][x] === 'crumble') continue;
      const id = `${K(x, y)}|${m}`;
      if (seen.has(id)) continue;
      seen.add(id);
      nodes.push({ x, y, m, prev: i, d });
      if (y < nodes[best].y) best = nodes.length - 1;
    }
  }
  if (best === 0) return null;
  const path: Dir[] = [];
  for (let n = best; nodes[n].prev !== -1; n = nodes[n].prev) path.unshift(nodes[n].d);
  return path;
}

function run(seed: number) {
  const w = newWorld(seed);
  const log: string[] = [];
  const sc = newScore(0); const said: string[] = []; let maxCombo = 1;
  const s = w.s;
  const adv = (st: GameState, t: number) => { for (let i = 0; i < t / DT - 1e-6 && st.status === 'playing'; i++) step(st, DT); };
  const light = (st: GameState) => { const c = structuredClone({ ...st, tiles: [], pickups: [] }) as GameState; c.tiles = st.tiles.map((r) => r.slice()); c.pickups = st.pickups.map((r) => r.slice()); return c; };
  while (s.status === 'playing' && s.time < LIMIT) {
    growWorld(w);
    adv(s, REACT); // react first, then plan: floor that was cracking when you landed is gone by now
    if (s.status !== 'playing') break;
    const p = plan(s);
    if (!p) break;
    let d = p[0];
    const safeNow = (dir: Dir) => {
      const c = light(s);
      swipe(c, dir);
      if (!c.player.dir) return false;
      for (let n = 0; n < 300 && c.player.dir && c.status === 'playing'; n++) step(c, DT);
      adv(c, REACT + 0.2);
      return c.status === 'playing';
    };
    const inLine = () => s.lasers.some((l) => inBeam(l, s.player.x, s.player.y) && laserState(s, l) > 0);
    const byCube = () => s.cubes.some((c) => Math.abs(c.x - s.player.x) + Math.abs(c.y - s.player.y) === 1);
    // wait (in small steps) until swiping now, and standing 0.3s at the landing, is safe;
    // beside a spike cube don't wait: take any other safe way out instead
    for (let waited = 0; waited < 4 && s.status === 'playing'; waited += 0.1) {
      if (safeNow(d)) break;
      if (byCube() || inLine()) { const alt = Object.values(DIRS).find(safeNow); if (alt) { d = alt; break; } }
      adv(s, 0.1);
    }
    if (process.env.TRACE) log.push(`t=${s.time.toFixed(1)} at ${s.player.x},${s.player.y} gap=${(s.endless!.path.length - 1 - s.endless!.serpent.h).toFixed(1)} go ${d.dx},${d.dy}`);
    swipe(s, d);
    for (let n = 0; n < 300 && s.player.dir && s.status === 'playing'; n++) step(s, DT);
    updateScore(sc, s, s.events, s.time, DT, '#fff');
    if (sc.hype && sc.hype.t0 === s.time) said.push(`${sc.hype.text}@${s.time.toFixed(0)}s`);
    maxCombo = Math.max(maxCombo, sc.combo);
    s.events.length = 0;
  }
  if (process.env.TRACE) {
    console.log(log.slice(-10).join('\n'));
    for (let y = s.player.y - 12; y <= s.player.y + 12; y++) console.log(s.tiles[y].map((t, x) =>
      s.player.x === x && s.player.y === y ? '@' : s.enemies.some((n) => n.x === x && n.y === y) ? 'D' : t === 'wall' ? '#' : t === 'cube' ? 'B' : t === 'spike' ? '^' : t === 'pulse' ? 'x' : ' ').join('') + ' ' + y);
  }
  const e = s.endless!;
  let why: string = s.cause ?? '';
  if (s.status === 'dead' && !why) {
    const t = s.tiles[s.player.y][s.player.x];
    const cube = s.cubes.some((c) => Math.abs(c.x - s.player.x) + Math.abs(c.y - s.player.y) === 1 && s.time - c.firedAt < 1.3);
    const drone = s.enemies.some((n) => Math.abs(n.x - s.player.x) + Math.abs(n.y - s.player.y) <= 1);
    why = cube ? 'cube' : drone ? 'drone' : t;
  }
  return { seed, score: sc.score, maxCombo, said: said.join(' '), height: e.height, chunk: chunkOfRow(s.player.y), time: s.time.toFixed(0), end: s.status === 'playing' ? 'alive' : why };
}

const only = process.env.SEED ? [Number(process.env.SEED)] : Array.from({ length: runs }, (_, i) => i + 1);
for (const i of only) console.log(run(i));
