// Plays the endless climb with the real engine (serpent, wisps, drones, pulses, cubes)
// the way a careful human might: plans a route to the top of the built maze, and before
// every swipe waits until the move is safe. Adds a reaction delay after each landing.
// Reports how high it gets, to tune the serpent so a steady player can keep climbing.
// Run: node --import ./scripts/ts-resolve.mjs --experimental-strip-types scripts/endless-bot.ts [runs] [react]
import { newWorld, growWorld, chunkOfRow } from '../src/endless.ts';
import { newScore, updateScore } from '../src/hype.ts';
import { step, swipe, isWall, DIRS, type GameState, type Dir } from '../src/engine.ts';

const DT = 1 / 60;
const runs = Number(process.argv[2] ?? 6), REACT = Number(process.argv[3] ?? 0.35), LIMIT = 400;
const K = (x: number, y: number) => y * 100 + x;

function plan(s: GameState): Dir[] | null {
  // BFS over slides (spikes deadly) to the highest reachable stop
  const sx = s.player.x, sy = s.player.y;
  const prev = new Map<number, [number, Dir]>([[K(sx, sy), [-1, DIRS.up]]]);
  const q = [[sx, sy]];
  let best = K(sx, sy), by = sy;
  while (q.length) {
    const [x0, y0] = q.shift()!;
    for (const d of Object.values(DIRS)) {
      let x = x0, y = y0, dead = false;
      if (isWall(s, x + d.dx, y + d.dy)) continue;
      while (!isWall(s, x + d.dx, y + d.dy)) { x += d.dx; y += d.dy; if (s.tiles[y][x] === 'spike') { dead = true; break; } }
      if (dead || prev.has(K(x, y))) continue;
      prev.set(K(x, y), [K(x0, y0), d]);
      if (y < by) { by = y; best = K(x, y); }
      q.push([x, y]);
    }
  }
  if (best === K(sx, sy)) return null;
  const path: Dir[] = [];
  for (let k = best; prev.get(k)![0] !== -1; k = prev.get(k)![0]) path.unshift(prev.get(k)![1]);
  return path;
}

function run(seed: number) {
  const w = newWorld(seed);
  const log: string[] = [];
  const sc = newScore(0); const said: string[] = []; let maxCombo = 1;
  const s = w.s;
  const adv = (st: GameState, t: number) => { for (let i = 0; i < t / DT - 1e-6 && st.status === 'playing'; i++) step(st, DT); };
  const light = (st: GameState) => { const c = structuredClone({ ...st, tiles: [], pickups: [] }) as GameState; c.tiles = st.tiles; c.pickups = st.pickups.map((r) => r.slice()); return c; };
  while (s.status === 'playing' && s.time < LIMIT) {
    growWorld(w);
    const p = plan(s);
    if (!p) break;
    let d = p[0];
    adv(s, REACT);
    const safeNow = (dir: Dir) => {
      const c = light(s);
      swipe(c, dir);
      if (!c.player.dir) return false;
      for (let n = 0; n < 300 && c.player.dir && c.status === 'playing'; n++) step(c, DT);
      adv(c, 0.3);
      return c.status === 'playing';
    };
    const byCube = () => s.cubes.some((c) => Math.abs(c.x - s.player.x) + Math.abs(c.y - s.player.y) === 1);
    // wait (in small steps) until swiping now, and standing 0.3s at the landing, is safe;
    // beside a spike cube don't wait: take any other safe way out instead
    for (let waited = 0; waited < 4 && s.status === 'playing'; waited += 0.1) {
      if (safeNow(d)) break;
      if (byCube()) { const alt = Object.values(DIRS).find(safeNow); if (alt) { d = alt; break; } }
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
  let why = e.killer ?? '';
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
