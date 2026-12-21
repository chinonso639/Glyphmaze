// The playing field on phones: one Skia canvas. The game loop calls draw() every frame and
// the picture goes straight to the canvas, without React re-rendering anything.
import { Skia, SkiaPictureView, matchFont } from '@shopify/react-native-skia';
import React, { Ref, memo, useImperativeHandle, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import type { SkPicture } from '@shopify/react-native-skia';
import type { BoardHandle } from './GameBoard';
import type { Frame } from './frame';
import { createRenderer } from './render';
import type { Palette } from './theme';

export type { BoardHandle } from './GameBoard';
export const DRAWS_DIRECTLY = true;

// installed by Skia's native module when it loads
declare const SkiaViewApi: { setJsiProperty: (viewId: number, name: 'picture', value: SkPicture) => void };

type Props = { frame: Frame; size: number; pal: Palette; ref?: Ref<BoardHandle> };

function makeRenderer() {
  const family = Platform.select({ ios: 'Helvetica', default: 'sans-serif' });
  return createRenderer(Skia, matchFont({ fontFamily: family, fontWeight: '900', fontSize: 20 }).getTypeface());
}

function GameBoard({ ref }: Props) {
  const view = useRef<SkiaPictureView>(null);
  const last = useRef<SkPicture | null>(null);
  const [render] = useState(makeRenderer);
  useImperativeHandle(ref, () => ({
    draw(f, pal, size, v) {
      if (!view.current || v.w <= 0 || size <= 0) return;
      const picture = render(f, { w: v.w, h: v.h, size, pal, rock: !!f.s.endless });
      SkiaViewApi.setJsiProperty(view.current.nativeId, 'picture', picture);
      last.current?.dispose(); // the canvas keeps its own reference while it needs one
      last.current = picture;
    },
  }), [render]);
  return <SkiaPictureView ref={view} opaque pointerEvents="none" style={StyleSheet.absoluteFill} />;
}

// draw() does all the work, so new props never need a re-render
export default memo(GameBoard, () => true);
