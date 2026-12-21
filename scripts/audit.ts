// Finds dots that can't be collected on a winnable route, and dead-end "trap" spots
// (places you can stop at but can never reach the exit from).
// Run: node --import ./scripts/ts-resolve.mjs --experimental-strip-types scripts/audit.ts [--fix]
import { pathToFileURL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { LEVELS } from '../src/levels.ts';
import { analyse } from '../src/analyse.ts';
export { analyse };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
const fix = process.argv.includes('--fix');
let src = readFileSync('src/levels.ts', 'utf8');
let problems = 0;
LEVELS.forEach((def, i) => {
  const { badDots, badPickups, traps, blockers, squeezes, winnable } = analyse(def.map);
  if (badDots.length || badPickups.length || traps.length || blockers.length || squeezes.length || !winnable) problems++;
  console.log(`${i + 1}. ${def.name}: uncollectable dots=${badDots.length} [${badDots.join(' ')}]  stars/coins=[${badPickups.join(' ')}]  traps=[${traps.join(' ')}]  corridor-drones=[${blockers.join(' ')}]  cube-squeezes=[${squeezes.join(' ')}]${winnable ? '' : '  NOT WINNABLE'}`);
  if (fix && badDots.length) {
    const bad = new Set(badDots);
    const newMap = def.map.map((r, y) => r.split('').map((c, x) => (bad.has(`${x},${y}`) ? ' ' : c)).join(''));
    const block = (m: string[]) => m.map((r) => `      '${r}',`).join('\n');
    src = src.replace(`name: '${def.name}',\n    map: [\n${block(def.map)}`, `name: '${def.name}',\n    map: [\n${block(newMap)}`);
  }
});
if (fix) writeFileSync('src/levels.ts', src);
process.exit(problems ? 1 : 0);
}
