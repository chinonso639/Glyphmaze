// The coin shop: skins for your glyph.
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Progress } from './storage';
import { SKINS, Skin, skinLook } from './skins';
import { Beacon, Berry, Stasis } from './Board';
import { BEACON_COLOR, FRUIT_COLOR } from './hype';
import { UPGRADES, UpgradeId, durationAt, levelOf, maxLevel, nextCost } from './upgrades';
import { C } from './theme';

type Props = { progress: Progress; onBuy: (s: Skin) => void; onEquip: (s: Skin) => void; onUpgrade: (id: UpgradeId) => void; onBack: () => void };

export default function ShopScreen({ progress, onBuy, onEquip, onUpgrade, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setClock((v) => v + 0.12), 120);
    return () => clearInterval(id);
  }, []);
  const owned = new Set(['ember', ...(progress.owned ?? [])]);
  const equipped = progress.skin ?? 'ember';

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      <View style={styles.top}>
        <Pressable onPress={onBack} style={styles.back} hitSlop={10}><Text style={styles.backText}>‹</Text></Pressable>
        <Text style={styles.title}>SHOP</Text>
        <View style={styles.wallet}>
          <View style={styles.coin} />
          <Text style={styles.walletText}>{progress.coins}</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={[styles.grid, { paddingBottom: insets.bottom + 30 }]}>
        <Text style={styles.section}>POWER-UP UPGRADES</Text>
        {(Object.keys(UPGRADES) as UpgradeId[]).map((id) => {
          const u = UPGRADES[id], lv = levelOf(progress.upgrades, id), cost = nextCost(progress.upgrades, id), can = cost !== null && progress.coins >= cost;
          const color = id === 'fruit' ? FRUIT_COLOR : id === 'beacon' ? BEACON_COLOR : C.stasis;
          return (
            <View key={id} style={[styles.upgrade, { borderColor: color + '88' }]}>
              <View style={{ width: 48, height: 48 }}>{id === 'fruit' ? <Berry cx={24} cy={24} size={56} /> : id === 'beacon' ? <Beacon cx={24} cy={24} size={56} /> : <Stasis cx={24} cy={24} size={54} />}</View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[styles.name, { color }]}>{u.name}</Text>
                <Text style={styles.upSub}>
                  {u.what} {durationAt(id, lv)}s{cost !== null ? `  →  ${durationAt(id, lv + 1)}s` : '  ·  MAX'}
                </Text>
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  {Array.from({ length: maxLevel(id) }, (_, i) => (
                    <View key={i} style={[styles.pip, i < lv && { backgroundColor: color, borderColor: color, boxShadow: `0 0 6px ${color}` }]} />
                  ))}
                </View>
              </View>
              {cost === null ? (
                <Text style={[styles.state, { color }]}>MAXED</Text>
              ) : (
                <Pressable disabled={!can} onPress={() => onUpgrade(id)} style={[styles.btn, { minWidth: 82, borderColor: can ? C.coin : '#3a3020', backgroundColor: can ? C.coin : 'transparent' }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <View style={[styles.coin, { width: 11, height: 11, borderWidth: 1.5 }]} />
                    <Text style={[styles.btnText, { color: can ? C.bg : '#6b5a3a' }]}>{cost}</Text>
                  </View>
                </Pressable>
              )}
            </View>
          );
        })}
        <Text style={styles.section}>SKINS</Text>
        {SKINS.map((sk, i) => {
          const have = owned.has(sk.id), on = equipped === sk.id, can = progress.coins >= sk.price;
          const look = skinLook(sk, clock + i);
          return (
            <View key={sk.id} style={[styles.item, on && { borderColor: C.exit, boxShadow: `0 0 16px ${C.exit}` }]}>
              <View style={[styles.hero, { backgroundColor: look.body, borderColor: look.dark, boxShadow: `0 0 18px ${look.glow}`, transform: [{ translateY: on ? -Math.abs(Math.sin(clock * 3)) * 6 : 0 }] }]}>
                <View style={[styles.eye, { backgroundColor: look.eye }]} />
                <View style={[styles.eye, { backgroundColor: look.eye }]} />
              </View>
              <Text style={styles.name}>{sk.name}</Text>
              {on ? (
                <Text style={[styles.state, { color: C.exit }]}>EQUIPPED</Text>
              ) : have ? (
                <Pressable onPress={() => onEquip(sk)} style={[styles.btn, { borderColor: C.wallEdge }]}><Text style={[styles.btnText, { color: C.wallEdge }]}>EQUIP</Text></Pressable>
              ) : (
                <Pressable disabled={!can} onPress={() => onBuy(sk)} style={[styles.btn, { borderColor: can ? C.coin : '#3a3020', backgroundColor: can ? C.coin : 'transparent' }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <View style={[styles.coin, { width: 11, height: 11, borderWidth: 1.5 }]} />
                    <Text style={[styles.btnText, { color: can ? C.bg : '#6b5a3a' }]}>{sk.price}</Text>
                  </View>
                </Pressable>
              )}
            </View>
          );
        })}
        <Text style={styles.hint}>EARN COINS BY CLIMBING, PICKING UP COINS (5 EACH) AND DOING DAILY MISSIONS</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  back: { width: 40, height: 40, borderWidth: 2, borderColor: C.wallEdge, alignItems: 'center', justifyContent: 'center' },
  backText: { color: C.wallEdge, fontSize: 28, fontWeight: '900', marginTop: -4 },
  title: { color: C.text, fontSize: 26, fontWeight: '900', letterSpacing: 6, textShadowColor: C.coin, textShadowRadius: 12 },
  wallet: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 70, justifyContent: 'flex-end' },
  walletText: { color: C.coin, fontWeight: '900', fontSize: 18 },
  coin: { width: 16, height: 16, borderRadius: 8, backgroundColor: C.coin, borderWidth: 2, borderColor: '#fff3c4' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, paddingHorizontal: 14, paddingTop: 10 },
  item: { width: 150, borderWidth: 2, borderColor: '#1d3444', backgroundColor: C.panel, alignItems: 'center', paddingVertical: 16, gap: 10 },
  hero: { width: 54, height: 54, borderRadius: 10, borderBottomWidth: 7, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  eye: { width: 8, height: 14 },
  name: { color: C.text, fontWeight: '900', letterSpacing: 3, fontSize: 14 },
  state: { fontWeight: '900', letterSpacing: 2, fontSize: 12, paddingVertical: 7 },
  btn: { borderWidth: 2, paddingHorizontal: 16, paddingVertical: 6, minWidth: 96, alignItems: 'center' },
  btnText: { fontWeight: '900', letterSpacing: 2, fontSize: 13 },
  section: { width: '100%', textAlign: 'center', color: C.dim, fontSize: 12, fontWeight: '900', letterSpacing: 4, marginTop: 8 },
  upgrade: { width: 314, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 2, backgroundColor: C.panel, padding: 12 },
  upSub: { color: C.text, fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  pip: { width: 22, height: 7, borderWidth: 1.5, borderColor: '#2a3a4a' },
  hint: { color: C.dim, fontSize: 10, fontWeight: '800', letterSpacing: 2, textAlign: 'center', marginTop: 16, maxWidth: 320 },
});
