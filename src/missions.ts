// Daily missions: three goals picked for each day, each paying coins once done.
export type RunStats = { height: number; score: number; dots: number; fruits: number; beacons: number; smashes: number; stasis: number; nears: number; floods: number; bonus: number; maxCombo: number; coins: number };
type Kind = 'height' | 'score' | 'combo' | 'dots' | 'fruits' | 'beacons' | 'smashes' | 'stasis' | 'nears' | 'floods' | 'runs' | 'coins';
export type Mission = { id: string; kind: Kind; goal: number; reward: number; text: string; single: boolean }; // single: in one run; else added up over the day
export type MissionState = { day: string; list: Mission[]; progress: Record<string, number>; claimed: string[] };

const POOL: Omit<Mission, 'id'>[] = [
  { kind: 'height', goal: 100, reward: 30, text: 'CLIMB 100 M IN ONE RUN', single: true },
  { kind: 'height', goal: 250, reward: 60, text: 'CLIMB 250 M IN ONE RUN', single: true },
  { kind: 'height', goal: 400, reward: 100, text: 'CLIMB 400 M IN ONE RUN', single: true },
  { kind: 'score', goal: 2500, reward: 40, text: 'SCORE 2,500 IN ONE RUN', single: true },
  { kind: 'score', goal: 7500, reward: 80, text: 'SCORE 7,500 IN ONE RUN', single: true },
  { kind: 'combo', goal: 4, reward: 40, text: 'HIT A x4 COMBO', single: true },
  { kind: 'combo', goal: 6, reward: 70, text: 'HIT A x6 COMBO', single: true },
  { kind: 'dots', goal: 300, reward: 40, text: 'EAT 300 DOTS', single: false },
  { kind: 'dots', goal: 800, reward: 70, text: 'EAT 800 DOTS', single: false },
  { kind: 'fruits', goal: 3, reward: 50, text: 'EAT 3 VOLT BERRIES', single: false },
  { kind: 'beacons', goal: 2, reward: 50, text: 'EAT 2 PATH BEACONS', single: false },
  { kind: 'smashes', goal: 3, reward: 60, text: 'SMASH 3 DRONES OR WISPS', single: false },
  { kind: 'stasis', goal: 2, reward: 50, text: 'EAT 2 STASIS CELLS', single: false },
  { kind: 'nears', goal: 10, reward: 50, text: 'GET 10 CLOSE CALLS WITH DRONES', single: false },
  { kind: 'floods', goal: 1, reward: 100, text: 'ESCAPE A SURGE FLOOD', single: false },
  { kind: 'runs', goal: 5, reward: 30, text: 'PLAY 5 RUNS', single: false },
  { kind: 'coins', goal: 10, reward: 50, text: 'PICK UP 10 COINS', single: false },
];

export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function pick(day: string): Mission[] {
  let h = 0;
  for (const ch of day) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const rnd = () => { h = (h * 1103515245 + 12345) | 0; return ((h >>> 8) & 0xffff) / 0x10000; };
  const out: Mission[] = [];
  const kinds = new Set<Kind>();
  for (let tries = 0; out.length < 3 && tries < 100; tries++) {
    const m = POOL[Math.floor(rnd() * POOL.length)];
    if (kinds.has(m.kind)) continue; // three different kinds of goal
    kinds.add(m.kind);
    out.push({ ...m, id: `${day}-${m.kind}-${m.goal}` });
  }
  return out;
}

// today's missions, starting a fresh set when the day has changed
export function missionsFor(state: MissionState | undefined, day = today()): MissionState {
  return state && state.day === day ? state : { day, list: pick(day), progress: {}, claimed: [] };
}

const value = (k: Kind, r: RunStats) => (k === 'runs' ? 1 : k === 'combo' ? r.maxCombo : r[k]);

// Adds a finished run; returns the new state and the missions this run completed.
export function recordRun(state: MissionState, r: RunStats): { state: MissionState; done: Mission[] } {
  const progress = { ...state.progress };
  const done: Mission[] = [];
  for (const m of state.list) {
    const before = progress[m.id] ?? 0;
    const after = m.single ? Math.max(before, value(m.kind, r)) : before + value(m.kind, r);
    progress[m.id] = after;
    if (before < m.goal && after >= m.goal) done.push(m);
  }
  return { state: { ...state, progress }, done };
}
export const isDone = (s: MissionState, m: Mission) => (s.progress[m.id] ?? 0) >= m.goal;
