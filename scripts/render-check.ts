// Runs the phone renderer (src/render.ts) on a computer: plays the endless climb, draws
// frames with CanvasKit, saves some as PNGs to look at, and reports how much work a frame is.
// Run: node --import ./scripts/ts-resolve.mjs --experimental-strip-types --no-warnings scripts/render-check.ts <out folder> [font.ttf]
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { newWorld, growWorld, chunkOfRow, chunkTop, WORLD_W } from '../src/endless.ts';
import { guideRoute } from '../src/guide.ts';
import { SKINS } from '../src/skins.ts';
import { DIRS, isWall, moverPos, parseLevel, step, swipe, type Dir, type GameState } from '../src/engine.ts';
import type { Frame } from '../src/frame.ts';
import { newScore, updateScore } from '../src/hype.ts';
import { LEVELS } from '../src/levels.ts';
import { createRenderer } from '../src/render.ts';
import { paletteFor } from '../src/theme.ts';

const out = process.argv[2], fontFile = process.argv[3] ?? 'C:/Windows/Fonts/ariblk.ttf';
mkdirSync(out, { recursive: true });
const req = createRequire(import.meta.url);
const CanvasKit = await req('canvaskit-wasm/bin/full/canvaskit')();
const { JsiSkApi } = req('@shopify/react-native-skia/lib/commonjs/skia/web/JsiSkia.js');
const { JsiSkCanvas } = req('@shopify/react-native-skia/lib/commonjs/skia/web/JsiSkCanvas.js');
const Skia = JsiSkApi(CanvasKit);
let calls = 0;
for (const name of Object.getOwnPropertyNames(JsiSkCanvas.prototype)) {
  const fn = JsiSkCanvas.prototype[name];
  if (name !== 'constructor' && typeof fn === 'function') JsiSkCanvas.prototype[name] = function (...a: unknown[]) { calls++; return fn.apply(this, a); };
}
const typeface = Skia.Typeface.MakeFreeTypeFaceFromData(Skia.Data.fromBytes(new Uint8Array(readFileSync(fontFile))));

const W = 384, H = 680, PX = 2; // an S22+ sized board
function save(name: string, pic: ReturnType<ReturnType<typeof createRenderer>>) {
  const surface = Skia.Surface.Make(W * PX, H * PX)!;
  const c = surface.getCanvas();
  c.scale(PX, PX);
  c.drawPicture(pic);
  surface.flush();
  writeFileSync(`${out}/${name}.png`, surface.makeImageSnapshot().encodeToBytes());
}
const frameOf = (s: GameState, size: number, clock: number, seed: number, more: Partial<Frame> = {}): Frame => {
  const p = moverPos(s.player), mid = (v: number, view: number, board: number, eye: number) => (board <= view ? (board - view) / 2 : Math.min(Math.max(v - view * eye, 0), board - view));
  return {
    s, clock, seed, camX: mid((p.x + 0.5) * size, W, s.cols * size, 0.5), camY: mid((p.y + 0.5) * size, H, s.rows * size, s.endless ? 0.62 : 0.5),
    fx: [], bolt: null, flashA: 0, flashColor: '#fff', viewH: H, zone: 0, tilesVersion: 0, best: null, banner: null, score: null, overAge: -1, guide: null, skin: SKINS[0], dark: 0, ...more,
  };
};

// best next slide: towards the highest reachable stop
function plan(s: GameState): Dir | null {
  const K = (x: number, y: number) => y * 100 + x, start: [number, number] = [s.player.x, s.player.y];
  const first = new Map<number, Dir | null>([[K(...start), null]]), q = [start];
  let best: Dir | null = null, by = s.player.y;
  while (q.length) {
    const [x0, y0] = q.shift()!;
    for (const d of Object.values(DIRS)) {
      let x = x0, y = y0, dead = false;
      while (!isWall(s, x + d.dx, y + d.dy)) { x += d.dx; y += d.dy; if (s.tiles[y][x] === 'spike') { dead = true; break; } }
      if (dead || first.has(K(x, y))) continue;
      const f = first.get(K(x0, y0)) ?? d;
      first.set(K(x, y), f);
      if (y < by) { by = y; best = f; }
      q.push([x, y]);
    }
  }
  return best;
}

const size = Math.floor(W / WORLD_W), DT = 1 / 120;
const work: number[] = [], ms: number[] = [];
let shots = 0;
for (let seed = 1; seed <= 6; seed++) {
  const render = createRenderer(Skia, typeface);
  const w = newWorld(seed), s = w.s, sc = newScore(800);
  let rest = 0, clock = 0, n = 0, fx: Frame['fx'] = [], bolt: Frame['bolt'] = null, died = 0;
  const snap = new Set([0.4, 1.5, 6, 15, 30].map((t) => Math.round(t / DT)));
  while (clock < 60 && died < 0.15) {
    step(s, DT); growWorld(w); clock += DT; n++;
    if (s.status !== 'playing') died += DT;
    if (!s.player.dir && s.status === 'playing' && (rest += DT) > 0.25) { const d = plan(s); if (d) swipe(s, d); rest = 0; }
    updateScore(sc, s, s.events, clock, DT, '#00f0ff');
    for (const e of s.events) {
      if (e.type === 'slide') bolt = { fx: e.x, fy: e.y, tx: e.x, ty: e.y, end: null };
      if (e.type === 'slide' || e.type === 'die') fx.push({ kind: 'burst', x: e.x, y: e.y, t0: clock, color: '#00f0ff', big: e.type === 'die', seed: n });
      if (e.type === 'bump' || e.type === 'die') { fx.push({ kind: 'sparks', x: e.x, y: e.y, t0: clock, color: '#00f0ff', seed: n }); if (bolt) bolt.end = clock; }
    }
    s.events.length = 0;
    if (bolt && bolt.end === null) { const p = moverPos(s.player); bolt.tx = p.x; bolt.ty = p.y; }
    if (bolt?.end != null && clock - bolt.end > 0.18) bolt = null;
    fx = fx.filter((f) => clock - f.t0 < 0.4);
    const zone = Math.floor(chunkOfRow(s.player.y) / 2);
    const f = frameOf(s, size, clock, n, { fx, bolt, zone, banner: clock < 2 ? { text: 'OUTRUN THE SURGE', age: clock } : null, score: { ...sc, comboSince: 0, popAge: 0 } });
    calls = 0;
    const t = performance.now(), pic = render(f, { w: W, h: H, size, pal: paletteFor(zone), rock: true });
    ms.push(performance.now() - t); work.push(calls);
    const hyped = sc.hype && sc.hype.level >= 2 && Math.abs(clock - sc.hype.t0 - 0.4) < DT / 2;
    if ((seed <= 2 && snap.has(n)) || (hyped && shots++ < 2) || (died && died <= DT * 1.5 && seed <= 2)) save(`s${seed}-${clock.toFixed(2)}${hyped ? '-hype' : died ? '-die' : ''}`, pic);
    pic.dispose();
  }
  console.log(`seed ${seed}: ${clock.toFixed(0)}s, ${s.endless!.height} m, ${s.status}`);
}
// close-up: the serpent on the player's tail with a wisp ahead
{
  const w = newWorld(3), s = w.s;
  for (let t = 0, rest = 0; t < 9; t += DT) { step(s, DT); growWorld(w); s.events.length = 0; if (!s.player.dir && (rest += DT) > 0.25) { const d = plan(s); if (d) swipe(s, d); rest = 0; } }
  const e = s.endless!, p = moverPos(s.player);
  e.serpent.h = e.path.length - 3;
  e.wisps.push({ x: p.x + (p.x > 7 ? -3 : 3), y: p.y - 4, born: s.time - 2, seed: 1 });
  save('closeup', createRenderer(Skia, typeface)(frameOf(s, size, 9, 5), { w: W, h: H, size, pal: paletteFor(4), rock: true }));
}
// close-up: immortal, with a Volt Berry nearby
{
  const w = newWorld(4), s = w.s;
  for (let t = 0, rest = 0; t < 6; t += DT) { step(s, DT); growWorld(w); s.events.length = 0; if (!s.player.dir && (rest += DT) > 0.25) { const d = plan(s); if (d) swipe(s, d); rest = 0; } }
  s.shieldUntil = s.time + 5;
  let placed = false;
  for (let y = s.player.y - 3; y <= s.player.y + 1 && !placed; y++) for (let x = 0; x < s.cols && !placed; x++) if (s.tiles[y][x] === 'floor' && !(x === s.player.x && y === s.player.y)) { s.pickups[y][x] = 'fruit'; placed = true; }
  save('immortal', createRenderer(Skia, typeface)(frameOf(s, size, 6, 7), { w: W, h: H, size, pal: paletteFor(2), rock: true }));
}
// close-up: a dark zone (the maze fades, hazards and the Surge still glow)
{
  const w = newWorld(8), s = w.s;
  for (let t = 0, rest = 0; t < 14; t += DT) { step(s, DT); growWorld(w); s.events.length = 0; if (!s.player.dir && (rest += DT) > 0.25) { const d = plan(s); if (d) swipe(s, d); rest = 0; } }
  const e = s.endless!; e.serpent.h = e.path.length - 9;
  save('dark', createRenderer(Skia, typeface)(frameOf(s, size, 14, 3, { dark: 1 }), { w: W, h: H, size, pal: paletteFor(3), rock: true }));
  save('dark-half', createRenderer(Skia, typeface)(frameOf(s, size, 14, 3, { dark: 0.5 }), { w: W, h: H, size, pal: paletteFor(3), rock: true }));
}
// close-up: crumbling floor (intact, cracking, and fallen)
{
  const w = newWorld(3), s = w.s;
  while (w.chunks < 8) { s.player.y -= 23; growWorld(w); }
  const cr: [number, number][] = [];
  s.tiles.forEach((r, y) => r.forEach((tt, x) => { if (tt === 'crumble') cr.push([x, y]); }));
  cr.sort((a, b) => b[1] - a[1]);
  const [cx, cy] = cr[0];
  s.player = { x: cx, y: Math.min(cy + 1, s.rows - 2), dir: null, t: 0 };
  while (isWall(s, s.player.x, s.player.y) && s.player.x < s.cols - 2) s.player.x++;
  if (cr[1]) { s.tiles[cr[1][1]][cr[1][0]] = 'pit'; }
  if (cr[2]) s.crumbling.push({ x: cr[2][0], y: cr[2][1], at: s.time + 0.15 });
  save('crumble', createRenderer(Skia, typeface)(frameOf(s, size, cy, 3), { w: W, h: H, size, pal: paletteFor(3), rock: true }));
}
// close-up: bounce pads
{
  const w = newWorld(4), s = w.s;
  while (w.chunks < 14) { s.player.y -= 23; growWorld(w); }
  const pads: [number, number][] = [];
  s.tiles.forEach((r, y) => r.forEach((tt, x) => { if (tt.startsWith('pad')) pads.push([x, y]); }));
  pads.sort((a, b) => b[1] - a[1]);
  const [px, py] = pads[0];
  s.player = { x: px, y: Math.min(py + 1, s.rows - 2), dir: null, t: 0 };
  while (isWall(s, s.player.x, s.player.y) && s.player.x < s.cols - 2) s.player.x++;
  save('pads', createRenderer(Skia, typeface)(frameOf(s, size, py, 3), { w: W, h: H, size, pal: paletteFor(3), rock: true }));
}
// close-ups: lasers (each at its own point in the cycle), a flood with the best-height line, and stasis
{
  const w = newWorld(4), s = w.s, far = s.endless!.startY - 420;
  while (s.player.y > far) { s.player.y -= 23; growWorld(w); }
  const l = s.lasers.filter((n) => n.y > 0).sort((a, b) => a.y - b.y)[Math.floor(s.lasers.length / 2)];
  const put = (y: number) => { for (let d = 0; d < 20; d++) for (let x = 1; x < s.cols - 1; x++) if (s.tiles[y + d]?.[x] === 'floor') { s.player = { x, y: y + d, dir: null, t: 0 }; return; } };
  put(l.y - 2);
  s.laserClock = 3.4 * 1000 - l.y * 0.14 + 3.1;
  const best = { y: s.player.y - 4, h: 214 }, shot = (name: string, more = {}) => save(name, createRenderer(Skia, typeface)(frameOf(s, size, 9, 9, { best, ...more }), { w: W, h: H, size, pal: paletteFor(4), rock: true }));
  shot('laser');
  s.endless!.flood = { y: s.player.y + 5.4, goal: 295, n: 0 };
  shot('flood');
  s.endless!.flood = null; s.stasisUntil = s.time + 5; s.pickups[s.player.y][s.player.x] = null;
  const q = s.pickups[s.player.y - 1].findIndex((p) => p) ; if (q >= 0) s.pickups[s.player.y - 1][q] = 'stasis';
  shot('stasis');
}
// close-up: a Path Beacon trail
{
  const w = newWorld(5), s = w.s;
  for (let t = 0, rest = 0; t < 4; t += DT) { step(s, DT); growWorld(w); s.events.length = 0; if (!s.player.dir && (rest += DT) > 0.25) { const d = plan(s); if (d) swipe(s, d); rest = 0; } }
  s.guideUntil = s.time + 8;
  const route = guideRoute(s, chunkTop(w.chunks - 1));
  console.log(`beacon trail: ${route.length - 1} slides, up ${s.player.y - route[route.length - 1].y} rows`);
  save('beacon', createRenderer(Skia, typeface)(frameOf(s, size, 4, 9, { guide: route }), { w: W, h: H, size, pal: paletteFor(1), rock: true }));
}
// eating a power-up: the catchphrase splash
{
  const w = newWorld(5), s = w.s, sc = newScore(0);
  sc.hype = { text: 'UNTOUCHABLE!', sub: '10 SECONDS OF POWER', level: 2, t0: 4 };
  save('splash', createRenderer(Skia, typeface)(frameOf(s, size, 4.6, 9, { score: sc }), { w: W, h: H, size, pal: paletteFor(1), rock: true }));
}
// every normal stage too, so they still work when they come back
for (let i = 0; i < LEVELS.length; i++) {
  const s = parseLevel(LEVELS[i]), sz = Math.floor(W / 9), pic = createRenderer(Skia, typeface)(frameOf(s, sz, 1, 1), { w: W, h: H, size: sz, pal: paletteFor(i), rock: false });
  if (i === 9 || i === 17) save(`stage${i + 1}`, pic);
}
const pct = (a: number[], p: number) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];
console.log(`${work.length} frames. draw calls: typical ${pct(work, 0.5)}, 99% under ${pct(work, 0.99)}, most ${Math.max(...work)}`);
console.log(`time to record here: typical ${pct(ms, 0.5).toFixed(2)} ms, 99% under ${pct(ms, 0.99).toFixed(2)} ms, most ${Math.max(...ms).toFixed(1)} ms`);
