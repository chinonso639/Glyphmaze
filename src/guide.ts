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
  const from = new Map<number, number>([[key(start.x, start.y), -1]]);
  const q: Stop[] = [start];
  let best = start;
  const safe = shielded(s);
  for (let i = 0; i < q.length; i++) {
    const { x: x0, y: y0 } = q[i];
    for (const [dx, dy] of DIRS4) {
      let x = x0, y = y0, dead = false;
      while (!isWall(s, x + dx, y + dy)) {
        x += dx; y += dy;
        if (s.tiles[y][x] === 'spike' && !safe) { dead = true; break; }
      }
      if (dead || (x === x0 && y === y0) || y < top || y > start.y + BELOW) continue;
      if (s.tiles[y][x] === 'pulse' && !safe) continue;
      const k = key(x, y);
      if (from.has(k)) continue;
      from.set(k, key(x0, y0));
      q.push({ x, y });
      if (y < best.y) best = { x, y }; // breadth-first: the first time a height is reached is the fewest slides
    }
  }
  const route: Stop[] = [];
  for (let k = key(best.x, best.y); k !== -1; k = from.get(k)!) route.push({ x: k % s.cols, y: Math.floor(k / s.cols) });
  return route.reverse();
}
