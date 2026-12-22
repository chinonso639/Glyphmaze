import { AppState, Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

const SOURCES = {
  zap: require('../assets/sounds/zap.wav'),
  bump: require('../assets/sounds/bump.wav'),
  dot: require('../assets/sounds/dot.wav'),
  star: require('../assets/sounds/star.wav'),
  coin: require('../assets/sounds/coin.wav'),
  die: require('../assets/sounds/die.wav'),
  win: require('../assets/sounds/win.wav'),
  cube: require('../assets/sounds/cube.wav'),
  power: require('../assets/sounds/power.wav'),
  smash: require('../assets/sounds/smash.wav'),
  unshield: require('../assets/sounds/unshield.wav'),
  reveal: require('../assets/sounds/reveal.wav'),
  surge: require('../assets/sounds/surge.wav'),
  laser: require('../assets/sounds/laser.wav'),
  freeze: require('../assets/sounds/freeze.wav'),
  pad: require('../assets/sounds/pad.wav'),
  crumble: require('../assets/sounds/crumble.wav'),
};
export type SoundName = keyof typeof SOURCES;

const VOLUME: Partial<Record<SoundName, number>> = { dot: 0.5, laser: 0.6, zap: 0.8 };
const POOL = 3; // a few players per sound so rapid repeats can overlap
let pools: Partial<Record<SoundName, { players: AudioPlayer[]; next: number }>> = {};
let muted = false;
let ready = false;

function init() {
  if (ready) return;
  ready = true;
  setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  for (const name of Object.keys(SOURCES) as SoundName[]) {
    const players = Array.from({ length: POOL }, () => {
      const p = createAudioPlayer(SOURCES[name]);
      p.volume = VOLUME[name] ?? 1;
      return p;
    });
    pools[name] = { players, next: 0 };
  }
}

const started = new Set<AudioPlayer>();
// Android pauses every player when the app goes to the background: start them afresh after that
AppState.addEventListener('change', () => started.clear());

const lastPlayed: Partial<Record<SoundName, number>> = {};

export function playSound(name: SoundName) {
  if (muted) return;
  init();
  const now = Date.now();
  if (now - (lastPlayed[name] ?? 0) < 35) return; // don't machine-gun the same sound
  lastPlayed[name] = now;
  const pool = pools[name]!;
  const p = pool.players[pool.next];
  pool.next = (pool.next + 1) % pool.players.length;
  try {
    p.seekTo(0).catch(() => {});
    // On Android play() makes the game wait for the UI thread, which is far too slow to do for
    // every dot. A player that was started once keeps its "play" state after the sound ends,
    // so from then on rewinding it (which doesn't wait) is enough to play it again.
    if (Platform.OS === 'android' && started.has(p)) return;
    p.play();
    started.add(p);
  } catch {}
}

export function setMuted(m: boolean) { muted = m; }
export function isMuted() { return muted; }
