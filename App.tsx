import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import GameScreen, { Settings } from './src/GameScreen';
import { Award, NO_TOTALS, addRun, awardDone } from './src/awards';
import { setCalm } from './src/calm';
import Intro from './src/Intro';
import MenuScreen from './src/MenuScreen';
import ShopScreen from './src/ShopScreen';
import { setHaptics } from './src/haptics';
import { LEVELS } from './src/levels';
import { Mission, RunStats, missionsFor, recordRun, today } from './src/missions';
import { setMusicOn } from './src/music';
import { Skin, runEarnings, skinById } from './src/skins';
import { EMPTY, Progress, loadProgress, saveProgress } from './src/storage';
import { UpgradeId, durations, levelOf, nextCost } from './src/upgrades';
import { setMuted } from './src/sound';
import { C } from './src/theme';

type Screen = number | 'endless' | 'daily' | 'shop' | null;

// keep the launch screen up until the saved game has loaded, then hand over to the animated intro
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 200, fade: true });

export default function App() {
  const [progress, setProgress] = useState<Progress>(EMPTY);
  const [screen, setScreen] = useState<Screen>(null);
  const [loaded, setLoaded] = useState(false);
  const [intro, setIntro] = useState(true);
  const [day, setDay] = useState(today); // the day of the Daily Climb being played

  useEffect(() => {
    loadProgress().then((p) => {
      setMuted(!!p.muted);
      setMusicOn(p.music !== false);
      setHaptics(p.haptics !== false);
      setCalm(!!p.calm);
      // saves from before awards existed: count the best climb and runs so far
      setProgress(p.totals ? p : { ...p, totals: { ...NO_TOTALS, bestHeight: p.bestHeight ?? 0, runs: p.runs ?? 0 } });
      setLoaded(true);
      SplashScreen.hideAsync().catch(() => {});
    });
  }, []);

  // Android's back button leaves the shop (the game screen handles its own)
  useEffect(() => {
    if (screen !== 'shop') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setScreen(null); return true; });
    return () => sub.remove();
  }, [screen]);

  const update = useCallback((fn: (p: Progress) => Progress) =>
    setProgress((p) => { const n = fn(p); saveProgress(n); return n; }), []);

  const onWin = useCallback((i: number, stars: number, coins: number) => {
    update((p) => ({
      ...p,
      unlocked: Math.max(p.unlocked, Math.min(i + 1, LEVELS.length - 1)),
      best: { ...p.best, [i]: Math.max(p.best[i] ?? 0, stars) },
      coins: p.coins + coins,
    }));
  }, [update]);

  const onEndlessOver = useCallback((r: RunStats, daily?: string) => {
    update((p) => ({
      ...p,
      ...(daily ? { daily: p.daily?.day === daily ? { day: daily, score: Math.max(p.daily.score, r.score), height: Math.max(p.daily.height, r.height), tries: p.daily.tries + 1 } : { day: daily, score: r.score, height: r.height, tries: 1 } } : null),
      totals: addRun(p.totals, r, !!daily && p.daily?.day !== daily),
      bestHeight: Math.max(p.bestHeight ?? 0, r.height),
      bestScore: Math.max(p.bestScore ?? 0, r.score),
      coins: p.coins + runEarnings(r.coins, r.height) + r.bonus,
      missions: recordRun(missionsFor(p.missions), r).state,
      runs: (p.runs ?? 0) + 1,
    }));
  }, [update]);

  const onSeen = useCallback((key: string) => update((p) => ({ ...p, seen: [...new Set([...(p.seen ?? []), key])] })), [update]);
  const onSpend = useCallback((n: number) => update((p) => ({ ...p, coins: Math.max(0, p.coins - n) })), [update]);
  const onSetting = useCallback((key: keyof Settings) => update((p) => {
    if (key === 'sound') { setMuted(!p.muted); return { ...p, muted: !p.muted }; }
    if (key === 'music') { const v = p.music === false; setMusicOn(v); return { ...p, music: v }; }
    if (key === 'calm') { setCalm(!p.calm); return { ...p, calm: !p.calm }; }
    const v = p.haptics === false; setHaptics(v); return { ...p, haptics: v };
  }), [update]);
  const onBuy = useCallback((s: Skin) => update((p) => (p.coins < s.price || p.owned?.includes(s.id) ? p : { ...p, coins: p.coins - s.price, owned: [...(p.owned ?? []), s.id], skin: s.id })), [update]);
  const onUpgrade = useCallback((id: UpgradeId) => update((p) => {
    const cost = nextCost(p.upgrades, id);
    if (cost === null || p.coins < cost) return p;
    return { ...p, coins: p.coins - cost, upgrades: { ...p.upgrades, [id]: levelOf(p.upgrades, id) + 1 } };
  }), [update]);
  const onEquip = useCallback((s: Skin) => update((p) => ({ ...p, skin: s.id })), [update]);
  const onClaim = useCallback((m: Mission) => update((p) => {
    const ms = missionsFor(p.missions);
    if (ms.claimed.includes(m.id) || (ms.progress[m.id] ?? 0) < m.goal) return p;
    return { ...p, coins: p.coins + m.reward, missions: { ...ms, claimed: [...ms.claimed, m.id] } };
  }), [update]);

  const onAward = useCallback((a: Award) => update((p) => {
    if (p.awards?.includes(a.id) || !awardDone(p.totals, a)) return p;
    return { ...p, coins: p.coins + a.reward, awards: [...(p.awards ?? []), a.id] };
  }), [update]);

  const settings = { sound: !progress.muted, music: progress.music !== false, haptics: progress.haptics !== false, calm: !!progress.calm };
  const todays = progress.daily?.day === day ? progress.daily : null;

  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar style="light" />
        {!loaded ? null : intro ? (
          <Intro onDone={() => setIntro(false)} />
        ) : screen === null ? (
          <MenuScreen
            progress={progress} settings={settings} onSetting={onSetting}
            onPlay={setScreen} onEndless={() => setScreen('endless')} onShop={() => setScreen('shop')} onClaim={onClaim} onAward={onAward}
            onDaily={() => { setDay(today()); setScreen('daily'); }}
            onReset={() => update((p) => ({ ...p, bestHeight: 0, bestScore: 0 }))}
          />
        ) : screen === 'shop' ? (
          <ShopScreen progress={progress} onBuy={onBuy} onEquip={onEquip} onUpgrade={onUpgrade} onBack={() => setScreen(null)} />
        ) : screen === 'endless' || screen === 'daily' ? (
          <GameScreen
            key={screen} index={0} endless day={screen === 'daily' ? day : undefined} totals={progress.totals}
            bestHeight={(screen === 'daily' ? todays?.height : progress.bestHeight) ?? 0} bestScore={(screen === 'daily' ? todays?.score : progress.bestScore) ?? 0}
            onExit={() => setScreen(null)} onWin={onWin} onNext={() => {}} onEndlessOver={(r) => onEndlessOver(r, screen === 'daily' ? day : undefined)}
            skin={skinById(progress.skin)} seen={progress.seen ?? []} onSeen={onSeen} wallet={progress.coins} onSpend={onSpend}
            missions={progress.missions} settings={settings} onSetting={onSetting} durations={durations(progress.upgrades)}
          />
        ) : (
          <GameScreen
            key={screen}
            index={screen}
            onExit={() => setScreen(null)}
            onWin={onWin}
            onNext={() => setScreen((l) => (typeof l !== 'number' ? 0 : Math.min(l + 1, LEVELS.length - 1)))}
          />
        )}
      </View>
    </SafeAreaProvider>
  );
}
