// The home screen: logo, best score and height, a big PLAY button, the shop and daily
// missions, and a settings panel, all on one screen over a slowly scrolling neon maze.
import React, { memo, useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Star } from './Board';
import { BANK } from './chunkbank';
import { CHUNK_H, WORLD_W } from './chunkspec';
import { Settings, Toggle } from './GameScreen';
import { AWARDS, Award, awardDone } from './awards';
import { fmt } from './hype';
import { LEVELS } from './levels';
import { Mission, isDone, missionsFor, today } from './missions';
import { skinById, skinLook } from './skins';
import { Progress } from './storage';
import { C, paletteFor } from './theme';

// The hand-made stages are hidden for now: the game is all about the endless climb.
// Set this to true to bring the STAGES tile (stage list, stars) back.
export const SHOW_STAGES = false;

type Props = {
  progress: Progress; settings: Settings; onSetting: (k: keyof Settings) => void;
  onPlay: (index: number) => void; onEndless: () => void; onShop: () => void; onClaim: (m: Mission) => void; onReset: () => void;
  onDaily: () => void; onAward: (a: Award) => void;
};
type Sheet = 'missions' | 'awards' | 'settings' | 'stages' | null;

export default function MenuScreen({ progress, settings, onSetting, onPlay, onEndless, onShop, onClaim, onReset, onDaily, onAward }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [t, setT] = useState(0);
  const [sheet, setSheet] = useState<Sheet>(null);
  useEffect(() => {
    const id = setInterval(() => setT((v) => v + 1), 60);
    return () => clearInterval(id);
  }, []);
  const clock = t * 0.06;
  const ms = missionsFor(progress.missions);
  const toClaim = ms.list.filter((m) => isDone(ms, m) && !ms.claimed.includes(m.id)).length;
  const doneCount = ms.list.filter((m) => isDone(ms, m)).length;
  const won = AWARDS.filter((a) => awardDone(progress.totals, a)).length, awardsToClaim = AWARDS.filter((a) => awardDone(progress.totals, a) && !progress.awards?.includes(a.id)).length;
  const daily = progress.daily?.day === today() ? progress.daily : null;
  const short = height < 720; // small phones: tighten everything up
  const skin = skinLook(skinById(progress.skin), clock);
  const pulse = 1 + 0.035 * Math.sin(clock * 4);
  const W = Math.min(width, 440) - 40;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <MazeBackdrop width={width} height={height} />
      {/* darken the middle so the buttons stay easy to read */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.vignette]} />

      <View style={[styles.page, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 18 }]}>
        {/* top bar: wallet and settings */}
        <View style={[styles.topBar, { width: W }]}>
          <Pressable onPress={onShop} style={styles.wallet} hitSlop={8}>
            <View style={styles.coin} />
            <Text style={styles.walletText}>{fmt(progress.coins)}</Text>
          </Pressable>
          <Pressable onPress={() => setSheet('settings')} style={styles.iconBtn} hitSlop={8}>
            <Gear />
          </Pressable>
        </View>

        {/* logo */}
        <View style={styles.hero}>
          <View style={[styles.glyph, { backgroundColor: skin.body, borderColor: skin.dark, boxShadow: `0 0 28px ${skin.glow}`, transform: [{ translateY: -Math.abs(Math.sin(clock * 2.2)) * 12 }] }]}>
            <View style={[styles.eye, { backgroundColor: skin.eye }]} />
            <View style={[styles.eye, { backgroundColor: skin.eye }]} />
          </View>
          <Text style={[styles.logo, short && styles.logoShort]}>GLYPH</Text>
          <Text style={[styles.logo, styles.logoDash, short && styles.logoShort]}>DASH</Text>
          <Text style={styles.tag}>SWIPE • SLIDE • SURVIVE</Text>
        </View>

        {/* best run */}
        <View style={[styles.stats, { width: W }]}>
          <Stat label="BEST SCORE" value={fmt(progress.bestScore ?? 0)} color={C.star} />
          <Stat label="BEST HEIGHT" value={`${progress.bestHeight ?? 0} M`} color={C.wallEdge} />
        </View>

        {/* actions */}
        <View style={{ width: W, gap: 12 }}>
          <Pressable onPress={onEndless} style={({ pressed }) => [styles.play, { transform: [{ scale: pressed ? 0.97 : pulse }] }]}>
            <View style={styles.playArrow} />
            <Text style={styles.playText}>PLAY</Text>
          </Pressable>
          <Pressable onPress={onDaily} style={({ pressed }) => [styles.daily, pressed && { transform: [{ scale: 0.97 }] }]}>
            <View>
              <Text style={styles.dailyText}>DAILY CLIMB</Text>
              <Text style={styles.tileSub}>{'TODAY\'S MAZE, SAME FOR ALL'}</Text>
            </View>
            <Text style={[styles.dailyText, { color: daily ? C.star : C.text, fontSize: 14 }]}>{daily ? fmt(daily.score) : 'NEW!'}</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Tile label="SHOP" sub="POWER & SKINS" color={C.coin} onPress={onShop}>
              <View style={[styles.miniGlyph, { backgroundColor: skin.body, borderColor: skin.dark }]} />
            </Tile>
            <Tile label="MISSIONS" sub={`${doneCount}/${ms.list.length} DONE TODAY`} color={C.exit} onPress={() => setSheet('missions')} badge={toClaim}>
              <View style={{ flexDirection: 'row', gap: 3 }}>
                {ms.list.map((m) => <View key={m.id} style={[styles.missionPip, isDone(ms, m) && { backgroundColor: C.exit }]} />)}
              </View>
            </Tile>
            <Tile label="AWARDS" sub={`${won}/${AWARDS.length} EARNED`} color={C.star} onPress={() => setSheet('awards')} badge={awardsToClaim}>
              <View style={{ width: 22, height: 22 }}><Star cx={11} cy={11} size={26} /></View>
            </Tile>
            {SHOW_STAGES && <Tile label="STAGES" sub={`${progress.unlocked + 1}/${LEVELS.length}`} color={C.wallEdge} onPress={() => setSheet('stages')} />}
          </View>
        </View>
      </View>

      {sheet && (
        <Pressable style={styles.backdrop} onPress={() => setSheet(null)}>
          <Pressable style={[styles.sheet, { width: W + 10, paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{sheet === 'missions' ? 'DAILY MISSIONS' : sheet === 'awards' ? 'AWARDS' : sheet === 'settings' ? 'SETTINGS' : 'STAGES'}</Text>
              <Pressable onPress={() => setSheet(null)} hitSlop={10} style={styles.close}><Text style={styles.closeText}>✕</Text></Pressable>
            </View>
            {sheet === 'missions' && <Missions progress={progress} onClaim={onClaim} />}
            {sheet === 'awards' && <Awards progress={progress} onAward={onAward} />}
            {sheet === 'settings' && (
              <View>
                <Toggle label="SOUND" on={settings.sound} onPress={() => onSetting('sound')} />
                <Toggle label="MUSIC" on={settings.music} onPress={() => onSetting('music')} />
                <Toggle label="VIBRATION" on={settings.haptics} onPress={() => onSetting('haptics')} />
                <Toggle label="LESS FLASHING" on={settings.calm} onPress={() => onSetting('calm')} />
                <Pressable onPress={onReset} style={styles.reset}>
                  <Text style={styles.resetText}>{SHOW_STAGES ? 'RESET PROGRESS' : 'RESET BEST SCORE'}</Text>
                </Pressable>
              </View>
            )}
            {sheet === 'stages' && <Stages progress={progress} onPlay={(i) => { setSheet(null); onPlay(i); }} />}
          </Pressable>
        </Pressable>
      )}
    </View>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={[styles.stat, { borderColor: color + '55' }]}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, { color, textShadowColor: color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

function Tile({ label, sub, color, onPress, badge = 0, children }: { label: string; sub: string; color: string; onPress: () => void; badge?: number; children?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tile, { borderColor: color, boxShadow: `0 0 12px ${color}55` }, pressed && { transform: [{ scale: 0.96 }] }]}>
      <View style={{ height: 22, justifyContent: 'center' }}>{children}</View>
      <Text style={[styles.tileLabel, { color }]}>{label}</Text>
      <Text style={styles.tileSub}>{sub}</Text>
      {badge > 0 && (
        <View style={styles.badge}><Text style={styles.badgeText}>{badge}</Text></View>
      )}
    </Pressable>
  );
}

// a little cog: a ring with teeth
function Gear() {
  return (
    <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
      {[0, 45, 90, 135].map((a) => (
        <View key={a} style={{ position: 'absolute', width: 6, height: 22, backgroundColor: C.wallEdge, transform: [{ rotate: `${a}deg` }] }} />
      ))}
      <View style={{ width: 15, height: 15, borderRadius: 8, backgroundColor: C.wallEdge }} />
      <View style={{ position: 'absolute', width: 7, height: 7, borderRadius: 4, backgroundColor: C.bg }} />
    </View>
  );
}

// A real chunk of the endless maze, dim, scrolling slowly down behind the menu (it loops).
const MazeBackdrop = memo(function MazeBackdrop({ width, height }: { width: number; height: number }) {
  const size = Math.ceil(width / WORLD_W);
  const rows = CHUNK_H - 1, loop = rows * size;
  const copies = Math.ceil(height / loop) + 1;
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.loop(Animated.timing(y, { toValue: loop, duration: 30000, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }));
    a.start();
    return () => a.stop();
  }, [y, loop]);
  const pal = paletteFor(0);
  const map = BANK[3][2][1];
  const wall = (x: number, r: number) => x < 0 || x >= WORLD_W || map[(((r % rows) + rows) % rows) * WORLD_W + x] === '#';
  const cells: React.ReactNode[] = [];
  for (let c = 0; c < copies; c++) {
    for (let r = 0; r < rows; r++) {
      for (let x = 0; x < WORLD_W; x++) {
        if (!wall(x, r)) continue;
        const n = !wall(x, r - 1), s = !wall(x, r + 1), w = !wall(x - 1, r), e = !wall(x + 1, r);
        if (!n && !s && !w && !e) continue;
        cells.push(
          <View key={`${c}_${r}_${x}`} style={{
            position: 'absolute', left: x * size, top: (c * rows + r) * size - loop, width: size, height: size, backgroundColor: pal.fill,
            borderColor: pal.edge, borderTopWidth: n ? 2 : 0, borderBottomWidth: s ? 2 : 0, borderLeftWidth: w ? 2 : 0, borderRightWidth: e ? 2 : 0,
          }} />,
        );
      }
    }
  }
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: 0.22, overflow: 'hidden' }]}>
      <Animated.View style={{ transform: [{ translateY: y }] }}>{cells}</Animated.View>
    </View>
  );
});

// today's three missions, with a claim button once one is done
function Missions({ progress, onClaim }: { progress: Progress; onClaim: (m: Mission) => void }) {
  const ms = missionsFor(progress.missions);
  return (
    <View>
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
              <Text style={[styles.missionSub, { color: C.exit, fontSize: 13 }]}>✓ CLAIMED</Text>
            ) : (
              <Pressable disabled={!done} onPress={() => onClaim(m)} style={[styles.claim, done ? { backgroundColor: C.coin, borderColor: C.coin } : null]}>
                <View style={[styles.coin, { width: 11, height: 11, borderWidth: 1.5 }]} />
                <Text style={[styles.claimText, { color: done ? C.bg : C.coin }]}>{done ? `CLAIM ${m.reward}` : m.reward}</Text>
              </Pressable>
            )}
          </View>
        );
      })}
      <Text style={styles.missionFoot}>NEW MISSIONS EVERY DAY</Text>
    </View>
  );
}

// lifetime awards: ready to claim first, then the ones still to earn, then the claimed ones
function Awards({ progress, onAward }: { progress: Progress; onAward: (a: Award) => void }) {
  const rank = (a: Award) => (progress.awards?.includes(a.id) ? 2 : awardDone(progress.totals, a) ? 0 : 1);
  return (
    <ScrollView style={{ maxHeight: 440 }} showsVerticalScrollIndicator={false}>
      {[...AWARDS].sort((a, b) => rank(a) - rank(b)).map((a) => {
        const got = Math.min(a.goal, progress.totals?.[a.key] ?? 0), r = rank(a);
        return (
          <View key={a.id} style={[styles.mission, r === 0 && { borderColor: C.star, boxShadow: `0 0 12px ${C.star}` }, r === 2 && { opacity: 0.6 }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.missionText, { color: r === 1 ? C.text : C.star }]}>{a.name}</Text>
              <Text style={[styles.missionSub, { marginTop: 2 }]}>{a.text}</Text>
              {r !== 2 && <View style={styles.missionBar}><View style={{ width: `${(got / a.goal) * 100}%`, height: '100%', backgroundColor: r === 0 ? C.star : C.wallEdge }} /></View>}
              {r === 1 && <Text style={styles.missionSub}>{fmt(got)} / {fmt(a.goal)}</Text>}
            </View>
            {r === 2 ? <Text style={[styles.missionSub, { color: C.star, fontSize: 13 }]}>✓</Text> : (
              <Pressable disabled={r !== 0} onPress={() => onAward(a)} style={[styles.claim, r === 0 ? { backgroundColor: C.coin, borderColor: C.coin } : null]}>
                <View style={[styles.coin, { width: 11, height: 11, borderWidth: 1.5 }]} />
                <Text style={[styles.claimText, { color: r === 0 ? C.bg : C.coin }]}>{r === 0 ? `CLAIM ${a.reward}` : a.reward}</Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

// the hand-made stages (hidden while SHOW_STAGES is false)
function Stages({ progress, onPlay }: { progress: Progress; onPlay: (i: number) => void }) {
  return (
    <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={styles.grid}>
      {LEVELS.map((lv, i) => {
        const locked = i > progress.unlocked;
        const stars = progress.best[i] ?? 0;
        const pal = paletteFor(i);
        return (
          <Pressable key={i} disabled={locked} onPress={() => onPlay(i)}
            style={({ pressed }) => [styles.cell, { borderColor: pal.edge, backgroundColor: pal.fill }, locked && styles.cellLocked, pressed && { transform: [{ scale: 0.95 }] }]}>
            <Text style={[styles.cellNum, locked && { color: C.dim }]}>{locked ? '✕' : i + 1}</Text>
            <View style={{ flexDirection: 'row', gap: 2, height: 14 }}>
              {[0, 1, 2].map((k) => (
                <View key={k} style={{ width: 12, height: 12 }}><Star cx={6} cy={6} size={14} color={k < stars ? C.star : '#26384a'} /></View>
              ))}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  vignette: { backgroundColor: 'rgba(0,0,0,0.35)' },
  page: { flex: 1, alignItems: 'center', justifyContent: 'space-between' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  wallet: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.7)', borderWidth: 2, borderColor: C.coin + '88', paddingHorizontal: 12, paddingVertical: 7 },
  walletText: { color: C.coin, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
  coin: { width: 16, height: 16, borderRadius: 8, backgroundColor: C.coin, borderWidth: 2, borderColor: '#fff3c4' },
  iconBtn: { width: 42, height: 42, borderWidth: 2, borderColor: C.wallEdge, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center' },
  hero: { alignItems: 'center' },
  glyph: { width: 64, height: 64, borderRadius: 12, borderBottomWidth: 8, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9, marginBottom: 16 },
  eye: { width: 10, height: 17 },
  logo: { color: C.text, fontSize: 60, fontWeight: '900', letterSpacing: 9, textShadowColor: C.wallEdge, textShadowRadius: 16, lineHeight: 66 },
  logoDash: { color: C.wallEdge, marginTop: -6 },
  tag: { color: C.dot, fontSize: 12, fontWeight: '800', letterSpacing: 5, marginTop: 10 },
  stats: { flexDirection: 'row', gap: 12 },
  stat: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', borderWidth: 2, paddingVertical: 12, alignItems: 'center' },
  statLabel: { color: C.dim, fontSize: 10, fontWeight: '900', letterSpacing: 3 },
  statValue: { fontSize: 26, fontWeight: '900', letterSpacing: 1, textShadowRadius: 10, marginTop: 2 },
  play: { height: 74, backgroundColor: C.player, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, borderBottomWidth: 6, borderColor: C.playerDark, boxShadow: `0 0 28px ${C.player}` },
  playArrow: { width: 0, height: 0, borderTopWidth: 13, borderBottomWidth: 13, borderLeftWidth: 20, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: C.bg },
  playText: { color: C.bg, fontSize: 30, fontWeight: '900', letterSpacing: 8 },
  logoShort: { fontSize: 46, lineHeight: 50 },
  daily: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, backgroundColor: 'rgba(0,0,0,0.75)', borderWidth: 2, borderColor: '#b77bff', boxShadow: '0 0 12px #b77bff55' },
  dailyText: { color: '#cda6ff', fontSize: 17, fontWeight: '900', letterSpacing: 3 },
  tile: { flex: 1, height: 96, backgroundColor: 'rgba(0,0,0,0.75)', borderWidth: 2, alignItems: 'center', justifyContent: 'center', gap: 4 },
  tileLabel: { fontSize: 14, fontWeight: '900', letterSpacing: 1.5 },
  tileSub: { color: '#86a3b5', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  miniGlyph: { width: 20, height: 20, borderRadius: 4, borderBottomWidth: 3 },
  missionPip: { width: 14, height: 14, borderWidth: 2, borderColor: C.exit },
  badge: { position: 'absolute', top: -9, right: -9, minWidth: 24, height: 24, borderRadius: 12, backgroundColor: C.spike, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, boxShadow: `0 0 10px ${C.spike}` },
  badgeText: { color: '#ffffff', fontWeight: '900', fontSize: 13 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { backgroundColor: C.panel, borderWidth: 2, borderBottomWidth: 0, borderColor: C.wallEdge, padding: 18, boxShadow: `0 0 24px ${C.wallEdge}55` },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sheetTitle: { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: 4 },
  close: { width: 34, height: 34, borderWidth: 2, borderColor: C.dim, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: C.text, fontSize: 15, fontWeight: '900' },
  reset: { marginTop: 18, alignSelf: 'center', paddingVertical: 8 },
  resetText: { color: C.dim, fontSize: 11, letterSpacing: 2, fontWeight: '800' },
  mission: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: '#1d3444', backgroundColor: '#03060a', padding: 12, marginBottom: 8 },
  missionText: { color: C.text, fontSize: 12, fontWeight: '900', letterSpacing: 1.5 },
  missionBar: { height: 5, backgroundColor: '#16263a', marginTop: 6, overflow: 'hidden' },
  missionSub: { color: C.dim, fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginTop: 4 },
  missionFoot: { color: C.dim, fontSize: 10, fontWeight: '800', letterSpacing: 2, textAlign: 'center', marginTop: 6 },
  claim: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 2, borderColor: '#5a4a2a', paddingHorizontal: 9, paddingVertical: 6 },
  claimText: { fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  cell: { width: 70, height: 70, borderWidth: 3, alignItems: 'center', justifyContent: 'center', gap: 4 },
  cellLocked: { borderColor: '#1d3444', backgroundColor: '#05090e' },
  cellNum: { color: C.text, fontSize: 22, fontWeight: '900' },
});
