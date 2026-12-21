// Plays every level with the real engine (drones + pulse spikes included),
// searching over moves and waits. A move only counts if it is forgiving for a human:
// it must still work if the swipe comes JITTER seconds early or late, and you must be
// able to stand at the landing spot for a moment without getting zapped.
// Run: node --experimental-strip-types scripts/sim-solve.ts
import { pathToFileURL } from 'node:url';
import { LEVELS } from '../src/levels.ts';
import { parseLevel, step, swipe, DIRS, type GameState, type Dir } from '../src/engine.ts';
const DT = 1 / 60;
const WAITS = [0, 0.3, 0.6, 0.9, 1.2, 1.6, 2.0, 2.4];
const JITTER = 0.12; // seconds of human timing error to tolerate
const STAND = 0.25; // must survive this long after landing

function advance(s: GameState, secs: number) {
  for (let t = 0; t < secs - 1e-9 && s.status === 'playing'; t += DT) step(s, DT);
}
function slide(s: GameState, d: Dir) {
  swipe(s, d);
  if (!s.player.dir) return false;
  let n = 0;
  while (s.player.dir && s.status === 'playing' && n++ < 300) step(s, DT);
  s.events.length = 0;
  return true;
}
// Try wait+swipe; returns the resulting state, or null if the move isn't forgiving.
function tolerantMove(s: GameState, w: number, d: Dir): GameState | null {
  let main: GameState | null = null;
  for (const dw of [0, -JITTER, JITTER]) {
    const ww = w + dw;
    if (ww < 0) continue;
    const b = structuredClone(s);
    advance(b, ww);
    if (b.status !== 'playing') return null;
    if (!slide(b, d)) return null;
    if (b.status === 'dead') return null;
    if (b.status === 'playing') {
      const c = structuredClone(b);
      advance(c, STAND);
      if (c.status === 'dead') return null;
    }
    if (dw === 0) main = b;
  }
  return main;
}

export function solve(def: { name: string; map: string[]; lean?: number }, want = 3) {
  const start = parseLevel(def);
  const seen = new Set<string>();
  const queue: { s: GameState; path: string[] }[] = [{ s: start, path: [] }];
  let best: { stars: number; path: string[] } | null = null;
  while (queue.length) {
    const { s, path } = queue.shift()!;
    for (const w of WAITS) {
      for (const [name, d] of Object.entries(DIRS)) {
        const b = tolerantMove(s, w, d);
        if (!b) continue;
        const p = [...path, `${w ? `wait${w}+` : ''}${name}`];
        if (b.status === 'won') {
          if (!best || b.stars > best.stars) best = { stars: b.stars, path: p };
          if (b.stars >= want) return best;
          continue;
        }
        const key = `${b.player.x},${b.player.y},${b.stars},${Math.round(b.time * 3)}`;
        if (seen.has(key) || b.time > 90) continue;
        seen.add(key);
        queue.push({ s: b, path: p });
      }
    }
  }
  return best;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let bad = 0;
  LEVELS.forEach((def, i) => {
    const r = solve(def);
    const ok = !!r && r.stars === 3;
    if (!ok) bad++;
    console.log(`${ok ? 'OK ' : 'BAD'} ${i + 1}. ${def.name}: ${r ? `${r.stars} stars, ${r.path.length} moves: ${r.path.join(' ')}` : 'NO FORGIVING WIN FOUND'}`);
  });
  process.exit(bad ? 1 : 0);
}
