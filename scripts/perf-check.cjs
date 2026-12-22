// How much work a frame of the web version is, with each power-up running and while eating one.
// Uses the Daily Climb, so every build is measured in the same maze.
// Build with EXPO_PUBLIC_TEST=1, serve it, then: node scripts/perf-check.cjs <url>
// It counts processor time per frame, not fps: a computer without a graphics chip paints the canvas on the
// main thread and web page elements on other threads, so its fps says little about a phone.
//   code:  the main thread running the game and laying out the page (phones do this too, several times slower)
//   total: everything on every thread, painting included (phones paint on their graphics chip)
const { chromium } = require('playwright');
const [url] = process.argv.slice(2);
const MODES = ['none', 'berry', 'beacon', 'stasis'], ROUNDS = 4;
const mid = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.goto(url);
  await p.evaluate(() => localStorage.setItem('glyph-dash-progress-v1', JSON.stringify({ unlocked: 0, best: {}, coins: 0, seen: ['tutorial', 'fruit', 'beacon', 'stasis', 'crumble', 'pad', 'laser'] })));
  await p.reload(); await p.waitForTimeout(900); await p.mouse.click(195, 760); await p.waitForTimeout(900);
  await p.getByText('DAILY CLIMB', { exact: true }).first().click(); await p.waitForTimeout(500);
  const cdp = await p.context().newCDPSession(p), sys = await b.newBrowserCDPSession();
  await cdp.send('Performance.enable');
  // about 180 m up, somewhere to stand still, with nothing that kills
  await p.evaluate(async () => {
    const r = window.__run.current, s = r.s, e = s.endless;
    e.serpent.wake = 1e9; e.nextFlood = 1e9; e.burstNext = 1e9; e.nextWisp = 1e9;
    for (let i = 0; i < 8; i++) { s.shieldUntil = s.time + 1; s.player.y -= 23; await new Promise(requestAnimationFrame); }
    s.enemies = []; s.cubes = []; s.lasers = [];
    for (const row of s.tiles) row.forEach((c, i) => { if (c === 'spike' || c === 'pulse') row[i] = 'floor'; });
    for (let d = 0; d < 20; d++) for (let x = 1; x < s.cols - 1; x++) if (s.tiles[s.player.y + d][x] === 'floor') { s.player = { x, y: s.player.y + d, dir: null, t: 0 }; window.__spot = [x, s.player.y]; return; }
  });
  await p.waitForTimeout(2500);
  const now = async () => {
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const cpu = (await sys.send('SystemInfo.getProcessInfo')).processInfo.reduce((t, x) => t + x.cpuTime, 0);
    return { code: m.ScriptDuration + m.RecalcStyleDuration + m.LayoutDuration, total: cpu };
  };
  const measure = async (ms) => {
    const a = await now();
    const f = await p.evaluate((ms) => new Promise((res) => { const o = []; let l = performance.now(); const t0 = l; const go = () => { const n = performance.now(); o.push(n - l); l = n; if (n - t0 < ms) requestAnimationFrame(go); else res(o); }; requestAnimationFrame(go); }), ms);
    const z = await now(), per = (k) => ((z[k] - a[k]) * 1000) / f.length;
    return { fps: (1000 * f.length) / f.reduce((x, y) => x + y), code: per('code'), total: per('total') };
  };
  const got = {}, add = (k, m) => (got[k] ??= []).push(m);
  for (let i = 0; i < ROUNDS; i++) {
    for (const m of MODES) {
      await p.evaluate((m) => { const s = window.__run.current.s, t = s.time + 99; s.shieldUntil = m === 'berry' ? t : 0; s.guideUntil = m === 'beacon' ? t : 0; s.stasisUntil = m === 'stasis' ? t : 0; }, m);
      await p.waitForTimeout(400); add(m, await measure(1300));
    }
    for (const kind of ['coin', 'fruit', 'beacon', 'stasis']) {
      await p.evaluate(async (kind) => {
        const s = window.__run.current.s; s.shieldUntil = s.guideUntil = s.stasisUntil = 0;
        const [x, y] = window.__spot; s.player = { x, y, dir: null, t: 0 };
        await new Promise((r) => setTimeout(r, 1000));
        const [key, dx, dy] = [['ArrowUp', 0, -1], ['ArrowLeft', -1, 0], ['ArrowRight', 1, 0], ['ArrowDown', 0, 1]].find(([, a, b]) => s.tiles[y + b][x + a] === 'floor');
        s.pickups[y + dy][x + dx] = kind;
        window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      }, kind);
      add(`eat ${kind}`, await measure(1100));
    }
  }
  console.log('ms per frame   code   total   fps here');
  for (const [k, v] of Object.entries(got)) console.log(k.padEnd(12), ...['code', 'total', 'fps'].map((n) => mid(v.map((m) => m[n])).toFixed(n === 'code' ? 2 : 1).padStart(7)));
  await b.close();
})();
