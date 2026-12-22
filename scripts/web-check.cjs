// Plays the web build in a real browser: checks for page errors and React warnings, and saves
// screenshots of every screen, overlay and hazard to look at.
// Build with EXPO_PUBLIC_TEST=1 (that adds the hook used to jump deep into the maze), serve it, then:
//   node scripts/web-check.cjs <url> <out folder> [width] [height]
const { chromium } = require('playwright');
const [url, out, W = '390', H = '844'] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +W, height: +H } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  const save = { unlocked: 0, best: {}, coins: 5000, bestHeight: 120, bestScore: 4000, runs: 12, seen: ['tutorial', 'fruit', 'beacon', 'stasis', 'crumble', 'pad', 'laser'] };
  const shot = (n) => p.screenshot({ path: `${out}/${n}.png` });
  const load = async (s) => {
    await p.goto(url);
    await p.evaluate((v) => localStorage.setItem('glyph-dash-progress-v1', JSON.stringify(v)), s);
    await p.reload(); await p.waitForTimeout(900); await p.mouse.click(+W / 2, +H * 0.9); await p.waitForTimeout(900);
  };
  const tap = async (t) => { await p.getByText(t, { exact: true }).first().click(); await p.waitForTimeout(350); };
  // moves the running game up to a place that has `want` in view, and keeps the player safe there
  const jump = (want, set = '') => p.evaluate(([want, set]) => {
    const r = window.__run.current, s = r.s, e = s.endless;
    const has = { laser: () => s.lasers[0] && s.lasers[Math.floor(s.lasers.length / 2)], pad: () => find((t) => t.startsWith('pad')), crumble: () => find((t) => t === 'crumble') }[want];
    function find(f) { for (let y = s.player.y; y > 0; y--) for (let x = 0; x < s.cols; x++) if (f(s.tiles[y][x])) return { x, y }; }
    return new Promise((res) => {
      let n = 0;
      const go = () => {
        const q = want === 'any' ? n >= 12 && { x: 0, y: s.player.y } : has();
        s.shieldUntil = s.time + 0.4; e.serpent.h = -40; e.wisps = [];
        if (q || n++ > 40) {
          for (let d = 0; d < 9; d++) for (let x = 1; x < s.cols - 1; x++) if (s.tiles[q.y + d]?.[x] === 'floor') { s.player = { x, y: q.y + d, dir: null, t: 0 }; r.cam.snap = true; eval(set); return res(`${want} ${s.player.y}`); }
        }
        s.player.y -= 23; s.player.dir = null; requestAnimationFrame(go);
      };
      go();
    });
  }, [want, set]);

  await load(save);
  await shot('menu');
  await tap('AWARDS'); await shot('awards'); await tap('✕');
  await tap('SHOP'); await shot('shop'); await tap('‹');
  await tap('PLAY'); await p.waitForTimeout(2600); await shot('start');
  await jump('crumble'); await p.waitForTimeout(250); await shot('crumble');
  await jump('laser', 's.shieldUntil = s.time + 9; s.laserClock = 34000 - q.y * 0.14 + 2.6'); await p.waitForTimeout(100); await shot('laser-charging');
  await p.waitForTimeout(280); await shot('laser-firing');
  await jump('any', 's.shieldUntil = 0; e.nextFlood = 1e9; s.cubes = []; s.enemies = []; s.lasers = []; e.flood = { y: s.player.y + 7, goal: e.height + 30, n: 0 }'); await p.waitForTimeout(500); await shot('flood');
  await p.evaluate(() => { const s = window.__run.current.s; s.stasisUntil = s.time + 5; }); await p.waitForTimeout(200); await shot('stasis');
  await p.evaluate(() => { const r = window.__run.current; r.bestLine = r.s.endless.startY - r.s.player.y + 6; }); await p.waitForTimeout(120); await shot('best-line');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); await shot('pause');
  await tap('RESUME'); await p.waitForTimeout(100); await shot('countdown');
  await p.waitForFunction(() => window.__run.current.s.status === 'dead', null, { timeout: 30000 }).catch(() => errs.push('the flood never arrived'));
  await p.waitForTimeout(400); await shot('revive');
  await tap('NO THANKS'); await p.waitForTimeout(1900); await shot('results');
  await tap('MENU'); await p.waitForTimeout(400);
  await tap('DAILY CLIMB'); await p.waitForTimeout(1500); await shot('daily');
  // ending a run from the pause menu still banks it
  await p.evaluate(() => { const s = window.__run.current.s; s.endless.height = 88; s.coins = 7; });
  await p.keyboard.press('Escape'); await tap('END RUN');
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('glyph-dash-progress-v1')));
  if (saved.daily?.height !== 88 || saved.totals.daily !== 1) errs.push('ended run was not saved: ' + JSON.stringify(saved.daily));
  await shot('menu-after');
  // first sight of each new thing explains it
  await load({ ...save, seen: ['tutorial', 'fruit', 'beacon', 'stasis'] });
  await tap('PLAY'); await p.waitForTimeout(300);
  for (const w of ['crumble', 'pad', 'laser']) {
    for (let i = 0; i < 6 && (await p.evaluate(() => window.__run.current.card)) !== w; i++) { await p.evaluate(() => { window.__run.current.card = null; }); await jump(w); await p.waitForTimeout(350); }
    await shot(`card-${w}`);
    if ((await p.evaluate(() => window.__run.current.card)) !== w) errs.push(`no card for ${w}`);
  }
  await b.close();
  console.log(errs.length ? errs.join('\n') : 'no errors');
  process.exit(errs.length ? 1 : 0);
})();
