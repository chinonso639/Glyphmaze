// Size and difficulty of the endless maze's chunks, shared by the game and the generator.
export const WORLD_W = 15;
export const CHUNK_H = 24;

// difficulty for chunk k: starts gentle, grows steadily, then levels off
export function chunkSpec(k: number) {
  return {
    slides: Math.min(11 + k, 22),
    cubes: k < 1 ? 0 : Math.min(1 + Math.floor(k / 2), 4),
    drones: k < 2 ? 0 : Math.min(1 + Math.floor((k - 2) / 3), 3),
    pulses: k < 3 ? 0 : Math.min(1 + Math.floor((k - 3) / 2), 4),
    stubs: k < 1 ? 0 : Math.min(1 + Math.floor(k / 3), 4),
    lean: Math.max(0.95, +(1.6 - k * 0.04).toFixed(2)),
  };
}

export type Spec = ReturnType<typeof chunkSpec>;

// Past this chunk the maze itself stops getting harder (only the cubes' lean limit still does).
export const LAST_TIER = 11;
