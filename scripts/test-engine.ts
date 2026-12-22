// Unit tests for the game rules. Run: npm test
import assert from 'node:assert/strict';
import { AWARDS, addRun, awardDone, dailySeed, newAwards } from '../src/awards.ts';
import { DIRS, LASER_FIRE, LASER_PERIOD, type GameState, laserState, parseLevel, step, swipe } from '../src/engine.ts';
import { growWorld, newWorld } from '../src/endless.ts';
import { modTitle, modsOf } from '../src/zones.ts';

const DT = 1 / 60;
const run = (s: GameState, sec: number) => { for (let i = 0; i < sec / DT; i++) step(s, DT); };
const level = (...map: string[]) => parseLevel({ name: 't', map });
let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log('ok  ', name); };

test('slides until a wall', () => {
  const s = level('######', '#S...#', '######');
  swipe(s, DIRS.right); run(s, 0.5);
  assert.equal(s.player.x, 4);
});
test('crumbling floor holds once, drops, then grows back', () => {
  const s = level('#######', '#S.k..#', '#######');
  swipe(s, DIRS.right); run(s, 1);
  assert.equal(s.status, 'playing'); assert.equal(s.tiles[1][3], 'pit');
  run(s, 6);
  assert.equal(s.tiles[1][3], 'crumble');
  swipe(s, DIRS.left); run(s, 0.3);
  assert.equal(s.player.x, 1); assert.equal(s.status, 'playing');
});
test('going straight back over a pit is a fall', () => {
  const s = level('#######', '#S.k..#', '#######');
  swipe(s, DIRS.right); run(s, 1); swipe(s, DIRS.left); run(s, 0.5);
  assert.equal(s.cause, 'pit');
});
test('bounce pads turn a slide', () => {
  const s = level('#######', '#S..d.#', '#.....#', '#.....#', '#######');
  swipe(s, DIRS.right); run(s, 1);
  assert.deepEqual([s.player.x, s.player.y], [4, 3]);
});
test('a laser is harmless until it fires, then kills whatever is in the beam', () => {
  const s = level('#######', '>S....#', '#######');
  assert.equal(s.lasers[0].len, 5);
  s.laserClock = -0.14; // cycle starts at 0 for row 1
  run(s, LASER_PERIOD - LASER_FIRE - 0.1);
  assert.equal(s.status, 'playing'); assert.ok(laserState(s, s.lasers[0]) > 0);
  run(s, 0.3);
  assert.equal(s.cause, 'laser');
});
test('stasis stops lasers and drones; a berry shrugs a laser off', () => {
  const s = level('#######', '>S....#', '#h....#', '#######');
  s.stasisUntil = 10; const x = s.enemies[0].x;
  run(s, 5);
  assert.equal(s.status, 'playing'); assert.equal(s.enemies[0].x, x); assert.equal(s.enemies[0].t, 0);
  const b = level('#######', '>S....#', '#######');
  b.shieldUntil = 99; run(b, 5);
  assert.equal(b.status, 'playing');
});
test('the flood rises, kills, and pays when escaped', () => {
  const make = () => { const w = newWorld(5), s = w.s; s.endless!.height = 250; s.shieldUntil = 0; step(s, DT); return s; };
  const s = make();
  assert.ok(s.endless!.flood); s.enemies = []; s.lasers = []; s.cubes = []; s.endless!.nextWisp = 1e9; s.endless!.wisps = [];
  run(s, 14);
  assert.equal(s.cause, 'flood');
  const e = make();
  e.endless!.height = e.endless!.flood!.goal; step(e, DT);
  assert.equal(e.endless!.flood, null); assert.equal(e.endless!.bonus, 50); assert.equal(e.endless!.nextFlood, 500);
});
test('stasis stops the flood', () => {
  const s = newWorld(5).s; s.endless!.height = 250; step(s, DT);
  const y = s.endless!.flood!.y; s.stasisUntil = 99; run(s, 3);
  assert.equal(s.endless!.flood!.y, y);
});
test('the Daily Climb is the same maze every time, and changes with the day', () => {
  const tiles = (seed: number) => { const w = newWorld(seed); w.s.player.y -= 200; growWorld(w); return JSON.stringify([w.s.tiles, w.s.pickups]); };
  assert.equal(tiles(dailySeed('2026-12-22')), tiles(dailySeed('2026-12-22')));
  assert.notEqual(dailySeed('2026-12-22'), dailySeed('2026-12-23'));
});
test('every late zone has a twist with a banner', () => {
  for (let z = 16; z < 60; z++) assert.ok(modTitle(modsOf(z)), `zone ${z}`);
  assert.equal(modTitle(modsOf(0)), null);
});
test('awards count up across runs and fire once', () => {
  const r = { height: 120, score: 1, dots: 10, fruits: 0, beacons: 0, smashes: 0, stasis: 0, nears: 0, floods: 0, bonus: 0, maxCombo: 5, coins: 2 };
  const t1 = addRun(undefined, r, true);
  assert.deepEqual(newAwards(undefined, t1).map((a) => a.id), ['h100', 'c5']);
  assert.equal(newAwards(t1, addRun(t1, r, false)).length, 0);
  assert.equal(new Set(AWARDS.map((a) => a.id)).size, AWARDS.length);
  assert.ok(!awardDone(t1, AWARDS[1]));
});
console.log(`${n} tests passed`);
