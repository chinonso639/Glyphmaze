// Small pictures of things in the maze, for the shop, the menu and the cards. (The maze itself is
// drawn by src/render.ts, which draws the same shapes.)
import React from 'react';
import { View } from 'react-native';
import type { Laser } from './engine';
import { BEACON_COLOR, FRUIT_COLOR } from './hype';
import { C } from './theme';

// the Path Beacon: a golden orb with an arrow pointing up
export function Beacon({ cx, cy, size }: { cx: number; cy: number; size: number }) {
  const d = size * 0.72, c = d * 0.36, w = Math.max(2, d * 0.13);
  return (
    <View style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, borderRadius: d, backgroundColor: BEACON_COLOR, borderWidth: Math.max(1.5, size * 0.05), borderColor: '#ffffff', boxShadow: `0 0 ${size * 0.8}px ${BEACON_COLOR}`, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: c, height: c, borderTopWidth: w, borderLeftWidth: w, borderColor: '#3a2a00', transform: [{ translateY: c * 0.22 }, { rotate: '45deg' }] }} />
    </View>
  );
}

// the Stasis Cell: an ice crystal
export function Stasis({ cx, cy, size }: { cx: number; cy: number; size: number }) {
  const d = size * 0.54, i = d * 0.42;
  return (
    <View style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, backgroundColor: C.stasis, borderWidth: Math.max(1.5, size * 0.05), borderColor: '#ffffff', boxShadow: `0 0 ${size * 0.8}px ${C.stasis}`, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: i, height: i, backgroundColor: '#1a7fa8' }} />
    </View>
  );
}

// a wall laser: its emitter, and the beam (a faint line, then charging, then firing)
export function LaserBeam({ l, st, size, jolt }: { l: Laser; st: number; size: number; jolt: number }) {
  const firing = st === 2, h = firing ? size * (0.34 + 0.12 * jolt) : Math.max(1, size * (0.04 + 0.08 * st));
  const x0 = (l.x + 0.5) * size, y0 = (l.y + 0.5) * size, len = (l.len + 0.5) * size, e = size * 0.5;
  const deg = l.dx > 0 ? 0 : l.dx < 0 ? 180 : 90;
  return (
    <View style={{ position: 'absolute', left: x0, top: y0, width: 0, height: 0, transform: [{ rotate: `${deg}deg` }] }}>
      <View style={{ position: 'absolute', left: 0, top: -h / 2, width: len, height: h, backgroundColor: firing ? '#ffffff' : C.laser, opacity: firing ? 1 : st > 0 ? 0.35 + 0.5 * st * (jolt > 0.4 ? 1 : 0.5) : 0.22, boxShadow: st > 0 ? `0 0 ${size * (firing ? 0.7 : 0.3)}px ${firing ? size * 0.12 : 0}px ${C.laser}` : undefined }} />
      <View style={{ position: 'absolute', left: -e / 2 + size * 0.15, top: -e / 2, width: e, height: e, borderRadius: size * 0.1, backgroundColor: '#2a0d08', borderWidth: Math.max(1.5, size * 0.07), borderColor: st > 0 ? '#ffffff' : C.laser, boxShadow: `0 0 ${size * (0.2 + 0.3 * Math.min(1, st))}px ${C.laser}` }} />
    </View>
  );
}

// the Volt Berry: a glowing violet berry with a leaf and a lightning-white shine
export function Berry({ cx, cy, size }: { cx: number; cy: number; size: number }) {
  const d = size * 0.72, leaf = size * 0.26, hl = d * 0.26;
  return (
    <View style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2 + size * 0.05, width: d, height: d }}>
      <View style={{ position: 'absolute', width: d, height: d, borderRadius: d, backgroundColor: FRUIT_COLOR, borderWidth: Math.max(1.5, size * 0.05), borderColor: '#f3d6ff', boxShadow: `0 0 ${size * 0.7}px ${FRUIT_COLOR}` }} />
      <View style={{ position: 'absolute', left: d * 0.2, top: d * 0.18, width: hl, height: hl, borderRadius: hl, backgroundColor: '#ffffff' }} />
      <View style={{ position: 'absolute', left: d / 2 - leaf * 0.1, top: -leaf * 0.75, width: leaf, height: leaf * 0.55, borderTopLeftRadius: leaf, borderBottomRightRadius: leaf, backgroundColor: C.exit, boxShadow: `0 0 ${leaf}px ${C.exit}` }} />
    </View>
  );
}

export function Star({ cx, cy, size, color = C.star, glow }: { cx: number; cy: number; size: number; color?: string; glow?: boolean }) {
  // a chunky 4-point sparkle built from overlapping squares
  const d = size * 0.62;
  return (
    <View style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, filter: glow ? `drop-shadow(0 0 ${Math.round(d * 0.3)}px ${color})` : undefined }}>
      <View style={{ position: 'absolute', width: d, height: d, backgroundColor: color, transform: [{ rotate: '45deg' }, { scale: 0.8 }] }} />
      <View style={{ position: 'absolute', width: d, height: d, backgroundColor: color, transform: [{ scaleX: 0.35 }, { scaleY: 1.35 }] }} />
      <View style={{ position: 'absolute', width: d, height: d, backgroundColor: color, transform: [{ scaleY: 0.35 }, { scaleX: 1.35 }] }} />
    </View>
  );
}
