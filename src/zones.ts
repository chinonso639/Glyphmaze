// The endless maze's zones: every ZONE_CHUNKS chunks (about 46 m) a new named zone starts.
export const ZONE_CHUNKS = 2;
const NAMES = ['THE SHALLOWS', 'THE CONDUIT', 'VOLT HALLS', 'THE DEEP', 'STATIC FIELDS', 'THE FURNACE', 'NEON ABYSS', 'THE CORE'];
const ROMAN = ['', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];

export const zoneName = (z: number) => NAMES[z % NAMES.length] + (ROMAN[Math.floor(z / NAMES.length)] ?? ` ${Math.floor(z / NAMES.length) + 1}`);
