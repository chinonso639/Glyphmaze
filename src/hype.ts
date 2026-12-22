// Endless-mode scoring and hype: points for climbing (multiplied by a combo for climbing
// again quickly), floating "+points" popups, and big catchphrases at milestones, combos
// and when you beat your high score. Pure logic; Hype.tsx draws it.
import { FLOOD_CLIMB, type GameEvent, type GameState } from './engine';

export const ROW_POINTS = 10; // per new row of height, times the combo
export const DOT_POINTS = 2;
export const COIN_POINTS = 100;
export const FRUIT_POINTS = 250;
export const SMASH_POINTS = 50;
export const BEACON_POINTS = 150;
export const STASIS_POINTS = 150;
export const NEAR_POINTS = 25; // brushing past a drone, times the combo
export const COMBO_WINDOW = 1.8; // seconds to land another climbing slide and keep the chain going
export const CHAIN_PER_STEP = 3; // climbing slides in a row per +1 multiplier
export const MAX_COMBO = 10;

export type Popup = { text: string; x: number; y: number; t0: number; color: string; big: boolean };
export type Hype = { text: string; sub: string; level: 1 | 2 | 3; t0: number };
export type Score = {
  score: number;
  shown: number; // what the counter shows; races up toward score
  combo: number; // score multiplier
  chain: number; // climbing slides in a row
  comboT: number; // clock time of the last climbing landing
  lastHeight: number;
  slideStartHeight: number;
  slideGain: number; // points earned during the current slide
  milestone: number; // index of the next milestone
  best: number; // high score at the start of the run
  beaten: boolean;
  pop: number; // clock time the score last jumped
  fruits: number; // Volt Berries eaten this run
  beacons: number; // Path Beacons eaten this run
  stasis: number; // Stasis Cells eaten this run
  nears: number; // close calls this run
  smashes: number; // drones and wisps smashed this run
  maxCombo: number;
  popups: Popup[];
  hype: Hype | null;
  queue: Omit<Hype, 't0'>[];
};

const MILESTONES = [500, 1000, 2500, 5000, 7500, 10000, 15000, 20000, 30000, 40000, 50000, 75000, 100000];
export const milestoneAt = (i: number) => (i < MILESTONES.length ? MILESTONES[i] : 100000 + (i - MILESTONES.length + 1) * 50000);
const PHRASES = ['WOW!', 'ELECTRIFYING!', 'SHOCKING!', 'HIGH VOLTAGE!', 'LIGHTNING FAST!', 'SUPERCHARGED!',
  'UNREAL!', 'LEGENDARY!', 'SURGE SLAYER!', 'GODSPEED!', 'OVERLOAD!', 'PURE ENERGY!'];
const FRUIT_WORDS = ['IMMORTAL!', 'UNTOUCHABLE!', 'INVINCIBLE!', 'GOD MODE!'];
export const FRUIT_COLOR = '#c46bff';
const BEACON_WORDS = ['PATH REVEALED!', 'FOLLOW THE LIGHT!', 'SHOW ME THE WAY!', 'ALL-SEEING!'];
export const BEACON_COLOR = '#ffe66b';
const STASIS_WORDS = ['FROZEN!', 'ICE COLD!', 'TIME OUT!', 'ABSOLUTE ZERO!'];
const COMBO_WORDS: Record<number, string> = { 2: 'NICE!', 3: 'SWEET!', 4: 'ON FIRE!', 6: 'UNSTOPPABLE!', 8: 'INSANE!', 10: 'MAX VOLTAGE!' };
export const HYPE_LIFE = { 1: 1.0, 2: 1.5, 3: 2.2 } as const;

export function newScore(best: number): Score {
  return {
    score: 0, shown: 0, combo: 1, chain: 0, comboT: -9, lastHeight: 0, slideStartHeight: 0, slideGain: 0,
    milestone: 0, best, beaten: false, pop: -9, fruits: 0, beacons: 0, stasis: 0, nears: 0, smashes: 0, maxCombo: 1, popups: [], hype: null, queue: [],
  };
}

export const fmt = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export type Cue = { sound: 'star' | 'win' | 'power' | 'reveal' | 'freeze' | 'surge'; flash: number; shake: number; level: 1 | 2 | 3 };

// Call once per frame with this frame's events (before they are cleared).
// Returns the cues (sound, flash, shake) for anything exciting that happened.
export function updateScore(sc: Score, s: GameState, events: GameEvent[], clock: number, dt: number, accent: string): Cue[] {
  const cues: Cue[] = [];
  const e = s.endless;
  if (!e) return cues;
  const add = (pts: number) => { sc.score += pts; sc.slideGain += pts; sc.pop = clock; };
  const say = (h: Omit<Hype, 't0'>) => sc.queue.push(h);

  if (clock - sc.comboT > COMBO_WINDOW && sc.chain > 0) { sc.chain = 0; sc.combo = 1; }

  // a slide that started this frame may already have climbed a row: count from before it
  if (events.some((ev) => ev.type === 'slide')) { sc.slideStartHeight = sc.lastHeight; sc.slideGain = 0; }
  const dh = e.height - sc.lastHeight;
  if (dh > 0) { add(dh * ROW_POINTS * sc.combo); sc.lastHeight = e.height; }

  for (const ev of events) {
    if (ev.type === 'dot') add(DOT_POINTS * sc.combo);
    else if (ev.type === 'coin') {
      sc.score += COIN_POINTS; sc.pop = clock;
      sc.popups.push({ text: `+${COIN_POINTS}`, x: ev.x, y: ev.y, t0: clock, color: '#ffb347', big: true });
    } else if (ev.type === 'fruit') {
      sc.score += FRUIT_POINTS; sc.pop = clock; sc.fruits++;
      sc.popups.push({ text: `+${FRUIT_POINTS}`, x: ev.x, y: ev.y, t0: clock, color: FRUIT_COLOR, big: true });
      sc.queue.unshift({ text: FRUIT_WORDS[(sc.fruits - 1) % FRUIT_WORDS.length], sub: `${s.shieldTime} SECONDS OF POWER`, level: 2 });
      cues.push({ sound: 'power', flash: 0.4, shake: 8, level: 2 });
    } else if (ev.type === 'beacon') {
      sc.score += BEACON_POINTS; sc.pop = clock; sc.beacons++;
      sc.popups.push({ text: `+${BEACON_POINTS}`, x: ev.x, y: ev.y, t0: clock, color: BEACON_COLOR, big: true });
      sc.queue.unshift({ text: BEACON_WORDS[(sc.beacons - 1) % BEACON_WORDS.length], sub: 'FOLLOW THE ARROWS UP', level: 2 });
      cues.push({ sound: 'reveal', flash: 0.35, shake: 5, level: 2 });
    } else if (ev.type === 'stasis') {
      sc.score += STASIS_POINTS; sc.pop = clock; sc.stasis++;
      sc.popups.push({ text: `+${STASIS_POINTS}`, x: ev.x, y: ev.y, t0: clock, color: '#a8f0ff', big: true });
      sc.queue.unshift({ text: STASIS_WORDS[(sc.stasis - 1) % STASIS_WORDS.length], sub: `THE SURGE STOPS FOR ${s.stasisTime} SECONDS`, level: 2 });
      cues.push({ sound: 'freeze', flash: 0.35, shake: 4, level: 2 });
    } else if (ev.type === 'near') {
      sc.score += NEAR_POINTS * sc.combo; sc.pop = clock; sc.nears++;
      sc.popups.push({ text: `CLOSE! +${NEAR_POINTS * sc.combo}`, x: ev.x, y: ev.y - 1, t0: clock, color: '#ff3df2', big: false });
    } else if (ev.type === 'flood') {
      sc.queue.unshift({ text: 'SURGE FLOOD!', sub: `CLIMB ${FLOOD_CLIMB} M TO ESCAPE`, level: 3 });
      cues.push({ sound: 'surge', flash: 0.5, shake: 12, level: 3 });
    } else if (ev.type === 'escape') {
      sc.score += (ev.n ?? 0) * 10; sc.pop = clock;
      sc.queue.unshift({ text: 'ESCAPED!', sub: `+${ev.n} COINS`, level: 3 });
      cues.push({ sound: 'win', flash: 0.5, shake: 8, level: 3 });
    } else if (ev.type === 'smash') {
      sc.score += SMASH_POINTS * sc.combo; sc.pop = clock; sc.smashes++;
      sc.popups.push({ text: `SMASH +${SMASH_POINTS * sc.combo}`, x: ev.x, y: ev.y, t0: clock, color: FRUIT_COLOR, big: true });
    } else if (ev.type === 'bump') {
      const climbed = e.height > sc.slideStartHeight;
      if (climbed) {
        sc.chain = clock - sc.comboT <= COMBO_WINDOW ? sc.chain + 1 : 1;
        const combo = Math.min(MAX_COMBO, 1 + Math.floor(sc.chain / CHAIN_PER_STEP));
        if (combo > sc.combo) {
          const word = COMBO_WORDS[combo];
          if (word) { say({ text: word, sub: `x${combo} COMBO`, level: 1 }); cues.push({ sound: 'star', flash: 0.15, shake: 3, level: 1 }); }
        }
        sc.combo = combo;
        sc.maxCombo = Math.max(sc.maxCombo, combo);
        sc.comboT = clock;
      }
      if (sc.slideGain > 0) {
        sc.popups.push({ text: `+${fmt(sc.slideGain)}`, x: ev.x, y: ev.y, t0: clock, color: sc.combo >= 5 ? '#ffd23f' : accent, big: sc.slideGain >= 150 });
      }
      sc.slideGain = 0;
    }
  }

  // milestones
  while (sc.score >= milestoneAt(sc.milestone)) {
    const m = milestoneAt(sc.milestone);
    say({ text: PHRASES[sc.milestone % PHRASES.length], sub: `${fmt(m)} POINTS`, level: 2 });
    cues.push({ sound: 'win', flash: 0.3, shake: 6, level: 2 });
    sc.milestone++;
  }
  // beating the high score (only once there is one to beat)
  if (!sc.beaten && sc.best > 0 && sc.score > sc.best) {
    sc.beaten = true;
    sc.queue.unshift({ text: 'NEW HIGH SCORE!', sub: 'KEEP CLIMBING!', level: 3 });
    cues.push({ sound: 'win', flash: 0.5, shake: 10, level: 3 });
  }

  // one catchphrase at a time; a queued one cuts a calmer one short
  const h = sc.hype;
  const done = !h || clock - h.t0 > HYPE_LIFE[h.level];
  const cut = h && sc.queue.length && sc.queue[0].level > h.level && clock - h.t0 > 0.35;
  if (sc.queue.length && (done || cut)) sc.hype = { ...sc.queue.shift()!, t0: clock };
  else if (done) sc.hype = null;

  // the counter races up: fast for big jumps, always at least a few points a frame
  const gap = sc.score - sc.shown;
  if (gap > 0) sc.shown = Math.min(sc.score, sc.shown + Math.max(gap * Math.min(1, dt * 9), 60 * dt * 4));

  sc.popups = sc.popups.filter((p) => clock - p.t0 < 0.9);
  return cues;
}
