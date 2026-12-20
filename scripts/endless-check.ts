// Builds endless worlds from several seeds and checks, on the stitched world itself,
// that the top of every chunk can be reached from the start by sliding (spikes kill,
// timing hazards ignored), and that no reachable stop is a dead end.
// Run: node --import ./scripts/ts-resolve.mjs --experimental-strip-types scripts/endless-check.ts [seeds] [chunks]
import { newWorld, growWorld, chunkOfRow, MAX_CHUNKS } from '../src/endless.ts';
import { isWall, DIRS } from '../src/engine.ts';

const seeds = Number(process.argv[2] ?? 20), want = Math.min(Number(process.argv[3] ?? 30), MAX_CHUNKS);
let failed = 0;
for (let seed = 1; seed <= seeds; seed++) {
  const t0 = performance.now();
  const w = newWorld(seed);
  const s = w.s;
  while (w.chunks < want) { s.player.y -= 23; growWorld(w); }
  const ms = performance.now() - t0;
  const K = (x: number, y: number) => y * 100 + x;
  const sx = s.endless!.path[0].x, sy = s.endless!.path[0].y;
  const seen = new Set([K(sx, sy)]);
  const edges: [number, number][] = [];
  const q: [number, number][] = [[sx, sy]];
  let best = sy;
  while (q.length) {
    const [x0, y0] = q.shift()!;
    for (const d of Object.values(DIRS)) {
      let x = x0, y = y0, dead = false;
      if (isWall(s, x + d.dx, y + d.dy)) continue;
      while (!isWall(s, x + d.dx, y + d.dy)) { x += d.dx; y += d.dy; if (s.tiles[y][x] === 'spike') { dead = true; break; } }
      if (dead) continue;
      edges.push([K(x0, y0), K(x, y)]);
      best = Math.min(best, y);
      if (!seen.has(K(x, y))) { seen.add(K(x, y)); q.push([x, y]); }
    }
  }
  // stops in fully built chunks (below the last one) that can't get back up
  const goal = new Set([...seen].filter((k) => chunkOfRow(Math.floor(k / 100)) >= want - 1));
  for (let ch = true; ch;) { ch = false; for (const [a, b] of edges) if (goal.has(b) && !goal.has(a)) { goal.add(a); ch = true; } }
  const traps = [...seen].filter((k) => !goal.has(k) && chunkOfRow(Math.floor(k / 100)) < want - 1);
  const reached = chunkOfRow(best);
  const ok = reached >= want - 1 && !traps.length;
  if (!ok) failed++;
  console.log(`seed ${seed}: ${want} chunks in ${ms.toFixed(0)}ms (${(ms / want).toFixed(1)}ms/chunk), reached chunk ${reached}, traps ${traps.length} ${ok ? 'OK' : 'FAIL'}`);
}
process.exit(failed ? 1 : 0);
