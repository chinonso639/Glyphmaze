// The endless maze's zones: every ZONE_CHUNKS chunks (about 46 m) a new named zone starts.
export const ZONE_CHUNKS = 2;
const NAMES = ['THE SHALLOWS', 'THE CONDUIT', 'VOLT HALLS', 'THE DEEP', 'STATIC FIELDS', 'THE FURNACE', 'NEON ABYSS', 'THE CORE'];
const ROMAN = ['', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];

export const zoneName = (z: number) => NAMES[z % NAMES.length] + (ROMAN[Math.floor(z / NAMES.length)] ?? ` ${Math.floor(z / NAMES.length) + 1}`);

// Dark zones: from zone 8 (about 370 m) two zones in every five only light a circle around you.
// The maze (walls, dots) fades out beyond it; hazards, the Surge and wisps keep glowing.
export const isDarkZone = (z: number) => z >= 8 && (z % 5 === 3 || z % 5 === 4);
export const DARK_INNER = 2.3; // tiles around you that are fully lit
export const DARK_OUTER = 4.6; // tiles where it has gone fully dark
export const DARK_ALPHA = 0.96;
