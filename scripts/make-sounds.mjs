// Synthesizes the game's electric sound effects into assets/sounds/*.wav.
// Run: node scripts/make-sounds.mjs
import { writeFileSync } from 'node:fs';
const SR = 22050;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

function wav(name, dur, fn) {
  const n = Math.floor(SR * dur);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  const ph = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const t = i / SR, k = t / dur;
    const v = Math.max(-1, Math.min(1, fn(t, k, (f, j = 0) => (ph[j] = (ph[j] + f / SR) % 1))));
    const fade = Math.min(1, (n - i) / (SR * 0.004)); // no click at the end
    buf.writeInt16LE(Math.round(v * fade * 32000), 44 + i * 2);
  }
  writeFileSync(`assets/sounds/${name}.wav`, buf);
}
const saw = (p) => p * 2 - 1;
const sq = (p) => (p < 0.5 ? 1 : -1);
const crush = (v, bits) => Math.round(v * bits) / bits;
// crackle: sparse random spikes, like arcing electricity
const crackle = (amt) => (Math.abs(rnd()) > 1 - amt ? rnd() : 0);

// slide: a quick descending zap with crackle
wav('zap', 0.2, (t, k, osc) => {
  const f = 1400 * Math.pow(0.12, k);
  const env = Math.pow(1 - k, 1.6);
  return crush(0.45 * saw(osc(f)) + 0.35 * crackle(0.25), 6) * env * 0.8;
});
// bump: short low buzz + click when hitting a wall
wav('bump', 0.11, (t, k, osc) => {
  const env = Math.pow(1 - k, 3);
  return (0.6 * sq(osc(70 + 60 * (1 - k))) + 0.4 * rnd() * (k < 0.15 ? 1 : 0)) * env * 0.6;
});
// dot: tiny bright blip
wav('dot', 0.05, (t, k, osc) => sq(osc(1500 + 900 * k)) * (1 - k) * 0.22);
// star: buzzy rising arpeggio
wav('star', 0.36, (t, k, osc) => {
  const notes = [880, 1175, 1568, 2093];
  const f = notes[Math.min(3, Math.floor(k * 4))];
  return (0.5 * sq(osc(f)) + 0.15 * crackle(0.1)) * (1 - k * 0.7) * 0.4;
});
// coin: two-tone ping
wav('coin', 0.2, (t, k, osc) => sq(osc(k < 0.35 ? 988 : 1319)) * (1 - k) * 0.3);
// death: big electric short-circuit
wav('die', 0.7, (t, k, osc) => {
  const f = 220 * Math.pow(0.2, k) + 40 * Math.sin(t * 90);
  const env = Math.pow(1 - k, 1.2);
  return crush(0.45 * saw(osc(f)) + 0.55 * crackle(0.5), 4) * env * 0.85;
});
// win: rising power-up surge
wav('win', 0.8, (t, k, osc) => {
  const notes = [523, 659, 784, 1047, 1319, 1568];
  const f = notes[Math.min(5, Math.floor(k * 7))] * (1 + 0.01 * Math.sin(t * 160));
  return (0.45 * sq(osc(f)) + 0.2 * saw(osc(f * 0.5, 1)) + 0.1 * crackle(0.08)) * Math.min(1, (1 - k) * 3) * 0.4;
});
// cube: metallic "shing" as spikes shoot out
wav('cube', 0.35, (t, k, osc) => {
  const ring = 0.35 * sq(osc(2350, 0)) + 0.25 * sq(osc(3170, 1)) + 0.2 * saw(osc(180 * (1 - k * 0.5), 2));
  return (ring + 0.35 * rnd() * (k < 0.12 ? 1 : 0.15)) * Math.pow(1 - k, 2) * 0.55;
});
// power: eating a Volt Berry, a fat wobbling sweep up that ends in a buzzing chord
wav('power', 0.9, (t, k, osc) => {
  const f = 200 * Math.pow(6, Math.min(1, k * 1.6)) * (1 + 0.06 * Math.sin(t * 50));
  const chord = k > 0.55 ? 0.3 * sq(osc(1047, 1)) + 0.2 * sq(osc(1568, 2)) : 0;
  return crush(0.4 * saw(osc(f)) + chord + 0.12 * crackle(0.15), 8) * Math.min(1, (1 - k) * 2.5) * 0.5;
});
// smash: crunchy pop when you plough through a drone or wisp
wav('smash', 0.25, (t, k, osc) => {
  const env = Math.pow(1 - k, 2.2);
  return crush(0.5 * sq(osc(600 * Math.pow(0.15, k))) + 0.5 * rnd(), 5) * env * 0.6;
});
// unshield: the power running out, a short falling wobble
wav('unshield', 0.4, (t, k, osc) => saw(osc(900 * Math.pow(0.25, k) * (1 + 0.1 * Math.sin(t * 70)))) * (1 - k) * 0.35);
// reveal: eating a Path Beacon, a sparkling run of rising chimes
wav('reveal', 0.75, (t, k, osc) => {
  const notes = [784, 988, 1175, 1568, 1976, 2349];
  const f = notes[Math.min(5, Math.floor(k * 9))];
  return (0.35 * Math.sin(osc(f) * Math.PI * 2) + 0.2 * sq(osc(f * 2, 1)) * 0.5 + 0.08 * crackle(0.05)) * Math.min(1, (1 - k) * 2) * 0.6;
});
// surge: the Surge sprinting: a rising and falling alarm wail with a low growl
wav('surge', 1.3, (t, k, osc) => {
  const f = 520 + 380 * Math.sin(t * 2 * Math.PI * 1.6);
  return crush(0.4 * sq(osc(f, 0)) + 0.3 * saw(osc(70 + 20 * Math.sin(t * 40), 1)) + 0.1 * crackle(0.2), 7) * Math.min(1, t * 20, (1 - k) * 3) * 0.55;
});
// crumble: floor cracking and giving way, a low rumble with a few sharp cracks
wav('crumble', 0.55, (t, k, osc) => {
  const crack = Math.exp(-((t * 40) % 5) * 1.2) * (Math.floor(t * 8) % 2 ? 0.5 : 1);
  return (0.5 * crackle(0.6) * crack + 0.35 * saw(osc(55 * (1 - k * 0.4), 0)) * (1 - k)) * Math.min(1, t * 60) * 0.7;
});
// pad: a springy upward boing
wav('pad', 0.3, (t, k, osc) => (0.5 * Math.sin(osc(260 + 700 * k * k, 0) * Math.PI * 2) + 0.15 * sq(osc(520 + 1400 * k * k, 1))) * Math.min(1, t * 80, (1 - k) * 2.5) * 0.55);
// ---- music: two loops of the same length that play together. The danger layer fades in as the Surge closes in.
const BPM = 128, BEAT = 60 / BPM, BARS = 8, LOOP = BARS * 4 * BEAT;
const ROOTS = [55, 55, 43.65, 49, 55, 55, 41.2, 49]; // A A F G A A E G (bass, Hz)
const ARP = [0, 3, 7, 12, 7, 3, 10, 7]; // minor arpeggio, semitones
wav('music', LOOP, (t, k, osc) => {
  const beat = t / BEAT, bar = Math.floor(beat / 4) % BARS, root = ROOTS[bar];
  const sixteenth = Math.floor(beat * 4), sp = (beat * 4) % 1;
  // pumping bass on the eighths
  const ep = (beat * 2) % 1;
  const bass = saw(osc(root * 2, 0)) * Math.pow(1 - ep, 1.5) * 0.35;
  // glittering arpeggio
  const n = ARP[sixteenth % 8] + (bar % 4 === 3 ? 2 : 0);
  const arp = sq(osc(root * 8 * Math.pow(2, n / 12), 1)) * Math.pow(1 - sp, 3) * 0.09;
  // soft kick on every beat
  const bp = beat % 1;
  const kick = Math.sin(2 * Math.PI * (50 + 120 * Math.pow(1 - bp, 8)) * bp * BEAT) * Math.pow(1 - bp, 4) * 0.5;
  return (bass + arp + kick) * 0.8;
});
wav('danger', LOOP, (t, k, osc) => {
  const beat = t / BEAT, sp = (beat * 4) % 1, bar = Math.floor(beat / 4) % BARS;
  const hat = rnd() * Math.pow(1 - sp, 10) * 0.25; // fast hi-hats
  const siren = sq(osc(ROOTS[bar] * 16 * (1 + 0.04 * Math.sin(t * 2 * Math.PI * 4)), 2)) * 0.05; // alarm wobble
  const bp = (beat * 2) % 1;
  const snare = (beat % 2) >= 1 && bp < 0.5 ? rnd() * Math.pow(1 - bp * 2, 4) * 0.3 : 0;
  return crush(hat + siren + snare, 10);
});
console.log('sounds written');
// (new sounds go at the end: the noise is one seeded stream, so adding one higher up changes every file after it)
// laser: a short hard-edged beam shot
wav('laser', 0.28, (t, k, osc) => crush(0.5 * saw(osc(900 * Math.pow(0.45, k), 0)) + 0.3 * sq(osc(225, 1)) + 0.25 * crackle(0.3), 8) * Math.pow(1 - k, 1.3) * 0.45);
// freeze: a glassy falling shimmer
wav('freeze', 0.8, (t, k, osc) => {
  const notes = [2637, 2093, 1760, 1319, 1047, 784];
  const f = notes[Math.min(5, Math.floor(k * 8))];
  return (0.4 * Math.sin(osc(f) * Math.PI * 2) + 0.2 * Math.sin(osc(f * 2.01, 1) * Math.PI * 2) + 0.05 * crackle(0.05)) * Math.min(1, (1 - k) * 2) * 0.6;
});
