// Run: node --experimental-strip-types scripts/check-levels.ts
import { LEVELS } from '../src/levels.ts';
import { parseLevel, isWall, DIRS } from '../src/engine.ts';

let bad = 0;
LEVELS.forEach((def, i) => {
  const s = parseLevel(def);
  const key = (x: number, y: number) => `${x},${y}`;
  type Slide = { from: string; to: string | 'EXIT' | 'DEAD'; cells: string[] };
  const slides: Slide[] = [];
  const seen = new Set<string>();
  const queue = [[s.player.x, s.player.y]];
  seen.add(key(s.player.x, s.player.y));
  while (queue.length) {
    const [x0, y0] = queue.shift()!;
    for (const d of Object.values(DIRS)) {
      let x = x0, y = y0; const cells: string[] = [];
      let end: Slide['to'] | null = null;
      if (isWall(s, x + d.dx, y + d.dy)) continue;
      while (!isWall(s, x + d.dx, y + d.dy)) {
        x += d.dx; y += d.dy; cells.push(key(x, y));
        const t = s.tiles[y][x];
        if (t === 'spike') { end = 'DEAD'; break; }
        if (t === 'exit') { end = 'EXIT'; break; }
      }
      if (!end) end = key(x, y);
      slides.push({ from: key(x0, y0), to: end, cells });
      if (end !== 'DEAD' && end !== 'EXIT' && !seen.has(end)) { seen.add(end); queue.push([x, y]); }
    }
  }
  // states that can still reach the exit (reverse fixpoint)
  const good = new Set<string>(['EXIT']);
  let changed = true;
  while (changed) { changed = false; for (const sl of slides) if (good.has(sl.to) && !good.has(sl.from)) { good.add(sl.from); changed = true; } }
  const okExit = good.has(key(s.player.x, s.player.y));
  const collectable = new Set<string>();
  for (const sl of slides) if (good.has(sl.to) && good.has(sl.from)) sl.cells.forEach((c) => collectable.add(c));
  const stars: string[] = []; const missing: string[] = [];
  let dotsTotal = 0, dotsReach = 0;
  s.pickups.forEach((row, y) => row.forEach((p, x) => {
    if (p === 'star') { stars.push(key(x, y)); if (!collectable.has(key(x, y))) missing.push(key(x, y)); }
    if (p === 'dot') { dotsTotal++; if (collectable.has(key(x, y))) dotsReach++; }
  }));
  const ok = okExit && stars.length === 3 && missing.length === 0;
  if (!ok) bad++;
  console.log(`${ok ? 'OK ' : 'BAD'} ${i + 1}. ${def.name}: exit=${okExit} stars=${stars.length} unreachableStars=[${missing}] dots ${dotsReach}/${dotsTotal}`);
});
process.exit(bad ? 1 : 0);
