// Draws a whole game frame into one Skia picture: the phone app's renderer (and the web's,
// through src/canvas2d.ts). Views with glows are far too slow on a phone, so here walls and
// pickups are recorded once per strip of rows and replayed, and each glow is a blurred copy of its shape, which the GPU draws cheaply.
// A web boxShadow of blur B is a blur of sigma B / 2 here.
// Skia is passed in, so scripts/render-check.ts can run this same code on a computer.
import type { Skia as SkiaInstance, SkCanvas, SkColor, SkFont, SkImage, SkPaint, SkPath, SkPicture, SkTypeface } from '@shopify/react-native-skia';
import { CUBE_FIRE, PAD_DIR, crumbleProgress, inStasis, laserState, type Cube, type Endless, type GameState, PULSE_PERIOD, SERPENT_BITE, SERPENT_LEN, cubeFiring, guideLeft, moverPos, pathPos, pulseLit, shieldLeft, shielded, wispAlpha } from './engine';
import { isCalm } from './calm';
import { type Stop, TRAIL_PHASES, trailCells, trailGlow } from './guide';
import { SKINS, skinLook } from './skins';
import { DARK_ALPHA, DARK_INNER, DARK_OUTER } from './zones';
import { BOLT_FADE, FX_LIFE, type Frame, hash, surgeOf } from './frame';
import { BEACON_COLOR, FRUIT_COLOR, HYPE_LIFE } from './hype';
import { AURA, C, PALETTES, type Palette } from './theme';

type SkiaApi = typeof SkiaInstance;
export const BAND_ROWS = 6;
const GOLD = '#ffd23f';
const HOT = '#ff2e4d';
const HOT_DARK = '#5c0614';
const SERPENT = HOT;
const WISP = '#38e8ff';

export type View = { w: number; h: number; size: number; pal: Palette; rock: boolean };
type Band = { i: number; walls: SkPicture; pickups: SkPicture; left: number };

// elastic "slam in": starts big, overshoots, settles at 1
const slam = (t: number, from: number) => (t >= 1 ? 1 : 1 + (from - 1) * Math.exp(-6 * t) * Math.cos(t * 9));

export function createRenderer(Skia: SkiaApi, typeface: SkTypeface | null) {
  // ---------- paints, reused across frames ----------
  const rgba = new Map<string, SkColor>();
  const color = (c: string) => {
    const v = rgba.get(c) ?? Skia.Color(c);
    rgba.set(c, v);
    return v;
  };
  type Cached = { p: SkPaint; a: number; w: number };
  const fills = new Map<string, Cached>(), strokes = new Map<string, Cached>();
  const setAlpha = (e: Cached, a: number) => {
    const v = Math.max(0, Math.min(1, a));
    if (e.a !== v) { e.p.setAlphaf(v); e.a = v; }
  };
  const make = (map: Map<string, Cached>, c: string, setup?: (p: SkPaint) => void) => {
    let e = map.get(c);
    if (!e) {
      const p = Skia.Paint();
      p.setAntiAlias(true);
      p.setColor(color(c));
      setup?.(p);
      map.set(c, (e = { p, a: 1, w: 0 }));
    }
    return e;
  };
  const fill = (c: string, a = 1) => { const e = make(fills, c); setAlpha(e, a); return e.p; };
  // the colour, blurred: a glow
  const blurs = new Map<string, Map<number, Cached>>();
  const blur = (c: string, sigma: number, a = 1) => {
    const s = Math.max(0.5, Math.round(sigma * 4) / 4);
    let byColor = blurs.get(c);
    if (!byColor) blurs.set(c, (byColor = new Map()));
    let e = byColor.get(s);
    if (!e) {
      const p = Skia.Paint();
      p.setAntiAlias(true);
      p.setColor(color(c));
      p.setMaskFilter(Skia.MaskFilter.MakeBlur(0 /* normal */, s, true));
      byColor.set(s, (e = { p, a: 1, w: 0 }));
    }
    setAlpha(e, a);
    return e.p;
  };
  const stroke = (c: string, w: number, a = 1) => {
    const e = make(strokes, c, (p) => { p.setStyle(1 /* stroke */); p.setStrokeCap(1 /* round */); });
    if (e.w !== w) { e.p.setStrokeWidth(w); e.w = w; }
    setAlpha(e, a);
    return e.p;
  };

  // ---------- shapes ----------
  const rect = { x: 0, y: 0, width: 0, height: 0 };
  const rrect = { rect, rx: 0, ry: 0 };
  const box = (c: SkCanvas, x: number, y: number, w: number, h: number, p: SkPaint, r = 0) => {
    rect.x = x; rect.y = y; rect.width = w; rect.height = h;
    if (r > 0) { rrect.rx = rrect.ry = r; c.drawRRect(rrect, p); } else c.drawRect(rect, p);
  };
  // a glowing pill from a to b (web: Seg)
  const line = (c: SkCanvas, ax: number, ay: number, bx: number, by: number, w: number, col: string, glowCol: string, a = 1) => {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 0.5) return;
    c.save();
    c.translate((ax + bx) / 2, (ay + by) / 2);
    c.rotate((Math.atan2(by - ay, bx - ax) * 180) / Math.PI, 0, 0);
    box(c, -len / 2, -w / 2, len, w, blur(glowCol, w * 2, a), w / 2);
    box(c, -len / 2, -w / 2, len, w, fill(col, a), w / 2);
    c.restore();
  };
  const circle = (c: SkCanvas, x: number, y: number, r: number, p: SkPaint) => c.drawCircle(x, y, r, p);
  // a glow around a circle but not inside it (web: box shadow of a hollow ring)
  const outerGlow = (c: SkCanvas, x: number, y: number, r: number, p: SkPaint) => {
    rect.x = x - r; rect.y = y - r; rect.width = rect.height = r * 2; rrect.rx = rrect.ry = r;
    c.save();
    c.clipRRect(rrect, 0 /* difference */, true);
    c.drawCircle(x, y, r, p);
    c.restore();
  };
  const lightning = (c: SkCanvas, rand: () => number, ax: number, ay: number, bx: number, by: number, size: number, jitter: number, w: number, glowCol: string, a = 1) => {
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    const n = Math.max(2, Math.round(len / (size * 0.8)));
    let px = ax, py = ay;
    for (let i = 1; i <= n; i++) {
      const j = i === n ? 0 : (rand() * 2 - 1) * jitter;
      const x = ax + (dx * i) / n - (dy / len) * j, y = ay + (dy * i) / n + (dx / len) * j;
      line(c, px, py, x, y, w, '#ffffff', glowCol, a);
      px = x; py = y;
    }
  };
  // three spikes side by side, as a path in units of one tile
  const triangles = (xs: number[], half: number, base: number, tip: number): SkPath => {
    const b = Skia.PathBuilder.Make();
    for (const x of xs) b.moveTo(x - half, base).lineTo(x, tip).lineTo(x + half, base).close();
    return b.build();
  };
  const spikePath = triangles([1 / 6, 1 / 2, 5 / 6], 1 / 6, 0.85, 0.3);
  const cubeSpikes = triangles([0.26, 0.5, 0.74], 0.1, 0, -1);
  const spikes = (c: SkCanvas, x: number, y: number, size: number, col: string, lit: boolean, a = 1) => {
    c.save();
    c.translate(x * size, y * size);
    c.scale(size, size);
    if (lit) c.drawPath(spikePath, blur(col, 0.075, a));
    c.drawPath(spikePath, fill(col, a));
    c.restore();
  };
  // the Path Beacon (Art.tsx has the same for the menus): a golden orb with an arrow pointing up
  const chevronUp = (() => { const b = Skia.PathBuilder.Make(); b.moveTo(-0.5, 0.25).lineTo(0, -0.25).lineTo(0.5, 0.25); return b.build(); })();
  const beacon = (c: SkCanvas, cx: number, cy: number, size: number) => {
    const d = size * 0.72, r = d / 2;
    circle(c, cx, cy, r, blur(BEACON_COLOR, size * 0.4));
    circle(c, cx, cy, r, fill('#ffffff'));
    circle(c, cx, cy, r - Math.max(1.5, size * 0.05), fill(BEACON_COLOR));
    c.save();
    c.translate(cx, cy);
    c.scale(d * 0.5, d * 0.5);
    c.drawPath(chevronUp, stroke('#3a2a00', 0.26));
    c.restore();
  };
  // the Stasis Cell (Art.tsx has the same for the menus): an ice crystal
  const crystal = (c: SkCanvas, cx: number, cy: number, size: number) => {
    const d = size * 0.54, b = Math.max(1.5, size * 0.05), i = d * 0.42;
    c.save();
    c.rotate(45, cx, cy);
    box(c, cx - d / 2, cy - d / 2, d, d, blur(C.stasis, size * 0.4));
    box(c, cx - d / 2, cy - d / 2, d, d, fill('#ffffff'));
    box(c, cx - d / 2 + b, cy - d / 2 + b, d - b * 2, d - b * 2, fill(C.stasis));
    box(c, cx - i / 2, cy - i / 2, i, i, fill('#1a7fa8'));
    c.restore();
  };
  // the Volt Berry (Art.tsx has the same for the menus)
  const berry = (c: SkCanvas, cx: number, cy: number, size: number) => {
    const d = size * 0.72, r = d / 2, y = cy + size * 0.06, leaf = size * 0.26;
    circle(c, cx, y, r, blur(FRUIT_COLOR, size * 0.35));
    circle(c, cx, y, r, fill('#f3d6ff'));
    circle(c, cx, y, r - Math.max(1.5, size * 0.05), fill(FRUIT_COLOR));
    circle(c, cx - d * 0.17, y - d * 0.19, d * 0.13, fill('#ffffff'));
    c.save();
    c.translate(cx + leaf * 0.45, y - r - leaf * 0.45);
    c.rotate(-20, 0, 0);
    c.drawOval(Skia.XYWHRect(-leaf / 2, -leaf * 0.28, leaf, leaf * 0.56), blur(C.exit, leaf * 0.4));
    c.drawOval(Skia.XYWHRect(-leaf / 2, -leaf * 0.28, leaf, leaf * 0.56), fill(C.exit));
    c.restore();
  };
  const star = (c: SkCanvas, cx: number, cy: number, size: number) => {
    const d = size * 0.62;
    c.save();
    c.translate(cx, cy);
    for (const p of [blur(C.star, d * 0.15), fill(C.star)]) {
      box(c, -d * 0.175, -d * 0.675, d * 0.35, d * 1.35, p);
      box(c, -d * 0.675, -d * 0.175, d * 1.35, d * 0.35, p);
      c.save();
      c.rotate(45, 0, 0);
      box(c, -d * 0.4, -d * 0.4, d * 0.8, d * 0.8, p);
      c.restore();
    }
    c.restore();
  };

  // ---------- text ----------
  const fonts = new Map<number, SkFont>();
  const widths = new Map<string, number>();
  const fontOf = (fs: number, face: SkTypeface) => {
    const font = fonts.get(fs) ?? Skia.Font(face, fs);
    fonts.set(fs, font);
    return font;
  };
  const textWidth = (str: string, fs: number, spacing = 0) => {
    if (!typeface) return 0;
    const key = `${fs}|${spacing}|${str}`, w = widths.get(key) ?? fontOf(fs, typeface).getTextWidth(str) + spacing * (str.length - 1);
    if (widths.size > 300) widths.clear();
    widths.set(key, w);
    return w;
  };
  // centred text with a coloured halo, shrunk if it would be wider than maxW
  const text = (c: SkCanvas, str: string, x: number, y: number, px: number, col: string, halo: string, a: number, maxW = Infinity, haloR = 10, spacing = 0) => {
    if (!typeface || a <= 0) return;
    const fs = Math.round(px), font = fontOf(fs, typeface), w = textWidth(str, fs, spacing);
    const k = Math.min(1, maxW / (w || 1));
    c.save();
    c.translate(x, y);
    c.scale(k, k);
    for (const p of [blur(halo, haloR / 2, a), fill(col, a)]) {
      if (!spacing) { c.drawText(str, -w / 2, fs * 0.35, p, font); continue; }
      let x = -w / 2;
      for (const ch of str) { c.drawText(ch, x, fs * 0.35, p, font); x += textWidth(ch, fs) + spacing; }
    }
    c.restore();
  };

  // Text that grows and tilts (the catchphrase). Drawn as letters, every frame would blur every
  // letter again at its new size, which phones can't keep up with. So the words and their halo
  // are painted once, in white, and those pictures are moved, scaled and tinted.
  type Splash = { img: SkImage; w: number; h: number; pad: number; res: number };
  const splashes = new Map<string, Splash | null>();
  const tints = new Map<string, Cached>();
  const tint = (c: string, a: number) => {
    const e = make(tints, c, (p) => { p.setColor(color('#ffffff')); p.setColorFilter(Skia.ColorFilter.MakeBlend(color(c), 5 /* SrcIn */)); });
    setAlpha(e, a);
    return e.p;
  };
  const paintSplash = (str: string, fs: number, sigma: number, res: number): Splash | null => {
    const pad = Math.ceil(sigma * 3) + 4, w = textWidth(str, fs) + pad * 2, h = fs * 1.3 + pad * 2;
    const surface = Skia.Surface.Make(Math.ceil(w * res), Math.ceil(h * res));
    if (!surface) return null;
    const c = surface.getCanvas();
    c.scale(res, res);
    c.drawText(str, pad, h / 2 + fs * 0.35, sigma ? blur('#ffffff', sigma) : fill('#ffffff'), fontOf(fs, typeface!));
    surface.flush();
    return { img: surface.makeImageSnapshot(), w, h, pad, res };
  };
  const splashText = (c: SkCanvas, str: string, y: number, fs: number, col: string, halo: string, a: number, maxW: number, haloR: number) => {
    if (!typeface || a <= 0) return;
    const k = Math.min(1, maxW / (textWidth(str, fs) || 1));
    for (const [sigma, res, tone] of [[haloR / 2, 1, halo], [0, 3, col]] as const) {
      const key = `${fs}|${sigma}|${str}`;
      if (!splashes.has(key)) {
        if (splashes.size >= 24) splashes.clear();
        splashes.set(key, paintSplash(str, fs, sigma, res));
      }
      const s = splashes.get(key);
      if (!s) { text(c, str, 0, y, fs, col, halo, a, maxW, haloR); return; }
      c.drawImageRectOptions(s.img, { x: 0, y: 0, width: s.w * res, height: s.h * res }, { x: (-s.w * k) / 2, y: y - (s.h * k) / 2, width: s.w * k, height: s.h * k }, 1 /* linear */, 0 /* no mipmaps */, tint(tone, a));
    }
  };

  // the Path Beacon's arrows: one path for each step of the light pulse, made once per route
  let trail: { route: Stop[]; size: number; paths: SkPath[] } | null = null;
  const trailPaths = (route: Stop[], size: number) => {
    if (trail?.route === route && trail.size === size) return trail.paths;
    const b = Array.from({ length: TRAIL_PHASES }, () => Skia.PathBuilder.Make()), u = size * 0.51;
    for (const t of trailCells(route)) {
      // a chevron pointing (dx, dy)
      const cx = (t.x + 0.5) * size, cy = (t.y + 0.5) * size, at = (f: number, r: number) => [cx + (t.dx * f - t.dy * r) * u, cy + (t.dy * f + t.dx * r) * u] as const;
      b[t.i % TRAIL_PHASES].moveTo(...at(-0.25, -0.5)).lineTo(...at(0.25, 0)).lineTo(...at(-0.25, 0.5));
    }
    trail = { route, size, paths: b.map((p) => p.build()) };
    return trail.paths;
  };

  // ---------- strips of maze, recorded once ----------
  const bands = new Map<string, Band>();
  const record = (fn: (c: SkCanvas) => void, x: number, y: number, w: number, h: number) => {
    const r = Skia.PictureRecorder();
    fn(r.beginRecording(Skia.XYWHRect(x, y, w, h)));
    return r.finishRecordingAsPicture();
  };

  // the area a strip of rows is drawn in, with room for glows
  const strip = (s: GameState, size: number, y0: number, y1: number) => [-size * 2, (y0 - 2) * size, (s.cols + 4) * size, (y1 - y0 + 5) * size] as const;

  function wallPicture(s: GameState, size: number, pal: Palette, rock: boolean, y0: number, y1: number) {
    const open = (x: number, y: number) => x >= 0 && y >= 0 && x < s.cols && y < s.rows && s.tiles[y][x] !== 'wall' && s.tiles[y][x] !== 'cube';
    const t = Math.max(2, Math.round(size * 0.1));
    return record((c) => {
      const halo = blur(pal.edge, size * 0.175), body = fill(pal.fill), edge = fill(pal.edge), deep = fill(pal.rock);
      for (let y = y0; y <= y1; y++) {
        let run = -1; // deep rock: one strip per run
        const flush = (x: number) => { if (run >= 0) box(c, run * size, y * size, (x - run) * size, size, deep); run = -1; };
        for (let x = 0; x < s.cols; x++) {
          const tile = s.tiles[y][x];
          if (tile !== 'wall') {
            flush(x);
            if (tile === 'spike') spikes(c, x, y, size, C.spike, true);
            continue;
          }
          const n = open(x, y - 1), so = open(x, y + 1), w = open(x - 1, y), e = open(x + 1, y);
          const diag = open(x - 1, y - 1) || open(x + 1, y - 1) || open(x - 1, y + 1) || open(x + 1, y + 1);
          if (!n && !so && !w && !e && !diag) { if (rock && run < 0) run = x; continue; }
          flush(x);
          const px = x * size, py = y * size;
          if (n || so || w || e) box(c, px, py, size, size, halo);
          box(c, px, py, size, size, body);
          if (n) box(c, px, py, size, t, edge);
          if (so) box(c, px, py + size - t, size, t, edge);
          if (w) box(c, px, py, t, size, edge);
          if (e) box(c, px + size - t, py, t, size, edge);
        }
        flush(s.cols);
      }
    }, ...strip(s, size, y0, y1));
  }

  const pickupPicture = (s: GameState, size: number, pal: Palette, y0: number, y1: number) => record((c) => {
    const d = Math.max(3, Math.round(size * 0.14));
    for (let y = y0; y <= y1; y++) {
      for (let x = 0; x < s.cols; x++) {
        const p = s.pickups[y][x];
        const cx = (x + 0.5) * size, cy = (y + 0.5) * size;
        if (p === 'dot') {
          box(c, cx - d / 2, cy - d / 2, d, d, blur(pal.dot, d));
          box(c, cx - d / 2, cy - d / 2, d, d, fill(pal.dot));
        } else if (p === 'coin') {
          const r = size * 0.25;
          circle(c, cx, cy, r, blur(C.coin, r * 0.3));
          circle(c, cx, cy, r, fill('#fff3c4'));
          circle(c, cx, cy, r - 2, fill(C.coin));
        } else if (p === 'star') star(c, cx, cy, size * 0.7);
        else if (p === 'fruit') berry(c, cx, cy, size);
        else if (p === 'beacon') beacon(c, cx, cy, size);
        else if (p === 'stasis') crystal(c, cx, cy, size);
      }
    }
  }, ...strip(s, size, y0, y1));

  // the dark zone's gradient paint (made once per tile size)
  let dark: { size: number; p: SkPaint } | null = null;
  const darkPaint = (R: number, size: number) => {
    if (!dark || dark.size !== size) {
      const p = Skia.Paint();
      const clear = Skia.Color('rgba(0,0,0,0)'), black = Skia.Color('#000000');
      p.setShader(Skia.Shader.MakeRadialGradient({ x: 0, y: 0 }, R, [clear, black, black], [(DARK_INNER * size) / R, (DARK_OUTER * size) / R, 1], 0 /* clamp */));
      dark = { size, p };
    }
    return dark.p;
  };
  const drop = (b: Band) => { b.walls.dispose(); b.pickups.dispose(); };
  let world: GameState | null = null;

  function visibleBands(s: GameState, v: View, y0: number, y1: number) {
    if (world !== s) { bands.forEach(drop); bands.clear(); world = s; } // a new run
    const keep = new Set<string>(), out: Band[] = [];
    for (let i = Math.floor(y0 / BAND_ROWS); i <= Math.floor(y1 / BAND_ROWS); i++) {
      const a = i * BAND_ROWS, b = Math.min(s.rows - 1, a + BAND_ROWS - 1);
      const key = `${i}|${v.size}|${v.pal.name}`;
      let left = 0; // pickups left in this strip: changes exactly when one is taken
      for (let y = a; y <= b; y++) for (const p of s.pickups[y]) if (p) left++;
      let band = bands.get(key);
      if (!band) bands.set(key, (band = { i, walls: wallPicture(s, v.size, v.pal, v.rock, a, b), pickups: pickupPicture(s, v.size, v.pal, a, b), left }));
      else if (band.left !== left) { band.pickups.dispose(); band.pickups = pickupPicture(s, v.size, v.pal, a, b); band.left = left; }
      keep.add(key);
      out.push(band);
    }
    for (const [key, b] of bands) if (!keep.has(key)) { drop(b); bands.delete(key); }
    return out;
  }

  // ---------- moving things ----------
  function drawCube(c: SkCanvas, cube: Cube, s: GameState, size: number, accent: string, jolt: number) {
    const firing = cubeFiring(cube, s.time), age = s.time - cube.firedAt;
    const k = firing ? 1 : Math.min(1, cube.lean / (cube.limit ?? s.leanLimit));
    const shake = !firing && k > 0.3 ? (jolt * 2 - 1) * k * size * 0.05 : 0;
    const reach = firing
      ? size * 0.62 * Math.min(1, age / 0.06) * (age > CUBE_FIRE - 0.15 ? (CUBE_FIRE - age) / 0.15 : 1)
      : size * 0.2 * k;
    const hot = k > 0 ? C.spike : accent;
    c.save();
    c.translate((cube.x + 0.5) * size + shake, (cube.y + 0.5) * size);
    if (reach > 0.5) {
      const col = firing ? C.spike : k > 0 ? '#ffd0d8' : '#9fb3c8';
      for (let i = 0; i < 4; i++) {
        c.save();
        c.rotate(i * 90, 0, 0);
        c.translate(-size / 2, -size * 0.4 + 2);
        c.scale(size, reach + 2);
        if (firing) c.drawPath(cubeSpikes, blur(C.spike, (size * 0.06) / (reach + 2)));
        c.drawPath(cubeSpikes, fill(col));
        c.restore();
      }
    }
    const d = size * 0.84, b = Math.max(2, size * 0.08), r = size * 0.08;
    box(c, -d / 2, -d / 2, d, d, blur(hot, (size * (0.25 + k * 0.5)) / 2), r);
    box(c, -d / 2, -d / 2, d, d, fill(firing ? '#ffffff' : '#c9d6e3'), r);
    box(c, -d / 2 + b, -d / 2 + b, d - b * 2, d - b * 2, fill('#1b2430'), r - b / 2);
    c.rotate(45, 0, 0);
    box(c, -d * 0.18, -d * 0.18, d * 0.36, d * 0.36, fill(hot, 0.5 + 0.5 * k));
    c.restore();
  }

  function drawChasers(c: SkCanvas, e: Endless, time: number, size: number, rand: () => number, seen: (y: number) => boolean, alive: boolean, frozen: boolean) {
    const SERPENT = frozen ? '#8fdcf2' : HOT, SERPENT_DARK = frozen ? '#1a5f78' : HOT_DARK;
    const half = size / 2, sp = e.serpent, awake = time >= sp.wake;
    // before it wakes, the serpent's head pushes up out of the rock under the start
    const k = awake ? 1 : Math.max(0, Math.min(1, time / sp.wake));
    const sink = (1 - k) * 0.3, squirm = awake ? 0 : Math.sin(time * (6 + k * 14)) * 0.1 * k;
    const pos = (i: number) => {
      if (i >= 0) return pathPos(e, i);
      const p0 = pathPos(e, 0);
      return { x: p0.x + squirm, y: p0.y - i * 0.2 + sink };
    };
    if (!e.flood) { // during a flood the Surge is the flood
    for (let i = SERPENT_LEN; i >= 0; i--) {
      const q = pos(sp.h - i);
      if (!seen(q.y)) continue;
      const d = size * (i === 0 ? 0.98 : 0.92 * (1 - (i / SERPENT_LEN) * 0.45)), b = Math.max(1, size * 0.06);
      const cx = q.x * size + half, cy = q.y * size + half;
      const a = i > SERPENT_BITE ? 0.45 + 0.35 * (1 - i / SERPENT_LEN) : 1; // the harmless tail is dimmer
      if (i === 0) box(c, cx - d / 2, cy - d / 2, d, d, blur(SERPENT, size * 0.3), d * 0.3);
      box(c, cx - d / 2, cy - d / 2, d, d, fill(i % 2 ? SERPENT_DARK : SERPENT, a), d * 0.3);
      box(c, cx - d / 2 + b / 2, cy - d / 2 + b / 2, d - b, d - b, stroke(i === 0 ? '#ffd0d8' : '#ff7a8f', b, a), d * 0.3 - b / 2);
    }
    const hq = pos(sp.h), nq = sp.h < 0 ? { x: hq.x, y: hq.y - 1 } : pathPos(e, sp.h + 0.5);
    if (seen(hq.y)) {
      const dx = Math.sign(Math.round((nq.x - hq.x) * 10)), dy = Math.sign(Math.round((nq.y - hq.y) * 10));
      const hx = hq.x * size + half, hy = hq.y * size + half, eye = size * 0.16;
      for (const side of [-1, 1]) {
        const ox = dy !== 0 ? side * size * 0.2 : dx * size * 0.12, oy = dx !== 0 ? side * size * 0.2 : dy * size * 0.12;
        box(c, hx + ox - eye / 2, hy + oy - eye / 2, eye, eye, blur('#ffffff', eye));
        box(c, hx + ox - eye / 2, hy + oy - eye / 2, eye, eye, fill('#ffffff'));
      }
      if (rand() < (awake ? 0.7 : 0.25 + 0.5 * k)) {
        const a = Math.atan2(dy, dx) + (rand() - 0.5) * 1.6;
        lightning(c, rand, hx, hy, hx + Math.cos(a) * size * 0.9, hy + Math.sin(a) * size * 0.9, size, size * 0.15, 1.5, SERPENT);
      }
    }
    if (rand() < 0.5) {
      const i = rand() * SERPENT_LEN, a = pos(sp.h - i), b = pos(sp.h - i - 2);
      if (seen(a.y)) lightning(c, rand, a.x * size + half, a.y * size + half, b.x * size + half, b.y * size + half, size, size * 0.3, 1.5, SERPENT);
    }
    }
    for (const w of e.wisps) {
      if (!seen(w.y)) continue;
      const a = wispAlpha(w, time) * (alive ? 1 : 0.5);
      const cx = w.x * size + half + Math.sin(time * 6 + w.seed) * size * 0.08, cy = w.y * size + half;
      for (let j = 5; j >= 1; j--) {
        const tx = w.x * size + half + Math.sin(time * 3 + j + w.seed) * size * 0.12 * j, r = (size * (0.55 - j * 0.07)) / 2;
        c.drawCircle(tx, cy + j * size * 0.22, r, fill('#0b3a4a', a * (0.6 - j * 0.1)));
        c.drawCircle(tx, cy + j * size * 0.22, r, stroke(WISP, 1, a * (0.6 - j * 0.1)));
      }
      const d = size * 0.7;
      circle(c, cx, cy, d / 2, blur(WISP, size * 0.35, a));
      circle(c, cx, cy, d / 2, fill('#bff8ff', a));
      for (const side of [-1, 1]) box(c, cx + side * d * 0.12 - d * 0.07, cy - d * 0.12, d * 0.14, d * 0.24, fill('#003845', a));
      if (rand() < 0.3 * a) {
        const g = rand() * Math.PI * 2;
        lightning(c, rand, cx, cy, cx + Math.cos(g) * size * 0.7, cy + Math.sin(g) * size * 0.7, size, size * 0.1, 1.2, WISP);
      }
    }
  }

  // the maze and everything in it, in board coordinates
  const rowsSeen = (f: Frame, v: View) => [Math.max(0, Math.floor(f.camY / v.size) - 1), Math.min(f.s.rows - 1, Math.ceil((f.camY + v.h) / v.size) + 1)] as const;
  function drawBoard(c: SkCanvas, f: Frame, v: View, maze: boolean) {
    const { s, clock } = f, { size, pal } = v, half = size / 2, [y0, y1] = rowsSeen(f, v);
    const seen = (y: number) => y >= y0 - 1 && y <= y1 + 1;
    let n = 0;
    const rand = () => hash(f.seed % 9973, n++);

    const strips = maze ? visibleBands(s, v, y0, y1) : [];
    for (const b of strips) c.drawPicture(b.walls);
    // occasional power flicker across the whole maze (the background is black, so dimming = black on top)
    const f1 = hash(Math.floor(clock * 14)), dim = isCalm() ? 0 : f1 > 0.985 ? 0.65 : f1 > 0.96 ? 0.3 : 0;
    if (dim) box(c, 0, y0 * size, s.cols * size, (y1 - y0 + 1) * size, fill('#000000', dim));
    for (const b of strips) c.drawPicture(b.pickups);
    const frozen = inStasis(s), calm = isCalm();
    if (f.best && seen(f.best.y)) {
      // the line to beat
      const y = f.best.y * size, w = Math.max(2, size * 0.08), fs = Math.max(10, size * 0.45), label = `BEST ${f.best.h} M`, tw = textWidth(label, Math.round(fs), 1);
      for (let x = 0; x < s.cols * size; x += size * 0.7) box(c, x, y - w / 2, size * 0.42, w, fill(C.star, 0.85));
      box(c, s.cols * size - tw - 12, y - size * 0.75, tw + 8, size * 0.6, fill('#000000', 0.6));
      text(c, label, s.cols * size - tw / 2 - 8, y - size * 0.45, fs, C.star, '#000000', 1, Infinity, 4, 1);
    }
    if (f.dark > 0.01) {
      // dark zone: black over the maze everywhere but a lit circle around you (hazards are drawn after, so they still show)
      const pl = moverPos(s.player), R = size * 34, p = darkPaint(R, size);
      p.setAlphaf(DARK_ALPHA * f.dark);
      c.save();
      c.translate((pl.x + 0.5) * size, (pl.y + 0.5) * size);
      c.drawRect(Skia.XYWHRect(-R, -R, R * 2, R * 2), p);
      c.restore();
    }

    const lit = pulseLit(s.time), warning = !lit && s.time % PULSE_PERIOD > PULSE_PERIOD / 2 - 0.35;
    for (let y = y0; y <= y1; y++) {
      for (let x = 0; x < s.cols; x++) {
        const t = s.tiles[y][x];
        if (t === 'pulse') {
          spikes(c, x, y, size, lit ? C.spike : warning ? '#a0283f' : C.pulseOff, lit, warning && Math.floor(s.time * 20) % 2 ? 0.5 : 1);
          if (lit && rand() < 0.5) lightning(c, rand, x * size + 2, (y + 0.4) * size, (x + 1) * size - 2, (y + 0.4) * size, size, size * 0.15, 1.5, C.spike);
        } else if (PAD_DIR[t]) {
          const pd = PAD_DIR[t]!, cx = x * size + half, cy = y * size + half, w = Math.max(2, size * 0.09);
          const ang = pd.dy < 0 ? 0 : pd.dx > 0 ? 90 : pd.dy > 0 ? 180 : 270;
          box(c, x * size + size * 0.1, y * size + size * 0.1, size * 0.8, size * 0.8, fill('#38e8ff', 0.12), size * 0.12);
          box(c, x * size + size * 0.1, y * size + size * 0.1, size * 0.8, size * 0.8, stroke('#38e8ff', Math.max(1.5, size * 0.05), 0.7), size * 0.12);
          c.save();
          c.translate(cx, cy);
          c.rotate(ang, 0, 0);
          for (let i = 0; i < 2; i++) {
            const off = (((clock * 1.6 + i * 0.5) % 1) - 0.5) * size * 0.5, sw = size * 0.22, a = 0.4 + 0.6 * (1 - Math.abs(off) / (size * 0.25));
            line(c, -sw, off + sw * 0.5, 0, off - sw * 0.4, w, '#ffffff', '#38e8ff', a);
            line(c, 0, off - sw * 0.4, sw, off + sw * 0.5, w, '#ffffff', '#38e8ff', a);
          }
          c.restore();
        } else if (t === 'crumble' || t === 'pit') {
          const pr = t === 'crumble' ? crumbleProgress(s, x, y) : 0, w = Math.max(1.5, size * 0.06);
          const jx = pr > 0 ? (hash(Math.floor(clock * 40), x * 7 + y) - 0.5) * size * 0.1 : 0;
          const px = x * size + size * 0.1 + jx, py = y * size + size * 0.1, d = size * 0.8;
          if (t === 'pit') {
            box(c, px, py, d, d, fill('#000000', 0.9), size * 0.1);
            box(c, px, py, d, d, stroke('#7a2030', w, 0.8), size * 0.1);
          } else {
            box(c, px, py, d, d, fill('#ffb347', 0.1 + pr * 0.2), size * 0.1);
            box(c, px, py, d, d, stroke('#ffb347', w, 0.55 + pr * 0.45), size * 0.1);
            line(c, px + d * 0.2, py + d * 0.15, px + d * 0.5, py + d * 0.5, w, '#ffe0a0', '#ffb347', 0.8);
            line(c, px + d * 0.5, py + d * 0.5, px + d * 0.8, py + d * 0.4, w, '#ffe0a0', '#ffb347', 0.8);
            if (pr > 0) line(c, px + d * 0.5, py + d * 0.5, px + d * 0.35, py + d * 0.88, w, '#ffffff', '#ffb347', 0.9);
          }
        } else if (t === 'exit') {
          const d = size * 0.85 * (0.75 + 0.25 * Math.sin(clock * 5)), cx = x * size + half, cy = y * size + half, w = Math.max(2, size * 0.1);
          c.save();
          c.rotate((clock * 90) % 360, cx, cy);
          box(c, cx - d / 2, cy - d / 2, d, d, blur(pal.edge, size * 0.25));
          box(c, cx - d / 2 + w / 2, cy - d / 2 + w / 2, d - w, d - w, stroke('#ffffff', w));
          const i = d - w * 2 - size * 0.24;
          if (i > 0) box(c, cx - i / 2, cy - i / 2, i, i, fill(pal.edge, 0.6));
          c.restore();
          if (hash(Math.floor(clock * 10), 3) > 0.6) {
            const a = hash(Math.floor(clock * 10), 4) * Math.PI * 2;
            lightning(c, rand, cx, cy, cx + Math.cos(a) * size * 0.7, cy + Math.sin(a) * size * 0.7, size, size * 0.12, 1.5, pal.edge);
          }
        }
      }
    }

    for (const l of s.lasers) {
      if (l.y > y1 + 1 || l.y + l.dy * l.len < y0 - 1) continue;
      const st = laserState(s, l), firing = st === 2, jolt = calm ? 0.5 : rand();
      const h = firing ? size * (0.34 + 0.12 * jolt) : Math.max(1, size * (0.04 + 0.08 * st)), len = (l.len + 0.5) * size, e = size * 0.5, b = Math.max(1.5, size * 0.07);
      c.save();
      c.translate((l.x + 0.5) * size, (l.y + 0.5) * size);
      c.rotate(l.dx > 0 ? 0 : l.dx < 0 ? 180 : 90, 0, 0);
      if (st > 0) box(c, 0, -h / 2 - (firing ? size * 0.12 : 0), len, h + (firing ? size * 0.24 : 0), blur(C.laser, size * (firing ? 0.3 : 0.15), firing ? 1 : st));
      box(c, 0, -h / 2, len, h, fill(firing ? '#ffffff' : C.laser, firing ? 1 : st > 0 ? 0.35 + 0.5 * st * (jolt > 0.4 ? 1 : 0.5) : 0.22));
      const ex = -e / 2 + size * 0.15;
      box(c, ex, -e / 2, e, e, blur(C.laser, size * (0.1 + 0.15 * Math.min(1, st))), size * 0.1);
      box(c, ex, -e / 2, e, e, fill(st > 0 ? '#ffffff' : C.laser), size * 0.1);
      box(c, ex + b, -e / 2 + b, e - b * 2, e - b * 2, fill('#2a0d08'), size * 0.05);
      c.restore();
    }

    for (const cube of s.cubes) {
      if (!seen(cube.y)) continue;
      drawCube(c, cube, s, size, pal.edge, rand());
      if (cubeFiring(cube, s.time) && rand() < 0.6) {
        const cx = cube.x * size + half, cy = cube.y * size + half, a = Math.floor(rand() * 4) * (Math.PI / 2);
        lightning(c, rand, cx, cy, cx + Math.cos(a) * size * 1.1, cy + Math.sin(a) * size * 1.1, size, size * 0.15, 1.5, C.spike);
      }
    }

    s.enemies.forEach((e, i) => {
      if (!seen(e.y)) return;
      const p = moverPos(e), d = size * 0.62;
      const cx = p.x * size + half, cy = p.y * size + half + Math.sin(s.time * 8 + i) * size * 0.05;
      c.save();
      c.rotate(45, cx, cy);
      box(c, cx - d * 0.4, cy - d * 0.4, d * 0.8, d * 0.8, blur(frozen ? C.stasis : pal.enemy, d * 0.25));
      box(c, cx - d * 0.4, cy - d * 0.4, d * 0.8, d * 0.8, fill(frozen ? C.stasis : pal.enemy));
      c.restore();
      c.drawCircle(cx, cy, d * 0.15, fill('#000000'));
      if (rand() < 0.35) {
        const a = rand() * Math.PI * 2;
        lightning(c, rand, cx, cy, cx + Math.cos(a) * size * 0.6, cy + Math.sin(a) * size * 0.6, size, size * 0.1, 1.5, pal.enemy);
      }
    });

    // lightning from where the slide began
    if (f.bolt) {
      const o = f.bolt.end === null ? 1 : 1 - (clock - f.bolt.end) / BOLT_FADE, b = f.bolt;
      if (o > 0) lightning(c, rand, b.fx * size + half, b.fy * size + half, b.tx * size + half, b.ty * size + half, size, size * 0.28, Math.max(2, size * 0.07), pal.edge, o);
    }
    s.trail.forEach((t, i) => {
      const k = (i + 1) / (s.trail.length + 1), d = size * 0.6 * k, cx = t.x * size + half, cy = t.y * size + half;
      box(c, cx - d / 2, cy - d / 2, d, d, blur(pal.edge, d / 2, 0.4 * k));
      box(c, cx - d / 2, cy - d / 2, d, d, fill('#ffffff', 0.4 * k));
    });

    for (const x of f.fx) {
      const cx = x.x * size + half, cy = x.y * size + half, k = (clock - x.t0) / FX_LIFE[x.kind];
      if (k < 0 || k >= 1) continue;
      if (x.kind === 'burst') {
        const d = size * (0.6 + k * (x.big ? 3.5 : 1.8)), w = Math.max(2, size * 0.12 * (1 - k));
        outerGlow(c, cx, cy, d / 2, blur(x.color, size * 0.3, 1 - k));
        c.drawCircle(cx, cy, d / 2 - w / 2, stroke('#ffffff', w, 1 - k));
        if (k < 0.35) {
          const a = (0.35 - k) * 2.5, r = (size * (1.1 - k)) / 2;
          circle(c, cx, cy, r, blur(x.color, size / 2, a));
          circle(c, cx, cy, r, fill('#ffffff', a));
        }
      } else {
        for (let j = 0; j < (x.big ? 14 : 7); j++) {
          const a = hash(x.seed, j) * Math.PI * 2, r0 = (0.6 + hash(x.seed, j + 50)) * size * (x.big ? 2.2 : 1.1) * k, r1 = r0 + size * 0.3 * (1 - k);
          line(c, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, Math.max(1.5, size * 0.05), '#ffffff', x.color, 1 - k);
        }
      }
    }

    // Path Beacon trail: glowing arrows along the route up, a ring on the goal
    if (f.guide && f.guide.length > 1) {
      const blink = guideLeft(s) < 2 && Math.floor(clock * 8) % 2 ? 0.3 : 1, u = size * 0.51;
      trailPaths(f.guide, size).forEach((p, i) => {
        const a = trailGlow(i, clock) * blink;
        c.drawPath(p, stroke(BEACON_COLOR, 0.6 * u, 0.4 * a));
        c.drawPath(p, stroke('#fff6c8', 0.22 * u, a));
      });
      const g = f.guide[f.guide.length - 1], r = size * (0.5 + 0.12 * Math.sin(clock * 6)), w = Math.max(2, size * 0.09);
      if (seen(g.y)) {
        outerGlow(c, g.x * size + half, g.y * size + half, r, blur(BEACON_COLOR, size * 0.3));
        c.drawCircle(g.x * size + half, g.y * size + half, r - w / 2, stroke('#ffffff', w));
      }
    }

    // player: stretches while sliding, squashes on impact, flickers white while charged
    const pp = moverPos(s.player), dir = s.player.dir, d = size * 0.8;
    const pcx = pp.x * size + half, pcy = pp.y * size + half;
    const hit = !dir && s.time - s.bump < 0.12;
    const charged = (dir && !calm && Math.floor(clock * 30) % 2 === 0) || s.status === 'dead';
    if (shielded(s) && (shieldLeft(s) > 2 || Math.floor(clock * 8) % 2 === 0)) {
      // immortal: a rainbow force field, blinking as it runs out
      const col = AURA[Math.floor(clock * (calm ? 2 : 12)) % AURA.length], r = size * (0.78 + 0.06 * Math.sin(clock * 18)), w = Math.max(2, size * 0.09);
      circle(c, pcx, pcy, r, fill(FRUIT_COLOR, 0.18));
      outerGlow(c, pcx, pcy, r, blur(col, size * 0.4));
      c.drawCircle(pcx, pcy, r - w / 2, stroke(col, w));
      if (rand() < 0.6) {
        const a = rand() * Math.PI * 2;
        lightning(c, rand, pcx + Math.cos(a) * r, pcy + Math.sin(a) * r, pcx + Math.cos(a) * r * 1.6, pcy + Math.sin(a) * r * 1.6, size, size * 0.12, 1.5, col);
      }
    }
    c.save();
    c.translate(pcx, pcy);
    c.scale(dir ? (dir.dx ? 1.3 : 0.75) : hit ? 1.18 : 1, dir ? (dir.dx ? 0.75 : 1.3) : hit ? 1.18 : 1);
    const sk = skinLook(f.skin ?? SKINS[0], clock);
    box(c, -d / 2, -d / 2, d, d, blur(dir ? pal.edge : sk.glow, d * (dir ? 0.45 : 0.225)), d * 0.18);
    box(c, -d / 2, -d / 2, d, d, fill(charged ? '#ffd9c9' : sk.dark), d * 0.18);
    box(c, -d / 2, -d / 2, d, d * 0.88, fill(charged ? '#ffffff' : sk.body), d * 0.18);
    const eye = d * 0.16;
    for (const side of [-1, 1]) box(c, side * d * 0.15 - eye / 2 + (dir?.dx ?? 0) * eye * 0.5, -d * 0.06 - eye * 0.8 + (dir?.dy ?? 0) * eye * 0.5, eye, eye * 1.6, fill(sk.eye));
    c.restore();
    if (!dir && s.status === 'playing' && hash(Math.floor(clock * 9), 1) > 0.78) {
      const a = hash(Math.floor(clock * 9), 2) * Math.PI * 2, r = d * 0.5;
      lightning(c, rand, pcx + Math.cos(a) * r, pcy + Math.sin(a) * r, pcx + Math.cos(a) * r * 2.1, pcy + Math.sin(a) * r * 2.1, size, size * 0.12, 1.5, pal.edge);
    }

    if (s.endless) drawChasers(c, s.endless, s.time, size, rand, seen, s.status === 'playing', frozen);
    const fl = s.endless?.flood;
    if (fl && fl.y < y1 + 2) {
      // the flood: the Surge filling the maze from below
      const col = frozen ? C.stasis : SERPENT, top = fl.y * size, x0 = -size * 4, w = (s.cols + 8) * size;
      box(c, x0, top + size * 0.3, w, (y1 + 3 - fl.y) * size, fill(col, 0.42));
      for (let i = 0; i < s.cols + 8; i++) {
        const h = size * (0.45 + 0.4 * Math.sin(clock * (frozen ? 0 : 7) + i * 1.7) ** 2);
        box(c, x0 + i * size + size * 0.1, top + size * 0.35 - h, size * 0.8, h, fill(col, 0.85), Math.min(h / 2, size * 0.35));
      }
      box(c, x0, top, w, size * 0.7, blur(col, size * 0.6));
      box(c, x0, top + size * 0.3, w, Math.max(2, size * 0.16), fill('#ffffff'));
    }

    // "+120" floating up from where you landed
    for (const p of f.score?.popups ?? []) {
      const k = (clock - p.t0) / 0.9, fs = Math.max(13, size * 0.62);
      c.save();
      c.translate((p.x + 0.5) * size, (p.y - 0.4 - k * 1.6) * size);
      const z = (p.big ? 1.4 : 1) * slam(k * 3, 2.2);
      c.scale(z, z);
      text(c, p.text, 0, 0, fs, '#ffffff', p.color, Math.min(1, (1 - k) * 2.5), Infinity, 10);
      c.restore();
    }
  }

  // things fixed to the screen: danger glow, banner, catchphrase, flash
  function drawScreen(c: SkCanvas, f: Frame, v: View, frost: boolean) {
    const { s, clock } = f, { w, h, pal } = v, playing = s.status === 'playing';
    if (frost && inStasis(s)) for (const [x, y, bw, bh] of [[0, 0, w, 10], [0, h - 10, w, 10], [0, 0, 10, h], [w - 10, 0, 10, h]]) box(c, x, y, bw, bh, blur(C.stasis, 18, 0.55));
    const surge = surgeOf(s);
    if (surge > 0.05 && playing) {
      const a = surge * (0.35 + 0.25 * Math.sin(clock * (8 + surge * 10)));
      box(c, -30, h - 56, w + 60, 86, blur(C.spike, 30, a)); // web: 0 0 60px 30px
    }
    if (f.banner) {
      const a = Math.min(1, (2 - f.banner.age) / 0.4), z = 1 + Math.max(0, 0.25 - f.banner.age), bw = Math.min(w - 24, textWidth(f.banner.text, 22, 4) + 28);
      c.save();
      c.translate(w / 2, 59);
      c.scale(z, z);
      box(c, -bw / 2, -19, bw, 38, fill('#000000', 0.55 * a));
      text(c, f.banner.text, 0, 0, 22, pal.edge, pal.edge, a, bw - 28, 14, 4);
      c.restore();
    }
    const hype = f.score?.hype;
    if (hype && playing) {
      const age = clock - hype.t0, k = age / HYPE_LIFE[hype.level], big = hype.level >= 2;
      const col = hype.level === 3 ? (isCalm() || Math.floor(clock * 10) % 2 ? GOLD : '#ffffff') : hype.level === 2 ? PALETTES[Math.floor(clock * (isCalm() ? 1.5 : 12)) % PALETTES.length].edge : pal.edge;
      const fade = Math.max(0, Math.min(1, age / 0.08, (1 - k) / 0.2)), ring = Math.min(1, age / 0.5);
      c.save();
      c.translate(w / 2, h / 2);
      if (big && !isCalm()) {
        c.save();
        c.rotate(age * 70, 0, 0);
        for (let i = 0; i < 12; i++) {
          box(c, -260, -7, 520, 14, fill(i % 2 ? col : '#ffffff', 0.16 * (1 - k) * fade));
          c.rotate(15, 0, 0);
        }
        c.restore();
      }
      if (ring < 1) {
        const r = 30 + ring * 210, rw = Math.max(1, 10 * (1 - ring));
        outerGlow(c, 0, 0, r, blur(col, 15, (1 - ring) * fade));
        c.drawCircle(0, 0, r - rw / 2, stroke(col, rw, (1 - ring) * fade));
      }
      c.translate(0, k > 0.75 ? (k - 0.75) * -160 : 0);
      c.rotate((big ? -7 : -4) + Math.sin(age * 5) * 2, 0, 0);
      const z = slam(age / 0.6, big ? 3.2 : 2.2) * (1 + 0.04 * Math.sin(age * 14));
      c.scale(z, z);
      const fs = hype.level === 3 ? 40 : big ? 46 : 32;
      splashText(c, hype.text, 0, fs, '#ffffff', col, fade, w * 0.88, 18);
      splashText(c, hype.sub, fs * 0.5 + 18, 15, col, col, fade, w * 0.8, 10);
      c.restore();
    }
    if (f.flashA > 0.01) box(c, 0, 0, w, h, fill(f.flashColor, f.flashA));
  }

  const into = (c: SkCanvas, f: Frame, v: View, maze = true) => {
    if (maze) box(c, 0, 0, v.w, v.h, fill(C.bg));
    c.save();
    c.translate(-f.camX, -f.camY);
    drawBoard(c, f, v, maze);
    c.restore();
    drawScreen(c, f, v, maze);
  };
  // render(frame, view) gives a picture of the frame; render.into draws it straight onto a canvas,
  // with or without the things that keep still, which the web keeps apart: the frozen screen's edge and the maze itself, whose strips render.strips gives
  return Object.assign((f: Frame, v: View): SkPicture => record((c) => into(c, f, v), 0, 0, v.w, v.h), { into, strips: (f: Frame, v: View) => visibleBands(f.s, v, ...rowsSeen(f, v)) });
}
