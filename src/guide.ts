// Path Beacon: while it lasts, a glowing trail shows a safe way up from where you stand.
// The route is a breadth-first search over slides (the fewest slides to the highest spot
// in the maze built so far) that never slides into spikes or stops on a pulse spike.
import { type GameState, isWall, shielded } from './engine';

export type Stop = { x: number; y: number };
const DIRS4 = [[0, -1], [1, 0], [-1, 0], [0, 1]] as const;
const BELOW = 6; // how far below you the route may dip on its way up

// every cell the trail passes through, in order, with the way it's heading there
export type TrailCell = { x: number; y: number; dx: number; dy: number; i: number };
export function trailCells(route: Stop[]): TrailCell[] {
  const out: TrailCell[] = [];
  for (let j = 1; j < route.length; j++) {
    const a = route[j - 1], b = route[j];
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
  const nodes: Node[] = [{ ...start, m: 0, prev: -1 }];
  const seen = new Set<string>([`${key(start.x, start.y)}|0`]);
  let best = 0;
  const safe = shielded(s);
  for (let i = 0; i < nodes.length && nodes.length < 6000; i++) {
    const { x: x0, y: y0, m: m0 } = nodes[i];
    for (const [dx, dy] of DIRS4) {
      let x = x0, y = y0, m = m0, dead = false;
      while (!isWall(s, x + dx, y + dy)) {
        x += dx; y += dy;
        const t = s.tiles[y][x];
        if (t === 'spike' && !safe) { dead = true; break; }
        if (t === 'pit' && !safe) { dead = true; break; }
        if (t === 'crumble') {
          const b = bitOf(key(x, y));
          if (m & b && !safe) { dead = true; break; }
          m |= b;
        }
      }
      if (dead || (x === x0 && y === y0) || y < top || y > start.y + BELOW) continue;
      const t = s.tiles[y][x];
      if (t === 'pulse' && !safe) continue;
      if ((t === 'crumble' || t === 'pit') && !safe) continue; // you can't stop on floor that is falling away
      const id = `${key(x, y)}|${m}`;
      if (seen.has(id)) continue;
      seen.add(id);
      nodes.push({ x, y, m, prev: i });
      if (y < nodes[best].y) best = nodes.length - 1; // breadth-first: the first time a height is reached is the fewest slides
    }
  }
  const route: Stop[] = [];
  for (let n = best; n !== -1; n = nodes[n].prev) route.push({ x: nodes[n].x, y: nodes[n].y });
  return route.reverse();
}
