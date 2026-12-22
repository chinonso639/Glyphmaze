// The endless maze's zones: every ZONE_CHUNKS chunks (about 46 m) a new named zone starts.
import type { Mods } from './engine';

export const ZONE_CHUNKS = 2;
const NAMES = ['THE SHALLOWS', 'THE CONDUIT', 'VOLT HALLS', 'THE DEEP', 'STATIC FIELDS', 'THE FURNACE', 'NEON ABYSS', 'THE CORE'];
const ROMAN = ['', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];

export const zoneName = (z: number) => NAMES[z % NAMES.length] + (ROMAN[Math.floor(z / NAMES.length)] ?? ` ${Math.floor(z / NAMES.length) + 1}`);

// Dark zones: from zone 8 (about 370 m) two zones in every five only light a circle around you.
// The maze (walls, dots) fades out beyond it; hazards, the Surge and wisps keep glowing.
export const isDarkZone = (z: number) => z >= 8 && (z % 5 === 3 || z % 5 === 4);

// What each zone changes. A gold rush now and then to look forward to; from zone 17 (about 750 m)
// every zone has a twist, in a cycle that keeps repeating.
const LATE: Mods[] = [{ swarm: true }, { frenzy: true }, { gold: true }, { storm: true }, { dark: true, storm: true }, { swarm: true, frenzy: true }, { gold: true, dark: true }, { storm: true, frenzy: true }];
export const LATE_ZONE = 16;
export function modsOf(z: number): Mods {
  if (z >= LATE_ZONE) return LATE[(z - LATE_ZONE) % LATE.length];
  return { dark: isDarkZone(z), gold: z === 3 || z === 7 || z === 12 };
}
// the banner a modified zone is announced with
export function modTitle(m: Mods): { text: string; sub: string } | null {
  if (m.gold) return { text: 'GOLD RUSH!', sub: m.dark ? 'COINS GLOW IN THE DARK' : 'COINS EVERYWHERE · GRAB THEM' };
  if (m.storm) return { text: m.frenzy ? 'OVERLOAD!' : 'LASER STORM!', sub: m.dark ? 'FAST LASERS IN THE DARK' : m.frenzy ? 'FAST LASERS · FASTER SURGE' : 'LASERS FIRE FASTER HERE' };
  if (m.frenzy) return { text: m.swarm ? 'NIGHTMARE!' : 'FRENZY!', sub: m.swarm ? 'WISP SWARM · FASTER SURGE' : 'THE SURGE IS FASTER HERE' };
  if (m.swarm) return { text: 'WISP SWARM!', sub: 'THEY DRIFT THROUGH WALLS' };
  if (m.dark) return { text: 'BLACKOUT!', sub: 'THE MAZE FADES · DANGER STILL GLOWS' };
  return null;
}
export const DARK_INNER = 2.3; // tiles around you that are fully lit
export const DARK_OUTER = 4.6; // tiles where it has gone fully dark
export const DARK_ALPHA = 0.96;
