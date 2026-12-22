// Usage: node shoot.mjs --url URL --out DIR [--w 1280 --h 720 --mobile] [--wait 8000] [--shots 4 --every 1500] [--keys "w:2000,space:200"] [--tap x,y]
// --nohud hides every DOM overlay except the WebGL canvas (for blind comparisons).
// --graphics low|normal|high picks the game's Graphics setting. Left out, the game picks its own: High on desktop, Normal with --mobile.
// The level the game really used is printed at the end. (It drops to Low when it sees a software GPU, which headless Chromium has, so the
// GPU's name is reported as a real one here. --software keeps the true name.)
// Plays the game headless (WebGL via SwiftShader/GPU) and saves PNG frames + console errors.
import { createRequire } from 'module'; const { chromium, devices } = createRequire(import.meta.url)('playwright');
import fs from 'fs';
const a = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, arr) => { if (v.startsWith('--')) acc.push([v.slice(2), arr[i+1] && !arr[i+1].startsWith('--') ? arr[i+1] : true]); return acc; }, []));
const out = a.out || 'shots'; fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = a.mobile ? await browser.newContext({ ...devices['iPhone 14 Pro Max'], isMobile: true, hasTouch: true })
  : await browser.newContext({ viewport: { width: +(a.w||1280), height: +(a.h||720) }, deviceScaleFactor: 1 });
await ctx.addInitScript(({ graphics, software }) => {
  if (!software) for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    const get = C.prototype.getParameter;
    C.prototype.getParameter = function (e) { return e === 37446 /* UNMASKED_RENDERER_WEBGL */ ? 'Apple GPU' : get.call(this, e); };
  }
  if (graphics) try {
    const k = 'flagcatch.settings';
    localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), graphics }));
  } catch {}
}, { graphics: typeof a.graphics === 'string' ? a.graphics : '', software: !!a.software });
const page = await ctx.newPage();
const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
await page.goto(a.url, { waitUntil: 'load', timeout: 120000 });
await page.waitForTimeout(+(a.wait || 8000));
if (a.tap) { const [x, y] = String(a.tap).split(',').map(Number); await page.mouse.click(x, y); await page.waitForTimeout(1500); }
const n = +(a.shots || 3), every = +(a.every || 1500);
const keys = a.keys ? String(a.keys).split(',').map(s => s.split(':')) : [];
for (let i = 0; i < n; i++) {
  if (keys[i]) { const [k, ms] = keys[i]; await page.keyboard.down(k); await page.waitForTimeout(+ms || 300); await page.keyboard.up(k); }
  else await page.waitForTimeout(every);
  if (a.nohud) await page.evaluate(() => { const gl = [...document.querySelectorAll('canvas')].find(c => c.getContext && (c.__gl ||= c.getContext('webgl2') || c.getContext('webgl'))); for (const el of document.body.children) if (!el.contains(gl)) el.style.visibility = 'hidden'; const app = document.getElementById('app'); if (app) for (const el of app.querySelectorAll('*')) if (el !== gl && !el.contains(gl)) el.style.visibility = 'hidden'; });
  await page.screenshot({ path: `${out}/frame_${String(i).padStart(2,'0')}.png` });
}
const level = await page.evaluate(() => window.__FC__?.look?.level ?? 'unknown');
fs.writeFileSync(`${out}/console_errors.txt`, errs.join('\n'));
console.log(`saved ${n} frames to ${out}; graphics: ${level}; console errors: ${errs.length}`);
await browser.close();
