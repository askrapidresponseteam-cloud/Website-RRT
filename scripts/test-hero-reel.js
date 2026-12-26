#!/usr/bin/env node
/**
 * "Know more" on the homepage (owner, 9 Dec 2026): it plays RRT's film right on the page,
 * with sound, at the tap; Instagram opens only from "Watch on Instagram". Without our copy
 * of the film on the site, Instagram's own player shows in the same place. Closing stops it,
 * the homepage film carries on, and the page never leaves for Instagram by itself.
 * Run: node scripts/test-hero-reel.js   (skips without Playwright or its browser)
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }
const PW = playwright();
if (!PW) { console.log('hero reel: skipped (no Playwright)'); process.exit(0); }
const PORT = 22500 + Math.floor(Math.random() * 400), BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FILM = fs.readFileSync(path.join(WEB, 'assets/home/film-wide.3db56dff.mp4'));

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
async function run(b, withFile, w, phone) {
  // On a phone: a touch screen, a phone's browser, taps instead of clicks.
  const ctx = await b.newContext(phone ? { viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, userAgent: IPHONE } : { viewport: { width: w, height: 860 } });
  const p = await ctx.newPage();
  const press = (sel) => (phone ? p.tap(sel) : p.click(sel));
  w = phone ? 'phone ' + w : w;
  const left = [];
  p.on('framenavigated', (f) => { if (f === p.mainFrame() && !f.url().startsWith(BASE)) left.push(f.url()); });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith(BASE + '/assets/home/rrt-reel.mp4')) return withFile ? r.fulfill({ status: 200, contentType: 'video/mp4', body: FILM }) : r.fulfill({ status: 404, body: '' });
    if (u.startsWith(BASE)) return r.continue();
    if (u.includes('instagram.com')) return r.fulfill({ status: 200, contentType: 'text/html', body: '<body>Instagram player</body>' });
    return r.abort();
  });
  await p.goto(BASE + '/', { waitUntil: 'load' }); await sleep(900);
  const btn = await p.$('#hero-more');
  ok(!!btn && /know more/i.test(await btn.textContent()), w + ' px: "Know more" is in the hero');
  await press('#hero-more'); await sleep(1600);
  const st = await p.evaluate(() => { const v = document.getElementById('hero-reel-video'), d = document.getElementById('hero-reel'), ig = document.getElementById('hero-reel-ig');
    return { open: d.open, playing: !v.paused, muted: v.muted, t: v.currentTime, ig: !ig.hidden && /instagram\.com\/reel\/DgakVh9z5af\/embed/.test(ig.src), hero: document.getElementById('hero-video').paused,
      link: (() => { const a = d.querySelector('.hero-reel-ig-link'); return a.getAttribute('href') + ' ' + a.target + ' ' + a.rel; })() }; });
  if (withFile) ok(st.open && st.playing && !st.muted && st.t > 0.3 && !st.ig, w + ' px: the tap plays the film here, with sound (' + JSON.stringify(st) + ')');
  else ok(st.open && st.ig && !st.playing, w + ' px: without our copy, Instagram’s player shows in its place (' + JSON.stringify(st) + ')');
  if (!withFile) {
    const clear = await p.evaluate(() => { const x = document.getElementById('hero-reel-x').getBoundingClientRect(), f = document.getElementById('hero-reel-ig').getBoundingClientRect(); return { x: Math.round(x.bottom), frame: Math.round(f.top) }; });
    ok(clear.x <= clear.frame, w + ' px: the close button sits clear of Instagram\u2019s player (' + JSON.stringify(clear) + ')');
  }
  if (phone && withFile) {
    const fit = await p.evaluate(() => { const v = document.getElementById('hero-reel-video'), r = v.getBoundingClientRect(), x = document.getElementById('hero-reel-x').getBoundingClientRect();
      const ctrl = document.querySelector('.hero-reel-ctrl').getBoundingClientRect();
      return { inline: !document.fullscreenElement && v.hasAttribute('playsinline'), fit: getComputedStyle(v).objectFit, w: Math.round(r.width), vw: innerWidth, ctrlIn: ctrl.bottom <= innerHeight + 1, xIn: x.top >= 0 && x.right <= innerWidth,
        scrollLocked: getComputedStyle(document.documentElement).overflow === 'hidden' }; });
    ok(fit.inline && fit.fit === 'contain' && fit.w === fit.vw && fit.ctrlIn && fit.xIn && fit.scrollLocked, w + ': plays in the page (not the phone\u2019s own player), full width, nothing of it cropped, the buttons on screen, the page behind it still (' + JSON.stringify(fit) + ')');
  }
  ok(st.hero, w + ' px: the homepage film waits while it plays');
  ok(st.link === 'https://www.instagram.com/reel/DgakVh9z5af/ _blank noopener', w + ' px: Instagram opens only from its own link, in a new tab (' + st.link + ')');
  if (withFile) {
    const still = await p.evaluate(() => { const v = document.getElementById('hero-reel-video'); return v.loop && !v.paused && !document.querySelector('#hero-reel-tap, #hero-reel-again'); });
    await press('#hero-reel-sound'); await sleep(200);
    const muted = await p.evaluate(() => document.getElementById('hero-reel-video').muted);
    ok(still && muted, w + ' px: it goes on by itself, no play or pause; Mute mutes it');
  }
  await p.keyboard.press('Escape'); await sleep(500);
  const after = await p.evaluate(() => ({ open: document.getElementById('hero-reel').open, reel: document.getElementById('hero-reel-video').paused, hero: !document.getElementById('hero-video').paused, focus: document.activeElement.id, ig: document.getElementById('hero-reel-ig').getAttribute('src') }));
  ok(!after.open && after.reel && after.hero && after.focus === 'hero-more' && !after.ig, w + ' px: closing stops it, the homepage film carries on, focus returns (' + JSON.stringify(after) + ')');
  ok(!left.length && !errs.length, w + ' px: the page never left for Instagram, no errors' + (left.length || errs.length ? ' (' + left.concat(errs).join(', ') + ')' : ''));
  await ctx.close();
}

(async () => {
  await sleep(700);
  let b;
  try { b = await PW.chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] }); }
  catch (e) { console.log('hero reel: skipped (no browser for Playwright)'); process.exit(0); }
  for (const w of [1440, 390]) { await run(b, false, w); await run(b, true, w); }
  for (const w of [390, 360]) { await run(b, true, w, true); await run(b, false, w, true); }
  await b.close();
  console.log(failed ? `hero reel: ${failed} failed` : 'hero reel: all passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
