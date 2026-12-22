// Size and difficulty of the endless maze's chunks, shared by the game and the generator.
export const WORLD_W = 15;
export const CHUNK_H = 24;

// difficulty for chunk k: starts gentle, grows steadily, and keeps growing (slowly) until the last tier
export function chunkSpec(k: number) {
  return {
    slides: Math.min(11 + k, 26),
    cubes: k < 1 ? 0 : Math.min(1 + Math.floor(k / 2), 5),
    drones: k < 2 ? 0 : Math.min(1 + Math.floor((k - 2) / 3), 4),
    pulses: k < 3 ? 0 : Math.min(1 + Math.floor((k - 3) / 2), 5),
    stubs: k < 1 ? 0 : Math.min(1 + Math.floor(k / 3), 5),
    crumbles: k < 4 ? 0 : Math.min(1 + Math.floor((k - 4) / 2), 5),
    pads: k < 9 ? 0 : Math.min(1 + Math.floor((k - 9) / 3), 4),
    lasers: k < 13 ? 0 : Math.min(1 + Math.floor((k - 13) / 2), 4),
    lean: Math.max(0.8, +(1.6 - k * 0.04).toFixed(2)),
  };
}

// Every BREATHER_EVERY chunks one is made from far easier maze, with a Volt Berry: a rest after the Surge's burst.
export const BREATHER_EVERY = 5;
export const isBreather = (k: number) => k >= BREATHER_EVERY && k % BREATHER_EVERY === 0;
export const breatherTier = (k: number) => Math.max(0, k - 7);

export type Spec = ReturnType<typeof chunkSpec>;

// Past this chunk the maze itself stops getting harder (only the cubes' lean limit, the Surge and the wisps still do).
export const LAST_TIER = 19;

const MIRROR: Record<string, string> = { l: 'r', r: 'l', '<': '>', '>': '<' };
// a row of a chunk seen in a mirror: reversed, with left and right bounce pads and lasers swapped
export const mirrorRow = (r: string) => r.split('').reverse().map((c) => MIRROR[c] ?? c).join('');
