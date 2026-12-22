// The part of Skia that src/render.ts uses, on a plain browser canvas. With it the web version is
// drawn by the same code as the phone app, onto one canvas, instead of by hundreds of page elements
// that the browser would have to restyle and repaint every frame.
// Blurs are the slow part of canvas drawing, so every glow is painted once into a small image
// (a sprite) and that image is drawn from then on.
import type { Skia as SkiaInstance, SkCanvas, SkTypeface } from '@shopify/react-native-skia';

type Ctx = CanvasRenderingContext2D;
type Rect = { x: number; y: number; width: number; height: number };
type RRect = { rect: Rect; rx: number; ry: number };
type Font = { css: string; getTextWidth: (s: string) => number };
type Sprite = { img: HTMLCanvasElement; pad: number };

const makeCanvas = (w: number, h: number) => {
  const el = document.createElement('canvas');
  el.width = Math.max(1, Math.ceil(w));
  el.height = Math.max(1, Math.ceil(h));
  return el;
};

class Paint {
  color = '#000000'; a = 1; sigma = 0; stroke = false; width = 1; cap: CanvasLineCap = 'butt';
  shader: { r: number; colors: string[]; stops: number[] } | null = null;
  tint: string | null = null;
  setAntiAlias() {}
  setColor(c: string) { this.color = c; }
  setAlphaf(a: number) { this.a = a; }
  setMaskFilter(m: { sigma: number }) { this.sigma = m.sigma; }
  setStyle(s: number) { this.stroke = s === 1; }
  setStrokeCap(c: number) { this.cap = c === 1 ? 'round' : 'butt'; }
  setStrokeWidth(w: number) { this.width = w; }
  setShader(s: Paint['shader']) { this.shader = s; }
  setColorFilter(f: { tint: string }) { this.tint = f.tint; }
}

let pathIds = 0;
class Path {
  id = pathIds++; p = new Path2D(); x0 = Infinity; y0 = Infinity; x1 = -Infinity; y1 = -Infinity;
  private see(x: number, y: number) { this.x0 = Math.min(this.x0, x); this.y0 = Math.min(this.y0, y); this.x1 = Math.max(this.x1, x); this.y1 = Math.max(this.y1, y); }
  moveTo(x: number, y: number) { this.p.moveTo(x, y); this.see(x, y); return this; }
  lineTo(x: number, y: number) { this.p.lineTo(x, y); this.see(x, y); return this; }
  close() { this.p.closePath(); return this; }
  build() { return this; }
}

function roundRect(ctx: Ctx | Path2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------- glow sprites ----------
const MAX_SPRITES = 1500;
const sprites = new Map<string, Sprite>();
// sizes that change smoothly share a sprite with sizes close by, stretched to fit
const near = (v: number) => (v < 14 ? Math.max(1, Math.round(v)) : Math.round(Math.exp(Math.round(Math.log(v) / 0.05) * 0.05)));

// Paints the blur of whatever `shape` fills. The shape itself lands off the canvas: only its shadow, which
// is a blur every browser can draw, falls on it.
function glow(key: string, w: number, h: number, sigma: number, color: string, shape: (ctx: Ctx) => void): Sprite {
  const known = sprites.get(key);
  if (known) return known;
  if (sprites.size >= MAX_SPRITES) sprites.clear();
  const pad = Math.ceil(sigma * 3) + 1, img = makeCanvas(w + pad * 2, h + pad * 2), ctx = img.getContext('2d')!;
  ctx.shadowColor = ctx.fillStyle = color;
  ctx.shadowBlur = sigma * 2;
  ctx.shadowOffsetX = 10000;
  ctx.translate(pad - 10000, pad);
  shape(ctx);
  const s = { img, pad };
  sprites.set(key, s);
  return s;
}

const tints = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
function tinted(img: HTMLCanvasElement, color: string) {
  if (color === '#ffffff') return img; // these pictures are painted in white
  let by = tints.get(img);
  if (!by) tints.set(img, (by = new Map()));
  let t = by.get(color);
  if (!t) {
    t = makeCanvas(img.width, img.height);
    const ctx = t.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, t.width, t.height);
    by.set(color, t);
  }
  return t;
}

// how a blur fades outside an edge: [distance in sigmas, strength]
const FADE = [[0, 0.5], [0.5, 0.31], [1, 0.16], [1.5, 0.067], [2, 0.023], [3, 0]];

class Canvas {
  constructor(private ctx: Ctx) {}
  save() { this.ctx.save(); }
  restore() { this.ctx.restore(); this.hollow = false; }
  translate(x: number, y: number) { this.ctx.translate(x, y); }
  scale(x: number, y: number) { this.ctx.scale(x, y); }
  rotate(deg: number, x: number, y: number) {
    if (x || y) this.ctx.translate(x, y);
    this.ctx.rotate((deg * Math.PI) / 180);
    if (x || y) this.ctx.translate(-x, -y);
  }
  // Skia draws the glow outside a ring as a blurred disc with the disc itself clipped away (outerGlow in
  // render.ts). Clipping is slow here and these rings change size and colour all the time, so that pair of
  // calls becomes one ring filled with a gradient that fades like a blur does.
  private hollow = false;
  clipRRect() { this.hollow = true; }
  private glowRing(x: number, y: number, r: number, p: Paint) {
    const { ctx } = this, R = r + p.sigma * 3, g = ctx.createRadialGradient(x, y, r, x, y, R);
    for (const [at, a] of FADE) g.addColorStop(at / 3, p.color + Math.round(a * 255).toString(16).padStart(2, '0'));
    ctx.globalAlpha = p.a;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, R, 0, Math.PI * 2);
    ctx.arc(x, y, r, 0, Math.PI * 2, true);
    ctx.fill();
  }
  private shape(p: Paint, draw: () => void) {
    const ctx = this.ctx;
    ctx.globalAlpha = p.a;
    ctx.beginPath();
    draw();
    if (p.stroke) { ctx.strokeStyle = p.color; ctx.lineWidth = p.width; ctx.lineCap = p.cap; ctx.stroke(); } else { ctx.fillStyle = p.color; ctx.fill(); }
  }
  // the blur of a box with corners of radius r (a circle is one too)
  private glowBox(x: number, y: number, w: number, h: number, r: number, p: Paint) {
    const { ctx } = this, { sigma, color } = p;
    if (w <= 0 || h <= 0) return;
    // a long box is the same all along its middle: draw its ends, and stretch one strip between them
    const end = Math.ceil(sigma * 3 + r) + 1, longW = w > end * 2 + 2, longH = h > end * 2 + 2;
    const sw = longW ? end * 2 + 2 : near(w), sh = longH ? end * 2 + 2 : near(h), sr = Math.round(Math.min(r, sw / 2, sh / 2) * 2) / 2;
    const s = glow(`${color}|${sigma}|${sw}|${sh}|${sr}`, sw, sh, sigma, color, (g) => { g.beginPath(); roundRect(g, 0, 0, sw, sh, sr); g.fill(); });
    ctx.globalAlpha = p.a;
    const { img, pad } = s;
    if (!longW && !longH) { ctx.drawImage(img, x - pad, y - pad, w + pad * 2, h + pad * 2); return; }
    const cut = (long: boolean, at: number, size: number, src: number) => (long
      ? [[0, pad + end, at - pad, pad + end], [pad + end, 2, at + end, size - end * 2], [pad + end + 2, pad + end, at + size - end, pad + end]]
      : [[0, src + pad * 2, at - pad, size + pad * 2]]);
    for (const [sy, syh, dy, dyh] of cut(longH, y, h, sh)) for (const [sx, sxw, dx, dxw] of cut(longW, x, w, sw)) ctx.drawImage(img, sx, sy, sxw, syh, dx, dy, dxw, dyh);
  }
  drawRect(b: Rect, p: Paint) {
    const { ctx } = this;
    if (p.sigma) { this.glowBox(b.x, b.y, b.width, b.height, 0, p); return; }
    if (p.stroke) { this.shape(p, () => ctx.rect(b.x, b.y, b.width, b.height)); return; }
    ctx.globalAlpha = p.a;
    if (p.shader) {
      const { r, colors, stops } = p.shader, g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      colors.forEach((c, i) => g.addColorStop(stops[i], c));
      ctx.fillStyle = g;
    } else ctx.fillStyle = p.color;
    ctx.fillRect(b.x, b.y, b.width, b.height);
  }
  drawRRect({ rect: b, rx }: RRect, p: Paint) {
    if (p.sigma) this.glowBox(b.x, b.y, b.width, b.height, rx, p);
    else this.shape(p, () => roundRect(this.ctx, b.x, b.y, b.width, b.height, rx));
  }
  drawCircle(x: number, y: number, r: number, p: Paint) {
    if (r <= 0) return;
    if (p.sigma && this.hollow) this.glowRing(x, y, r, p);
    else if (p.sigma) this.glowBox(x - r, y - r, r * 2, r * 2, r, p);
    else this.shape(p, () => this.ctx.arc(x, y, r, 0, Math.PI * 2));
  }
  drawOval(b: Rect, p: Paint) {
    if (p.sigma) this.glowBox(b.x, b.y, b.width, b.height, b.height / 2, p);
    else this.shape(p, () => this.ctx.ellipse(b.x + b.width / 2, b.y + b.height / 2, b.width / 2, b.height / 2, 0, 0, Math.PI * 2));
  }
  drawPath(path: Path, p: Paint) {
    const { ctx } = this;
    ctx.globalAlpha = p.a;
    if (p.sigma) {
      // paths are drawn in tiny units and scaled up, so the sprite is made at the size on screen
      const m = ctx.getTransform(), sx = near(Math.hypot(m.a, m.b)), sy = near(Math.hypot(m.c, m.d)), sigma = Math.max(0.5, Math.round(p.sigma * Math.sqrt(sx * sy)));
      const w = (path.x1 - path.x0) * sx, h = (path.y1 - path.y0) * sy;
      const { img, pad } = glow(`path${path.id}|${p.color}|${sx}|${sy}|${sigma}`, w, h, sigma, p.color, (g) => { g.scale(sx, sy); g.translate(-path.x0, -path.y0); g.fill(path.p); });
      ctx.drawImage(img, path.x0 - pad / sx, path.y0 - pad / sy, img.width / sx, img.height / sy);
    } else if (p.stroke) { ctx.strokeStyle = p.color; ctx.lineWidth = p.width; ctx.lineCap = p.cap; ctx.stroke(path.p); } else { ctx.fillStyle = p.color; ctx.fill(path.p); }
  }
  drawText(str: string, x: number, y: number, p: Paint, font: Font) {
    const { ctx } = this;
    ctx.globalAlpha = p.a;
    if (p.sigma) {
      const w = font.getTextWidth(str), up = parseFloat(font.css.slice(4)) * 1.1;
      const { img, pad } = glow(`text${str}|${font.css}|${p.color}|${p.sigma}`, w, up * 1.4, p.sigma, p.color, (g) => { g.font = font.css; g.fillText(str, 0, up); });
      ctx.drawImage(img, x - pad, y - up - pad);
      return;
    }
    ctx.font = font.css;
    ctx.fillStyle = p.color;
    ctx.fillText(str, x, y);
  }
  drawPicture(pic: Picture) { this.ctx.globalAlpha = 1; this.ctx.drawImage(pic.img, pic.at.x, pic.at.y, pic.img.width / pic.res, pic.img.height / pic.res); }
  drawImageRectOptions(img: HTMLCanvasElement, s: Rect, d: Rect, _f: number, _m: number, p: Paint) {
    this.ctx.globalAlpha = p.a;
    this.ctx.drawImage(p.tint ? tinted(img, p.tint) : img, s.x, s.y, s.width, s.height, d.x, d.y, d.width, d.height);
  }
}

// a recorded strip of maze: here, an image of it
type Picture = { img: HTMLCanvasElement; at: Rect; res: number; dispose: () => void };

export function canvasSkia(res: number) {
  const spare: HTMLCanvasElement[] = []; // strips scroll by all the time: use their images again
  const ruler = makeCanvas(1, 1).getContext('2d')!;
  const api = {
    Color: (c: string) => c,
    Paint: () => new Paint(),
    MaskFilter: { MakeBlur: (_style: number, sigma: number) => ({ sigma }) },
    ColorFilter: { MakeBlend: (tint: string) => ({ tint }) },
    Shader: { MakeRadialGradient: (_c: unknown, r: number, colors: string[], stops: number[]) => ({ r, colors, stops }) },
    PathBuilder: { Make: () => new Path() },
    XYWHRect: (x: number, y: number, width: number, height: number) => ({ x, y, width, height }),
    Font: (family: string, fs: number): Font => {
      const css = `900 ${fs}px ${family}`;
      return { css, getTextWidth: (s) => { ruler.font = css; return ruler.measureText(s).width; } };
    },
    Surface: {
      Make: (w: number, h: number) => { const img = makeCanvas(w, h), c = new Canvas(img.getContext('2d')!); return { getCanvas: () => c, flush() {}, makeImageSnapshot: () => img }; },
    },
    PictureRecorder: () => {
      let pic: Picture;
      return {
        beginRecording: (at: Rect) => {
          const w = Math.ceil(at.width * res), h = Math.ceil(at.height * res), i = spare.findIndex((s) => s.width === w && s.height === h);
          const img = i >= 0 ? spare.splice(i, 1)[0] : makeCanvas(w, h), ctx = img.getContext('2d')!;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, w, h);
          ctx.setTransform(res, 0, 0, res, -at.x * res, -at.y * res);
          pic = { img, at, res, dispose: () => { if (spare.length < 8) spare.push(img); } };
          return new Canvas(ctx);
        },
        finishRecordingAsPicture: () => pic,
      };
    },
  };
  return { api: api as unknown as typeof SkiaInstance, wrap: (ctx: Ctx) => new Canvas(ctx) as unknown as SkCanvas, face: (family: string) => family as unknown as SkTypeface };
}
