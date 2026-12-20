import AsyncStorage from '@react-native-async-storage/async-storage';

export type Progress = { unlocked: number; best: Record<number, number>; coins: number; muted?: boolean; bestHeight?: number; bestScore?: number };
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
