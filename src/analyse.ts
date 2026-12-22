// Static maze analysis shared by the level tools (scripts/) and the endless-mode
// generator: which dots can be collected, dead-end traps, drones blocking corridors,
// and spike-cube squeezes. Ignores timing; the hazards it rejects are the ones that
// no amount of good timing gets you past.
import { parseLevel, isWall, inBeam, isPad, slideCells, DIRS } from './engine';

export function analyse(map: string[]) {
  const s = parseLevel({ name: '', map });
  const key = (x: number, y: number) => `${x},${y}`;
  type Slide = { from: string; to: string; cells: string[]; dx: number; dy: number };
  const slides: Slide[] = [];
  let loops = 0;
  const start = key(s.player.x, s.player.y);
  const seen = new Set([start]);
  const q: [number, number][] = [[s.player.x, s.player.y]];
  while (q.length) {
    const [x0, y0] = q.shift()!;
    for (const d of Object.values(DIRS)) {
      if (isWall(s, x0 + d.dx, y0 + d.dy)) continue;
      const r = slideCells(s, x0, y0, d);
      const cells = r.cells.map((c) => key(c.x, c.y));
      if (r.end === 'loop') loops++;
      const end = r.end === 'spike' || r.end === 'loop' ? 'DEAD' : r.end === 'exit' ? 'EXIT' : key(r.x, r.y);
      const x = r.x, y = r.y;
      slides.push({ from: key(x0, y0), to: end, cells, dx: r.dir.dx, dy: r.dir.dy });
      if (end !== 'DEAD' && end !== 'EXIT' && !seen.has(end)) { seen.add(end); q.push([x, y]); }
    }
  }
  const good = new Set(['EXIT']);
  for (let ch = true; ch; ) { ch = false; for (const sl of slides) if (good.has(sl.to) && !good.has(sl.from)) { good.add(sl.from); ch = true; } }
  const ok = new Set<string>();
  for (const sl of slides) if (good.has(sl.from) && good.has(sl.to)) sl.cells.forEach((c) => ok.add(c));
  const badDots: string[] = [];
  const badPickups: string[] = []; // stars and coins
  map.forEach((r, y) => r.split('').forEach((c, x) => {
    if (ok.has(key(x, y))) return;
    if (c === '.') badDots.push(key(x, y));
    if (c === '*' || c === 'c') badPickups.push(`${c}@${key(x, y)}`);
  }));
  // bounce pads must be flown over by a slide that is part of a way through (and never stopped on)
  const padsUsed = new Set<string>();
  for (const sl of slides) if (good.has(sl.from) && good.has(sl.to)) sl.cells.forEach((c) => { const [cx, cy] = c.split(',').map(Number); if (isPad(s.tiles[cy][cx]) && c !== sl.to) padsUsed.add(c); });
  const pads: string[] = [];
  s.tiles.forEach((r, y) => r.forEach((tt, x) => { if (isPad(tt)) pads.push(key(x, y)); }));
  const padProblems = pads.filter((k) => !padsUsed.has(k) || seen.has(k)); // unused, or a place you can stop
  const traps = [...seen].filter((k) => !good.has(k));

  // Drones that patrol ALONG a corridor the player has to slide down. You can't get
  // past a drone in a 1-wide corridor, so drones must cross the player's slides, not share them.
  const blockers: string[] = [];
  for (const e of s.enemies) {
    const horiz = e.dir!.dx !== 0;
    let lo = horiz ? e.x : e.y, hi = lo;
    const free = (v: number) => (horiz ? !isWall(s, v, e.y) : !isWall(s, e.x, v));
    while (free(lo - 1)) lo--;
    while (free(hi + 1)) hi++;
    for (const sl of slides) {
      if (!good.has(sl.from) || !good.has(sl.to) || sl.cells.length < 2) continue;
      const [fx, fy] = sl.from.split(',').map(Number);
      const cs = sl.cells.map((c) => c.split(',').map(Number));
      const sameLine = horiz ? cs.every(([, y]) => y === e.y) && fy === e.y : cs.every(([x]) => x === e.x) && fx === e.x;
      if (!sameLine) continue;
      const vals = [horiz ? fx : fy, ...cs.map(([x, y]) => (horiz ? x : y))];
      const overlap = vals.filter((v) => v >= lo && v <= hi).length;
      if (overlap >= 2) { blockers.push(`drone@${e.x},${e.y}`); break; }
    }
  }

  // Spike-cube squeeze: you can only rest beside a cube for a moment, so every spot
  // beside a cube needs at least one safe way out that never makes you wait — no
  // pulse spikes and no drone patrols on it (waiting for those takes longer than the cube allows).
  const patrol = new Set<string>();
  for (const e of s.enemies) {
    const horiz = e.dir!.dx !== 0;
    for (const sign of [-1, 1]) {
      let x = e.x, y = e.y;
      while (!isWall(s, x, y)) {
        patrol.add(key(x, y));
        x += horiz ? sign : 0; y += horiz ? 0 : sign;
      }
    }
  }
  // Resting in a laser's line: you must be able to leave at once, by a way with no pulse spikes or drones to wait for
  const beamTraps: string[] = [];
  for (const k of seen) {
    const [x, y] = k.split(',').map(Number);
    if (!good.has(k) || !s.lasers.some((l) => inBeam(l, x, y))) continue;
    if (!slides.some((sl) => sl.from === k && good.has(sl.to) && sl.cells.every((c) => !patrol.has(c) && s.tiles[+c.split(',')[1]][+c.split(',')[0]] !== 'pulse'))) beamTraps.push(k);
  }
  // laser beams need timing too
  for (const l of s.lasers) for (let i = 1; i <= l.len; i++) patrol.add(key(l.x + l.dx * i, l.y + l.dy * i));
  const squeezes: string[] = [];
  const cubeTiming: string[] = [];
  for (const k of seen) {
    if (!good.has(k)) continue;
    const [x, y] = k.split(',').map(Number);
    if (!s.cubes.some((c) => Math.abs(c.x - x) + Math.abs(c.y - y) === 1)) continue;
    const safe = slides.some((sl) => sl.from === k && good.has(sl.to) &&
      sl.cells.every((c) => !patrol.has(c) && s.tiles[+c.split(',')[1]][+c.split(',')[0]] !== 'pulse'));
    const onHazard = patrol.has(k) || s.tiles[y][x] === 'pulse';
    if (!safe || onHazard) squeezes.push(k);
    // stricter (endless mode): no slide out of a spot beside a cube may need timing at all
    const timed = slides.some((sl) => sl.from === k && sl.to !== 'DEAD' &&
      sl.cells.some((c) => patrol.has(c) || s.tiles[+c.split(',')[1]][+c.split(',')[0]] === 'pulse'));
    if (timed) cubeTiming.push(k);
  }
  // Dead-end pockets (endless mode): a spot whose only way on is straight back the way you
  // came. With the serpent following your path, going back means sliding into it.
  const deadEnds = new Set<string>();
  for (const sl of slides) {
    if (!good.has(sl.from) || !good.has(sl.to) || sl.to === 'EXIT' || sl.to === start) continue;
    const onward = slides.some((o) => o.from === sl.to && good.has(o.to) && !(o.dx === -sl.dx && o.dy === -sl.dy));
    if (!onward) deadEnds.add(sl.to);
  }
  return { beamTraps, loops, padProblems, badDots, badPickups, traps, blockers, squeezes, cubeTiming, deadEnds: [...deadEnds], winnable: good.has(start) };
}

// Crumbling floor ('k'): a tile you cross once. It drops away behind you, so a slide that comes back
// over it falls, and a slide that ends on it falls with it. This searches every (position, tiles already
// fallen) state and demands that from each one you can reach the exit: no way of crossing a crumble
// can leave you stuck with nothing but fatal moves.
export function analyseCrumble(map: string[]) {
  const s = parseLevel({ name: '', map });
  const idx = new Map<string, number>();
  s.tiles.forEach((r, y) => r.forEach((t, x) => { if (t === 'crumble') idx.set(`${x},${y}`, idx.size); }));
  if (!idx.size) return { ok: true, states: 0 };
  const sk = (x: number, y: number, m: number) => `${x},${y},${m}`;
  const edges = new Map<string, string[]>();
  const start = sk(s.player.x, s.player.y, 0);
  const seen = new Set([start]);
  const q: [number, number, number][] = [[s.player.x, s.player.y, 0]];
  while (q.length) {
    const [x0, y0, m0] = q.shift()!;
    const from = sk(x0, y0, m0);
    const out: string[] = [];
    for (const d of Object.values(DIRS)) {
      if (isWall(s, x0 + d.dx, y0 + d.dy)) continue;
      const r = slideCells(s, x0, y0, d);
      let m = m0, end = '';
      if (r.end === 'loop' || r.end === 'spike') end = 'DEAD';
      for (const c of r.cells) {
        if (s.tiles[c.y][c.x] !== 'crumble') continue;
        const bit = 1 << idx.get(`${c.x},${c.y}`)!;
        if (m & bit) { end = 'DEAD'; break; } // already gone
        m |= bit;
      }
      if (!end) end = r.end === 'exit' ? 'EXIT' : s.tiles[r.y][r.x] === 'crumble' ? 'DEAD' : sk(r.x, r.y, m);
      const x = r.x, y = r.y;
      out.push(end);
      if (end !== 'DEAD' && end !== 'EXIT' && !seen.has(end)) { seen.add(end); q.push([x, y, m]); }
    }
    edges.set(from, out);
  }
  const good = new Set(['EXIT']);
  for (let ch = true; ch; ) { ch = false; for (const [f, os] of edges) if (!good.has(f) && os.some((o) => good.has(o))) { good.add(f); ch = true; } }
  const stuck = [...seen].filter((k) => !good.has(k));
  return { ok: stuck.length === 0 && good.has(start), states: seen.size };
}
