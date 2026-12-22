// Builds and validates one chunk of endless maze. Runs at build time only: finding a chunk
// that passes every check can take a second on a phone, so the game ships a bank of them.
import { analyse, analyseCrumble } from '../src/analyse.ts';
import { DIRS, type Dir } from '../src/engine.ts';
import { CHUNK_H, WORLD_W, chunkSpec, type Spec } from '../src/chunkspec.ts';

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
  // Fill in dead-end pockets (spots whose only way on is back the way you came: with the
  // serpent behind you that is a death trap). Walling up the pocket's last cell makes slides
  // stop one cell sooner, so repeat until the whole stub is filled back to its junction.
  for (let pass = 0; pass < 40 && a.deadEnds.length; pass++) {
    for (const k of a.deadEnds) {
      const [x, y] = k.split(',').map(Number);
      if (!'. c'.includes(map[y][x])) return null;
      map[y] = map[y].slice(0, x) + '#' + map[y].slice(x + 1);
    }
    a = analyse(map);
  }
  if (a.deadEnds.length) return null;
  if (a.badDots.length) {
    const bad = new Set(a.badDots);
    map = map.map((r, y) => r.split('').map((c, x) => (bad.has(K(x, y)) ? ' ' : c)).join(''));
    a = analyse(map);
  }
  if (!a.winnable || a.traps.length || a.blockers.length || a.squeezes.length || a.cubeTiming.length || a.deadEnds.length || a.badDots.length) return null;

  // crumbling floor: dots on cells you slide through become tiles that drop away behind you.
  // each one is kept only if every state of the maze (which tiles have fallen) still leads to the exit.
  if (sp.crumbles > 0) {
    const cand: P[] = [];
    map.forEach((r, y) => r.split('').forEach((c, x) => { if (c === '.' && !stopSet.has(K(x, y))) cand.push([x, y]); }));
    let placed = 0;
    for (const [x, y] of cand.sort(() => R() - 0.5)) {
      if (placed >= sp.crumbles) break;
      const next = map.slice();
      next[y] = next[y].slice(0, x) + 'k' + next[y].slice(x + 1);
      if (analyseCrumble(next).ok && analyse(next).deadEnds.length === 0) { map = next; placed++; }
    }
    if (placed < Math.min(sp.crumbles, 1)) return null;
  }

  // bounce pads: an arrow on a cell you slide through flings you out along it, so the slide turns a
  // corner without stopping. Kept only if the whole maze still passes every check.
  if (sp.pads > 0) {
    const cand: P[] = [];
    map.forEach((r, y) => r.split('').forEach((c, x) => { if (c === '.' && !stopSet.has(K(x, y))) cand.push([x, y]); }));
    let placed = 0, tries = 0;
    for (const [x, y] of cand.sort(() => R() - 0.5)) {
      if (placed >= sp.pads || tries > 50) break;
      for (const [ch, d] of [['u', DIRS.up], ['d', DIRS.down], ['l', DIRS.left], ['r', DIRS.right]].sort(() => R() - 0.5) as [string, Dir][]) {
        if (map[y + d.dy]?.[x + d.dx] === undefined || map[y + d.dy][x + d.dx] === '#') continue;
        tries++;
        let next = map.slice();
        next[y] = next[y].slice(0, x) + ch + next[y].slice(x + 1);
        let a2 = analyse(next);
        if (a2.badDots.length) {
          const bad = new Set(a2.badDots);
          next = next.map((r, yy) => r.split('').map((c, xx) => (bad.has(K(xx, yy)) ? ' ' : c)).join(''));
          a2 = analyse(next);
        }
        if (!a2.winnable || a2.traps.length || a2.blockers.length || a2.squeezes.length || a2.cubeTiming.length || a2.deadEnds.length || a2.badDots.length || a2.loops || a2.padProblems.length) continue;
        if (!analyseCrumble(next).ok) continue;
        map = next; placed++;
        break;
      }
    }
    if (placed < Math.min(sp.pads, 1)) return null;
  }

  // lasers: an emitter in the wall whose beam fills a stretch of maze in front of it. Never beside a
  // spike cube's resting spots (you can't wait there), nor over the start or the exit shaft.
  if (sp.lasers > 0) {
    const cand: [number, number, string][] = [];
    for (let y = 3; y < H - 4; y++) for (let x = 0; x < W; x++) {
      if (map[y][x] !== '#') continue;
      for (const [ch, dx, dy] of [['>', 1, 0], ['<', -1, 0], ['V', 0, 1]] as const) {
        let n = 0;
        while (map[y + dy * (n + 1)]?.[x + dx * (n + 1)] !== undefined && !'#B><V'.includes(map[y + dy * (n + 1)][x + dx * (n + 1)])) n++;
        if (n >= 3 && y + dy * n < H - 3) cand.push([x, y, ch]);
      }
    }
    let placed = 0;
    const used = new Set<string>();
    for (const [x, y, ch] of cand.sort(() => R() - 0.5)) {
      if (placed >= sp.lasers) break;
      const line = ch === 'V' ? `x${x}` : `y${y}`;
      if (used.has(line)) continue;
      const next = map.slice();
      next[y] = next[y].slice(0, x) + ch + next[y].slice(x + 1);
      const a2 = analyse(next);
      if (a2.squeezes.length || a2.cubeTiming.length || a2.beamTraps.length) continue;
      map = next; placed++; used.add(line);
    }
    if (placed < 1) return null;
  }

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
