// Player skins sold in the shop for coins. Both renderers draw the player from these colours.
export type Skin = {
  id: string; name: string; price: number;
  body: string; dark: string; eye: string; glow: string;
  rainbow?: boolean; // body cycles through colours
};

export const SKINS: Skin[] = [
  { id: 'ember', name: 'EMBER', price: 0, body: '#ff6b3d', dark: '#7a2410', eye: '#140600', glow: '#ff6b3d' },
  { id: 'mint', name: 'MINT', price: 150, body: '#5cffb0', dark: '#0f6b44', eye: '#03170e', glow: '#5cffb0' },
  { id: 'frost', name: 'FROST', price: 300, body: '#9fe8ff', dark: '#2a6a8a', eye: '#041722', glow: '#38e8ff' },
  { id: 'grape', name: 'GRAPE', price: 500, body: '#b77bff', dark: '#4a1d86', eye: '#12032a', glow: '#c46bff' },
  { id: 'shadow', name: 'SHADOW', price: 800, body: '#1b1b28', dark: '#000000', eye: '#ff3b5c', glow: '#ff3b5c' },
  { id: 'gold', name: 'GOLDEN', price: 1200, body: '#ffd23f', dark: '#8a5a00', eye: '#2a1a00', glow: '#ffd23f' },
  { id: 'ghost', name: 'GHOST', price: 1800, body: '#eef6ff', dark: '#8aa0b8', eye: '#38e8ff', glow: '#ffffff' },
  { id: 'prism', name: 'PRISM', price: 3000, body: '#ff6bd6', dark: '#5a1048', eye: '#140014', glow: '#ffffff', rainbow: true },
];
const RAINBOW = ['#ff3b5c', '#ffb347', '#ffd23f', '#5cffb0', '#38e8ff', '#b77bff', '#ff6bd6'];

export const skinById = (id?: string) => SKINS.find((s) => s.id === id) ?? SKINS[0];

// the colours to draw this frame (the prism skin shifts through the rainbow)
export function skinLook(sk: Skin, clock: number) {
  if (!sk.rainbow) return sk;
  const c = RAINBOW[Math.floor(clock * 6) % RAINBOW.length];
  return { ...sk, body: c, glow: c };
}

// Coins a run pays into your wallet: each coin you picked up is worth 5, plus 1 for every 10 m climbed.
export const COIN_VALUE = 5;
export const runEarnings = (coins: number, height: number) => coins * COIN_VALUE + Math.floor(height / 10);
// Continuing after dying, once a run
export const REVIVE_COST = 60;
