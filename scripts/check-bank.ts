// Checks every chunk in the bank, and its mirror image, with the full static analysis.
import { BANK } from '../src/chunkbank.ts';
import { analyse, analyseCrumble } from '../src/analyse.ts';
import { WORLD_W, mirrorRow } from '../src/chunkspec.ts';
const rows = (m: string) => m.match(new RegExp(`.{${WORLD_W}}`, 'g'))!;
let n = 0; const bad: Record<string, number> = {};
let example = '';
BANK.forEach((tier, k) => tier.forEach((col) => col.forEach((m) => {
  for (const map of [rows(m), rows(m).map(mirrorRow)]) {
    n++;
    const a = analyse(map);
    const probs = { beamTraps: a.beamTraps.length, loops: a.loops, padProblems: a.padProblems.length, crumbleBad: analyseCrumble(map).ok ? 0 : 1, notWinnable: !a.winnable, traps: a.traps.length, blockers: a.blockers.length, squeezes: a.squeezes.length, cubeTiming: a.cubeTiming.length, deadEnds: a.deadEnds.length, badDots: a.badDots.length };
    for (const [key, v] of Object.entries(probs)) if (v) { bad[key] = (bad[key] ?? 0) + 1; if (!example && key === 'deadEnds') example = `tier ${k} ${key} ${JSON.stringify(a.deadEnds)}\n` + map.join('\n'); }
  }
})));
console.log(n, 'chunks checked', bad);
if (example) console.log(example);
if (Object.keys(bad).length) process.exit(1);
