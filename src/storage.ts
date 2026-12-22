import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MissionState } from './missions';
import type { Totals } from './awards';
import type { Upgrades } from './upgrades';

export type Progress = {
  unlocked: number; best: Record<number, number>; coins: number; muted?: boolean; bestHeight?: number; bestScore?: number;
  music?: boolean; // background music on (default on)
  haptics?: boolean; // vibration on (default on)
  seen?: string[]; // tutorial tips already shown: 'tutorial', 'fruit', 'beacon'
  skin?: string; // equipped skin id
  owned?: string[]; // skins bought
  missions?: MissionState; // today's daily missions
  runs?: number;
  calm?: boolean; // reduce flashing (default off)
  totals?: Totals; // lifetime totals, for awards
  awards?: string[]; // awards claimed
  daily?: { day: string; score: number; height: number; tries: number }; // today's Daily Climb
  upgrades?: Upgrades; // power-up levels bought
};
const KEY = 'glyph-dash-progress-v1';
export const EMPTY: Progress = { unlocked: 0, best: {}, coins: 0 };

export async function loadProgress(): Promise<Progress> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

export async function saveProgress(p: Progress) {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(p));
  } catch {}
}
