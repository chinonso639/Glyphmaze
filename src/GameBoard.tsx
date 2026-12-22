// The playing field: the maze, effects, banner and catchphrases. This is the web version, made
// of views. Phones use GameBoard.native.tsx, which draws the same things with Skia.
import React, { Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Board from './Board';
import { inStasis } from './engine';
import { Frame, surgeOf } from './frame';
import { Catchphrase, Popups } from './HypeFx';
import { C, Palette } from './theme';

// Phones draw each frame straight to the canvas, so React only has to update the score and
// menus now and then. On the web React draws every frame.
export const DRAWS_DIRECTLY = false;
export type BoardHandle = { draw: (f: Frame, pal: Palette, size: number, view: { w: number; h: number }) => void };
type Props = { frame: Frame; size: number; pal: Palette; ref?: Ref<BoardHandle> };

const BAND = 6; // endless: rows are drawn in bands of this many, so walls re-render rarely
// keep the scrolling maze on its own GPU layer, so moving the camera doesn't repaint it
const GPU_LAYER = { willChange: 'transform' } as object;

export default function GameBoard({ frame, size, pal }: Props) {
  const s = frame.s, en = s.endless, sc = frame.score, status = s.status;
  const surge = surgeOf(s);
  // endless: only the rows on screen are drawn, in bands so the walls re-render rarely
  let rows: [number, number] | undefined;
  if (en && size > 0) {
    const top = Math.floor(Math.floor(frame.camY / size - 2) / BAND) * BAND;
    rows = [top, top + Math.ceil(frame.viewH / size / BAND) * BAND + BAND * 2];
  }

  return (
    <>
      <View style={[{ position: 'absolute', left: 0, top: 0, transform: [{ translateX: -frame.camX }, { translateY: -frame.camY }] }, GPU_LAYER]}>
        <Board s={s} size={size} pal={pal} clock={frame.clock} fx={frame.fx} bolt={frame.bolt} seed={frame.seed} rows={rows} rock={!!en} tilesVersion={frame.tilesVersion} guide={frame.guide} skin={frame.skin} dark={frame.dark} best={frame.best} />
        {sc && <Popups popups={sc.popups} clock={frame.clock} size={size} />}
      </View>
      {inStasis(s) && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { boxShadow: `inset 0 0 70px 14px ${C.stasis}`, opacity: 0.5 }]} />}
      {surge > 0.05 && status === 'playing' && (
        // red glow rising from the bottom edge as the serpent closes in
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 26, backgroundColor: C.spike, opacity: surge * (0.35 + 0.25 * Math.sin(frame.clock * (8 + surge * 10))), boxShadow: `0 0 60px 30px ${C.spike}` }} />
      )}
      {frame.banner && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'flex-start', paddingTop: 40 }]}>
          <Text style={[styles.banner, { color: pal.edge, textShadowColor: pal.edge, opacity: Math.min(1, (2 - frame.banner.age) / 0.4), transform: [{ scale: 1 + Math.max(0, 0.25 - frame.banner.age) }] }]}>{frame.banner.text}</Text>
        </View>
      )}
      {sc?.hype && status === 'playing' && <Catchphrase hype={sc.hype} clock={frame.clock} accent={pal.edge} />}
      {frame.flashA > 0.01 && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: frame.flashColor, opacity: frame.flashA }]} />}
    </>
  );
}

const styles = StyleSheet.create({
  banner: { fontSize: 22, fontWeight: '900', letterSpacing: 4, textShadowRadius: 14, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 14, paddingVertical: 6 },
});
