export const C = {
  bg: '#000000',
  wall: '#0d2533',
  wallEdge: '#00f0ff',
  floor: '#000000',
  dot: '#c6ff4a',
  star: '#ffd23f',
  coin: '#ffb347',
  player: '#ff6b3d',
  playerDark: '#7a2410',
  enemy: '#ff3df2',
  spike: '#ff3b5c',
  pulseOff: '#3a1a24',
  exit: '#7cffb2',
  stasis: '#a8f0ff',
  laser: '#ff4d2e',
  text: '#e8f6ff',
  dim: '#5d7a8c',
  panel: '#05080d',
};

// colours the immortality force field cycles through
export const AURA = ['#c46bff', '#ffffff', '#38e8ff', '#7cffb2', '#ffd23f', '#ff6bd6'];

export type Palette = { name: string; edge: string; fill: string; rock: string; dot: string; enemy: string };

// mix a hex colour toward black: amount 0 = black, 1 = the colour
function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(v * amount).toString(16).padStart(2, '0');
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

const mk = (name: string, edge: string, dot: string, enemy = '#ff2bd6'): Palette => ({
  name, edge, fill: shade(edge, 0.11), rock: shade(edge, 0.06), dot, enemy,
});

// One neon colour per stage (cycles if there are more stages than palettes)
export const PALETTES: Palette[] = [
  mk('cyan', '#00f0ff', '#fff04d'),
  mk('magenta', '#ff2bd6', '#00f0ff', '#9dff00'),
  mk('lime', '#9dff00', '#00f0ff'),
  mk('violet', '#b14dff', '#9dff00'),
  mk('blue', '#2f7bff', '#ffe600'),
  mk('yellow', '#ffe600', '#00f0ff'),
  mk('mint', '#00ffa3', '#ff4f9a'),
  mk('pink', '#ff4f9a', '#9dff00', '#00f0ff'),
  mk('ice', '#9fe8ff', '#ffe600'),
  mk('gold', '#ffb800', '#00f0ff'),
  mk('electric red', '#ff2e63', '#00ffd5', '#c6ff00'),
  mk('aqua', '#00ffd5', '#ff2e63'),
  mk('chartreuse', '#c6ff00', '#e040fb'),
  mk('orchid', '#e040fb', '#c6ff00', '#00ffd5'),
  mk('sky', '#40c4ff', '#ffc400'),
  mk('amber', '#ffc400', '#40c4ff'),
  mk('spring', '#00e676', '#ff80ab'),
  mk('rose', '#ff80ab', '#00e676', '#40c4ff'),
  mk('periwinkle', '#8c9eff', '#ffc400'),
  mk('white hot', '#e0f7ff', '#ff2e63'),
];
export const paletteFor = (level: number) => PALETTES[level % PALETTES.length];
