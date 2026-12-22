import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, Pressable, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Award, Totals, NO_TOTALS, addRun, dailySeed, newAwards } from './awards';
import { Beacon, Berry, LaserBeam, Star, Stasis } from './Art';
import { isCalm } from './calm';
import { Cause, DIRS, Dir, FLOOD_START, PIT_HEAL, inStasis, laserState, stasisLeft, GameState, burstWarning, bursting, isPad, isWall, MAX_FRAME, SERPENT_WAKE, guideLeft, guiding, moverPos, parseLevel, shieldLeft, shielded, step, swipe } from './engine';
import { Stop, guideRoute } from './guide';
import { World, WORLD_W, chunkOfRow, chunkTop, growWorld, newWorld } from './endless';
import { BOLT_FADE, Bolt, Card, FX_LIFE, Frame, Fx, surgeOf } from './frame';
import GameBoard, { BoardHandle } from './GameBoard';
import { BEACON_COLOR, FRUIT_COLOR, Score, fmt, newScore, updateScore } from './hype';
import { ComboBadge, FinalScore, ScoreCounter } from './HypeFx';
import { LEVELS } from './levels';
import { buzz } from './haptics';
import { Mission, MissionState, RunStats, missionsFor, recordRun } from './missions';
import { resumeMusic, setIntensity, startMusic, stopMusic } from './music';
import { REVIVE_COST, SKINS, Skin, runEarnings } from './skins';
import { playSound } from './sound';
import { ZONE_CHUNKS, modTitle, modsOf, zoneName } from './zones';
import { C, paletteFor } from './theme';

export type Settings = { sound: boolean; music: boolean; haptics: boolean; calm: boolean };
type Props = {
  index: number;
  endless?: boolean; // the endless climb instead of a stage
  bestHeight?: number;
  bestScore?: number;
  onExit: () => void;
  onWin: (index: number, stars: number, coins: number) => void;
  onNext: () => void;
  onEndlessOver?: (stats: RunStats) => void;
  // endless extras
  skin?: Skin;
  seen?: string[]; // tips already shown
  onSeen?: (key: string) => void;
  wallet?: number; // coins to spend on a revive
  onSpend?: (coins: number) => void;
  missions?: MissionState;
  settings?: Settings;
  onSetting?: (key: keyof Settings) => void;
  day?: string; // the Daily Climb: that day's maze, the same every try
  totals?: Totals; // lifetime totals, to see which awards a run earns
  durations?: { fruit: number; beacon: number; stasis: number }; // power-up seconds, with shop upgrades
};

// Where people can play: shown in the share message.
export const SHARE_URL = 'https://claude.ai/artifact/N54Cx5WGVbYUkJbC8jn79m';
const COUNT_STEP = 0.45; // seconds per number of the 3-2-1 after a pause
const REVIVE_WAIT = 5; // seconds to decide on a revive

// First-run tutorial: a hint for each step, shown until the condition moves it on
const TIPS = [
  { text: 'SWIPE TO SLIDE', sub: 'SWIPE ANYWHERE ON THE SCREEN' }, // the way to swipe is added on
  { text: 'YOU SLIDE UNTIL YOU HIT A WALL', sub: 'NOW SWIPE ANOTHER WAY' },
  { text: 'KEEP CLIMBING!', sub: 'EAT DOTS · DODGE SPIKES' },
  { text: 'THE SURGE IS AWAKE!', sub: 'IT FOLLOWS YOUR TRAIL · DON\'T STOP' },
];
type Seconds = { fruit: number; beacon: number; stasis: number };
const CARDS: Record<Card, { kind: string; title: string; text: (t: Seconds) => string; sub: string; color: string }> = {
  fruit: { kind: 'NEW POWER-UP!', title: 'VOLT BERRY', text: (t) => `EAT IT TO BE IMMORTAL FOR ${t.fruit} SECONDS`, sub: 'SLIDE THROUGH SPIKES · SMASH DRONES & WISPS · THE SURGE CAN\'T BITE', color: FRUIT_COLOR },
  beacon: { kind: 'NEW POWER-UP!', title: 'PATH BEACON', text: (t) => `EAT IT TO SEE THE WAY UP FOR ${t.beacon} SECONDS`, sub: 'FOLLOW THE GLOWING ARROWS', color: BEACON_COLOR },
  stasis: { kind: 'NEW POWER-UP!', title: 'STASIS CELL', text: (t) => `EAT IT TO FREEZE THE SURGE FOR ${t.stasis} SECONDS`, sub: 'DRONES, WISPS AND LASERS STOP TOO', color: C.stasis },
  crumble: { kind: 'WATCH OUT!', title: 'CRUMBLING FLOOR', text: () => 'IT FALLS AWAY AFTER YOU CROSS IT', sub: 'DON\'T GO STRAIGHT BACK · IT GROWS BACK AFTER A WHILE', color: C.coin },
  pad: { kind: 'SOMETHING NEW!', title: 'BOUNCE PAD', text: () => 'IT FLINGS YOU THE WAY IT POINTS', sub: 'USE IT TO TURN CORNERS WITHOUT STOPPING', color: '#38e8ff' },
  laser: { kind: 'WATCH OUT!', title: 'WALL LASER', text: () => 'IT CHARGES, THEN FIRES DOWN THE LINE', sub: 'NEVER REST IN THE THIN RED LINE', color: C.laser },
};

// what to say about each way to go
const DEATHS: Record<Cause, { title: string; what: string; tip: string }> = {
  serpent: { title: 'CAUGHT!', what: 'THE SURGE GOT YOU', tip: 'IT FOLLOWS YOUR TRAIL: DETOURS SLOW IT DOWN TOO' },
  flood: { title: 'SWALLOWED!', what: 'THE FLOOD GOT YOU', tip: 'IN A FLOOD ONLY HEIGHT COUNTS: SKIP THE DOTS' },
  wisp: { title: 'ZAPPED!', what: 'A WISP GOT YOU', tip: 'WISPS ARE SLOW: KEEP MOVING AND THEY FADE' },
  drone: { title: 'ZAPPED!', what: 'A DRONE GOT YOU', tip: 'WATCH ITS RHYTHM, SLIDE AS IT LEAVES' },
  laser: { title: 'FRIED!', what: 'A LASER GOT YOU', tip: 'A FLICKERING LINE MEANS IT\'S ABOUT TO FIRE' },
  spike: { title: 'SPIKED!', what: 'YOU SLID INTO SPIKES', tip: 'LOOK WHERE A SLIDE ENDS BEFORE YOU SWIPE' },
  pulse: { title: 'SPIKED!', what: 'PULSE SPIKES LIT UP', tip: 'CROSS PULSE SPIKES WHILE THEY\'RE DARK' },
  cube: { title: 'SPIKED!', what: 'A SPIKE CUBE GOT YOU', tip: 'REST BESIDE A CUBE FOR ONLY A MOMENT' },
  pit: { title: 'YOU FELL!', what: 'THE FLOOR WAS GONE', tip: `CRUMBLING FLOOR GROWS BACK AFTER ${PIT_HEAL} SECONDS` },
};

const HUD_H = 56;

// In a phone browser, swiping up or down normally scrolls the page, hides the address
// bar or pulls to refresh, and the browser cancels the touch before the game sees the
// swipe. touch-action: none hands every swipe on the game screen to the game instead.
const NO_BROWSER_GESTURES = (Platform.OS === 'web' ? { touchAction: 'none', overscrollBehavior: 'none' } : null) as object | null;
const TILES_ACROSS = 9; // tile size = screen width / 9
const MAX_BASIS_W = 560; // on wide desktop windows, size tiles as if the screen were this wide
const CAM_STIFFNESS = 7; // higher = camera catches up faster
const CAM_LEAD = 1.6; // tiles to look ahead in the slide direction
const ENDLESS_EYE = 0.62; // endless: keep the player this far down the screen, to see the climb ahead
const HUD_EVERY = 1 / 20; // phones: seconds between updates of the score and bars (the maze draws every frame)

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
  guide: { route: Stop[]; at: string } | null; // Path Beacon trail, and where it was worked out from
  hot: boolean; // a laser on screen is firing
  resume: number; // seconds of countdown left before play goes on after a pause
  day?: string;
  bestLine: number; // best height before this run, drawn as a line across the maze
  dark: number; // how dark the maze is now, easing toward the zone's setting
  paused: boolean;
  card: Card | null; // a power-up being explained (the game waits)
  tip: { i: number; t0: number; dir: 'UP' | 'LEFT' | 'RIGHT' | 'DOWN' } | null; // first-run tutorial step, and the open way to swipe first
  phase: 'playing' | 'revive' | 'over';
  reviveAt: number;
  revived: boolean;
  skin: Skin;
  result: { earned: number; done: Mission[]; awards: Award[] } | null;
  shownCards: string[];
};

function makeRuntime(def: (typeof LEVELS)[number], endlessSeed: number | null, bestScore = 0, skin: Skin = SKINS[0], tutorial = false, dur?: Seconds, bestLine = 0): Runtime {
  const world = endlessSeed === null ? null : newWorld(endlessSeed);
  if (world && dur) { world.s.shieldTime = dur.fruit; world.s.guideTime = dur.beacon; world.s.stasisTime = dur.stasis; }
  if (world && tutorial) world.s.endless!.serpent.wake = 1e9; // the Surge waits until you've made your first move
  return {
    s: world ? world.s : parseLevel(def), reported: false, cam: { x: 0, y: 0, snap: true }, view: { w: 0, h: 0 }, size: 0,
    clock: 0, fx: [], bolt: null, flash: { t0: -9, color: '#fff', a: 0 }, shake: { t0: -9, amp: 0 }, frame: 0,
    world, zone: 0, banner: world && !tutorial ? { text: 'OUTRUN THE SURGE', t0: 0 } : null,
    score: world ? newScore(bestScore) : null, overAt: -1, guide: null,
    dark: 0, hot: false, resume: 0, bestLine: 0, paused: false, card: null, tip: tutorial && world ? { i: 0, t0: 0, dir: firstWay(world.s) } : null, phase: 'playing', reviveAt: 0, revived: false, skin, result: null, shownCards: [],
  };
}

// the first open way from the start, for the first tip (up if it can be)
function firstWay(s: GameState) {
  const ways = [['UP', DIRS.up], ['LEFT', DIRS.left], ['RIGHT', DIRS.right], ['DOWN', DIRS.down]] as const;
  const p = s.player;
  return (ways.find(([, d]) => !isWall(s, p.x + d.dx, p.y + d.dy)) ?? ways[0])[0];
}

const seedFor = (day?: string) => (day ? dailySeed(day) : 1 + Math.floor(Math.random() * 1e9));

function snapshot(rt: Runtime): Frame {
  const sinceShake = rt.clock - rt.shake.t0;
  const amp = rt.shake.amp * (isCalm() ? 0.25 : 1) * Math.exp(-sinceShake * 14);
  const jx = amp > 0.3 ? (Math.random() * 2 - 1) * amp : 0;
  const jy = amp > 0.3 ? (Math.random() * 2 - 1) * amp : 0;
  return {
    s: rt.s,
    camX: rt.cam.x - jx,
    camY: rt.cam.y - jy,
    clock: rt.clock,
    fx: [...rt.fx],
    bolt: rt.bolt ? { ...rt.bolt } : null,
    flashA: rt.flash.a * (isCalm() ? 0.12 : 1) * Math.max(0, 1 - (rt.clock - rt.flash.t0) / 0.14),
    flashColor: rt.flash.color,
    seed: rt.frame,
    viewH: rt.view.h,
    zone: rt.zone,
    tilesVersion: rt.world?.chunks ?? 0,
    banner: rt.banner && rt.clock - rt.banner.t0 < 2 ? { text: rt.banner.text, age: rt.clock - rt.banner.t0 } : null,
    score: rt.score ? { ...rt.score, popups: [...rt.score.popups], comboSince: rt.clock - rt.score.comboT, popAge: rt.clock - rt.score.pop } : null,
    overAge: rt.overAt < 0 ? -1 : rt.clock - rt.overAt,
    guide: rt.guide?.route ?? null,
    skin: rt.skin,
    dark: rt.dark,
    best: rt.world && rt.bestLine >= 20 ? { y: rt.s.endless!.startY - rt.bestLine, h: rt.bestLine } : null,
    ui: { paused: rt.paused, card: rt.card, tip: rt.tip ? { ...rt.tip } : null, phase: rt.phase, reviveAt: rt.reviveAt, result: rt.result, count: Math.ceil(rt.resume / COUNT_STEP) },
  };
}

export default function GameScreen(props: Props) {
  const { index, endless = false, bestHeight = 0, bestScore = 0, onExit, onNext, skin = SKINS[0], settings, onSetting } = props;
  const def = LEVELS[index];
  // the latest props, for the game loop and handlers (which are set up once)
  const live = useRef(props);
  useEffect(() => { live.current = props; });
  const tutorialFor = () => endless && !(live.current.seen ?? []).includes('tutorial');
  const [initial] = useState(() => makeRuntime(def, endless ? seedFor(props.day) : null, bestScore, skin, endless && !(props.seen ?? []).includes('tutorial'), props.durations, bestHeight));
  const [copied, setCopied] = useState(false);
  const rt = useRef<Runtime>(initial);
  // browser tests (scripts/web-check.cjs) reach the running game through this; normal builds leave it out
  useEffect(() => { if (process.env.EXPO_PUBLIC_TEST) (globalThis as { __run?: unknown }).__run = rt; });
  const board = useRef<BoardHandle>(null);
  const [frame, setFrame] = useState<Frame>(() => snapshot(initial));
  const pal = endless ? paletteFor(frame.zone) : paletteFor(index);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = Math.floor(Math.min(width, MAX_BASIS_W) / (endless ? WORLD_W : TILES_ACROSS));

  const restart = useCallback(() => {
    const r = rt.current;
    Object.assign(r, makeRuntime(def, endless ? seedFor(live.current.day) : null, bestScore, skin, tutorialFor(), live.current.durations, bestHeight), { view: r.view, size: r.size });
    setCopied(false);
    if (endless) startMusic();
    setFrame(snapshot(r));
  }, [def, endless, bestScore, bestHeight, skin]); // eslint-disable-line react-hooks/exhaustive-deps

  // music plays during the endless climb
  useEffect(() => {
    if (!endless) return;
    startMusic();
    return () => stopMusic();
  }, [endless]);

  const setPaused = useCallback((v: boolean) => {
    const r = rt.current;
    if (r.phase !== 'playing' || r.paused === v || !r.world) return;
    r.paused = v;
    r.resume = v ? 0 : 3 * COUNT_STEP; // 3-2-1 before it moves again
    if (v) stopMusic(); else resumeMusic();
    setFrame(snapshot(r));
  }, []);

  // going to another app pauses the climb
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st !== 'active') setPaused(true); });
    return () => sub.remove();
  }, [setPaused]);

  const dismissCard = useCallback(() => {
    const r = rt.current;
    if (!r.card) return;
    r.card = null;
    setFrame(snapshot(r));
  }, []);

  // the run is over for good: pay out, update missions
  const finish = useCallback((r: Runtime) => {
    r.phase = 'over';
    r.reported = true;
    r.overAt = r.clock;
    stopMusic();
    const s = r.s;
    if (r.world) {
      const sc = r.score!, L = live.current;
      const stats: RunStats = { height: s.endless!.height, score: Math.round(sc.score), dots: s.dots, fruits: sc.fruits, beacons: sc.beacons, smashes: sc.smashes, stasis: sc.stasis, nears: sc.nears, floods: s.endless!.floods, bonus: s.endless!.bonus, maxCombo: sc.maxCombo, coins: s.coins };
      r.result = { earned: runEarnings(stats.coins, stats.height) + stats.bonus, done: recordRun(missionsFor(L.missions), stats).done, awards: newAwards(L.totals ?? NO_TOTALS, addRun(L.totals, stats, false)) };
      if (r.tip && r.tip.i >= 1) L.onSeen?.('tutorial');
      L.onEndlessOver?.(stats);
    } else if (s.status === 'won') live.current.onWin(index, s.stars, s.coins);
  }, [index]);

  // leaving mid-run still banks the score, coins and missions
  const quit = useCallback(() => {
    const r = rt.current;
    if (r.world && r.phase !== 'over') finish(r);
    onExit();
  }, [finish, onExit]);

  // Android's back button: pause, then leave
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const r = rt.current;
      if (r.world && r.phase === 'playing' && !r.paused) { if (r.card) dismissCard(); else setPaused(true); } else quit();
      return true;
    });
    return () => sub.remove();
  }, [quit, setPaused, dismissCard]);

  const revive = useCallback(() => {
    const r = rt.current, s = r.s, e = s.endless;
    if (r.phase !== 'revive' || !e) return;
    live.current.onSpend?.(REVIVE_COST);
    r.revived = true;
    r.phase = 'playing';
    r.overAt = -1;
    s.status = 'playing';
    s.player.dir = null; s.player.t = 0; s.queued = null;
    s.shieldUntil = s.time + 3; // a moment of immortality to get away
    s.cause = null;
    for (const p of s.pits) s.tiles[p.y][p.x] = 'crumble'; // solid ground again
    s.pits = [];
    if (e.flood) e.flood.y = s.player.y + FLOOD_START;
    e.serpent.h = Math.min(e.serpent.h, e.path.length - 1) - 14;
    e.wisps = [];
    r.banner = { text: 'REVIVED!', t0: r.clock };
    r.flash = { t0: r.clock, color: FRUIT_COLOR, a: 0.5 };
    playSound('power');
    buzz('power');
    startMusic();
    setFrame(snapshot(r));
  }, []);

  const decline = useCallback(() => {
    const r = rt.current;
    if (r.phase !== 'revive') return;
    finish(r);
    setFrame(snapshot(r));
  }, [finish]);

  useEffect(() => {
    rt.current.size = size;
    rt.current.cam.snap = true;
  }, [size]);

  // game loop
  useEffect(() => {
    let raf = 0;
    let last = 0;
    let hudAt = -1, hudRun: GameState | null = null, hudStatus = '';
    const loop = (t: number) => {
      const r = rt.current;
      if (r.paused || r.card) { last = t; raf = requestAnimationFrame(loop); return; } // waiting for the player
      const dt = last ? Math.min((t - last) / 1000, MAX_FRAME) : 0;
      last = t;
      if (r.resume > 0) { // 3-2-1 after a pause
        const n = Math.ceil(r.resume / COUNT_STEP);
        r.resume = Math.max(0, r.resume - dt);
        if (Math.ceil(r.resume / COUNT_STEP) !== n) { if (r.resume > 0) playSound('dot'); setFrame(snapshot(r)); }
        raf = requestAnimationFrame(loop);
        return;
      }
      const s = r.s;
      const wasAsleep = !!s.endless && s.time < s.endless.serpent.wake;
      step(s, dt);
      r.clock += dt;
      r.frame++;
      const now = r.clock;
      const pal = r.world ? paletteFor(r.zone) : paletteFor(index);
      if (r.world) {
        growWorld(r.world);
        const zone = Math.floor(chunkOfRow(s.player.y) / ZONE_CHUNKS);
        if (zone > r.zone) {
          r.zone = zone;
          const np = paletteFor(zone);
          r.flash = { t0: now, color: np.edge, a: 0.35 };
          const twist = modTitle(modsOf(zone));
          if (twist) r.score?.queue.push({ text: twist.text, sub: `ZONE ${zone + 1} · ${twist.sub}`, level: 2 });
          else r.score?.queue.push({ text: `ZONE ${zone + 1}`, sub: zoneName(zone), level: 1 });
          playSound('star');
        }
        // dark zones: the maze fades out and back in (and is lit again once the run is over)
        const darkTo = s.status === 'playing' && modsOf(r.zone).dark ? 1 : 0;
        r.dark += Math.sign(darkTo - r.dark) * Math.min(Math.abs(darkTo - r.dark), dt * 1.2);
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
        for (const cue of updateScore(r.score, s, s.events, now, dt, pal.edge)) {
          playSound(cue.sound);
          const col = cue.sound === 'power' ? FRUIT_COLOR : cue.sound === 'reveal' ? BEACON_COLOR : cue.sound === 'freeze' ? C.stasis : cue.sound === 'surge' ? C.spike : cue.level === 3 ? C.star : pal.edge;
          r.flash = { t0: now, color: col, a: cue.flash };
          r.shake = { t0: now, amp: cue.shake };
          if (cue.level >= 2) {
            buzz(cue.sound !== 'win' && cue.sound !== 'star' ? 'power' : 'milestone');
            spawn('burst', s.player.x, s.player.y, col, true);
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
            buzz('bump');
            break;
          case 'dot': playSound('dot'); break;
          case 'cube': playSound('cube'); spawn('sparks', e.x, e.y, C.spike); r.shake = { t0: now, amp: 5 }; break;
          case 'star': playSound('star'); spawn('sparks', e.x, e.y, C.star); spawn('burst', e.x, e.y, C.star); break;
          case 'coin': playSound('coin'); spawn('sparks', e.x, e.y, C.coin); break;
          case 'fruit': spawn('sparks', e.x, e.y, FRUIT_COLOR, true); break;
          case 'beacon': spawn('sparks', e.x, e.y, BEACON_COLOR, true); break;
          case 'stasis': spawn('sparks', e.x, e.y, C.stasis, true); break;
          case 'unstasis': playSound('unshield'); r.banner = { text: 'THAWED', t0: now }; break;
          case 'pad':
            playSound('pad');
            spawn('sparks', e.x, e.y, '#38e8ff');
            break;
          case 'crumble':
            playSound('crumble');
            spawn('sparks', e.x, e.y, '#ffb347');
            break;
          case 'surge':
            playSound('surge');
            buzz('smash');
            r.banner = { text: 'SURGE SPRINT!', t0: now };
            r.flash = { t0: now, color: C.spike, a: 0.35 };
            r.shake = { t0: now, amp: 5 };
            break;
          case 'unguide': playSound('unshield'); r.banner = { text: 'PATH FADES', t0: now }; break; // sound and flash come from the score cue
          case 'smash':
            playSound('smash');
            spawn('burst', e.x, e.y, FRUIT_COLOR, true);
            spawn('sparks', e.x, e.y, '#ffffff', true);
            r.shake = { t0: now, amp: 7 };
            buzz('smash');
            break;
          case 'unshield':
            playSound('unshield');
            spawn('burst', e.x, e.y, FRUIT_COLOR);
            r.banner = { text: 'POWER OUT', t0: now };
            break;
          case 'die':
            playSound('die');
            buzz('die');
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
      // first run: walk the player through the basics
      const tip = r.tip;
      if (tip && s.status === 'playing') {
        const slid = s.events.some((e) => e.type === 'slide'), bumped = s.events.some((e) => e.type === 'bump');
        if (tip.i === 0 && tip.t0 >= 0 && slid) { tip.t0 = -1; s.endless!.serpent.wake = s.time + SERPENT_WAKE + 2.5; } // hidden while sliding
        if (tip.i === 0 && tip.t0 < 0 && bumped) { tip.i = 1; tip.t0 = now; }
        else if (tip.i === 1 && now - tip.t0 > 2.5) { tip.i = 2; tip.t0 = now; }
        if (tip.i >= 1 && tip.i < 3 && s.time >= s.endless!.serpent.wake) { tip.i = 3; tip.t0 = now; }
        if (tip.i === 3 && now - tip.t0 > 3) { r.tip = null; live.current.onSeen?.('tutorial'); }
      }
      s.events.length = 0;
      if (s.lasers.length && r.size > 0 && s.status === 'playing') {
        const y0 = r.cam.y / r.size, y1 = y0 + r.view.h / r.size;
        const hot = !inStasis(s) && s.lasers.some((l) => l.y >= y0 && l.y <= y1 && laserState(s, l) === 2);
        if (hot && !r.hot) playSound('laser');
        r.hot = hot;
      }
      // the first time a power-up or a new hazard comes into view, stop and explain it
      if (r.world && r.frame % 6 === 0 && s.status === 'playing' && !(r.tip && r.tip.i === 0) && r.size > 0) {
        const seen = [...(live.current.seen ?? []), ...r.shownCards];
        const want = (Object.keys(CARDS) as Card[]).filter((k) => !seen.includes(k));
        if (want.length) {
          const y0 = Math.max(0, Math.floor(r.cam.y / r.size)), y1 = Math.min(s.rows - 1, Math.floor((r.cam.y + r.view.h) / r.size) - 1);
          for (let y = y0; y <= y1 && !r.card; y++) {
            for (let x = 0; x < s.cols; x++) {
              const p = s.pickups[y][x], tl = s.tiles[y][x];
              const k = p && (want as string[]).includes(p) ? (p as Card) : tl === 'crumble' && want.includes('crumble') ? 'crumble' : isPad(tl) && want.includes('pad') ? 'pad' : null;
              if (k) { r.card = k; break; }
            }
          }
          if (!r.card && want.includes('laser') && s.lasers.some((l) => l.y >= y0 + 1 && l.y <= y1)) r.card = 'laser';
          if (r.card) { r.shownCards.push(r.card); live.current.onSeen?.(r.card); }
        }
      }
      if (r.world) setIntensity(s.status === 'playing' ? Math.max(surgeOf(s), s.endless?.flood || bursting(s) || burstWarning(s) ? 1 : 0) : 0);
      // Path Beacon: work the route out again each time you come to a stop, or the maze grows
      if (r.world && guiding(s)) {
        const at = `${s.player.x},${s.player.y},${r.world.chunks}`;
        if (!s.player.dir && r.guide?.at !== at) r.guide = { route: guideRoute(s, chunkTop(r.world.chunks - 1)), at };
      } else r.guide = null;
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
      if (s.status !== 'playing' && r.phase === 'playing') {
        // a revive is on offer once a run, if you can afford it
        if (r.world && s.status === 'dead' && !r.revived && (live.current.wallet ?? 0) >= REVIVE_COST) { r.phase = 'revive'; r.reviveAt = now; stopMusic(); }
        else finish(r);
      }
      if (r.phase === 'revive' && now - r.reviveAt > REVIVE_WAIT) finish(r);
      const f = snapshot(r);
      board.current?.draw(f, r.world ? paletteFor(r.zone) : pal, r.size, r.view);
      // the rest of the screen is React: refresh it less often, or at once when a run starts or ends
      const due = now - hudAt >= HUD_EVERY || now < hudAt || hudRun !== s || hudStatus !== s.status || r.card !== null;
      if (due) { hudAt = now; hudRun = s; hudStatus = s.status; setFrame(f); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [index, finish]);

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
      const r = rt.current;
      if (e.key === 'Escape' || e.key === 'p') { setPaused(!r.paused); return; }
      if (r.card) { e.preventDefault(); dismissCard(); return; }
      if (r.paused || (r.resume > 0 && !map[e.key])) return;
      if (map[e.key]) { e.preventDefault(); swipe(r.s, map[e.key]); }
      if (e.key === 'r' && r.phase === 'over') restart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [restart, setPaused, dismissCard]);

  const share = useCallback(async () => {
    const r = rt.current;
    const msg = `I climbed ${r.s.endless?.height ?? 0} m and scored ${fmt(r.score?.score ?? 0)} in Glyph Dash${live.current.day ? `'s Daily Climb (${live.current.day}), same maze for everyone` : ''}! Can you outrun the Surge? ${SHARE_URL}`;
    try {
      if (Platform.OS !== 'web') { await Share.share({ message: msg }); return; }
      const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
      try {
        if (!nav.share) throw new Error('no share');
        await nav.share({ text: msg });
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return; // the player closed the share sheet
        await nav.clipboard.writeText(msg);
        setCopied(true);
      }
    } catch {}
  }, []);

  const s = frame.s;
  const status = s.status;
  const dotPct = s.totalDots ? s.dots / s.totalDots : 1;
  const hasNext = index + 1 < LEVELS.length;
  const en = s.endless;
  const surge = surgeOf(s);
  const height = en?.height ?? 0;
  const sc = frame.score;
  const finalScore = Math.round(sc?.score ?? 0);
  const runBest = sc?.best ?? bestScore; // the high score when this run started
  const isBest = finalScore > runBest && finalScore > 0;
  const ui = frame.ui!;
  const tip = ui.tip && ui.tip.t0 >= 0 && status === 'playing' ? TIPS[ui.tip.i] : null;
  const card = ui.card ? CARDS[ui.card] : null;
  const death = DEATHS[s.cause ?? 'spike'];
  const bars = en ? [
    shielded(s) && { label: 'IMMORTAL', left: shieldLeft(s), total: Math.max(s.shieldTime, shieldLeft(s)), color: FRUIT_COLOR },
    inStasis(s) && { label: 'FROZEN', left: stasisLeft(s), total: s.stasisTime, color: C.stasis },
    guiding(s) && { label: 'PATH', left: guideLeft(s), total: s.guideTime, color: BEACON_COLOR },
  ].filter((b) => !!b) : [];

  return (
    <View style={[styles.root, NO_BROWSER_GESTURES, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.hud}>
        {en ? (
          <Pressable onPress={() => setPaused(true)} style={[styles.hudBtn, { borderColor: pal.edge, boxShadow: `0 0 8px ${pal.edge}`, flexDirection: 'row', gap: 5 }]} hitSlop={10}>
            <View style={{ width: 5, height: 16, backgroundColor: pal.edge }} />
            <View style={{ width: 5, height: 16, backgroundColor: pal.edge }} />
          </Pressable>
        ) : (
          <Pressable onPress={onExit} style={[styles.hudBtn, { borderColor: pal.edge, boxShadow: `0 0 8px ${pal.edge}` }]} hitSlop={10}>
            <Text style={[styles.hudBtnText, { color: pal.edge }]}>‹</Text>
          </Pressable>
        )}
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
          const busy = !!rt.current.card;
          if (busy) dismissCard();
          touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, fired: busy };
        }}
        onResponderMove={(e) => {
          const t = touch.current;
          if (t.fired) return;
          const dx = e.nativeEvent.pageX - t.x, dy = e.nativeEvent.pageY - t.y;
          const ax = Math.abs(dx), ay = Math.abs(dy);
          if (Math.max(ax, ay) < 18) return;
          t.fired = true;
          if (rt.current.paused) return;
          swipe(rt.current.s, ax > ay ? (dx > 0 ? DIRS.right : DIRS.left) : dy > 0 ? DIRS.down : DIRS.up);
        }}
      >
        <GameBoard ref={board} frame={frame} size={size} pal={pal} />
        {bars.map((b, i) => <PowerBar key={b.label} {...b} left={Math.ceil(b.left * 10) / 10} blink={b.left < 2 && Math.floor(frame.clock * 8) % 2 === 0} row={i} />)}
        {en?.flood && status === 'playing' && <FloodMeter left={en.flood.goal - height} />}
        {ui.count > 0 && !ui.paused && <View style={styles.cardWrap} pointerEvents="none"><Text style={[styles.count, { textShadowColor: pal.edge }]}>{ui.count}</Text></View>}
        {tip && <Tip text={ui.tip!.i === 0 ? `SWIPE ${ui.tip!.dir} TO SLIDE` : tip.text} sub={tip.sub} way={ui.tip!.i === 0 ? ui.tip!.dir : null} clock={frame.clock} accent={pal.edge} />}
        {card && (
          <View style={styles.cardWrap} pointerEvents="none">
            <View style={[styles.card, { borderColor: card.color, boxShadow: `0 0 30px ${card.color}`, maxWidth: 330 }]}>
              <Text style={[styles.sub, { color: C.dim }]}>{card.kind}</Text>
              <View style={{ width: 90, height: 90 }}>
                <CardArt card={ui.card!} />
              </View>
              <Text style={[styles.cardTitle, { color: card.color, textShadowColor: card.color }]}>{card.title}</Text>
              <Text style={[styles.sub, { textAlign: 'center', marginTop: 6 }]}>{card.text({ fruit: s.shieldTime, beacon: s.guideTime, stasis: s.stasisTime })}</Text>
              <Text style={[styles.sub, { textAlign: 'center', color: C.dim, fontSize: 11 }]}>{card.sub}</Text>
              <Text style={[styles.sub, { marginTop: 14, opacity: 0.85 }]}>TAP TO GO</Text>
            </View>
          </View>
        )}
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

      {en && ui.paused && status === 'playing' && (
        <Overlay color={pal.edge}>
          <Text style={[styles.title, { color: pal.edge }]}>PAUSED</Text>
          <Btn label="RESUME" color={C.player} onPress={() => setPaused(false)} />
          {settings && onSetting && (
            <View style={{ alignSelf: 'stretch', marginTop: 6 }}>
              <Toggle label="SOUND" on={settings.sound} onPress={() => onSetting('sound')} />
              <Toggle label="MUSIC" on={settings.music} onPress={() => onSetting('music')} />
              <Toggle label="VIBRATION" on={settings.haptics} onPress={() => onSetting('haptics')} />
              <Toggle label="LESS FLASHING" on={settings.calm} onPress={() => onSetting('calm')} />
            </View>
          )}
          <Btn label="END RUN" color={C.panel} outline onPress={quit} />
        </Overlay>
      )}

      {en && ui.phase === 'revive' && (
        <Overlay color={FRUIT_COLOR}>
          <Text style={[styles.title, { color: C.spike }]}>{death.title}</Text>
          <Text style={styles.sub}>KEEP CLIMBING FROM HERE?</Text>
          <View style={[styles.progressBar, { width: 220, marginTop: 10, marginBottom: 0 }]}>
            <View style={[styles.progressFill, { backgroundColor: FRUIT_COLOR, width: `${Math.max(0, 1 - (frame.clock - ui.reviveAt) / REVIVE_WAIT) * 100}%` }]} />
          </View>
          <Btn label={`REVIVE  ·  ${REVIVE_COST} COINS`} color={FRUIT_COLOR} onPress={revive} />
          <Text style={[styles.sub, { color: C.dim, fontSize: 11 }]}>YOU HAVE {props.wallet ?? 0} COINS</Text>
          <Btn label="NO THANKS" color={C.panel} outline onPress={decline} />
        </Overlay>
      )}

      {en && ui.phase === 'over' && (
        <Overlay color={pal.edge}>
          <Text style={[styles.title, { color: C.spike }]}>{status === 'won' ? 'SUMMIT!' : death.title}</Text>
          <Text style={styles.sub}>{status === 'won' ? 'YOU BEAT THE WHOLE MAZE' : death.what}</Text>
          <FinalScore score={finalScore} age={Math.max(0, frame.overAge - 0.3)} isBest={isBest} clock={frame.clock} />
          <Text style={styles.sub}>{height} M{height > bestHeight && bestHeight > 0 ? '  (HIGHEST YET!)' : ''}   •   {s.dots} dots{s.coins ? `   •   +${s.coins} coin${s.coins > 1 ? 's' : ''}` : ''}</Text>
          <Text style={[styles.sub, { color: C.dim }]}>{isBest ? (runBest ? `PREVIOUS BEST ${fmt(runBest)}` : props.day ? 'FIRST TRY TODAY!' : 'FIRST RUN!') : `${props.day ? 'TODAY\'S BEST' : 'HIGH SCORE'} ${fmt(runBest)}`}</Text>
          {ui.result && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <View style={styles.coin} />
              <Text style={[styles.sub, { color: C.coin, fontSize: 16 }]}>+{ui.result.earned} COINS</Text>
            </View>
          )}
          {ui.result?.awards.slice(0, 2).map((a) => (
            <Text key={a.id} style={[styles.sub, { color: C.star, fontSize: 11, textAlign: 'center' }]}>★ AWARD: {a.name}  (+{a.reward} TO CLAIM)</Text>
          ))}
          {(ui.result?.awards.length ?? 0) > 2 && <Text style={[styles.sub, { color: C.star, fontSize: 11 }]}>AND {ui.result!.awards.length - 2} MORE</Text>}
          {ui.result?.done.map((m) => (
            <Text key={m.id} style={[styles.sub, { color: C.exit, fontSize: 11, textAlign: 'center' }]}>✓ MISSION: {m.text}  (+{m.reward} TO CLAIM)</Text>
          ))}
          {status !== 'won' && <Text style={[styles.sub, { color: C.dim, fontSize: 10, textAlign: 'center', marginTop: 8 }]}>TIP: {death.tip}</Text>}
          <Btn label="CLIMB AGAIN" color={C.player} onPress={restart} />
          <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
            <View style={{ flex: 1 }}><Btn label={copied ? 'COPIED!' : 'SHARE'} color={C.exit} onPress={share} /></View>
            <View style={{ flex: 1 }}><Btn label="MENU" color={C.panel} outline onPress={onExit} /></View>
          </View>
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

// a power-up's countdown at the bottom of the maze; blinks in the last two seconds
// (memo: it only needs redrawing when the tenths of a second change)
const PowerBar = memo(function PowerBar({ label, left, total, color, blink, row }: { label: string; left: number; total: number; color: string; blink: boolean; row: number }) {
  return (
    <View style={[styles.shieldRow, { bottom: 10 + row * 38 }]} pointerEvents="none">
      <Text style={[styles.shieldText, { opacity: blink ? 0.35 : 1, textShadowColor: color }]}>{label} {left.toFixed(1)}</Text>
      <View style={[styles.progressBar, { flex: 1, marginHorizontal: 0, marginBottom: 0 }]}>
        <View style={[styles.progressFill, { backgroundColor: blink ? '#ffffff' : color, width: `${(left / total) * 100}%`, boxShadow: `0 0 10px ${color}` }]} />
      </View>
    </View>
  );
});

// metres left to climb out of a flood
function FloodMeter({ left }: { left: number }) {
  return (
    <View style={[styles.tipWrap, { bottom: undefined, top: 86 }]} pointerEvents="none">
      <Text style={[styles.tipText, { textShadowColor: C.spike, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 12, paddingVertical: 4 }]}>{Math.max(1, left)} M TO ESCAPE</Text>
    </View>
  );
}

// the picture on a card
function CardArt({ card }: { card: Card }) {
  if (card === 'fruit') return <Berry cx={45} cy={45} size={110} />;
  if (card === 'beacon') return <Beacon cx={45} cy={45} size={110} />;
  if (card === 'stasis') return <Stasis cx={45} cy={45} size={96} />;
  if (card === 'laser') return <LaserBeam l={{ x: -0.35, y: 0.5, dx: 1, dy: 0, len: 1.6 }} st={2} size={46} jolt={0.5} />;
  const color = CARDS[card].color;
  return (
    <View style={{ position: 'absolute', left: 13, top: 13, width: 64, height: 64, borderRadius: 9, borderWidth: 4, borderColor: color, backgroundColor: color + '22', boxShadow: `0 0 18px ${color}`, alignItems: 'center', justifyContent: 'center' }}>
      {card === 'pad' ? (
        [0, 1].map((i) => <View key={i} style={{ position: 'absolute', top: 18 + i * 14, width: 22, height: 22, borderTopWidth: 6, borderLeftWidth: 6, borderColor: '#ffffff', transform: [{ rotate: '45deg' }] }} />)
      ) : (
        [[-10, -12, 45], [9, 2, -20], [-6, 14, 110]].map(([x, y, a]) => <View key={a} style={{ position: 'absolute', width: 28, height: 4, backgroundColor: '#ffe0a0', transform: [{ translateX: x }, { translateY: y }, { rotate: `${a}deg` }] }} />)
      )}
    </View>
  );
}

// first-run hint, low on the screen; the first one has a bouncing arrow
const TURN = { UP: '0deg', RIGHT: '90deg', DOWN: '180deg', LEFT: '270deg' };
function Tip({ text, sub, way, clock, accent }: { text: string; sub: string; way: keyof typeof TURN | null; clock: number; accent: string }) {
  const bob = Math.abs(Math.sin(clock * 5)) * 14;
  return (
    <View style={styles.tipWrap} pointerEvents="none">
      {way && (
        <View style={{ alignItems: 'center', marginBottom: 10, transform: [{ rotate: TURN[way] }, { translateY: -bob }] }}>
          <View style={{ width: 26, height: 26, borderTopWidth: 6, borderLeftWidth: 6, borderColor: '#ffffff', transform: [{ rotate: '45deg' }], boxShadow: `0 0 12px ${accent}` }} />
          <View style={{ width: 6, height: 30, backgroundColor: '#ffffff', marginTop: -16, boxShadow: `0 0 12px ${accent}` }} />
        </View>
      )}
      <View style={[styles.tipBox, { borderColor: accent, boxShadow: `0 0 16px ${accent}` }]}>
        <Text style={[styles.tipText, { textShadowColor: accent }]}>{text}</Text>
        <Text style={styles.tipSub}>{sub}</Text>
      </View>
    </View>
  );
}

export function Toggle({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.toggle}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <View style={[styles.switch, on && { backgroundColor: C.exit, borderColor: C.exit }]}>
        <View style={[styles.knob, { marginLeft: on ? 20 : 2 }]} />
      </View>
    </Pressable>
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
  shieldRow: { position: 'absolute', left: 24, right: 24, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 10, paddingVertical: 6 },
  shieldText: { color: '#ffffff', fontSize: 13, fontWeight: '900', letterSpacing: 2, textShadowRadius: 10, minWidth: 118 },
  cardWrap: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  cardTitle: { textAlign: 'center', fontSize: 28, fontWeight: '900', letterSpacing: 3, textShadowRadius: 14 },
  tipWrap: { position: 'absolute', left: 16, right: 16, bottom: '22%', alignItems: 'center' },
  tipBox: { backgroundColor: 'rgba(0,0,0,0.75)', borderWidth: 2, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center' },
  tipText: { color: '#ffffff', fontSize: 18, fontWeight: '900', letterSpacing: 2, textShadowRadius: 12, textAlign: 'center' },
  tipSub: { color: C.dim, fontSize: 11, fontWeight: '800', letterSpacing: 2, marginTop: 3, textAlign: 'center' },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 9 },
  toggleLabel: { color: C.text, fontSize: 14, fontWeight: '900', letterSpacing: 3 },
  switch: { width: 44, height: 24, borderWidth: 2, borderColor: C.dim, backgroundColor: '#16263a', justifyContent: 'center' },
  knob: { width: 16, height: 16, backgroundColor: '#ffffff' },
  coin: { width: 16, height: 16, borderRadius: 8, backgroundColor: C.coin, borderWidth: 2, borderColor: '#fff3c4' },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: C.panel, borderWidth: 3, borderColor: C.wallEdge, padding: 24, alignItems: 'center', minWidth: 280 },
  title: { fontSize: 40, fontWeight: '900', letterSpacing: 4 },
  count: { color: '#ffffff', fontSize: 110, fontWeight: '900', textShadowRadius: 26 },
  bigNum: { color: C.text, fontSize: 48, fontWeight: '900', letterSpacing: 2, textShadowRadius: 16, marginVertical: 6 },
  hudCount: { color: C.text, fontSize: 16, fontWeight: '900' },
  sub: { color: C.text, fontSize: 13, fontWeight: '800', letterSpacing: 2, marginVertical: 2 },
  btn: { marginTop: 12, borderWidth: 3, paddingVertical: 12, alignSelf: 'stretch', alignItems: 'center' },
  btnText: { fontSize: 16, fontWeight: '900', letterSpacing: 3 },
});
