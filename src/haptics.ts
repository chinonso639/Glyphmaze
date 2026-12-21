// Vibration for big moments. Phones only: browsers mostly ignore it.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

let on = true;
export const setHaptics = (v: boolean) => { on = v; };

export type Buzz = 'bump' | 'power' | 'smash' | 'die' | 'milestone';
let last = 0;
export function buzz(kind: Buzz) {
  if (!on || Platform.OS === 'web') return;
  const now = Date.now();
  if (kind === 'bump' && now - last < 60) return;
  last = now;
  try {
    if (kind === 'bump') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    else if (kind === 'smash') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    else if (kind === 'die') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {}
}
