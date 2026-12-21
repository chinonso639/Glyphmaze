// What one frame of the game looks like: made by GameScreen's loop, drawn by GameBoard.
import type { GameState } from './engine';
import type { Stop } from './guide';
import type { Skin } from './skins';
import type { Mission } from './missions';
import type { Score } from './hype';

// the game screen's own state, for its overlays (pause, power-up card, tutorial tip, revive, results)
export type FrameUi = {
  paused: boolean; card: 'fruit' | 'beacon' | null; tip: { i: number; t0: number; dir: 'UP' | 'LEFT' | 'RIGHT' | 'DOWN' } | null;
  phase: 'playing' | 'revive' | 'over'; reviveAt: number; result: { earned: number; done: Mission[] } | null;
};

// ---------- effects shared by the game loop and both renderers ----------
export type Fx = {
  kind: 'burst' | 'sparks';
  x: number; // cell coords (centre of cell = x + 0.5)
  y: number;
  t0: number; // clock time when spawned
  color: string;
  big?: boolean;
  seed: number;
};
export type Bolt = { fx: number; fy: number; tx: number; ty: number; end: number | null };

export const FX_LIFE = { burst: 0.28, sparks: 0.4 };
export const BOLT_FADE = 0.18;

// cheap deterministic hash → 0..1
export const hash = (a: number, b = 0) => {
  const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

export type Frame = {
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
  guide: Stop[] | null; // Path Beacon trail: the stops of the route up, from the player
  skin: Skin;
  dark: number; // 0..1: how dark the maze is (dark zones)
  ui?: FrameUi;
};

// how close the serpent is: 0 = far behind, 1 = on your tail
export function surgeOf(s: GameState) {
  const e = s.endless;
  return e && s.time >= e.serpent.wake ? Math.max(0, Math.min(1, 1 - (e.path.length - 1 - e.serpent.h - 2) / 24)) : 0;
}
