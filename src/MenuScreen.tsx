import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Star } from './Board';
import { Btn, Toggle } from './GameScreen';
import { Mission, isDone, missionsFor } from './missions';
import { LEVELS } from './levels';
import { Progress } from './storage';
import { fmt } from './hype';
import { C, paletteFor } from './theme';

// The hand-made stages are hidden for now: the game is all about the endless climb.
// Set this to true to bring the stage list, stars and CONTINUE button back.
export const SHOW_STAGES = false;

type Settings = { sound: boolean; music: boolean; haptics: boolean };
type Props = {
  progress: Progress; settings: Settings; onSetting: (k: keyof Settings) => void;
  onPlay: (index: number) => void; onEndless: () => void; onShop: () => void; onClaim: (m: Mission) => void; onReset: () => void;
};

export default function MenuScreen({ progress, settings, onSetting, onPlay, onEndless, onShop, onClaim, onReset }: Props) {
  const insets = useSafeAreaInsets();
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT((v) => v + 1), 120);
    return () => clearInterval(id);
  }, []);
  const totalStars = Object.values(progress.best).reduce((a, b) => a + b, 0);
  const next = Math.min(progress.unlocked, LEVELS.length - 1);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingTop: insets.top + 30, paddingBottom: insets.bottom + 30, alignItems: 'center' }}>
      <Logo t={t} />
      <Text style={styles.tag}>SWIPE • SLIDE • SURVIVE</Text>

      <View style={styles.stats}>
        {SHOW_STAGES ? (
          <View style={styles.stat}>
            <View style={{ width: 18, height: 18 }}><Star cx={9} cy={9} size={22} /></View>
            <Text style={styles.statText}>{totalStars}/{LEVELS.length * 3}</Text>
          </View>
        ) : (
          <View style={styles.stat}>
            <Text style={[styles.statText, { color: C.dim, fontSize: 12, letterSpacing: 2 }]}>HIGH SCORE</Text>
            <Text style={[styles.statText, { color: C.star, textShadowColor: C.star, textShadowRadius: 8 }]}>{fmt(progress.bestScore ?? 0)}</Text>
            <Text style={[styles.statText, { color: C.dim, fontSize: 12 }]}>· {progress.bestHeight ?? 0} M</Text>
          </View>
        )}
        <View style={styles.stat}>
          <View style={styles.coin} />
          <Text style={styles.statText}>{progress.coins}</Text>
        </View>
      </View>

      <View style={{ width: 280 }}>
        {SHOW_STAGES ? (
          <>
            <Btn label={progress.unlocked ? `CONTINUE  ·  ${next + 1}` : 'PLAY'} color={C.player} onPress={() => onPlay(next)} />
            <Pressable onPress={onEndless} style={({ pressed }) => [styles.endless, pressed && { transform: [{ translateY: 2 }] }]}>
              <Text style={styles.endlessTitle}>ENDLESS CLIMB</Text>
              <Text style={styles.endlessSub}>{progress.bestHeight ? `BEST ${progress.bestHeight} M` : 'OUTRUN THE SURGE'}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Btn label="PLAY" color={C.player} onPress={onEndless} />
            <Text style={[styles.endlessSub, { textAlign: 'center', marginTop: 10 }]}>CLIMB FOREVER · OUTRUN THE SURGE</Text>
            <Btn label="SHOP" color={C.coin} onPress={onShop} />
          </>
        )}
      </View>

      {SHOW_STAGES && <Text style={styles.section}>STAGES</Text>}
      {SHOW_STAGES && <View style={styles.grid}>
        {LEVELS.map((lv, i) => {
          const locked = i > progress.unlocked;
          const stars = progress.best[i] ?? 0;
          const pal = paletteFor(i);
          return (
            <Pressable
              key={i}
              disabled={locked}
              onPress={() => onPlay(i)}
              style={({ pressed }) => [styles.cell, { borderColor: pal.edge, backgroundColor: pal.fill, boxShadow: `0 0 12px ${pal.edge}` }, locked && styles.cellLocked, pressed && { transform: [{ scale: 0.95 }] }]}
            >
              <Text style={[styles.cellNum, { textShadowColor: pal.edge, textShadowRadius: 8 }, locked && { color: C.dim, textShadowRadius: 0 }]}>{locked ? '✕' : i + 1}</Text>
              <View style={{ flexDirection: 'row', gap: 2, height: 14 }}>
                {[0, 1, 2].map((k) => (
                  <View key={k} style={{ width: 12, height: 12 }}>
                    <Star cx={6} cy={6} size={14} color={k < stars ? C.star : '#26384a'} />
                  </View>
                ))}
              </View>
            </Pressable>
          );
        })}
      </View>}

      {!SHOW_STAGES && <Missions progress={progress} onClaim={onClaim} />}

      <View style={styles.settings}>
        <Toggle label="SOUND" on={settings.sound} onPress={() => onSetting('sound')} />
        <Toggle label="MUSIC" on={settings.music} onPress={() => onSetting('music')} />
        <Toggle label="VIBRATION" on={settings.haptics} onPress={() => onSetting('haptics')} />
      </View>

      <Pressable onPress={onReset} style={{ marginTop: 22 }}>
        <Text style={{ color: C.dim, fontSize: 11, letterSpacing: 2, fontWeight: '700' }}>{SHOW_STAGES ? 'RESET PROGRESS' : 'RESET BEST'}</Text>
      </Pressable>
    </ScrollView>
  );
}

// today's three missions, with a claim button once one is done
function Missions({ progress, onClaim }: { progress: Progress; onClaim: (m: Mission) => void }) {
  const ms = missionsFor(progress.missions);
  return (
    <View style={styles.missions}>
      <Text style={styles.section}>DAILY MISSIONS</Text>
      {ms.list.map((m) => {
        const got = Math.min(m.goal, ms.progress[m.id] ?? 0), done = isDone(ms, m), claimed = ms.claimed.includes(m.id);
        return (
          <View key={m.id} style={[styles.mission, done && !claimed && { borderColor: C.exit, boxShadow: `0 0 12px ${C.exit}` }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.missionText, claimed && { color: C.dim }]}>{m.text}</Text>
              <View style={styles.missionBar}>
                <View style={{ width: `${(got / m.goal) * 100}%`, height: '100%', backgroundColor: done ? C.exit : C.wallEdge }} />
              </View>
              <Text style={styles.missionSub}>{m.kind === 'height' ? `${got} / ${m.goal} M` : `${fmt(got)} / ${fmt(m.goal)}`}</Text>
            </View>
            {claimed ? (
              <Text style={[styles.missionSub, { color: C.exit, fontSize: 13 }]}>✓</Text>
            ) : (
              <Pressable disabled={!done} onPress={() => onClaim(m)} style={[styles.claim, done ? { backgroundColor: C.coin, borderColor: C.coin } : null]}>
                <View style={[styles.coin, { width: 11, height: 11, borderWidth: 1.5 }]} />
                <Text style={[styles.claimText, { color: done ? C.bg : C.coin }]}>{done ? `CLAIM ${m.reward}` : m.reward}</Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </View>
  );
}

// Block-letter logo: the hero glyph bouncing next to the title
function Logo({ t }: { t: number }) {
  const bounce = Math.abs(Math.sin(t / 3)) * 10;
  return (
    <View style={{ alignItems: 'center', marginBottom: 8 }}>
      <View style={[styles.hero, { transform: [{ translateY: -bounce }] }]}>
        <View style={styles.eye} />
        <View style={styles.eye} />
      </View>
      <Text style={styles.logo}>GLYPH</Text>
      <Text style={[styles.logo, { color: C.wallEdge, marginTop: -10 }]}>DASH</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { width: 56, height: 56, borderRadius: 10, backgroundColor: C.player, borderBottomWidth: 7, borderColor: C.playerDark, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, marginBottom: 14 },
  eye: { width: 9, height: 15, backgroundColor: '#140600' },
  logo: { color: C.text, fontSize: 54, fontWeight: '900', letterSpacing: 8, textShadowColor: C.wallEdge, textShadowRadius: 14 },
  tag: { color: C.dot, fontSize: 12, fontWeight: '800', letterSpacing: 4, marginBottom: 20 },
  stats: { flexDirection: 'row', gap: 26, marginBottom: 10 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statText: { color: C.text, fontWeight: '900', fontSize: 16 },
  coin: { width: 16, height: 16, borderRadius: 8, backgroundColor: C.coin, borderWidth: 2, borderColor: '#fff3c4' },
  section: { color: C.dim, fontSize: 12, fontWeight: '900', letterSpacing: 4, marginTop: 30, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, maxWidth: 340 },
  cell: { width: 76, height: 76, borderWidth: 3, borderColor: C.wallEdge, backgroundColor: C.wall, alignItems: 'center', justifyContent: 'center', gap: 4 },
  cellLocked: { borderColor: '#1d3444', backgroundColor: '#05090e', boxShadow: undefined },
  endless: { marginTop: 12, borderWidth: 3, borderColor: C.spike, backgroundColor: '#1a0208', paddingVertical: 10, alignItems: 'center', boxShadow: `0 0 16px ${C.spike}` },
  endlessTitle: { color: '#ffffff', fontSize: 16, fontWeight: '900', letterSpacing: 3, textShadowColor: C.spike, textShadowRadius: 10 },
  endlessSub: { color: '#ff8fa3', fontSize: 11, fontWeight: '800', letterSpacing: 2, marginTop: 2 },
  settings: { width: 280, marginTop: 24 },
  missions: { width: 320, maxWidth: '92%', alignItems: 'stretch' },
  mission: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: '#1d3444', backgroundColor: C.panel, padding: 10, marginBottom: 8 },
  missionText: { color: C.text, fontSize: 12, fontWeight: '900', letterSpacing: 1.5 },
  missionBar: { height: 5, backgroundColor: '#16263a', marginTop: 6, overflow: 'hidden' },
  missionSub: { color: C.dim, fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginTop: 4 },
  claim: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 2, borderColor: '#5a4a2a', paddingHorizontal: 9, paddingVertical: 6 },
  claimText: { fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  soundBtn: { marginTop: 28, borderWidth: 2, borderColor: C.wallEdge, paddingHorizontal: 18, paddingVertical: 10 },
  soundText: { color: C.wallEdge, fontWeight: '900', letterSpacing: 3, fontSize: 13 },
  cellNum: { color: C.text, fontSize: 24, fontWeight: '900' },
});
