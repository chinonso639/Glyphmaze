// For each level: the most dots one run can collect (ignoring drone/pulse timing,
// which only delays you). Mazes can have one-way slides, so a dot you could reach
// in theory may be impossible to grab in the same run as the others.
// Run: node --experimental-strip-types scripts/one-run.ts
import { pathToFileURL } from 'node:url';
import { LEVELS } from '../src/levels.ts';
import { parseLevel, isWall, DIRS } from '../src/engine.ts';

export function oneRun(map: string[]) {
  const s = parseLevel({ name: '', map });
  const k = (x: number, y: number) => `${x},${y}`;
  type E = { from: string; to: string; dots: string[] };
  const edges: E[] = []; const nodes = new Set<string>();
  const start = k(s.player.x, s.player.y); nodes.add(start);
  const q = [[s.player.x, s.player.y]];
  while (q.length) {
    const [x0, y0] = q.shift()!;
    for (const d of Object.values(DIRS)) {
      let x = x0, y = y0, end = ''; const dots: string[] = [];
      if (isWall(s, x + d.dx, y + d.dy)) continue;
      while (!isWall(s, x + d.dx, y + d.dy)) {
        x += d.dx; y += d.dy;
        if (s.pickups[y][x] === 'dot') dots.push(k(x, y));
        const t = s.tiles[y][x];
        if (t === 'spike') { end = 'DEAD'; break; }
        if (t === 'exit') { end = 'EXIT'; break; }
      }
      if (end === 'DEAD') continue;
      if (!end) end = k(x, y);
      edges.push({ from: k(x0, y0), to: end, dots });
      if (end !== 'EXIT' && !nodes.has(end)) { nodes.add(end); q.push([x, y]); }
    }
  }
  nodes.add('EXIT');
  // strongly connected components (Tarjan)
  const out = new Map<string, E[]>(); for (const n of nodes) out.set(n, []);
  for (const e of edges) out.get(e.from)!.push(e);
  let idx = 0; const ind = new Map<string, number>(), low = new Map<string, number>(), on = new Set<string>(), st: string[] = [];
  const comp = new Map<string, number>(); let nc = 0;
  const sc = (v: string) => {
    ind.set(v, idx); low.set(v, idx); idx++; st.push(v); on.add(v);
    for (const e of out.get(v)!) {
      if (!ind.has(e.to)) { sc(e.to); low.set(v, Math.min(low.get(v)!, low.get(e.to)!)); }
      else if (on.has(e.to)) low.set(v, Math.min(low.get(v)!, ind.get(e.to)!));
    }
    if (low.get(v) === ind.get(v)) { let w; do { w = st.pop()!; on.delete(w); comp.set(w, nc); } while (w !== v); nc++; }
  };
  for (const n of nodes) if (!ind.has(n)) sc(n);
  // dots collectable inside each component, then best path through the component DAG
  const inner: Set<string>[] = Array.from({ length: nc }, () => new Set());
  for (const e of edges) if (comp.get(e.from) === comp.get(e.to)) e.dots.forEach((d) => inner[comp.get(e.from)!].add(d));
  const memo = new Map<number, Set<string> | null>();
  const best = (c: number): Set<string> | null => {
    if (memo.has(c)) return memo.get(c)!;
    if (c === comp.get('EXIT')) { memo.set(c, new Set()); return memo.get(c)!; }
    memo.set(c, null);
    let top: Set<string> | null = null;
    for (const e of edges) {
      if (comp.get(e.from) !== c || comp.get(e.to) === c) continue;
      const rest = best(comp.get(e.to)!);
      if (!rest) continue;
      const u = new Set([...inner[c], ...e.dots, ...rest]);
      if (!top || u.size > top.size) top = u;
    }
    memo.set(c, top);
    return top;
  };
  const got = best(comp.get(start)!) ?? new Set<string>();
  const all: string[] = [];
  map.forEach((r, y) => r.split('').forEach((ch, x) => ch === '.' && all.push(k(x, y))));
  return { total: all.length, max: got.size, missed: all.filter((d) => !got.has(d)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
let bad = 0;
LEVELS.forEach((def, i) => {
  const r = oneRun(def.map);
  if (r.max < r.total) bad++;
  console.log(`${r.max === r.total ? 'OK ' : 'BAD'} ${i + 1}. ${def.name}: ${r.max}/${r.total} dots in one run${r.missed.length ? `  missed: ${r.missed.join(' ')}` : ''}`);
});
process.exit(bad ? 1 : 0);
}
