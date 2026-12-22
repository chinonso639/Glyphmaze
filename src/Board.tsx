import React, { memo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { PAD_DIR, laserState, inStasis, type Laser, crumbleProgress, GameState, Tile, Pickup, moverPos, pulseLit, PULSE_PERIOD, Cube, cubeFiring, CUBE_FIRE, Endless, pathPos, SERPENT_LEN, SERPENT_BITE, wispAlpha, shielded, shieldLeft, guideLeft } from './engine';
import { BEACON_COLOR, FRUIT_COLOR } from './hype';
import { type Stop, trailCells, trailGlow } from './guide';
import { SKINS, type Skin, skinLook } from './skins';
import { isCalm } from './calm';
import { BOLT_FADE, Bolt, FX_LIFE, Fx, hash } from './frame';
import { AURA, C, Palette } from './theme';
import { DARK_ALPHA, DARK_INNER, DARK_OUTER } from './zones';

// rows: only draw this band of rows (the endless maze is far too tall to draw whole).
// rock: give solid rock a faint fill instead of pure black.
type Props = { s: GameState; size: number; pal: Palette; clock: number; fx: Fx[]; bolt: Bolt | null; seed: number; rows?: [number, number]; rock?: boolean; tilesVersion?: number; guide?: Stop[] | null; skin?: Skin; dark?: number; best?: { y: number; h: number } | null };

// Small seeded RNG so rendering stays pure: same frame seed -> same crackle.
function makeRng(seed: number) {
  let i = 0;
  return () => hash(seed, i++);
}
type Rng = () => number;

// ---------- a glowing line segment ----------
function Seg({ ax, ay, bx, by, w, color, glow }: { ax: number; ay: number; bx: number; by: number; w: number; color: string; glow?: string }) {
  const dx = bx - ax, dy = by - ay;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 0.5) return null;
  return (
    <View
      style={{
        position: 'absolute',
        left: (ax + bx) / 2 - len / 2, top: (ay + by) / 2 - w / 2,
        width: len, height: w, borderRadius: w,
        backgroundColor: color,
        boxShadow: glow ? `0 0 ${w * 4}px ${glow}` : undefined,
        transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
      }}
    />
  );
}

// jagged lightning between two pixel points; re-randomised every frame so it crackles
function lightning(rand: Rng, ax: number, ay: number, bx: number, by: number, size: number, jitter: number, key: string, w: number, color: string, glow: string) {
  const dx = bx - ax, dy = by - ay;
  const len = Math.sqrt(dx * dx + dy * dy);
  const n = Math.max(2, Math.round(len / (size * 0.8)));
  const px = -dy / (len || 1), py = dx / (len || 1); // perpendicular
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const j = i === 0 || i === n ? 0 : (rand() * 2 - 1) * jitter;
    pts.push([ax + dx * k + px * j, ay + dy * k + py * j]);
  }
  return pts.slice(1).map((p, i) => (
    <Seg key={`${key}${i}`} ax={pts[i][0]} ay={pts[i][1]} bx={p[0]} by={p[1]} w={w} color={color} glow={glow} />
  ));
}

const BAND_ROWS = 6;
// Web: walls on their own layer, so the flicker (an opacity change) doesn't repaint them
const OWN_LAYER = (Platform.OS === 'web' ? { willChange: 'opacity' } : null) as object | null;
// how many pickups are left in strip b: changes exactly when one of them is taken
function pickupsLeft(s: GameState, b: number) {
  let n = 0;
  for (let y = b * BAND_ROWS; y < Math.min(s.rows, (b + 1) * BAND_ROWS); y++) for (const p of s.pickups[y]) if (p) n++;
  return n;
}

// ---------- static walls ----------
const Walls = memo(function Walls({ tiles, size, pal, y0, y1, rock }: { tiles: Tile[][]; size: number; pal: Palette; y0: number; y1: number; rock?: boolean; version: number }) {
  const out: React.ReactNode[] = [];
  const rows = tiles.length;
  const cols = tiles[0].length;
  y0 = Math.max(0, y0); y1 = Math.min(rows - 1, y1);
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows && tiles[y][x] !== 'wall' && tiles[y][x] !== 'cube';
  const edge = Math.max(2, Math.round(size * 0.1));
  for (let y = y0; y <= y1; y++) {
    let runStart = -1; // deep rock in endless mode is drawn as one strip per run
    const flushRun = (x: number) => {
      if (runStart < 0) return;
      out.push(<View key={`r${runStart},${y}`} style={{ position: 'absolute', left: runStart * size, top: y * size, width: (x - runStart) * size, height: size, backgroundColor: pal.rock }} />);
      runStart = -1;
    };
    for (let x = 0; x < cols; x++) {
      const t = tiles[y][x];
      if (t === 'wall') {
        const n = open(x, y - 1), s = open(x, y + 1), w = open(x - 1, y), e = open(x + 1, y);
        const diag = open(x - 1, y - 1) || open(x + 1, y - 1) || open(x - 1, y + 1) || open(x + 1, y + 1);
        if (!n && !s && !w && !e && !diag) { if (rock && runStart < 0) runStart = x; continue; } // deep rock
        flushRun(x);
        const edged = n || s || w || e;
        out.push(
          <View
            key={`w${x},${y}`}
            style={{
              position: 'absolute', left: x * size, top: y * size, width: size, height: size,
              backgroundColor: pal.fill,
              borderColor: pal.edge,
              borderTopWidth: n ? edge : 0, borderBottomWidth: s ? edge : 0,
              borderLeftWidth: w ? edge : 0, borderRightWidth: e ? edge : 0,
              boxShadow: edged ? `0 0 ${Math.round(size * 0.35)}px ${pal.edge}` : undefined,
            }}
          />,
        );
      } else {
        flushRun(x);
        if (t === 'spike') out.push(<Spikes key={`s${x},${y}`} x={x} y={y} size={size} color={C.spike} glow />);
      }
    }
    flushRun(cols);
  }
  return <>{out}</>;
});

const Spikes = memo(function Spikes({ x, y, size, color, opacity = 1, glow }: { x: number; y: number; size: number; color: string; opacity?: number; glow?: boolean }) {
  const w = size / 3;
  return (
    <View
      style={{
        position: 'absolute', left: x * size, top: y * size + size * 0.25, width: size, height: size * 0.6,
        flexDirection: 'row', alignItems: 'flex-end', opacity,
        filter: glow ? `drop-shadow(0 0 ${Math.round(size * 0.15)}px ${color})` : undefined,
      }}
    >
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={{
            width: 0, height: 0,
            borderLeftWidth: w / 2, borderRightWidth: w / 2, borderBottomWidth: size * 0.55,
            borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: color,
          }}
        />
      ))}
    </View>
  );
});

// ---------- spike cube ----------
// Steel block. While you rest beside it the spikes creep out and it shakes;
// when it fires, long red spikes stab into all four neighbouring cells.
// The cube's state is worked out by cubeLook() so this component only gets plain numbers:
// memo() then skips it on every frame where an idle cube looks the same.
function cubeLook(c: Cube, time: number, leanLimit: number, size: number, jolt: number) {
  const firing = cubeFiring(c, time);
  const k = firing ? 1 : Math.round(Math.min(1, c.lean / (c.limit ?? leanLimit)) * 20) / 20;
  const shake = !firing && k > 0.3 ? Math.round((jolt * 2 - 1) * k * size * 0.05) : 0;
  const fireAge = time - c.firedAt;
  const reach = firing ? Math.round(size * (0.62 * Math.min(1, fireAge / 0.06) * (fireAge > CUBE_FIRE - 0.15 ? (CUBE_FIRE - fireAge) / 0.15 : 1))) : size * 0.2 * k;
  return { firing, k, shake, reach };
}

const SpikeCube = memo(function SpikeCube({ x, y, size, accent, firing, k, shake, reach }: { x: number; y: number; size: number; accent: string; firing: boolean; k: number; shake: number; reach: number }) {
  const d = size * 0.84;
  const spikeColor = firing ? C.spike : k > 0 ? '#ffd0d8' : '#9fb3c8';
  const sides = [0, 90, 180, 270];
  return (
    <View style={{ position: 'absolute', left: x * size + shake, top: y * size, width: size, height: size }}>
      {/* spikes: drawn pointing up from the top edge, then rotated to each side */}
      {sides.map((deg) => (
        <View key={deg} style={{ position: 'absolute', left: 0, top: 0, width: size, height: size, transform: [{ rotate: `${deg}deg` }] }}>
          <View
            style={{
              position: 'absolute', left: size * 0.14, width: size * 0.72, top: size * 0.1 - reach, height: Math.max(1, reach + 2),
              flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end',
              filter: firing ? `drop-shadow(0 0 ${Math.round(size * 0.12)}px ${C.spike})` : undefined,
            }}
          >
            {[0, 1, 2].map((i) => (
              <View key={i} style={{ width: 0, height: 0, borderLeftWidth: size * 0.1, borderRightWidth: size * 0.1, borderBottomWidth: Math.max(1, reach + 2), borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: spikeColor }} />
            ))}
          </View>
        </View>
      ))}
      <View
        style={{
          position: 'absolute', left: (size - d) / 2, top: (size - d) / 2, width: d, height: d,
          backgroundColor: '#1b2430', borderWidth: Math.max(2, size * 0.08), borderColor: firing ? '#ffffff' : '#c9d6e3',
          borderRadius: size * 0.08, alignItems: 'center', justifyContent: 'center',
          boxShadow: `0 0 ${Math.round(size * (0.25 + k * 0.5))}px ${k > 0 ? C.spike : accent}`,
        }}
      >
        {/* core light turns from the level colour to angry red as it charges */}
        <View style={{ width: d * 0.36, height: d * 0.36, transform: [{ rotate: '45deg' }], backgroundColor: k > 0 ? C.spike : accent, opacity: 0.5 + 0.5 * k }} />
      </View>
    </View>
  );
});

// ---------- pickups ----------
const Pickups = memo(function Pickups({ pickups, size, pal, y0, y1 }: { pickups: (Pickup | null)[][]; size: number; pal: Palette; version: number; y0: number; y1: number }) {
  const out: React.ReactNode[] = [];
  pickups.slice(Math.max(0, y0), y1 + 1).forEach((row, i) =>
    row.forEach((p, x) => {
      const y = Math.max(0, y0) + i;
      if (!p) return;
      const cx = x * size + size / 2, cy = y * size + size / 2;
      if (p === 'dot') {
        const d = Math.max(3, Math.round(size * 0.14));
        out.push(
          <View key={`${x},${y}`} style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, backgroundColor: pal.dot, boxShadow: `0 0 ${d * 2}px ${pal.dot}` }} />,
        );
      } else if (p === 'coin') {
        const d = size * 0.5;
        out.push(
          <View key={`${x},${y}`} style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, borderRadius: d / 2, backgroundColor: C.coin, borderWidth: 2, borderColor: '#fff3c4', boxShadow: `0 0 ${d * 0.6}px ${C.coin}` }} />,
        );
      } else if (p === 'beacon') {
        out.push(<Beacon key={`${x},${y}`} cx={cx} cy={cy} size={size} />);
      } else if (p === 'fruit') {
        out.push(<Berry key={`${x},${y}`} cx={cx} cy={cy} size={size} />);
      } else if (p === 'stasis') {
        out.push(<Stasis key={`${x},${y}`} cx={cx} cy={cy} size={size} />);
      } else {
        out.push(<Star key={`${x},${y}`} cx={cx} cy={cy} size={size * 0.7} glow />);
      }
    }),
  );
  return <>{out}</>;
});

// the Path Beacon: a golden orb with an arrow pointing up
export function Beacon({ cx, cy, size }: { cx: number; cy: number; size: number }) {
  const d = size * 0.72, c = d * 0.36, w = Math.max(2, d * 0.13);
  return (
    <View style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, borderRadius: d, backgroundColor: BEACON_COLOR, borderWidth: Math.max(1.5, size * 0.05), borderColor: '#ffffff', boxShadow: `0 0 ${size * 0.8}px ${BEACON_COLOR}`, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: c, height: c, borderTopWidth: w, borderLeftWidth: w, borderColor: '#3a2a00', transform: [{ translateY: c * 0.22 }, { rotate: '45deg' }] }} />
    </View>
  );
}

// the Stasis Cell: an ice crystal
export function Stasis({ cx, cy, size }: { cx: number; cy: number; size: number }) {
  const d = size * 0.54, i = d * 0.42;
  return (
    <View style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, backgroundColor: C.stasis, borderWidth: Math.max(1.5, size * 0.05), borderColor: '#ffffff', boxShadow: `0 0 ${size * 0.8}px ${C.stasis}`, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: i, height: i, backgroundColor: '#1a7fa8' }} />
    </View>
  );
}

// a wall laser: its emitter, and the beam (a faint line, then charging, then firing)
export function LaserBeam({ l, st, size, jolt }: { l: Laser; st: number; size: number; jolt: number }) {
  const firing = st === 2, h = firing ? size * (0.34 + 0.12 * jolt) : Math.max(1, size * (0.04 + 0.08 * st));
  const x0 = (l.x + 0.5) * size, y0 = (l.y + 0.5) * size, len = (l.len + 0.5) * size, e = size * 0.5;
  const deg = l.dx > 0 ? 0 : l.dx < 0 ? 180 : 90;
  return (
    <View style={{ position: 'absolute', left: x0, top: y0, width: 0, height: 0, transform: [{ rotate: `${deg}deg` }] }}>
      <View style={{ position: 'absolute', left: 0, top: -h / 2, width: len, height: h, backgroundColor: firing ? '#ffffff' : C.laser, opacity: firing ? 1 : st > 0 ? 0.35 + 0.5 * st * (jolt > 0.4 ? 1 : 0.5) : 0.22, boxShadow: st > 0 ? `0 0 ${size * (firing ? 0.7 : 0.3)}px ${firing ? size * 0.12 : 0}px ${C.laser}` : undefined }} />
      <View style={{ position: 'absolute', left: -e / 2 + size * 0.15, top: -e / 2, width: e, height: e, borderRadius: size * 0.1, backgroundColor: '#2a0d08', borderWidth: Math.max(1.5, size * 0.07), borderColor: st > 0 ? '#ffffff' : C.laser, boxShadow: `0 0 ${size * (0.2 + 0.3 * Math.min(1, st))}px ${C.laser}` }} />
    </View>
  );
}

// the flood: the Surge filling the maze from below
function Flood({ y, cols, rows, size, clock, frozen }: { y: number; cols: number; rows: number; size: number; clock: number; frozen: boolean }) {
  const col = frozen ? C.stasis : SERPENT, top = y * size;
  return (
    <View style={{ position: 'absolute', left: -size * 4, width: (cols + 8) * size, top }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: size * 0.3, height: Math.min(rows - y, 40) * size, backgroundColor: col, opacity: 0.42 }} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: size * 0.3, height: Math.max(2, size * 0.16), backgroundColor: '#ffffff', boxShadow: `0 0 ${size * 1.2}px ${size * 0.4}px ${col}` }} />
      {Array.from({ length: cols + 8 }, (_, i) => {
        const h = size * (0.45 + 0.4 * Math.sin(clock * (frozen ? 0 : 7) + i * 1.7) ** 2);
        return <View key={i} style={{ position: 'absolute', left: i * size + size * 0.1, width: size * 0.8, top: size * 0.35 - h, height: h, borderTopLeftRadius: size * 0.4, borderTopRightRadius: size * 0.4, backgroundColor: col, opacity: 0.85 }} />;
      })}
    </View>
  );
}

// the Volt Berry: a glowing violet berry with a leaf and a lightning-white shine
export function Berry({ cx, cy, size }: { cx: number; cy: number; size: number }) {
  const d = size * 0.72, leaf = size * 0.26, hl = d * 0.26;
  return (
    <View style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2 + size * 0.05, width: d, height: d }}>
      <View style={{ position: 'absolute', width: d, height: d, borderRadius: d, backgroundColor: FRUIT_COLOR, borderWidth: Math.max(1.5, size * 0.05), borderColor: '#f3d6ff', boxShadow: `0 0 ${size * 0.7}px ${FRUIT_COLOR}` }} />
      <View style={{ position: 'absolute', left: d * 0.2, top: d * 0.18, width: hl, height: hl, borderRadius: hl, backgroundColor: '#ffffff' }} />
      <View style={{ position: 'absolute', left: d / 2 - leaf * 0.1, top: -leaf * 0.75, width: leaf, height: leaf * 0.55, borderTopLeftRadius: leaf, borderBottomRightRadius: leaf, backgroundColor: C.exit, boxShadow: `0 0 ${leaf}px ${C.exit}` }} />
    </View>
  );
}

export function Star({ cx, cy, size, color = C.star, glow }: { cx: number; cy: number; size: number; color?: string; glow?: boolean }) {
  // a chunky 4-point sparkle built from overlapping squares
  const d = size * 0.62;
  return (
    <View style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, filter: glow ? `drop-shadow(0 0 ${Math.round(d * 0.3)}px ${color})` : undefined }}>
      <View style={{ position: 'absolute', width: d, height: d, backgroundColor: color, transform: [{ rotate: '45deg' }, { scale: 0.8 }] }} />
      <View style={{ position: 'absolute', width: d, height: d, backgroundColor: color, transform: [{ scaleX: 0.35 }, { scaleY: 1.35 }] }} />
      <View style={{ position: 'absolute', width: d, height: d, backgroundColor: color, transform: [{ scaleY: 0.35 }, { scaleX: 1.35 }] }} />
    </View>
  );
}

// ---------- board ----------
export default function Board({ s, size, pal, clock, fx, bolt, seed, rows, rock, tilesVersion = 0, guide, skin, dark = 0, best }: Props) {
  const [y0, y1] = rows ?? [0, s.rows - 1];
  const inView = (y: number) => y >= y0 - 1 && y <= y1 + 1;
  // walls and pickups are drawn in strips of rows, each memoised on its own, so scrolling
  // only draws the strip coming into view and eating a dot only redraws its own strip
  const bands: number[] = [];
  for (let b = Math.floor(Math.max(0, y0) / BAND_ROWS); b <= Math.floor(Math.min(s.rows - 1, y1) / BAND_ROWS); b++) bands.push(b);
  const rand = makeRng(seed);
  const lit = pulseLit(s.time);
  const phase = s.time % PULSE_PERIOD;
  const warning = !lit && phase > PULSE_PERIOD / 2 - 0.35; // flicker just before lighting
  const dyn: React.ReactNode[] = [];
  const half = size / 2, frozen = inStasis(s), calm = isCalm();
  if (best && inView(best.y)) {
    // the line to beat
    dyn.push(
      <View key="best" style={{ position: 'absolute', left: 0, width: s.cols * size, top: best.y * size, height: 0, borderTopWidth: Math.max(2, size * 0.08), borderStyle: 'dashed', borderColor: C.star, opacity: 0.85 }} />,
      <Text key="bestT" style={{ position: 'absolute', right: 4, top: best.y * size - size * 0.75, color: C.star, fontSize: Math.max(10, size * 0.45), fontWeight: '900', letterSpacing: 1, textShadowColor: '#000000', textShadowRadius: 6, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 4 }}>BEST {best.h} M</Text>,
    );
  }
  if (dark > 0.01) {
    // dark zone: black over the maze everywhere but a lit circle around you (hazards are drawn on top, so they still show)
    const pl = moverPos(s.player), R = size * 34;
    const a = (DARK_INNER * size) / R * 100, b = (DARK_OUTER * size) / R * 100;
    dyn.push(<View key="dark" style={{ position: 'absolute', left: (pl.x + 0.5) * size - R, top: (pl.y + 0.5) * size - R, width: R * 2, height: R * 2, backgroundImage: `radial-gradient(circle closest-side, rgba(0,0,0,0) ${a}%, rgba(0,0,0,${DARK_ALPHA * dark}) ${b}%)` } as object} />);
  }

  for (let y = Math.max(0, y0); y <= Math.min(s.rows - 1, y1); y++) {
    for (let x = 0; x < s.cols; x++) {
      const t = s.tiles[y][x];
      if (t === 'pulse') {
        dyn.push(
          <Spikes key={`p${x},${y}`} x={x} y={y} size={size} glow={lit} color={lit ? C.spike : warning ? '#a0283f' : C.pulseOff} opacity={warning && Math.floor(s.time * 20) % 2 ? 0.5 : 1} />,
        );
        // arcs crackle across lit pulse spikes
        if (lit && rand() < 0.5) {
          dyn.push(...lightning(rand, x * size + 2, y * size + size * 0.4, x * size + size - 2, y * size + size * 0.4, size, size * 0.15, `pa${x},${y}`, 1.5, '#fff', C.spike));
        }
      } else if (PAD_DIR[t]) {
        const pd = PAD_DIR[t]!, ang = pd.dy < 0 ? 0 : pd.dx > 0 ? 90 : pd.dy > 0 ? 180 : 270, bw = Math.max(2, size * 0.09), ch = size * 0.3;
        dyn.push(
          <View key={`pad${x},${y}`} style={{ position: 'absolute', left: x * size + size * 0.1, top: y * size + size * 0.1, width: size * 0.8, height: size * 0.8, borderRadius: size * 0.12, borderWidth: Math.max(1.5, size * 0.05), borderColor: 'rgba(56,232,255,0.7)', backgroundColor: 'rgba(56,232,255,0.12)', boxShadow: `0 0 ${size * 0.25}px rgba(56,232,255,0.6)`, transform: [{ rotate: `${ang}deg` }], alignItems: 'center', justifyContent: 'center', overflow: 'hidden' } as object}>
            {[0, 1].map((i) => {
              const off = (((clock * 1.6 + i * 0.5) % 1) - 0.5) * size * 0.5, a = 0.4 + 0.6 * (1 - Math.abs(off) / (size * 0.25));
              return <View key={i} style={{ position: 'absolute', top: size * 0.4 - ch / 2 + off, width: ch, height: ch, borderTopWidth: bw, borderLeftWidth: bw, borderColor: '#ffffff', opacity: a, transform: [{ rotate: '45deg' }], boxShadow: '0 0 6px #38e8ff' } as object} />;
            })}
          </View>,
        );
      } else if (t === 'crumble' || t === 'pit') {
        const pr = t === 'crumble' ? crumbleProgress(s, x, y) : 0, bw = Math.max(1.5, size * 0.06);
        const jx = pr > 0 ? (hash(Math.floor(clock * 40), x * 7 + y) - 0.5) * size * 0.1 : 0;
        const d = size * 0.8, cl = (l: number, tp: number, len: number, ang: number, op: number, col: string) => (
          <View key={`ck${x},${y},${ang}`} style={{ position: 'absolute', left: x * size + size * 0.1 + jx + l * d, top: y * size + size * 0.1 + tp * d, width: len * d, height: bw, backgroundColor: col, opacity: op, transform: [{ rotate: `${ang}deg` }], transformOrigin: 'left center' } as object} />
        );
        dyn.push(
          <View key={`cr${x},${y}`} style={{ position: 'absolute', left: x * size, top: y * size, width: size, height: size }}>
            {t === 'pit' ? (
              <View style={{ position: 'absolute', left: size * 0.1, top: size * 0.1, width: d, height: d, borderRadius: size * 0.1, backgroundColor: 'rgba(0,0,0,0.9)', borderWidth: bw, borderColor: 'rgba(122,32,48,0.8)' }} />
            ) : (
              <View style={{ position: 'absolute', left: size * 0.1 + jx, top: size * 0.1, width: d, height: d, borderRadius: size * 0.1, backgroundColor: `rgba(255,179,71,${0.1 + pr * 0.2})`, borderWidth: bw, borderColor: `rgba(255,179,71,${0.55 + pr * 0.45})`, boxShadow: `0 0 ${size * 0.2}px rgba(255,179,71,${0.3 + pr * 0.5})` }} />
            )}
          </View>,
        );
        if (t === 'crumble') {
          dyn.push(cl(0.2, 0.15, 0.42, 45, 0.8, '#ffe0a0') as never);
          dyn.push(cl(0.5, 0.5, 0.36, -20, 0.8, '#ffe0a0') as never);
          if (pr > 0) dyn.push(cl(0.5, 0.5, 0.4, 110, 0.9, '#ffffff') as never);
        }
      } else if (t === 'exit') {
        const pulse = 0.75 + 0.25 * Math.sin(clock * 5);
        const d = size * 0.85 * pulse;
        dyn.push(
          <View key="exit" style={{ position: 'absolute', left: x * size + (size - d) / 2, top: y * size + (size - d) / 2, width: d, height: d, borderWidth: Math.max(2, size * 0.1), borderColor: '#ffffff', boxShadow: `0 0 ${size * 0.5}px ${pal.edge}`, transform: [{ rotate: `${(clock * 90) % 360}deg` }] }}>
            <View style={{ flex: 1, margin: size * 0.12, backgroundColor: pal.edge, opacity: 0.6 }} />
          </View>,
        );
        if (hash(Math.floor(clock * 10), 3) > 0.6) {
          const a = hash(Math.floor(clock * 10), 4) * Math.PI * 2;
          const cx = x * size + half, cy = y * size + half;
          dyn.push(...lightning(rand, cx, cy, cx + Math.cos(a) * size * 0.7, cy + Math.sin(a) * size * 0.7, size, size * 0.12, 'ex', 1.5, '#fff', pal.edge));
        }
      }
    }
  }

  for (const l of s.lasers) {
    if (l.y > y1 + 1 || l.y + l.dy * l.len < y0 - 1) continue;
    dyn.push(<LaserBeam key={`lz${l.x},${l.y}`} l={l} st={laserState(s, l)} size={size} jolt={calm ? 0.5 : rand()} />);
  }

  // spike cubes
  s.cubes.forEach((c, i) => {
    if (!inView(c.y)) return;
    dyn.push(<SpikeCube key={`cube${i}`} x={c.x} y={c.y} size={size} accent={pal.edge} {...cubeLook(c, s.time, s.leanLimit, size, rand())} />);
    if (cubeFiring(c, s.time) && rand() < 0.6) {
      const cx = c.x * size + half, cy = c.y * size + half;
      const a = Math.floor(rand() * 4) * (Math.PI / 2);
      dyn.push(...lightning(rand, cx, cy, cx + Math.cos(a) * size * 1.1, cy + Math.sin(a) * size * 1.1, size, size * 0.15, `ca${i}`, 1.5, '#fff', C.spike));
    }
  });

  // drones
  s.enemies.forEach((e, i) => {
    if (!inView(e.y)) return;
    const p = moverPos(e);
    const d = size * 0.62;
    const bob = Math.sin(s.time * 8 + i) * size * 0.05;
    const cx = p.x * size + half, cy = p.y * size + half + bob;
    dyn.push(
      <View key={`e${i}`} style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', width: d * 0.8, height: d * 0.8, backgroundColor: frozen ? C.stasis : pal.enemy, boxShadow: `0 0 ${d * 0.5}px ${frozen ? C.stasis : pal.enemy}`, transform: [{ rotate: '45deg' }] }} />
        <View style={{ width: d * 0.3, height: d * 0.3, backgroundColor: '#000', borderRadius: d }} />
      </View>,
    );
    if (rand() < 0.35) {
      const a = rand() * Math.PI * 2;
      dyn.push(...lightning(rand, cx, cy, cx + Math.cos(a) * size * 0.6, cy + Math.sin(a) * size * 0.6, size, size * 0.1, `ea${i}`, 1.5, '#fff', pal.enemy));
    }
  });

  // lightning trail from where the slide began to the player
  if (bolt) {
    const age = bolt.end === null ? 0 : clock - bolt.end;
    if (age < BOLT_FADE) {
      const o = 1 - age / BOLT_FADE;
      const ax = bolt.fx * size + half, ay = bolt.fy * size + half;
      const bx = bolt.tx * size + half, by = bolt.ty * size + half;
      dyn.push(
        <View key="bolt" style={[StyleSheet.absoluteFill, { opacity: o }]}>
          {lightning(rand, ax, ay, bx, by, size, size * 0.28, 'b1', Math.max(2, size * 0.07), '#ffffff', pal.edge)}
        </View>,
      );
    }
  }

  // trail afterimages
  s.trail.forEach((t, i) => {
    const k = (i + 1) / (s.trail.length + 1);
    const d = size * 0.6 * k;
    dyn.push(
      <View key={`t${i}`} style={{ position: 'absolute', left: t.x * size + (size - d) / 2, top: t.y * size + (size - d) / 2, width: d, height: d, backgroundColor: '#ffffff', opacity: 0.4 * k, boxShadow: `0 0 ${d}px ${pal.edge}` }} />,
    );
  });

  // spawned effects
  fx.forEach((f, i) => {
    const age = clock - f.t0;
    const cx = f.x * size + half, cy = f.y * size + half;
    if (f.kind === 'burst') {
      const k = age / FX_LIFE.burst;
      const d = size * (0.6 + k * (f.big ? 3.5 : 1.8));
      dyn.push(
        <View key={`fx${i}`} style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, borderRadius: d, borderWidth: Math.max(2, size * 0.12 * (1 - k)), borderColor: '#ffffff', opacity: 1 - k, boxShadow: `0 0 ${size * 0.6}px ${f.color}` }} />,
      );
      if (k < 0.35) {
        const c = size * (1.1 - k);
        dyn.push(<View key={`fxc${i}`} style={{ position: 'absolute', left: cx - c / 2, top: cy - c / 2, width: c, height: c, borderRadius: c, backgroundColor: '#ffffff', opacity: (0.35 - k) * 2.5, boxShadow: `0 0 ${size}px ${f.color}` }} />);
      }
    } else {
      const k = age / FX_LIFE.sparks;
      const count = f.big ? 14 : 7;
      for (let j = 0; j < count; j++) {
        const a = hash(f.seed, j) * Math.PI * 2;
        const sp = (0.6 + hash(f.seed, j + 50)) * size * (f.big ? 2.2 : 1.1);
        const r0 = sp * k, r1 = r0 + size * 0.3 * (1 - k);
        dyn.push(
          <View key={`fs${i}_${j}`} style={{ position: 'absolute', left: 0, top: 0, opacity: 1 - k }}>
            <Seg ax={cx + Math.cos(a) * r0} ay={cy + Math.sin(a) * r0} bx={cx + Math.cos(a) * r1} by={cy + Math.sin(a) * r1} w={Math.max(1.5, size * 0.05)} color="#ffffff" glow={f.color} />
          </View>,
        );
      }
    }
  });

  // Path Beacon trail: glowing arrows along the route up, a ring on the goal
  if (guide && guide.length > 1) {
    const ch = size * 0.46, w = Math.max(2.5, size * 0.12);
    const cells = trailCells(guide);
    for (const t of cells) {
      if (!inView(t.y)) continue;
      const a = trailGlow(t.i, clock) * (guideLeft(s) < 2 && Math.floor(clock * 8) % 2 ? 0.3 : 1);
      dyn.push(<View key={`gt${t.i}`} style={{ position: 'absolute', left: t.x * size + half - ch / 2, top: t.y * size + half - ch / 2, width: ch, height: ch, borderTopWidth: w, borderRightWidth: w, borderColor: '#fff6c8', opacity: a, filter: `drop-shadow(0 0 ${Math.round(size * 0.15)}px ${BEACON_COLOR})`, transform: [{ rotate: `${Math.atan2(t.dy, t.dx) + Math.PI / 4}rad` }] }} />);
    }
    const g = guide[guide.length - 1], r = size * (0.5 + 0.12 * Math.sin(clock * 6));
    if (inView(g.y)) dyn.push(<View key="goal" style={{ position: 'absolute', left: g.x * size + half - r, top: g.y * size + half - r, width: r * 2, height: r * 2, borderRadius: r, borderWidth: w, borderColor: '#ffffff', boxShadow: `0 0 ${size * 0.6}px ${BEACON_COLOR}` }} />);
  }

  // player: stretches while sliding, squashes on impact, flickers white while charged
  const pp = moverPos(s.player);
  const dir = s.player.dir;
  let sx = 1, sy = 1;
  if (dir) {
    if (dir.dx) { sx = 1.3; sy = 0.75; } else { sx = 0.75; sy = 1.3; }
  } else if (s.time - s.bump < 0.12) {
    sx = 1.18; sy = 1.18;
  }
  const d = size * 0.8;
  const look = dir ?? { dx: 0, dy: 0 };
  const eye = d * 0.16;
  const charged = (dir && !calm && Math.floor(clock * 30) % 2 === 0) || s.status === 'dead';
  const pcx = pp.x * size + half, pcy = pp.y * size + half;
  const sk = skinLook(skin ?? SKINS[0], clock);
  if (shielded(s)) {
    // immortal: a rainbow force field, blinking as it runs out
    const left = shieldLeft(s);
    const on = left > 2 || Math.floor(clock * 8) % 2 === 0;
    if (on) {
      const col = AURA[Math.floor(clock * (calm ? 2 : 12)) % AURA.length];
      const r = size * (0.78 + 0.06 * Math.sin(clock * 18));
      dyn.push(<View key="aura" style={{ position: 'absolute', left: pcx - r, top: pcy - r, width: r * 2, height: r * 2, borderRadius: r, borderWidth: Math.max(2, size * 0.09), borderColor: col, backgroundColor: 'rgba(196,107,255,0.18)', boxShadow: `0 0 ${size * 0.8}px ${col}` }} />);
      if (rand() < 0.6) {
        const a = rand() * Math.PI * 2;
        dyn.push(...lightning(rand, pcx + Math.cos(a) * r, pcy + Math.sin(a) * r, pcx + Math.cos(a) * r * 1.6, pcy + Math.sin(a) * r * 1.6, size, size * 0.12, 'au', 1.5, '#ffffff', col));
      }
    }
  }
  dyn.push(
    <View
      key="player"
      style={{
        position: 'absolute', left: pcx - d / 2, top: pcy - d / 2, width: d, height: d,
        backgroundColor: charged ? '#ffffff' : sk.body, borderRadius: d * 0.18,
        borderBottomWidth: d * 0.12, borderColor: charged ? '#ffd9c9' : sk.dark,
        boxShadow: `0 0 ${d * (dir ? 0.9 : 0.45)}px ${dir ? pal.edge : sk.glow}`,
        transform: [{ scaleX: sx }, { scaleY: sy }],
        flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: d * 0.14,
      }}
    >
      {[0, 1].map((i) => (
        <View key={i} style={{ width: eye, height: eye * 1.6, backgroundColor: sk.eye, transform: [{ translateX: look.dx * eye * 0.5 }, { translateY: look.dy * eye * 0.5 }] }} />
      ))}
    </View>,
  );
  // idle static: little arcs jump off the hero now and then
  if (!dir && s.status === 'playing' && hash(Math.floor(clock * 9), 1) > 0.78) {
    const a = hash(Math.floor(clock * 9), 2) * Math.PI * 2;
    const r = d * 0.5;
    dyn.push(...lightning(rand, pcx + Math.cos(a) * r, pcy + Math.sin(a) * r, pcx + Math.cos(a) * r * 2.1, pcy + Math.sin(a) * r * 2.1, size, size * 0.12, 'pa', 1.5, '#ffffff', pal.edge));
  }

  if (s.endless) dyn.push(...chasers(s.endless, s.time, size, rand, y0, y1, s.status === 'playing', frozen));
  if (s.endless?.flood) dyn.push(<Flood key="flood" y={s.endless.flood.y} cols={s.cols} rows={s.rows} size={size} clock={clock} frozen={frozen} />);

  // occasional power flicker across the whole maze
  const f1 = hash(Math.floor(clock * 14));
  const flicker = calm ? 1 : f1 > 0.985 ? 0.35 : f1 > 0.96 ? 0.7 : 1;

  return (
    <View style={{ width: s.cols * size, height: s.rows * size }}>
      <View style={[StyleSheet.absoluteFill, { opacity: flicker }, OWN_LAYER]}>
        {bands.map((b) => (
          <Walls key={b} tiles={s.tiles} size={size} pal={pal} y0={b * BAND_ROWS} y1={b * BAND_ROWS + BAND_ROWS - 1} rock={rock} version={tilesVersion} />
        ))}
      </View>
      {bands.map((b) => (
        <Pickups key={b} pickups={s.pickups} size={size} pal={pal} version={pickupsLeft(s, b)} y0={b * BAND_ROWS} y1={b * BAND_ROWS + BAND_ROWS - 1} />
      ))}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">{dyn}</View>
    </View>
  );
}

// ---------- endless climb: the Surge serpent and wisps ----------
// Where body segment idx is drawn. The part still below the start (negative indices) is drawn
// squeezed up under the start, so the head shows at the bottom of the maze from the first moment;
// sink pushes it further down into the rock while it is waking up.
function drawPos(e: Endless, idx: number, sink: number) {
  if (idx >= 0) return pathPos(e, idx);
  const p0 = pathPos(e, 0);
  return { x: p0.x, y: p0.y - idx * 0.2 + sink };
}
const HOT = '#ff2e4d';
const HOT_DARK = '#5c0614';
const SERPENT = HOT;

function chasers(e: Endless, time: number, size: number, rand: Rng, y0: number, y1: number, alive: boolean, frozen: boolean) {
  const out: React.ReactNode[] = [];
  const half = size / 2;
  const sp = e.serpent;
  const SERPENT = frozen ? '#8fdcf2' : HOT, SERPENT_DARK = frozen ? '#1a5f78' : HOT_DARK;
  const awake = time >= sp.wake;
  // Before it wakes, the serpent's head pushes up out of the rock under the start,
  // squirming more as it gets ready; then it crawls out after you.
  const k = awake ? 1 : Math.max(0, Math.min(1, time / sp.wake));
  const sink = (1 - k) * 0.3; // how far it is still buried
  const squirm = awake ? 0 : Math.sin(time * (6 + k * 14)) * 0.1 * k;
  const pos = (idx: number) => {
    const q = drawPos(e, idx, sink);
    return idx < 0 ? { x: q.x + squirm, y: q.y } : q;
  };
  if (!e.flood) { // during a flood the Surge is the flood
    // body: tail first so the head is drawn on top
    const steps = SERPENT_LEN;
    for (let j = steps; j >= 0; j--) {
      const i = j;
      const q = pos(sp.h - i);
      if (q.y < y0 - 1 || q.y > y1 + 1) continue;
      const taper = 1 - (i / SERPENT_LEN) * 0.45;
      const d = size * (j === 0 ? 0.98 : 0.92 * taper);
      const cx = q.x * size + half, cy = q.y * size + half;
      const band = j % 2 === 0;
      const tail = i > SERPENT_BITE; // harmless part: dimmer, no outline glow
      out.push(
        <View
          key={`sb${j}`}
          style={{
            position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, borderRadius: d * 0.3,
            opacity: tail ? 0.45 + 0.35 * (1 - i / SERPENT_LEN) : 1,
            backgroundColor: j === 0 ? SERPENT : band ? SERPENT : SERPENT_DARK,
            borderWidth: Math.max(1, size * 0.06), borderColor: j === 0 ? '#ffd0d8' : '#ff7a8f',
            boxShadow: j === 0 ? `0 0 ${size * 0.6}px ${SERPENT}` : undefined,
          }}
        />,
      );
    }
    const hq = pos(sp.h);
    const nq = sp.h < 0 ? { x: hq.x, y: hq.y - 1 } : pathPos(e, sp.h + 0.5);
    const dx = Math.sign(Math.round((nq.x - hq.x) * 10)), dy = Math.sign(Math.round((nq.y - hq.y) * 10));
    const hx = hq.x * size + half, hy = hq.y * size + half;
    if (hq.y >= y0 - 1 && hq.y <= y1 + 1) {
      // eyes look where it's heading
      const eye = size * 0.16;
      [-1, 1].forEach((side) => {
        const ox = dy !== 0 ? side * size * 0.2 : dx * size * 0.12;
        const oy = dx !== 0 ? side * size * 0.2 : dy * size * 0.12;
        out.push(<View key={`se${side}`} style={{ position: 'absolute', left: hx + ox - eye / 2, top: hy + oy - eye / 2, width: eye, height: eye, backgroundColor: '#ffffff', boxShadow: `0 0 ${eye * 2}px #fff` }} />);
      });
      // crackling jaws
      if (rand() < (awake ? 0.7 : 0.25 + 0.5 * k)) {
        const a = Math.atan2(dy, dx) + (rand() - 0.5) * 1.6;
        out.push(...lightning(rand, hx, hy, hx + Math.cos(a) * size * 0.9, hy + Math.sin(a) * size * 0.9, size, size * 0.15, 'sj', 1.5, '#fff', SERPENT));
      }
    }
    // arcs jump along the body
    if (rand() < 0.5) {
      const i = rand() * SERPENT_LEN;
      const a = pos(sp.h - i), b = pos(sp.h - i - 2);
      if (a.y >= y0 - 1 && a.y <= y1 + 1) out.push(...lightning(rand, a.x * size + half, a.y * size + half, b.x * size + half, b.y * size + half, size, size * 0.3, 'sa', 1.5, '#ffffff', SERPENT));
    }
  }

  // wisps: cold sparks that drift through the rock toward you
  e.wisps.forEach((w, i) => {
    if (w.y < y0 - 2 || w.y > y1 + 2) return;
    const a = wispAlpha(w, time) * (alive ? 1 : 0.5);
    const cx = w.x * size + half, cy = w.y * size + half;
    const wob = Math.sin(time * 6 + w.seed) * size * 0.08;
    for (let k = 5; k >= 1; k--) {
      // smoky tail streaming away from the direction of travel
      const tx = cx + Math.sin(time * 3 + k + w.seed) * size * 0.12 * k, ty = cy + k * size * 0.22;
      const d = size * (0.55 - k * 0.07);
      out.push(<View key={`wt${i}_${k}`} style={{ position: 'absolute', left: tx - d / 2, top: ty - d / 2, width: d, height: d, borderRadius: d, backgroundColor: '#0b3a4a', borderWidth: 1, borderColor: '#38e8ff', opacity: a * (0.6 - k * 0.1) }} />);
    }
    const d = size * 0.7;
    out.push(
      <View key={`w${i}`} style={{ position: 'absolute', left: cx - d / 2 + wob, top: cy - d / 2, width: d, height: d, borderRadius: d, backgroundColor: '#bff8ff', opacity: a, boxShadow: `0 0 ${size * 0.7}px #38e8ff`, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: d * 0.14 }}>
        <View style={{ width: d * 0.14, height: d * 0.24, backgroundColor: '#003845' }} />
        <View style={{ width: d * 0.14, height: d * 0.24, backgroundColor: '#003845' }} />
      </View>,
    );
    if (rand() < 0.3 * a) {
      const ang = rand() * Math.PI * 2;
      out.push(...lightning(rand, cx, cy, cx + Math.cos(ang) * size * 0.7, cy + Math.sin(ang) * size * 0.7, size, size * 0.1, `wa${i}`, 1.2, '#fff', '#38e8ff'));
    }
  });
  return out;
}
