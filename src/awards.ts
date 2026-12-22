// Awards: lifetime goals, each paying coins once. Counted from totals kept across every run.
import type { RunStats } from './missions';

export type Totals = { runs: number; climbed: number; dots: number; coins: number; fruits: number; beacons: number; stasis: number; smashes: number; nears: number; floods: number; daily: number; bestHeight: number; bestCombo: number };
export const NO_TOTALS: Totals = { runs: 0, climbed: 0, dots: 0, coins: 0, fruits: 0, beacons: 0, stasis: 0, smashes: 0, nears: 0, floods: 0, daily: 0, bestHeight: 0, bestCombo: 0 };
export type Award = { id: string; name: string; text: string; key: keyof Totals; goal: number; reward: number };

export const AWARDS: Award[] = [
  { id: 'h100', name: 'FIRST SPARK', text: 'CLIMB 100 M IN ONE RUN', key: 'bestHeight', goal: 100, reward: 50 },
  { id: 'h250', name: 'LIVE WIRE', text: 'CLIMB 250 M IN ONE RUN', key: 'bestHeight', goal: 250, reward: 100 },
  { id: 'h500', name: 'HIGH VOLTAGE', text: 'CLIMB 500 M IN ONE RUN', key: 'bestHeight', goal: 500, reward: 250 },
  { id: 'h1000', name: 'LIGHTNING ROD', text: 'CLIMB 1,000 M IN ONE RUN', key: 'bestHeight', goal: 1000, reward: 600 },
  { id: 'c5', name: 'CHAIN REACTION', text: 'HIT A x5 COMBO', key: 'bestCombo', goal: 5, reward: 60 },
  { id: 'c10', name: 'MAX VOLTAGE', text: 'HIT A x10 COMBO', key: 'bestCombo', goal: 10, reward: 250 },
  { id: 'f1', name: 'ESCAPE ARTIST', text: 'ESCAPE A SURGE FLOOD', key: 'floods', goal: 1, reward: 150 },
  { id: 'f10', name: 'FLOODPROOF', text: 'ESCAPE 10 SURGE FLOODS', key: 'floods', goal: 10, reward: 500 },
  { id: 'n50', name: 'DAREDEVIL', text: 'GET 50 CLOSE CALLS', key: 'nears', goal: 50, reward: 120 },
  { id: 's25', name: 'WRECKING BALL', text: 'SMASH 25 DRONES OR WISPS', key: 'smashes', goal: 25, reward: 120 },
  { id: 'v25', name: 'BERRY GOOD', text: 'EAT 25 VOLT BERRIES', key: 'fruits', goal: 25, reward: 120 },
  { id: 'b20', name: 'PATHFINDER', text: 'EAT 20 PATH BEACONS', key: 'beacons', goal: 20, reward: 120 },
  { id: 'i20', name: 'COLD SNAP', text: 'EAT 20 STASIS CELLS', key: 'stasis', goal: 20, reward: 120 },
  { id: 'd5k', name: 'BIG EATER', text: 'EAT 5,000 DOTS', key: 'dots', goal: 5000, reward: 200 },
  { id: 'k200', name: 'TREASURE HUNTER', text: 'PICK UP 200 COINS', key: 'coins', goal: 200, reward: 200 },
  { id: 'm10k', name: 'STRATOSPHERE', text: 'CLIMB 10,000 M IN TOTAL', key: 'climbed', goal: 10000, reward: 400 },
  { id: 'r100', name: 'NEVER GIVE UP', text: 'PLAY 100 RUNS', key: 'runs', goal: 100, reward: 300 },
  { id: 'y7', name: 'REGULAR', text: 'PLAY THE DAILY CLIMB ON 7 DAYS', key: 'daily', goal: 7, reward: 250 },
];

// adds a finished run to the totals; firstDaily: it was today's first Daily Climb
export function addRun(t: Totals | undefined, r: RunStats, firstDaily: boolean): Totals {
  const o = { ...NO_TOTALS, ...t };
  return {
    runs: o.runs + 1, climbed: o.climbed + r.height, dots: o.dots + r.dots, coins: o.coins + r.coins, fruits: o.fruits + r.fruits,
    beacons: o.beacons + r.beacons, stasis: o.stasis + r.stasis, smashes: o.smashes + r.smashes, nears: o.nears + r.nears, floods: o.floods + r.floods,
    daily: o.daily + (firstDaily ? 1 : 0), bestHeight: Math.max(o.bestHeight, r.height), bestCombo: Math.max(o.bestCombo, r.maxCombo),
  };
}
export const awardDone = (t: Totals | undefined, a: Award) => (t?.[a.key] ?? 0) >= a.goal;
export const newAwards = (before: Totals | undefined, after: Totals) => AWARDS.filter((a) => !awardDone(before, a) && awardDone(after, a));

// The Daily Climb's maze: the same for everyone that day
export function dailySeed(day: string) {
  let h = 2166136261;
  for (const ch of `glyph-${day}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return 1 + ((h >>> 0) % 999999999);
}
