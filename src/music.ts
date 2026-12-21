// Background music: a synth loop, plus a danger layer (same length, started together) that
// fades in as the Surge closes in on you.
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

const BASE = 0.32, DANGER = 0.55;
let main: AudioPlayer | null = null, danger: AudioPlayer | null = null;
let on = true, playing = false, level = -1;

function init() {
  if (main) return;
  main = createAudioPlayer(require('../assets/sounds/music.wav'));
  danger = createAudioPlayer(require('../assets/sounds/danger.wav'));
  for (const p of [main, danger]) p.loop = true;
  main.volume = BASE;
  danger.volume = 0;
}

export function startMusic() {
  if (!on) return;
  init();
  try {
    main!.seekTo(0).catch(() => {}); danger!.seekTo(0).catch(() => {});
    main!.play(); danger!.play();
    playing = true;
  } catch {}
}

export function stopMusic() {
  if (!main || !playing) return;
  try { main.pause(); danger!.pause(); } catch {}
  playing = false;
}

export function resumeMusic() {
  if (!on || !main || playing) return;
  try { main.play(); danger!.play(); playing = true; } catch {}
}

// 0 = calm, 1 = the Surge is on your tail
export function setIntensity(k: number) {
  if (!danger || !playing) return;
  const v = Math.round(Math.max(0, Math.min(1, k)) * 20) / 20; // only touch the player when it really changes
  if (v === level) return;
  level = v;
  danger.volume = v * DANGER;
}

export function setMusicOn(v: boolean) {
  on = v;
  if (!v) stopMusic();
}
