// Path Beacon: while it lasts, a glowing trail shows a safe way up from where you stand.
// The route is a breadth-first search over slides (the fewest slides to the highest spot
// in the maze built so far) that never slides into spikes or stops on a pulse spike.
import { type GameState, isWall, shielded, slideCells, DIRS } from './engine';

export type Stop = { x: number; y: number; via?: { x: number; y: number; dx: number; dy: number }[] }; // via: the cells of the slide that gets here (it may turn on bounce pads)
const DIRS4 = [[0, -1], [1, 0], [-1, 0], [0, 1]] as const;
const DIRS_BY: Record<string, import('./engine').Dir> = { '0,-1': DIRS.up, '1,0': DIRS.right, '-1,0': DIRS.left, '0,1': DIRS.down };
const BELOW = 6; // how far below you the route may dip on its way up

// every cell the trail passes through, in order, with the way it's heading there
export type TrailCell = { x: number; y: number; dx: number; dy: number; i: number };
export function trailCells(route: Stop[]): TrailCell[] {
  const out: TrailCell[] = [];
  for (let j = 1; j < route.length; j++) {
    const a = route[j - 1], b = route[j];
    if (b.via) { for (const c of b.via) out.push({ ...c, i: out.length }); continue; }
    const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
    for (let x = a.x + dx, y = a.y + dy; ; x += dx, y += dy) {
      out.push({ x, y, dx, dy, i: out.length });
      if (x === b.x && y === b.y) break;
    }
  }
  return out;
}
// how bright trail cell i is now: a pulse of light runs along the trail toward the goal
export const trailGlow = (i: number, clock: number) => 0.35 + 0.65 * Math.max(0, Math.sin(clock * 7 - i * 0.55)) ** 2;

export function guideRoute(s: GameState, top: number): Stop[] {
  const start = { x: s.player.x, y: s.player.y };
  const key = (x: number, y: number) => y * s.cols + x;
  // search over (stop, crumbling tiles already crossed): a tile you've crossed is gone, so a route may not cross it twice
  const bits = new Map<number, number>();
  const bitOf = (k: number) => { let b = bits.get(k); if (b === undefined) { b = bits.size % 30; bits.set(k, b); } return 1 << b; };
  type Node = Stop & { m: number; prev: number };
  const viaOf = (r: ReturnType<typeof slideCells>, d0: { dx: number; dy: number }) => { let d = d0; return r.cells.map((c, i) => { const prev = i ? r.cells[i - 1] : null; if (prev) { d = { dx: Math.sign(c.x - prev.x), dy: Math.sign(c.y - prev.y) }; } return { x: c.x, y: c.y, dx: d.dx, dy: d.dy }; }); };
  const nodes: Node[] = [{ ...start, m: 0, prev: -1 }];
  const seen = new Set<string>([`${key(start.x, start.y)}|0`]);
  let best = 0;
  const safe = shielded(s);
  for (let i = 0; i < nodes.length && nodes.length < 6000; i++) {
    const { x: x0, y: y0, m: m0 } = nodes[i];
    for (const [dx, dy] of DIRS4) {
      if (isWall(s, x0 + dx, y0 + dy)) continue;
      const r = slideCells(s, x0, y0, DIRS_BY[`${dx},${dy}`]);
      let m = m0, dead = r.end === 'loop' || (r.end === 'spike' && !safe);
      for (const c of r.cells) {
        const t = s.tiles[c.y][c.x];
        if (t === 'pit' && !safe) { dead = true; break; }
        if (t === 'crumble') {
          const b = bitOf(key(c.x, c.y));
          if (m & b && !safe) { dead = true; break; }
          m |= b;
        }
      }
      const x = r.x, y = r.y;
      if (dead || (x === x0 && y === y0) || y < top || y > start.y + BELOW) continue;
      const t = s.tiles[y][x];
      if (t === 'pulse' && !safe) continue;
      if ((t === 'crumble' || t === 'pit') && !safe) continue; // you can't stop on floor that is falling away
      const id = `${key(x, y)}|${m}`;
      if (seen.has(id)) continue;
      seen.add(id);
      nodes.push({ x, y, m, prev: i, via: viaOf(r, { dx, dy }) });
      if (y < nodes[best].y) best = nodes.length - 1; // breadth-first: the first time a height is reached is the fewest slides
    }
  }
  const route: Stop[] = [];
  for (let n = best; n !== -1; n = nodes[n].prev) route.push({ x: nodes[n].x, y: nodes[n].y, via: nodes[n].via });
  return route.reverse();
}
