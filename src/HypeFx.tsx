// Visuals for endless-mode scoring: the racing score counter, combo badge,
// floating "+points" popups and the big catchphrase splash.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { isCalm } from './calm';
import { COMBO_WINDOW, HYPE_LIFE, Hype, Popup, fmt } from './hype';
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

// "+120" floating up from where you landed (drawn inside the scrolling board)
export function Popups({ popups, clock, size }: { popups: Popup[]; clock: number; size: number }) {
  return (
    <>
      {popups.map((p, i) => {
        const k = (clock - p.t0) / 0.9;
        const scale = (p.big ? 1.4 : 1) * slam(k * 3, 2.2);
        const fs = Math.max(13, size * 0.62);
        return (
          <Text
            key={`pp${i}_${p.t0}`}
            style={{
              position: 'absolute', left: (p.x + 0.5) * size - 80, width: 160, top: (p.y - 0.4 - k * 1.6) * size - fs / 2,
              textAlign: 'center', fontSize: fs, fontWeight: '900', color: '#ffffff', opacity: Math.min(1, (1 - k) * 2.5),
              textShadowColor: p.color, textShadowRadius: 10, transform: [{ scale }],
            }}
          >
            {p.text}
          </Text>
        );
      })}
    </>
  );
}

// the big catchphrase splash in the middle of the screen
export function Catchphrase({ hype, clock, accent }: { hype: Hype; clock: number; accent: string }) {
  const age = clock - hype.t0;
  const life = HYPE_LIFE[hype.level];
  const k = age / life;
  const big = hype.level >= 2;
  const color = hype.level === 3 ? (isCalm() || Math.floor(clock * 10) % 2 ? GOLD : '#ffffff') : hype.level === 2 ? rainbow(clock) : accent;
  const scale = slam(age / 0.6, big ? 3.2 : 2.2) * (1 + 0.04 * Math.sin(age * 14));
  const fade = Math.min(1, age / 0.08, (1 - k) / 0.2);
  const rise = k > 0.75 ? (k - 0.75) * 4 * -40 : 0;
  const rot = (big ? -7 : -4) + Math.sin(age * 5) * 2;
  const ring = Math.min(1, age / 0.5);
  const fs = hype.level === 3 ? 40 : big ? 46 : 32;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', opacity: fade }]}>
      {big && !isCalm() && (
        // spinning sunburst rays
        <View style={{ position: 'absolute', width: 0, height: 0, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: `${age * 70}deg` }] }}>
          {Array.from({ length: 12 }, (_, i) => (
            <View key={i} style={{ position: 'absolute', width: 520, height: 14, backgroundColor: i % 2 ? color : '#ffffff', opacity: 0.16 * (1 - k), transform: [{ rotate: `${i * 15}deg` }] }} />
          ))}
        </View>
      )}
      {/* shockwave */}
      <View style={{ position: 'absolute', width: 60 + ring * 420, height: 60 + ring * 420, borderRadius: 400, borderWidth: Math.max(1, 10 * (1 - ring)), borderColor: color, opacity: 1 - ring, boxShadow: `0 0 30px ${color}` }} />
      <View style={{ alignItems: 'center', transform: [{ translateY: rise }, { rotate: `${rot}deg` }, { scale }] }}>
        <Text style={[styles.phrase, { fontSize: fs, color: '#ffffff', textShadowColor: color, textShadowRadius: 18 }]}>{hype.text}</Text>
        <Text style={[styles.phraseSub, { color, textShadowColor: color }]}>{hype.sub}</Text>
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
