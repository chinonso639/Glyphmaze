import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Board, { BOLT_FADE, Bolt, FX_LIFE, Fx, Star } from './Board';
import { DIRS, Dir, GameState, moverPos, parseLevel, step, swipe } from './engine';
import { World, WORLD_W, chunkOfRow, growWorld, newWorld } from './endless';
import { Score, fmt, newScore, updateScore } from './hype';
import { Catchphrase, ComboBadge, FinalScore, Popups, ScoreCounter } from './HypeFx';
import { LEVELS } from './levels';
import { playSound } from './sound';
import { C, paletteFor } from './theme';

type Props = {
  index: number;
  endless?: boolean; // the endless climb instead of a stage
  bestHeight?: number;
  bestScore?: number;
  onExit: () => void;
  onWin: (index: number, stars: number, coins: number) => void;
  onNext: () => void;
  onEndlessOver?: (height: number, coins: number, score: number) => void;
};

const HUD_H = 56;

// In a phone browser, swiping up or down normally scrolls the page, hides the address
// bar or pulls to refresh, and the browser cancels the touch before the game sees the
// swipe. touch-action: none hands every swipe on the game screen to the game instead.
const NO_BROWSER_GESTURES = (Platform.OS === 'web' ? { touchAction: 'none', overscrollBehavior: 'none' } : null) as object | null;
// Web: keep the scrolling maze on its own GPU layer, so moving the camera doesn't repaint it
export const GPU_LAYER = (Platform.OS === 'web' ? { willChange: 'transform' } : null) as object | null;
const TILES_ACROSS = 9; // tile size = screen width / 9
const MAX_BASIS_W = 560; // on wide desktop windows, size tiles as if the screen were this wide
const CAM_STIFFNESS = 7; // higher = camera catches up faster
const CAM_LEAD = 1.6; // tiles to look ahead in the slide direction
const ENDLESS_EYE = 0.62; // endless: keep the player this far down the screen, to see the climb ahead
const ZONE_CHUNKS = 2; // endless: the maze changes colour every this many chunks
const BAND = 6; // endless: rows are drawn in bands of this many, so walls re-render rarely

type Cam = { x: number; y: number; snap: boolean };

// Where the camera wants to be: player centred, nudged ahead while sliding,
// clamped so we don't scroll past the maze edges (centred if the maze is smaller).
function camTarget(s: GameState, size: number, vw: number, vh: number) {
  const p = moverPos(s.player);
  const d = s.player.dir;
  const px = (p.x + 0.5 + (d ? d.dx * CAM_LEAD : 0)) * size;
  const py = (p.y + 0.5 + (d ? d.dy * CAM_LEAD : 0)) * size;
  const axis = (center: number, view: number, board: number, eye = 0.5) =>
    board <= view ? (board - view) / 2 : Math.min(Math.max(center - view * eye, 0), board - view);
  return { x: axis(px, vw, s.cols * size), y: axis(py, vh, s.rows * size, s.endless ? ENDLESS_EYE : 0.5) };
}

// Everything the game loop mutates lives here (held in a ref, touched only by the
// loop, effects and event handlers). Each frame the loop publishes a Frame to React state.
type Runtime = {
  s: GameState;
  reported: boolean;
  cam: Cam;
  view: { w: number; h: number };
  size: number;
  clock: number; // keeps running after death/win so effects can finish
  fx: Fx[];
  bolt: Bolt | null;
  flash: { t0: number; color: string; a: number };
  shake: { t0: number; amp: number };
  frame: number;
  world: World | null;
  zone: number;
  banner: { text: string; t0: number } | null;
  score: Score | null;
  overAt: number;
};

type Frame = {
  s: GameState;
  camX: number;
  camY: number;
  clock: number;
  fx: Fx[];
  bolt: Bolt | null;
  flashA: number;
  flashColor: string;
  seed: number;
  viewH: number;
  zone: number;
  tilesVersion: number;
  banner: { text: string; age: number } | null;
  score: (Omit<Score, 'queue'> & { comboSince: number; popAge: number }) | null;
  overAge: number;
};

function makeRuntime(def: (typeof LEVELS)[number], endlessSeed: number | null, bestScore = 0): Runtime {
  const world = endlessSeed === null ? null : newWorld(endlessSeed);
  return {
    s: world ? world.s : parseLevel(def), reported: false, cam: { x: 0, y: 0, snap: true }, view: { w: 0, h: 0 }, size: 0,
    clock: 0, fx: [], bolt: null, flash: { t0: -9, color: '#fff', a: 0 }, shake: { t0: -9, amp: 0 }, frame: 0,
    world, zone: 0, banner: world ? { text: 'OUTRUN THE SURGE', t0: 0 } : null,
    score: world ? newScore(bestScore) : null, overAt: -1,
  };
}

const newSeed = () => 1 + Math.floor(Math.random() * 1e9);

function snapshot(rt: Runtime): Frame {
  const sinceShake = rt.clock - rt.shake.t0;
  const amp = rt.shake.amp * Math.exp(-sinceShake * 14);
  const jx = amp > 0.3 ? (Math.random() * 2 - 1) * amp : 0;
  const jy = amp > 0.3 ? (Math.random() * 2 - 1) * amp : 0;
  return {
    s: rt.s,
    camX: rt.cam.x - jx,
    camY: rt.cam.y - jy,
    clock: rt.clock,
    fx: [...rt.fx],
    bolt: rt.bolt ? { ...rt.bolt } : null,
    flashA: rt.flash.a * Math.max(0, 1 - (rt.clock - rt.flash.t0) / 0.14),
    flashColor: rt.flash.color,
    seed: rt.frame,
    viewH: rt.view.h,
    zone: rt.zone,
    tilesVersion: rt.world?.chunks ?? 0,
    banner: rt.banner && rt.clock - rt.banner.t0 < 2 ? { text: rt.banner.text, age: rt.clock - rt.banner.t0 } : null,
    score: rt.score ? { ...rt.score, popups: [...rt.score.popups], comboSince: rt.clock - rt.score.comboT, popAge: rt.clock - rt.score.pop } : null,
    overAge: rt.overAt < 0 ? -1 : rt.clock - rt.overAt,
  };
}

export default function GameScreen({ index, endless = false, bestHeight = 0, bestScore = 0, onExit, onWin, onNext, onEndlessOver }: Props) {
  const def = LEVELS[index];
  const [initial] = useState(() => makeRuntime(def, endless ? newSeed() : null, bestScore));
  const rt = useRef<Runtime>(initial);
  const [frame, setFrame] = useState<Frame>(() => snapshot(initial));
  const pal = endless ? paletteFor(frame.zone) : paletteFor(index);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = Math.floor(Math.min(width, MAX_BASIS_W) / (endless ? WORLD_W : TILES_ACROSS));

  const restart = useCallback(() => {
    const r = rt.current;
    Object.assign(r, makeRuntime(def, endless ? newSeed() : null, bestScore), { view: r.view, size: r.size });
    setFrame(snapshot(r));
  }, [def, endless, bestScore]);

  useEffect(() => {
    rt.current.size = size;
    rt.current.cam.snap = true;
  }, [size]);

  // game loop
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      const r = rt.current;
      const dt = last ? (t - last) / 1000 : 0;
      last = t;
      const s = r.s;
      const wasAsleep = !!s.endless && s.time < s.endless.serpent.wake;
      step(s, dt);
      r.clock += Math.min(dt, 0.05);
      r.frame++;
      const now = r.clock;
      const pal = r.world ? paletteFor(r.zone) : paletteFor(index);
      if (r.world) {
        growWorld(r.world, 2); // at most ~2ms of maze building per frame
        const zone = Math.floor(chunkOfRow(s.player.y) / ZONE_CHUNKS);
        if (zone > r.zone) {
          r.zone = zone;
          const np = paletteFor(zone);
          r.flash = { t0: now, color: np.edge, a: 0.35 };
          r.banner = { text: `ZONE ${zone + 1}`, t0: now };
          playSound('star');
        }
        if (wasAsleep && s.time >= s.endless!.serpent.wake) {
          playSound('cube');
          r.shake = { t0: now, amp: 6 };
          r.banner = { text: 'THE SURGE AWAKENS', t0: now };
        }
      }
      const spawn = (kind: Fx['kind'], x: number, y: number, color: string, big = false) =>
        r.fx.push({ kind, x, y, color, big, t0: now, seed: Math.random() * 1000 });

      // score, combo, catchphrases
      if (r.score) {
        for (const cue of updateScore(r.score, s, s.events, now, Math.min(dt, 0.05), pal.edge)) {
          playSound(cue.sound);
          r.flash = { t0: now, color: cue.level === 3 ? C.star : pal.edge, a: cue.flash };
          r.shake = { t0: now, amp: cue.shake };
          if (cue.level >= 2) {
            spawn('burst', s.player.x, s.player.y, cue.level === 3 ? C.star : pal.edge, true);
            spawn('sparks', s.player.x, s.player.y, cue.level === 3 ? C.star : '#ffffff', true);
          }
        }
      }

      // react to what happened this frame: sounds, flashes, sparks
      for (const e of s.events) {
        switch (e.type) {
          case 'slide':
            playSound('zap');
            spawn('burst', e.x, e.y, pal.edge);
            r.bolt = { fx: e.x, fy: e.y, tx: e.x, ty: e.y, end: null };
            r.flash = { t0: now, color: pal.edge, a: 0.16 };
            break;
          case 'bump':
            playSound('bump');
            spawn('sparks', e.x + (e.dir?.dx ?? 0) * 0.45, e.y + (e.dir?.dy ?? 0) * 0.45, pal.edge);
            if (r.bolt) r.bolt.end = now;
            r.shake = { t0: now, amp: 3 };
            break;
          case 'dot': playSound('dot'); break;
          case 'cube': playSound('cube'); spawn('sparks', e.x, e.y, C.spike); r.shake = { t0: now, amp: 5 }; break;
          case 'star': playSound('star'); spawn('sparks', e.x, e.y, C.star); spawn('burst', e.x, e.y, C.star); break;
          case 'coin': playSound('coin'); spawn('sparks', e.x, e.y, C.coin); break;
          case 'die':
            playSound('die');
            spawn('burst', e.x, e.y, '#ffffff', true);
            spawn('sparks', e.x, e.y, pal.edge, true);
            if (r.bolt) r.bolt.end = now;
            r.flash = { t0: now, color: '#ffffff', a: 0.7 };
            r.shake = { t0: now, amp: 12 };
            break;
          case 'win':
            playSound('win');
            spawn('burst', e.x, e.y, pal.edge, true);
            spawn('sparks', e.x, e.y, pal.edge, true);
            if (r.bolt) r.bolt.end = now;
            r.flash = { t0: now, color: pal.edge, a: 0.45 };
            break;
        }
      }
      s.events.length = 0;
      if (r.bolt && r.bolt.end === null && s.player.dir) {
        const p = moverPos(s.player);
        r.bolt.tx = p.x;
        r.bolt.ty = p.y;
      }
      if (r.bolt?.end != null && now - r.bolt.end > BOLT_FADE) r.bolt = null;
      r.fx = r.fx.filter((f) => now - f.t0 < FX_LIFE[f.kind]);
      // follow camera: damped lerp toward the target (frame-rate independent)
      if (r.view.w > 0 && r.size > 0) {
        const tg = camTarget(s, r.size, r.view.w, r.view.h);
        const c = r.cam;
        if (c.snap) { c.x = tg.x; c.y = tg.y; c.snap = false; }
        else {
          const k = 1 - Math.exp(-CAM_STIFFNESS * dt);
          c.x += (tg.x - c.x) * k;
          c.y += (tg.y - c.y) * k;
        }
      }
      if (s.status !== 'playing' && !r.reported) {
        r.reported = true;
        r.overAt = now;
        if (r.world) onEndlessOver?.(s.endless!.height, s.coins, Math.round(r.score!.score));
        else if (s.status === 'won') onWin(index, s.stars, s.coins);
      }
      setFrame(snapshot(r));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [index, onWin, onEndlessOver]);

  // swipe input: one swipe per touch, fired as soon as the finger has moved far enough
  const touch = useRef({ x: 0, y: 0, fired: false });

  // keyboard (web / simulator)
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const map: Record<string, Dir> = {
      ArrowUp: DIRS.up, ArrowDown: DIRS.down, ArrowLeft: DIRS.left, ArrowRight: DIRS.right,
      w: DIRS.up, s: DIRS.down, a: DIRS.left, d: DIRS.right,
    };
    const onKey = (e: KeyboardEvent) => {
      if (map[e.key]) { e.preventDefault(); swipe(rt.current.s, map[e.key]); }
      if (e.key === 'r') restart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [restart]);

  const s = frame.s;
  const status = s.status;
  const dotPct = s.totalDots ? s.dots / s.totalDots : 1;
  const hasNext = index + 1 < LEVELS.length;
  const en = s.endless;
  // endless: only the rows on screen are drawn, in bands so the walls re-render rarely
  let rows: [number, number] | undefined;
  if (en && size > 0) {
    const top = Math.floor(Math.floor(frame.camY / size - 2) / BAND) * BAND;
    rows = [top, top + Math.ceil(frame.viewH / size / BAND) * BAND + BAND * 2];
  }
  // how close the serpent is: 0 = far behind, 1 = on your tail
  const surge = en && s.time >= en.serpent.wake ? Math.max(0, Math.min(1, 1 - (en.path.length - 1 - en.serpent.h - 2) / 24)) : 0;
  const height = en?.height ?? 0;
  const sc = frame.score;
  const finalScore = Math.round(sc?.score ?? 0);
  const runBest = sc?.best ?? bestScore; // the high score when this run started
  const isBest = finalScore > runBest && finalScore > 0;

  return (
    <View style={[styles.root, NO_BROWSER_GESTURES, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.hud}>
        <Pressable onPress={onExit} style={[styles.hudBtn, { borderColor: pal.edge, boxShadow: `0 0 8px ${pal.edge}` }]} hitSlop={10}>
          <Text style={[styles.hudBtnText, { color: pal.edge }]}>‹</Text>
        </Pressable>
        {en ? (
          <>
            <ScoreCounter shown={sc!.shown} popAge={sc!.popAge} beaten={sc!.beaten} accent={pal.edge} clock={frame.clock} height={height} />
            <ComboBadge combo={sc!.combo} since={sc!.comboSince} clock={frame.clock} accent={pal.edge} />
          </>
        ) : (
          <>
            <View style={{ alignItems: 'center' }}>
              <Text style={styles.levelNum}>STAGE {index + 1}</Text>
              <Text style={[styles.levelName, { textShadowColor: pal.edge, textShadowRadius: 10 }]}>{def.name.toUpperCase()}</Text>
            </View>
            <View style={styles.hudRight}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={{ width: 18, height: 18 }}>
                  <Star cx={9} cy={9} size={22} color={i < s.stars ? C.star : '#26384a'} />
                </View>
              ))}
            </View>
          </>
        )}
      </View>

      <View
        style={styles.boardWrap}
        onLayout={(e) => {
          rt.current.view = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
          rt.current.cam.snap = true;
        }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, fired: false };
        }}
        onResponderMove={(e) => {
          const t = touch.current;
          if (t.fired) return;
          const dx = e.nativeEvent.pageX - t.x, dy = e.nativeEvent.pageY - t.y;
          const ax = Math.abs(dx), ay = Math.abs(dy);
          if (Math.max(ax, ay) < 18) return;
          t.fired = true;
          swipe(rt.current.s, ax > ay ? (dx > 0 ? DIRS.right : DIRS.left) : dy > 0 ? DIRS.down : DIRS.up);
        }}
      >
        <View style={[{ position: 'absolute', left: 0, top: 0, transform: [{ translateX: -frame.camX }, { translateY: -frame.camY }] }, GPU_LAYER]}>
          <Board s={s} size={size} pal={pal} clock={frame.clock} fx={frame.fx} bolt={frame.bolt} seed={frame.seed} rows={rows} rock={!!en} tilesVersion={frame.tilesVersion} />
          {sc && <Popups popups={sc.popups} clock={frame.clock} size={size} />}
        </View>
        {surge > 0.05 && status === 'playing' && (
          // red glow rising from the bottom edge as the serpent closes in
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 26, backgroundColor: C.spike, opacity: surge * (0.35 + 0.25 * Math.sin(frame.clock * (8 + surge * 10))), boxShadow: `0 0 60px 30px ${C.spike}` }} />
        )}
        {frame.banner && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'flex-start', paddingTop: 40 }]}>
            <Text style={[styles.banner, { color: pal.edge, textShadowColor: pal.edge, opacity: Math.min(1, (2 - frame.banner.age) / 0.4), transform: [{ scale: 1 + Math.max(0, 0.25 - frame.banner.age) }] }]}>{frame.banner.text}</Text>
          </View>
        )}
        {sc?.hype && status === 'playing' && <Catchphrase hype={sc.hype} clock={frame.clock} accent={pal.edge} />}
        {frame.flashA > 0.01 && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: frame.flashColor, opacity: frame.flashA }]} />}
      </View>

      {en ? (
        <View style={[styles.progressBar, { flexDirection: 'row', alignItems: 'center' }]}>
          <View style={[styles.progressFill, { backgroundColor: C.spike, width: `${surge * 100}%`, boxShadow: `0 0 10px ${C.spike}` }]} />
        </View>
      ) : (
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { backgroundColor: pal.dot, width: `${dotPct * 100}%` }]} />
        </View>
      )}

      {en && status !== 'playing' && (
        <Overlay color={pal.edge}>
          <Text style={[styles.title, { color: C.spike }]}>{en.killer === 'serpent' ? 'CAUGHT!' : status === 'won' ? 'SUMMIT!' : 'ZAPPED!'}</Text>
          <Text style={styles.sub}>{en.killer === 'serpent' ? 'THE SURGE GOT YOU' : en.killer === 'wisp' ? 'A WISP GOT YOU' : ''}</Text>
          <FinalScore score={finalScore} age={Math.max(0, frame.overAge - 0.3)} isBest={isBest} clock={frame.clock} />
          <Text style={styles.sub}>{height} M{height > bestHeight && bestHeight > 0 ? '  (HIGHEST YET!)' : ''}   •   {s.dots} dots{s.coins ? `   •   +${s.coins} coin${s.coins > 1 ? 's' : ''}` : ''}</Text>
          <Text style={[styles.sub, { color: C.dim }]}>{isBest ? (runBest ? `PREVIOUS BEST ${fmt(runBest)}` : 'FIRST RUN!') : `HIGH SCORE ${fmt(runBest)}`}</Text>
          <Btn label="CLIMB AGAIN" color={C.player} onPress={restart} />
          <Btn label="MENU" color={C.panel} outline onPress={onExit} />
        </Overlay>
      )}

      {!en && status === 'dead' && (
        <Overlay color={pal.edge}>
          <Text style={[styles.title, { color: C.spike }]}>ZAPPED!</Text>
          <Text style={styles.sub}>Dots {Math.round(dotPct * 100)}%</Text>
          <Btn label="TRY AGAIN" color={C.player} onPress={restart} />
          <Btn label="STAGES" color={C.panel} outline onPress={onExit} />
        </Overlay>
      )}

      {!en && status === 'won' && (
        <Overlay color={pal.edge}>
          <Text style={styles.sub}>STAGE {index + 1}</Text>
          <Text style={[styles.title, { color: C.exit }]}>CLEAR!</Text>
          <View style={{ flexDirection: 'row', gap: 14, marginVertical: 14 }}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={{ width: 44, height: 44 }}>
                <Star cx={22} cy={22} size={54} color={i < s.stars ? C.star : '#26384a'} />
              </View>
            ))}
          </View>
          <Text style={styles.sub}>DOTS COLLECTED</Text>
          <View style={[styles.progressBar, { width: 220, marginBottom: 6 }]}>
            <View style={[styles.progressFill, { backgroundColor: pal.dot, width: `${dotPct * 100}%` }]} />
          </View>
          <Text style={styles.sub}>{s.dots}/{s.totalDots}{s.coins ? `   •   +${s.coins} coin${s.coins > 1 ? 's' : ''}` : ''}</Text>
          {hasNext && <Btn label="NEXT STAGE" color={C.exit} onPress={onNext} />}
          <Btn label="REPLAY" color={C.panel} outline onPress={restart} />
          <Btn label="STAGES" color={C.panel} outline onPress={onExit} />
        </Overlay>
      )}
    </View>
  );
}

function Overlay({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <View style={styles.overlay}>
      <View style={[styles.card, { borderColor: color, boxShadow: `0 0 24px ${color}` }]}>{children}</View>
    </View>
  );
}

export function Btn({ label, color, onPress, outline }: { label: string; color: string; onPress: () => void; outline?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: outline ? 'transparent' : color, borderColor: outline ? C.wallEdge : color, transform: [{ translateY: pressed ? 2 : 0 }] },
      ]}
    >
      <Text style={[styles.btnText, { color: outline ? C.wallEdge : C.bg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  hud: { height: HUD_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  hudBtn: { width: 40, height: 40, borderWidth: 2, borderColor: C.wallEdge, alignItems: 'center', justifyContent: 'center' },
  hudBtnText: { color: C.wallEdge, fontSize: 28, fontWeight: '900', marginTop: -4 },
  hudRight: { flexDirection: 'row', gap: 6, width: 70, justifyContent: 'flex-end' },
  levelNum: { color: C.dim, fontSize: 11, fontWeight: '800', letterSpacing: 3 },
  levelName: { color: C.text, fontSize: 16, fontWeight: '900', letterSpacing: 2 },
  boardWrap: { flex: 1, overflow: 'hidden' },
  progressBar: { height: 8, marginHorizontal: 24, marginBottom: 12, backgroundColor: '#16263a', overflow: 'hidden', alignSelf: 'stretch' },
  progressFill: { height: '100%', backgroundColor: C.dot },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: C.panel, borderWidth: 3, borderColor: C.wallEdge, padding: 24, alignItems: 'center', minWidth: 280 },
  title: { fontSize: 40, fontWeight: '900', letterSpacing: 4 },
  bigNum: { color: C.text, fontSize: 48, fontWeight: '900', letterSpacing: 2, textShadowRadius: 16, marginVertical: 6 },
  banner: { fontSize: 22, fontWeight: '900', letterSpacing: 4, textShadowRadius: 14, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 14, paddingVertical: 6 },
  hudCount: { color: C.text, fontSize: 16, fontWeight: '900' },
  sub: { color: C.text, fontSize: 13, fontWeight: '800', letterSpacing: 2, marginVertical: 2 },
  btn: { marginTop: 12, borderWidth: 3, paddingVertical: 12, alignSelf: 'stretch', alignItems: 'center' },
  btnText: { fontSize: 16, fontWeight: '900', letterSpacing: 3 },
});
