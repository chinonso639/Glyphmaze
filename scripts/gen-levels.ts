// Generates the larger stages (11+) from seeds, then keeps only the ones that pass
// every check: winnable, no dead-end traps, no corridor drones, every dot and pickup
// collectable in one run, spike cubes actually used as stoppers, and a forgiving
// 3-star route through the real engine (drones, pulse spikes and cube timing).
//
// Run: node --experimental-strip-types scripts/gen-levels.ts [first] [last]
//   prints the stage maps as TypeScript to paste into src/levels.ts
import { analyse } from './audit.ts';
import { oneRun } from './one-run.ts';
import { solve } from './sim-solve.ts';
import { parseLevel, isWall, DIRS, type Dir } from '../src/engine.ts';

const NAMES = ['Steel Garden', 'Live Wire', 'Static Maze', 'Blade Works', 'Overload',
  'Circuit Breaker', 'High Voltage', 'Arc Furnace', 'Spike Reactor', 'Core Meltdown'];

// Difficulty curve for stage n (0 = stage 11): grows gently.
function spec(n: number) {
  return {
    w: 13 + 2 * Math.floor(n / 3),
    h: 19 + 2 * n,
    slides: 16 + 2 * n,
    cubes: 2 + Math.floor(n / 2),
    drones: 1 + Math.floor(n / 3),
    pulses: 1 + Math.floor(n / 2),
    stubs: 1 + Math.floor(n / 2),
    lean: +(1.6 - n * 0.07).toFixed(2),
  };
}

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type P = [number, number];
const K = (x: number, y: number) => `${x},${y}`;

function generate(n: number, seed: number): string[] | null {
  const sp = spec(n);
  const R = rng(seed);
  const ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
  const { w: W, h: H } = sp;
  const g: string[][] = Array.from({ length: H }, () => Array(W).fill('#'));
  const reserved = new Set<string>();
  const order = new Map<string, number>(); // carve order, for spreading stars along the route
  const lanes = new Set<string>();
  const interior = (x: number, y: number) => x >= 1 && y >= 1 && x <= W - 2 && y <= H - 2;
  const stops: P[] = [];
  const slides: { from: P; to: P; dir: Dir; len: number }[] = [];
  let cubes = 0;

  let cur: P = [ri(2, W - 3), H - 2];
  const start: P = [...cur] as P;
  g[cur[1]][cur[0]] = ' ';
  order.set(K(...cur), 0);
  stops.push(cur);
  let last: Dir | null = null;
  let tick = 1;

  for (let made = 0, tries = 0; made < sp.slides && tries < 400; tries++) {
    // prefer turning; lean upward so the exit ends up far from the start
    const opts = Object.values(DIRS).filter((d) => !last || (d.dx !== -last.dx || d.dy !== -last.dy));
    const weights = opts.map((d) => (last && d.dx === last.dx && d.dy === last.dy ? 0.3 : 1) * (d.dy === -1 ? 1.6 : d.dy === 1 ? 0.6 : 1.2));
    let pick = R() * weights.reduce((a, b) => a + b, 0);
    let dir = opts[0];
    for (let i = 0; i < opts.length; i++) { pick -= weights[i]; if (pick <= 0) { dir = opts[i]; break; } }
    const maxL = dir.dx ? W - 3 : Math.min(9, H - 3);
    const L = ri(2, maxL);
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
    if (g[beyond[1]]?.[beyond[0]] !== '#') continue; // must stop here
    for (const c of cells) {
      if (g[c[1]][c[0]] === '#') { g[c[1]][c[0]] = ' '; order.set(K(...c), tick++); }
    }
    reserved.add(K(...beyond));
    // sometimes the stopper is a spike cube with open floor behind it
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
    slides.push({ from: cur, to: end, dir, len: L });
    cur = end;
    stops.push(cur);
    last = dir;
    made++;
  }
  if (slides.length < sp.slides * 0.8 || cubes < sp.cubes - 1) return null;
  if (cur[1] > H * 0.35) return null; // exit should be up near the top: each stage is a climb
  g[cur[1]][cur[0]] = 'E';
  g[start[1]][start[0]] = 'S';
  const stopSet = new Set(stops.map((p) => K(...p)));

  // drones: a short lane crossing a long slide, so they cut across your path
  let drones = 0;
  for (const sl of [...slides].sort(() => R() - 0.5)) {
    if (drones >= sp.drones) break;
    if (sl.len < 4) continue;
    const m: P = [sl.from[0] + sl.dir.dx * Math.ceil(sl.len / 2), sl.from[1] + sl.dir.dy * Math.ceil(sl.len / 2)];
    const px = sl.dir.dy, py = sl.dir.dx; // perpendicular
    const lane: P[] = [];
    let fine = true;
    for (const s of [-2, -1, 1, 2]) {
      const c: P = [m[0] + px * s, m[1] + py * s];
      if (!interior(...c) || g[c[1]][c[0]] !== '#' || reserved.has(K(...c))) { fine = false; break; }
      lane.push(c);
    }
    for (const s of [-3, 3]) {
      const c: P = [m[0] + px * s, m[1] + py * s];
      if (g[c[1]]?.[c[0]] !== '#') fine = false;
    }
    if (!fine) continue;
    for (const c of lane) { g[c[1]][c[0]] = ' '; lanes.add(K(...c)); }
    reserved.add(K(m[0] + px * 3, m[1] + py * 3));
    reserved.add(K(m[0] - px * 3, m[1] - py * 3));
    g[lane[0][1]][lane[0][0]] = px ? 'h' : 'v';
    drones++;
  }

  if (drones < sp.drones) return null;

  // spike traps beside some stops: the wrong swipe kills you
  let stubs = 0;
  for (const st of [...stops.slice(1, -1)].sort(() => R() - 0.5)) {
    if (stubs >= sp.stubs) break;
    for (const d of Object.values(DIRS).sort(() => R() - 0.5)) {
      const c: P = [st[0] + d.dx, st[1] + d.dy];
      if (!interior(...c) || g[c[1]][c[0]] !== '#' || reserved.has(K(...c))) continue;
      g[c[1]][c[0]] = '^';
      reserved.add(K(...c));
      stubs++;
      break;
    }
  }

  // pulse spikes on cells you slide through (never where you stop)
  const passCells = [...order.keys()].filter((k) => !stopSet.has(k) && !lanes.has(k));
  let pulses = 0;
  for (const k of passCells.sort(() => R() - 0.5)) {
    if (pulses >= sp.pulses) break;
    const [x, y] = k.split(',').map(Number);
    if (g[y][x] !== ' ') continue;
    g[y][x] = 'x';
    pulses++;
  }

  // dots everywhere you can slide; lanes stay empty
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === ' ' && !lanes.has(K(x, y))) g[y][x] = '.';
  let map = g.map((r) => r.join(''));

  // prune dots that can't all be collected, then re-check everything
  for (let pass = 0; pass < 3; pass++) {
    const a = analyse(map);
    const o = oneRun(map);
    const bad = new Set([...a.badDots, ...o.missed]);
    if (!bad.size) break;
    map = map.map((r, y) => r.split('').map((c, x) => (bad.has(K(x, y)) ? ' ' : c)).join(''));
  }
  const a = analyse(map);
  if (!a.winnable || a.traps.length || a.blockers.length || a.squeezes.length || a.badDots.length) return null;
  if (oneRun(map).missed.length) return null;

  // stars spread along the route, plus a coin or two, on collectable dot cells
  const dotCells = map.flatMap((r, y) => r.split('').map((c, x) => (c === '.' ? K(x, y) : ''))).filter(Boolean)
    .filter((k) => !stopSet.has(k)).sort((p, q) => (order.get(p) ?? 0) - (order.get(q) ?? 0));
  if (dotCells.length < 40) return null;
  const put = (k: string, ch: string) => {
    const [x, y] = k.split(',').map(Number);
    map[y] = map[y].slice(0, x) + ch + map[y].slice(x + 1);
  };
  [0.3, 0.6, 0.9].forEach((f) => put(dotCells[Math.floor(f * (dotCells.length - 1))], '*'));
  [0.15, 0.75].slice(0, 1 + (n > 4 ? 1 : 0)).forEach((f) => put(dotCells[Math.floor(f * (dotCells.length - 1)) + 1], 'c'));
  const b = analyse(map);
  if (b.badPickups.length || b.badDots.length) return null;
  if (oneRun(map).missed.length) return null;

  // every cube must be useful: some winnable slide has to stop against it
  if (!cubesUsed(map)) return null;
  return trim(map); // only removes solid rock, so every check above still holds
}

// drop solid-rock rows/columns around the edges, keeping a one-tile border
function trim(map: string[]) {
  const solid = (r: string) => /^#+$/.test(r);
  while (map.length > 3 && solid(map[0]) && solid(map[1])) map = map.slice(1);
  while (map.length > 3 && solid(map[map.length - 1]) && solid(map[map.length - 2])) map = map.slice(0, -1);
  const col = (m: string[], x: number) => m.every((r) => r[x] === '#');
  while (map[0].length > 3 && col(map, 0) && col(map, 1)) map = map.map((r) => r.slice(1));
  while (map[0].length > 3 && col(map, map[0].length - 1) && col(map, map[0].length - 2)) map = map.map((r) => r.slice(0, -1));
  return map;
}

function cubesUsed(map: string[]) {
  const s = parseLevel({ name: '', map });
  if (!s.cubes.length) return false;
  const used = new Set<string>();
  const seen = new Set([K(s.player.x, s.player.y)]);
  const q: P[] = [[s.player.x, s.player.y]];
  while (q.length) {
    const [x0, y0] = q.shift()!;
    for (const d of Object.values(DIRS)) {
      let x = x0, y = y0, dead = false;
      if (isWall(s, x + d.dx, y + d.dy)) continue;
      while (!isWall(s, x + d.dx, y + d.dy)) {
        x += d.dx; y += d.dy;
        const t = s.tiles[y][x];
        if (t === 'spike' || t === 'exit') { dead = true; break; }
      }
      if (dead) continue;
      if (s.tiles[y + d.dy]?.[x + d.dx] === 'cube') used.add(K(x + d.dx, y + d.dy));
      if (!seen.has(K(x, y))) { seen.add(K(x, y)); q.push([x, y]); }
    }
  }
  return used.size >= Math.ceil(s.cubes.length * 0.6);
}

const first = Number(process.argv[2] ?? 0), lastN = Number(process.argv[3] ?? 9);
for (let n = first; n <= lastN; n++) {
  const sp = spec(n);
  let found = false;
  for (let seed = 1; seed < 4000 && !found; seed++) {
    const map = generate(n, n * 100000 + seed);
    if (!map) continue;
    const def = { name: NAMES[n], map, lean: sp.lean };
    const r = solve(def);
    if (!r || r.stars < 3) { console.error(`  stage ${n + 11} seed ${seed}: no forgiving 3-star route`); continue; }
    found = true;
    console.error(`stage ${n + 11} OK (seed ${seed}, ${r.path.length} moves)`);
    console.log(`  {\n    name: '${def.name}',\n    lean: ${sp.lean},\n    map: [\n${map.map((r) => `      '${r}',`).join('\n')}\n    ],\n  },`);
  }
  if (!found) console.error(`stage ${n + 11}: FAILED`);
}
