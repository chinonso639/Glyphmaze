// Draws the app icons (glyph sliding up a neon maze) into assets/. Run: node scripts/make-icons.cjs
const { chromium } = require('playwright');
const path = require('node:path');
const out = (f) => path.join(__dirname, '..', 'assets', f);

const glyph = (body = '#ff6b3d', dark = '#7a2410', eye = '#140600', glow = true) => `
  ${glow ? `<rect x="362" y="362" width="300" height="300" rx="56" fill="${body}" filter="url(#g)" opacity=".9"/>` : ''}
  <rect x="362" y="362" width="300" height="300" rx="56" fill="${dark}"/>
  <rect x="362" y="362" width="300" height="262" rx="56" fill="${body}"/>
  <rect x="432" y="440" width="50" height="84" rx="6" fill="${eye}"/><rect x="542" y="440" width="50" height="84" rx="6" fill="${eye}"/>`;
// the speed trail under the glyph
const trail = [0, 1, 2].map((i) => `<rect x="${392 + i * 26}" y="${690 + i * 74}" width="${240 - i * 52}" height="${50 - i * 8}" rx="12" fill="#fff" opacity="${0.55 - i * 0.16}"/>`).join('');
const walls = `<g fill="none" stroke="#00f0ff" stroke-width="30" stroke-linecap="square">
  <g filter="url(#g)" opacity=".9"><path d="M300 1040V300H-20M724 1040V640H1044M724 -20V300H1044"/></g>
  <path d="M300 1040V300H-20M724 1040V640H1044M724 -20V300H1044"/></g>
  <path d="M-20 316V1044H284V316Z M740 656V1044H1044V656Z M740 -20V284H1044V-20Z" fill="#062530"/>`;
const dots = [[512, 250], [512, 130], [860, 470], [980, 470], [150, 150], [270, 150], [390, 150]].map(([x, y]) => `<rect x="${x - 17}" y="${y - 17}" width="34" height="34" fill="#fff04d"/>`).join('');
const svg = (body, view = '0 0 1024 1024') => `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="${view}"><defs><filter id="g" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="34"/></filter></defs>${body}</svg>`;

const scene = `<rect width="1024" height="1024" fill="#000"/>${walls}${dots}`;
const FILES = [
  ['icon.png', 1024, svg(scene + trail + glyph()), false],
  // adaptive icons: Android crops to the middle two thirds, so the glyph is drawn smaller
  ['android-icon-foreground.png', 1024, svg(`<g transform="translate(512 540) scale(.8) translate(-512 -540)">${trail}${glyph()}</g>`), true],
  ['android-icon-background.png', 1024, svg(`<rect width="1024" height="1024" fill="#000"/><g transform="translate(512 540) scale(.8) translate(-512 -540)">${walls.replace(/-20/g, '-300').replace(/1040|1044/g, '1400')}</g>`), false],
  ['android-icon-monochrome.png', 1024, svg(`<g transform="translate(512 540) scale(.8) translate(-512 -540)">${trail}<path fill="#fff" fill-rule="evenodd" d="M418 362h188a56 56 0 0 1 56 56v188a56 56 0 0 1-56 56H418a56 56 0 0 1-56-56V418a56 56 0 0 1 56-56Zm14 78v84h50v-84Zm110 0v84h50v-84Z"/></g>`), true],
  ['favicon.png', 48, svg(`<rect x="312" y="312" width="400" height="400" rx="70" fill="#000"/>${glyph(undefined, undefined, undefined, false)}`, '312 312 400 400'), true],
];
(async () => {
  const b = await chromium.launch();
  for (const [name, size, html, clear] of FILES) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<style>*{margin:0}body{width:${size}px;height:${size}px;overflow:hidden}svg{display:block}</style>${html}`);
    await p.screenshot({ path: out(name), omitBackground: clear });
    await p.close();
  }
  await b.close();
})();
