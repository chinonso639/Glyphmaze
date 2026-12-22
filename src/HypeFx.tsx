// Visuals for endless-mode scoring: the racing score counter, the combo badge and the final score.
// (Floating points and catchphrases are drawn by src/render.ts.)
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { isCalm } from './calm';
import { COMBO_WINDOW, fmt } from './hype';
import { C, PALETTES } from './theme';

const GOLD = '#ffd23f';
const rainbow = (clock: number, speed = 12) => PALETTES[Math.floor(clock * (isCalm() ? 1.5 : speed)) % PALETTES.length].edge;

// elastic "slam in": starts big, overshoots, settles at 1
function slam(t: number, from: number) {
  if (t >= 1) return 1;
  return 1 + (from - 1) * Math.exp(-6 * t) * Math.cos(t * 9);
}

export function ScoreCounter({ shown, popAge, beaten, accent, clock, height }: { shown: number; popAge: number; beaten: boolean; accent: string; clock: number; height: number }) {
  const pop = 1 + 0.32 * Math.exp(-popAge * 11);
  const color = beaten ? (!isCalm() && Math.floor(clock * 6) % 2 ? GOLD : '#fff3b0') : '#ffffff';
  const glow = beaten ? GOLD : accent;
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={[styles.score, { color, textShadowColor: glow, textShadowRadius: 10 + 14 * Math.exp(-popAge * 6), transform: [{ scale: pop }] }]}>{fmt(shown)}</Text>
      <Text style={[styles.small, { color: beaten ? GOLD : C.dim }]}>{beaten ? '★ NEW HIGH SCORE ★' : `${height} M`}</Text>
    </View>
  );
}

export function ComboBadge({ combo, since, clock, accent }: { combo: number; since: number; clock: number; accent: string }) {
  if (combo < 2) return <View style={{ width: 70 }} />;
  const left = Math.max(0, 1 - since / COMBO_WINDOW);
  const hot = combo >= 5;
  const color = hot ? rainbow(clock, 8) : accent;
  const beat = 1 + 0.12 * Math.abs(Math.sin(clock * (6 + combo)));
  return (
    <View style={{ width: 70, alignItems: 'flex-end' }}>
      <Text style={[styles.combo, { color, textShadowColor: color, transform: [{ scale: beat }, { rotate: '-8deg' }] }]}>x{combo}</Text>
      <View style={{ width: 54, height: 4, backgroundColor: '#1d2a38', marginTop: 2 }}>
        <View style={{ width: `${left * 100}%`, height: 4, backgroundColor: color, boxShadow: `0 0 6px ${color}` }} />
      </View>
    </View>
  );
}

// end-of-run score that counts up, with a fanfare for a new high score
export function FinalScore({ score, age, isBest, clock }: { score: number; age: number; isBest: boolean; clock: number }) {
  const t = Math.min(1, age / 1.3);
  const shown = score * (1 - Math.pow(1 - t, 3));
  const landed = t >= 1;
  const color = isBest && landed ? (isCalm() || Math.floor(clock * 8) % 2 ? GOLD : '#ffffff') : '#ffffff';
  const s = landed ? slam((age - 1.3) / 0.5, 1.5) : 1 + 0.05 * Math.sin(age * 40);
  return (
    <View style={{ alignItems: 'center', marginVertical: 6 }}>
      <Text style={[styles.final, { color, textShadowColor: isBest ? GOLD : '#38e8ff', transform: [{ scale: s }] }]}>{fmt(shown)}</Text>
      {isBest && landed && (
        <Text style={[styles.newBest, { transform: [{ scale: slam((age - 1.3) / 0.6, 2.5) }, { rotate: '-4deg' }] }]}>★ NEW HIGH SCORE! ★</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  score: { fontSize: 30, fontWeight: '900', letterSpacing: 1, fontVariant: ['tabular-nums'] },
  small: { fontSize: 10, fontWeight: '900', letterSpacing: 2, marginTop: -2 },
  combo: { fontSize: 24, fontWeight: '900', textShadowRadius: 10 },
  phrase: { fontWeight: '900', letterSpacing: 3, textAlign: 'center', paddingHorizontal: 10 },
  phraseSub: { fontSize: 15, fontWeight: '900', letterSpacing: 4, marginTop: 4, textShadowRadius: 10 },
  final: { fontSize: 52, fontWeight: '900', textShadowRadius: 18, fontVariant: ['tabular-nums'] },
  newBest: { color: GOLD, fontSize: 18, fontWeight: '900', letterSpacing: 2, textShadowColor: GOLD, textShadowRadius: 12, marginTop: 4 },
});
