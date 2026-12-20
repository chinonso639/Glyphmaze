import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import GameScreen from './src/GameScreen';
import MenuScreen from './src/MenuScreen';
import { LEVELS } from './src/levels';
import { EMPTY, Progress, loadProgress, saveProgress } from './src/storage';
import { setMuted } from './src/sound';
import { C } from './src/theme';

export default function App() {
  const [progress, setProgress] = useState<Progress>(EMPTY);
  const [level, setLevel] = useState<number | 'endless' | null>(null);

  useEffect(() => { loadProgress().then((p) => { setMuted(!!p.muted); setProgress(p); }); }, []);

  const update = (fn: (p: Progress) => Progress) =>
    setProgress((p) => { const n = fn(p); saveProgress(n); return n; });

  const onWin = useCallback((i: number, stars: number, coins: number) => {
    update((p) => ({
      ...p,
      unlocked: Math.max(p.unlocked, Math.min(i + 1, LEVELS.length - 1)),
      best: { ...p.best, [i]: Math.max(p.best[i] ?? 0, stars) },
      coins: p.coins + coins,
    }));
  }, []);

  const onEndlessOver = useCallback((height: number, coins: number, score: number) => {
    update((p) => ({ ...p, bestHeight: Math.max(p.bestHeight ?? 0, height), bestScore: Math.max(p.bestScore ?? 0, score), coins: p.coins + coins }));
  }, []);

  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar style="light" />
        {level === null ? (
          <MenuScreen progress={progress} onPlay={setLevel} onEndless={() => setLevel('endless')} onReset={() => update((p) => ({ ...EMPTY, muted: p.muted }))}
            onToggleSound={() => update((p) => { setMuted(!p.muted); return { ...p, muted: !p.muted }; })}
          />
        ) : level === 'endless' ? (
          <GameScreen key="endless" index={0} endless bestHeight={progress.bestHeight ?? 0} bestScore={progress.bestScore ?? 0} onExit={() => setLevel(null)} onWin={onWin} onNext={() => {}} onEndlessOver={onEndlessOver} />
        ) : (
          <GameScreen
            key={level}
            index={level}
            onExit={() => setLevel(null)}
            onWin={onWin}
            onNext={() => setLevel((l) => (typeof l !== 'number' ? 0 : Math.min(l + 1, LEVELS.length - 1)))}
          />
        )}
      </View>
    </SafeAreaProvider>
  );
}
