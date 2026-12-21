// The animated splash: starts exactly like the phone's launch screen (the glyph alone,
// centred on black), then lightning cracks out of it, GLYPH DASH slams in and the menu
// fades up. Tap to skip.
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { hash } from './frame';
import { playSound } from './sound';
import { C, PALETTES } from './theme';

const HERO = 84; // = launch screen imageWidth 200 x the glyph's 42% of the image
const LENGTH = 2.3; // seconds, fade-out included
const FADE = 0.35;
const RISE = 90; // how far the glyph moves up to make room for the title

const slam = (t: number, from: number) => (t <= 0 ? from : t >= 1 ? 1 : 1 + (from - 1) * Math.exp(-6 * t) * Math.cos(t * 9));
const clamp = (v: number) => Math.max(0, Math.min(1, v));

export default function Intro({ onDone }: { onDone: () => void }) {
  const [t, setT] = useState(0);
  const done = useRef(false);
  const finish = useRef(onDone);
  useEffect(() => { finish.current = onDone; });

  useEffect(() => {
    let raf = 0, start = 0, zapped = false;
    const tick = (now: number) => {
      if (!start) start = now;
      const s = (now - start) / 1000;
      // browsers won't play sound before the first tap, so the zap is for phones only
      if (!zapped && s > 0.3 && Platform.OS !== 'web') { zapped = true; playSound('zap'); }
      setT(s);
      if (s >= LENGTH) { if (!done.current) { done.current = true; finish.current(); } return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const skip = () => { if (!done.current) { done.current = true; onDone(); } };

  // timeline
  const rise = clamp((t - 0.35) / 0.35); // glyph moves up to make room
  const ease = 1 - (1 - rise) ** 3;
  const flash = t > 0.3 ? Math.max(0, 1 - (t - 0.3) / 0.25) : 0;
  const glyphZ = slam((t - 0.55) / 0.6, 3), dashZ = slam((t - 0.68) / 0.6, 3);
  const tag = clamp((t - 1.1) / 0.3);
  const out = clamp((t - (LENGTH - FADE)) / FADE);
  const flicker = t > 1.2 && hash(Math.floor(t * 14)) > 0.93 ? 0.55 : 1;
  const squash = t > 0.3 && t < 0.45 ? 1.15 : 1;
  const edge = PALETTES[Math.floor(t * 10) % PALETTES.length].edge;

  // lightning cracking out of the glyph
  const bolts: React.ReactNode[] = [];
  if (t > 0.28 && t < 1.0) {
    const a = 1 - clamp((t - 0.28) / 0.72), f = Math.floor(t * 24);
    for (let b = 0; b < 6; b++) {
      const ang = (b / 6) * Math.PI * 2 + hash(b, 7) * 0.6, len = 60 + 140 * clamp((t - 0.28) / 0.25);
      let px = 0, py = 0;
      for (let k = 1; k <= 5; k++) {
        const r = (len * k) / 5, j = (hash(f, b * 10 + k) - 0.5) * 26;
        const x = Math.cos(ang) * r - Math.sin(ang) * j, y = Math.sin(ang) * r + Math.cos(ang) * j;
        const dx = x - px, dy = y - py, l = Math.hypot(dx, dy);
        bolts.push(<View key={`${b}_${k}`} style={{ position: 'absolute', left: (px + x) / 2 - l / 2, top: (py + y) / 2 - 1.5, width: l, height: 3, backgroundColor: '#ffffff', opacity: a, boxShadow: `0 0 10px ${C.wallEdge}`, transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }] }} />);
        px = x; py = y;
      }
    }
  }

  return (
    <Pressable onPress={skip} style={[StyleSheet.absoluteFill, styles.root, { opacity: 1 - out }]}>
      <View style={{ alignItems: 'center', transform: [{ translateY: -ease * RISE }] }}>
        <View style={{ width: 0, height: 0, top: HERO / 2 }}>{bolts}</View>
        <View style={[styles.hero, { transform: [{ scaleX: squash }, { scaleY: 2 - squash }] }]}>
          <View style={styles.eye} />
          <View style={styles.eye} />
        </View>
      </View>
      {/* the title sits out of the layout, so the glyph starts dead centre like the launch screen */}
      <View style={[styles.title, { opacity: flicker }]}>
        <Text style={[styles.logo, { opacity: t > 0.55 ? 1 : 0, transform: [{ scale: glyphZ }] }]}>GLYPH</Text>
        <Text style={[styles.logo, { color: C.wallEdge, marginTop: -10, opacity: t > 0.68 ? 1 : 0, transform: [{ scale: dashZ }] }]}>DASH</Text>
        <Text style={[styles.tag, { opacity: tag, color: edge, textShadowColor: edge }]}>SWIPE • SLIDE • SURVIVE</Text>
      </View>
      {flash > 0 && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#ffffff', opacity: flash * 0.6 }]} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' },
  hero: { width: HERO, height: HERO, borderRadius: HERO * 0.18, backgroundColor: C.player, borderBottomWidth: HERO * 0.12, borderColor: C.playerDark, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: HERO * 0.14, boxShadow: `0 0 ${HERO * 0.4}px ${C.player}` },
  eye: { width: HERO * 0.16, height: HERO * 0.26, backgroundColor: '#140600' },
  title: { position: 'absolute', left: 0, right: 0, top: '50%', marginTop: HERO / 2 - RISE + 18, alignItems: 'center' },
  logo: { color: C.text, fontSize: 54, fontWeight: '900', letterSpacing: 8, textShadowColor: C.wallEdge, textShadowRadius: 14 },
  tag: { fontSize: 12, fontWeight: '800', letterSpacing: 4, marginTop: 14, textShadowRadius: 8 },
});
