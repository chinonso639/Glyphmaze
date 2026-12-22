// The playing field on the web, drawn by src/render.ts like on phones (they use GameBoard.native.tsx).
// The game loop calls draw() every frame, without React re-rendering anything.
// It is two canvases: the maze, which is painted strip by strip as it comes into view and then only slid
// along by the browser (nearly free), and on top of it everything that moves, painted every frame.
import React, { Ref, memo, useImperativeHandle, useRef, useState } from 'react';
import { canvasSkia } from './canvas2d';
import { inStasis } from './engine';
import type { Frame } from './frame';
import { BAND_ROWS, type View, createRenderer } from './render';
import { C, type Palette } from './theme';

export type BoardHandle = { draw: (f: Frame, pal: Palette, size: number, view: { w: number; h: number }) => void };
type Props = { frame: Frame; size: number; pal: Palette; ref?: Ref<BoardHandle> };

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

function makePainter() {
  const res = Math.min(2, Math.max(1, Math.ceil(window.devicePixelRatio || 1))); // sharper than 2 costs a lot and hardly shows
  const { api, wrap, face } = canvasSkia(res), render = createRenderer(api, face(FONT));
  const snap = (n: number) => Math.round(n * res) / res; // whole pixels keep the maze sharp while it scrolls
  const resize = (el: HTMLCanvasElement, w: number, h: number, res: number) => {
    const pw = Math.round(w * res), ph = Math.round(h * res);
    if (el.width === pw && el.height === ph) return false;
    el.width = pw; el.height = ph;
    el.style.width = `${pw / res}px`; el.style.height = `${ph / res}px`;
    return true;
  };

  // the strips now painted on the maze canvas, from strip number `first` down
  let first = -1, painted: object[] = [];
  function drawMaze(el: HTMLCanvasElement, f: Frame, v: View) {
    const { size } = v, strips = render.strips(f, v), side = size; // room for the glow of the outer walls
    const slots = Math.ceil((v.h / size + 4) / BAND_ROWS) + 1;
    if (resize(el, f.s.cols * size + side * 2, slots * BAND_ROWS * size, res) || strips[0].i !== first) { first = strips[0].i; painted = []; }
    const top = first * BAND_ROWS * size, ctx = el.getContext('2d', { alpha: false })!, c = wrap(ctx);
    const dirty = strips.map((b, n) => painted[n * 2] !== b.walls || painted[n * 2 + 1] !== b.pickups);
    if (dirty.includes(true)) {
      ctx.setTransform(res, 0, 0, res, side * res, -top * res);
      ctx.save();
      // glows spill over the neighbouring rows, so those are painted again too, but no more than that
      ctx.beginPath();
      strips.forEach((b, n) => { if (dirty[n]) ctx.rect(-side, (b.i * BAND_ROWS - 2) * size, el.width / res, (BAND_ROWS + 4) * size); });
      ctx.clip();
      ctx.globalAlpha = 1;
      ctx.fillStyle = C.bg;
      ctx.fillRect(-side, top, el.width / res, el.height / res);
      const near = strips.filter((_, n) => dirty[n - 1] || dirty[n] || dirty[n + 1]);
      for (const b of near) c.drawPicture(b.walls);
      for (const b of near) c.drawPicture(b.pickups);
      ctx.restore();
      painted = strips.flatMap((b) => [b.walls, b.pickups]);
    }
    el.style.transform = `translate3d(${snap(-side - f.camX)}px, ${snap(top - f.camY)}px, 0)`;
  }
  // A phone that can't keep up gets the moving things (mostly glows) a little less sharp: far fewer pixels
  // to paint. Judged on the typical frame of the last second or so, so one hiccup changes nothing.
  let sharp = res, last = 0, since = 0, gaps: number[] = [];
  function keepUp() {
    const now = performance.now(), gap = now - last;
    last = now;
    if (gap > 600 || sharp <= 1) { gaps = []; return; } // paused, or as low as it goes
    if (!gaps.length) since = now;
    gaps.push(gap);
    if (gaps.length < 10 || now - since < 1200) return;
    if (gaps.sort((a, b) => a - b)[gaps.length >> 1] > 21) sharp = Math.max(1, sharp - 0.5);
    gaps = [];
  }
  function drawMoving(el: HTMLCanvasElement, f: Frame, v: View) {
    keepUp();
    resize(el, v.w, v.h, sharp);
    const ctx = el.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
    render.into(wrap(ctx), f, v, false);
  }
  return (maze: HTMLCanvasElement, moving: HTMLCanvasElement, frame: Frame, v: View) => {
    const f = { ...frame, camX: snap(frame.camX), camY: snap(frame.camY) };
    drawMaze(maze, f, v);
    drawMoving(moving, f, v);
  };
}

const LAYER = { position: 'absolute', left: 0, top: 0, pointerEvents: 'none' } as const;

function GameBoard({ ref }: Props) {
  const maze = useRef<HTMLCanvasElement>(null), moving = useRef<HTMLCanvasElement>(null), frost = useRef<HTMLDivElement>(null);
  const [paint] = useState(makePainter);
  useImperativeHandle(ref, () => ({
    draw(f, pal, size, v) {
      if (frost.current) frost.current.style.opacity = inStasis(f.s) ? '0.5' : '0';
      if (maze.current && moving.current && v.w > 0 && size > 0) paint(maze.current, moving.current, f, { w: v.w, h: v.h, size, pal, rock: !!f.s.endless });
    },
  }), [paint]);
  return (
    <>
      <canvas ref={maze} style={{ ...LAYER, willChange: 'transform' }} />
      <canvas ref={moving} style={LAYER} />
      <div ref={frost} style={{ ...LAYER, right: 0, bottom: 0, opacity: 0, willChange: 'opacity', boxShadow: `inset 0 0 70px 14px ${C.stasis}` }} />
    </>
  );
}

// draw() does all the work, so new props never need a re-render
export default memo(GameBoard, () => true);
