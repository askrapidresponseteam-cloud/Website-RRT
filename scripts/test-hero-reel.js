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
const FILM = fs.readFileSync(path.join(WEB, 'assets/home/film.a9a89530.mp4'));

async function run(b, withFile, w) {
  const p = await b.newPage({ viewport: { width: w, height: 860 } });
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
  await p.click('#hero-more'); await sleep(1600);
  const st = await p.evaluate(() => { const v = document.getElementById('hero-reel-video'), d = document.getElementById('hero-reel'), ig = document.getElementById('hero-reel-ig');
    return { open: d.open, playing: !v.paused, muted: v.muted, t: v.currentTime, ig: !ig.hidden && /instagram\.com\/reel\/DgakVh9z5af\/embed/.test(ig.src), hero: document.getElementById('hero-video').paused,
      link: (() => { const a = d.querySelector('.hero-reel-ig-link'); return a.getAttribute('href') + ' ' + a.target + ' ' + a.rel; })() }; });
  if (withFile) ok(st.open && st.playing && !st.muted && st.t > 0.3 && !st.ig, w + ' px: the tap plays the film here, with sound (' + JSON.stringify(st) + ')');
  else ok(st.open && st.ig && !st.playing, w + ' px: without our copy, Instagram’s player shows in its place (' + JSON.stringify(st) + ')');
  ok(st.hero, w + ' px: the homepage film waits while it plays');
  ok(st.link === 'https://www.instagram.com/reel/DgakVh9z5af/ _blank noopener', w + ' px: Instagram opens only from its own link, in a new tab (' + st.link + ')');
  if (withFile) {
    await p.click('#hero-reel-tap'); await sleep(300);
    const paused = await p.evaluate(() => document.getElementById('hero-reel-video').paused);
    await p.click('#hero-reel-sound'); await sleep(200);
    const muted = await p.evaluate(() => document.getElementById('hero-reel-video').muted);
    ok(paused && muted, w + ' px: a tap on the film pauses it, and Mute mutes it');
  }
  await p.keyboard.press('Escape'); await sleep(500);
  const after = await p.evaluate(() => ({ open: document.getElementById('hero-reel').open, reel: document.getElementById('hero-reel-video').paused, hero: !document.getElementById('hero-video').paused, focus: document.activeElement.id, ig: document.getElementById('hero-reel-ig').getAttribute('src') }));
  ok(!after.open && after.reel && after.hero && after.focus === 'hero-more' && !after.ig, w + ' px: closing stops it, the homepage film carries on, focus returns (' + JSON.stringify(after) + ')');
  ok(!left.length && !errs.length, w + ' px: the page never left for Instagram, no errors' + (left.length || errs.length ? ' (' + left.concat(errs).join(', ') + ')' : ''));
  await p.close();
}

(async () => {
  await sleep(700);
  let b;
  try { b = await PW.chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] }); }
  catch (e) { console.log('hero reel: skipped (no browser for Playwright)'); process.exit(0); }
  for (const w of [1440, 390]) { await run(b, true, w); await run(b, false, w); }
  await b.close();
  console.log(failed ? `hero reel: ${failed} failed` : 'hero reel: all passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
