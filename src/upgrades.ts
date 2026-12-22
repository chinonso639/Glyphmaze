// Power-up upgrades bought in the shop: each level makes a power-up last longer.
import { GUIDE_TIME, SHIELD_TIME, STASIS_TIME } from './engine';

export type UpgradeId = 'fruit' | 'beacon' | 'stasis';
export type Upgrades = Partial<Record<UpgradeId, number>>; // level bought of each

export const UPGRADES: Record<UpgradeId, { name: string; what: string; base: number; step: number; costs: number[] }> = {
  fruit: { name: 'VOLT BERRY', what: 'IMMORTAL', base: SHIELD_TIME, step: 1, costs: [100, 200, 350, 550, 800] },
  beacon: { name: 'PATH BEACON', what: 'PATH', base: GUIDE_TIME, step: 2, costs: [100, 200, 350, 550, 800] },
  stasis: { name: 'STASIS CELL', what: 'FROZEN', base: STASIS_TIME, step: 1, costs: [100, 200, 350, 550, 800] },
};

export const levelOf = (u: Upgrades | undefined, id: UpgradeId) => u?.[id] ?? 0;
export const maxLevel = (id: UpgradeId) => UPGRADES[id].costs.length;
// seconds the power-up lasts at this level
export const durationAt = (id: UpgradeId, level: number) => UPGRADES[id].base + UPGRADES[id].step * level;
export const durations = (u: Upgrades | undefined) => ({ fruit: durationAt('fruit', levelOf(u, 'fruit')), beacon: durationAt('beacon', levelOf(u, 'beacon')), stasis: durationAt('stasis', levelOf(u, 'stasis')) });
// cost of the next level, or null when maxed out
export const nextCost = (u: Upgrades | undefined, id: UpgradeId) => UPGRADES[id].costs[levelOf(u, id)] ?? null;
