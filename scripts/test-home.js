#!/usr/bin/env node
/**
 * The homepage (index.html).
 *
 * Without a browser: Shop is one of the options on the top bar; every link on the page
 * goes to a page this site has; nothing is embedded in the page that should be a file.
 *
 * In a real browser (Chromium through Playwright), at every phone, tablet and desktop
 * width from 280 to 1440: the page never scrolls sideways, nothing reaches past the edge
 * of the screen, no text is cut by its box, the top bar never overlaps, the menu opens
 * with Shop in it, the film plays by itself and Get the app goes to the phone's store.
 *
 * Run: node scripts/test-home.js   (the browser part skips when Playwright has no browser)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };

// The page is the "Rapid Response Indian" design (Dec 2026), as it was handed over.
const head = (/<header class="header">([\s\S]*?)<\/header>/.exec(home) || [])[1] || '';
const menuHtml = (/<div class="menu" id="navigation"[^>]*>([\s\S]*?)<\/div><\/div>/.exec(home) || [])[1] || '';
ok(/<a class="shop-link" href="\/shop">Shop<\/a>/.test(head), 'Shop is on the top bar');
ok(/<a class="get-app" href="#get-app">Get the app<\/a>/.test(head), 'Get the app is the top bar’s button');
ok(/href="\/shop">Shop<\/a>/.test(menuHtml), 'Shop is in the menu');
ok(/<video class="hero-video"[^>]*muted[^>]*autoplay[^>]*playsinline[^>]*poster="\/assets\/home\/film-poster\.5b688307\.jpg"/.test(home), 'the film plays across the top (the design’s own video)');
// The film in the lightest form a device plays: phones get only the tall slice they show, at full
// height; the plain H.264 file is last, so every browser has one. Downloads are the site's
// biggest cost (27 Dec 2026), so each form has a ceiling.
const films = [...(/<video class="hero-video"[\s\S]*?<\/video>/.exec(home) || [''])[0].matchAll(/<source ([^>]*?)src="\/(assets\/home\/[\w.-]+\.mp4)">/g)].map((m) => ({ tall: /max-aspect-ratio: 2\/3/.test(m[1]), codec: (/codecs="(\w+)/.exec(m[1]) || ['', 'h264'])[1], file: m[2], size: fs.statSync(path.join(ROOT, m[2])).size }));
ok(films.map((f) => (f.tall ? 'tall ' : 'wide ') + f.codec).join(',') === 'tall av01,tall hvc1,tall h264,wide av01,wide hvc1,wide h264', 'the film: modern forms first, phones apart, H.264 last');
ok(films.every((f) => f.size < ({ av01: f.tall ? 1.5e6 : 3e6, hvc1: f.tall ? 1.6e6 : 3.6e6, h264: f.tall ? 2.2e6 : 5.6e6 })[f.codec]), 'the film stays light: ' + films.map((f) => (f.size / 1e6).toFixed(1)).join(', ') + ' MB');
ok(/source:last-of-type'\)\.addEventListener\('error',unavailable\)/.test(home), 'a form a browser cannot play is passed over; only the last one failing shows the still');
ok(fs.statSync(path.join(ROOT, 'app-demo.html')).size < 1.3e6, 'the app preview stays light (scripts/slim-app-demo.py)');
{ const h = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8')).hosting.headers.find((x) => x.source === '/assets/home/**');
  ok(h && /immutable/.test(h.headers[0].value), 'the film and photos are kept by the browser after the first visit');
  const loose = [...home.matchAll(/\/assets\/home\/([\w.-]+\.(?:mp4|webp|jpg|svg))/g)].map((m) => m[1]).filter((f) => !/\.[0-9a-f]{8}\./.test(f) && f !== 'rrt-reel.mp4');
  ok(!loose.length, 'every kept file is named by its content, so a new version always shows' + (loose.length ? ': ' + loose : '')); }
ok(['Every life.', 'A reason', 'to act.', 'Good humans. Greater together.', 'Find your way<br>to make a difference.', 'Be there.', 'Care, connected.', 'The everyday good.',
  'Someone nearby.<br>Something<br>you can do.', 'Be the someone<br>they need.'].every((t) => home.includes(t)), 'the design’s words, all there');
ok(!/base64,/.test(home), 'pictures, fonts and the film are files, not built into the page');
// 48 KB since the district atlas (10 Dec 2026; its map, styles and script are separate files);
// 44 KB since "Why RRT today"; before it, 40 KB
// 49000: was 48000; raised by the footer's Paws Universe link (22 Dec 2026), about 60 characters.
ok(home.length < 50000, 'the page itself is small (' + Math.round(home.length / 1024) + ' KB)');
ok(!new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']').test(home), 'no long dashes');

// Every link on the page leads somewhere this site has.
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const rewrites = (vercel.rewrites || []).map((r) => r.source);
const known = (href) => {
  const p = href.split('#')[0].split('?')[0];
  if (p === '/' || p === '') return true;
  if (fs.existsSync(path.join(ROOT, p)) || fs.existsSync(path.join(ROOT, p + '.html')) || fs.existsSync(path.join(ROOT, p, 'index.html'))) return true;
  return rewrites.some((s) => s === p || s.replace(/\/:.*$/, '') === p || s.replace(/\/\(.*$/, '') === p) || p === '/app';
};
const hrefs = Array.from(new Set((home.match(/(?:href|src|data-src)="([^"]+)"/g) || []).map((x) => x.replace(/^[a-z-]+="|"$/g, ''))));
const local = hrefs.filter((h) => h.startsWith('/'));
// RRT's own copy of the reel is added on the owner's machine before a deploy; without it the
// page shows Instagram's player in its place (scripts/test-hero-reel.js checks both).
// Instagram's own glyph (from Meta's brand resources) is added the same way; without it the
// link shows its words alone.
const lost = local.filter((h) => !known(h) && h !== '/assets/home/rrt-reel.mp4' && h !== '/assets/home/instagram-glyph.png');
ok(local.length >= 15 && !lost.length, 'all ' + local.length + ' links and files on the page exist' + (lost.length ? ': missing ' + lost.join(', ') : ''));
const ids = (home.match(/href="#([a-z-]+)"/g) || []).map((x) => x.slice(7, -1));
ok(ids.every((id) => home.includes('id="' + id + '"')), 'every in-page link has its section (' + Array.from(new Set(ids)).join(', ') + ')');
const outside = hrefs.filter((h) => /^https?:/.test(h));
ok(outside.every((h) => /^https:\/\/(play\.google\.com|apps\.apple\.com|www\.pexels\.com)\//.test(h) || h === 'https://www.instagram.com/reel/DgakVh9z5af/' || h === 'https://i.ytimg.com/vi/_vttKohpF-U/hqdefault.jpg'), 'the only links off the site are the two app stores, the film and photo credits, RRT\u2019s reel on Instagram and the NDTV feature\u2019s picture');

function playwright() {
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } }
  return null;
}
const PW = playwright();
if (!PW) { console.log('home: browser part skipped (no Playwright)'); process.exit(failed ? 1 : 0); }
const PORT = 19900 + Math.floor(Math.random() * 90);
const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), ROOT, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WIDTHS = [280, 320, 344, 360, 375, 390, 412, 430, 480, 540, 600, 700, 701, 768, 820, 912, 1000, 1001, 1024, 1280, 1440];

// Runs in the page: what reaches past the screen, what is cut by its box, top bar items that touch.
const MEASURE = () => {
  const W = document.documentElement.clientWidth;
  const bad = [];
  document.querySelectorAll('body *').forEach((el) => {
    if (el.closest('.sr,.hero-images')) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    if (el.closest('.menu') && !document.querySelector('.menu.open')) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const name = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '');
    if (r.right > W + 0.5 || r.left < -0.5) bad.push('past the edge: ' + name);
    if (!el.children.length && cs.overflow !== 'visible' && el.scrollWidth > el.clientWidth + 1) bad.push('cut: ' + name);
    const p = el.parentElement;
    if (p && !el.children.length && el.textContent.trim()) {
      const pr = p.getBoundingClientRect();
      if (getComputedStyle(p).overflow !== 'visible' && (r.right > pr.right + 1 || r.bottom > pr.bottom + 1)) bad.push('cut by its box: ' + name);
    }
  });
  // The top bar: menu button, logo, Shop and Get the app never overlap, and their words fit.
  const parts = [document.querySelector('.burger'), document.querySelector('.header .brand'), document.querySelector('.shop-link'), document.querySelector('.header .get-app')].map((e) => e.getBoundingClientRect());
  for (let i = 1; i < parts.length; i++) if (parts[i].left < parts[i - 1].right - 0.5) bad.push('top bar items overlap (' + i + ')');
  document.querySelectorAll('.shop-link,.header .get-app,.header .brand b').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1 || (e.firstChild && e.firstChild.nodeType === 3 && e.getClientRects().length > 1)) bad.push('top bar words do not fit: ' + e.textContent.trim()); });
  const lines = (e) => { const rg = document.createRange(); rg.selectNodeContents(e); return new Set(Array.from(rg.getClientRects()).map((x) => Math.round(x.top))).size; };
  document.querySelectorAll('.shop-link,.header .get-app').forEach((e) => { if (lines(e) > 1) bad.push('top bar option on two lines: ' + e.textContent.trim()); });
  return { sideways: document.documentElement.scrollWidth > W, bad: Array.from(new Set(bad)) };
};

(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch (e) { await sleep(100); } }
  let browser;
  try { browser = await PW.chromium.launch(); } catch (e) {
    console.log('home: browser part skipped (no browser for Playwright: ' + e.message.split('\n')[0] + ')');
    process.exit(failed ? 1 : 0);
  }
  const problems = [];
  for (const w of WIDTHS) {
    const page = await browser.newPage({ viewport: { width: w, height: 780 } });
    page.on('pageerror', (e) => problems.push(w + ' px: page error ' + e.message));
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('visible')));
    await sleep(150);
    const closed = await page.evaluate(MEASURE);
    if (closed.sideways) problems.push(w + ' px: the page scrolls sideways');
    closed.bad.forEach((b) => problems.push(w + ' px: ' + b));
    // A button under a big heading keeps clear of its letters (descenders
    // like "y" and "p" hang below the line box): at least a quarter of the
    // heading's size between them (owner: "how it works box is touching").
    const tight = await page.evaluate(() => [...document.querySelectorAll('section h2')].map((h) => {
      let n = h.nextElementSibling; while (n && !n.getBoundingClientRect().height) n = n.nextElementSibling;
      if (!n || !/^(A|BUTTON)$/.test(n.tagName)) return null;
      const gap = n.getBoundingClientRect().top - h.getBoundingClientRect().bottom;
      const fs = parseFloat(getComputedStyle(h).fontSize);
      return gap < fs * 0.25 ? '"' + n.textContent.trim() + '" is ' + Math.round(gap) + ' px under "' + h.textContent.trim() + '" (needs ' + Math.round(fs * 0.25) + ')' : null;
    }).filter(Boolean));
    tight.forEach((t) => problems.push(w + ' px: ' + t));
    await page.click('.burger');
    await sleep(450);
    const open = await page.evaluate(MEASURE);
    if (open.sideways) problems.push(w + ' px, menu open: the page scrolls sideways');
    open.bad.forEach((b) => problems.push(w + ' px, menu open: ' + b));
    await page.keyboard.press('Escape');
    // The film credits open: still nothing cut.
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    const credits = await page.evaluate(MEASURE);
    credits.bad.filter((b) => !/top bar/.test(b)).forEach((b) => problems.push(w + ' px, credits open: ' + b));
    await page.close();
  }
  ok(!problems.length, 'at ' + WIDTHS.length + ' widths from ' + WIDTHS[0] + ' to ' + WIDTHS[WIDTHS.length - 1] + ' px: nothing past the edge, nothing cut, no sideways scroll, the top bar never overlaps'
    + (problems.length ? '\n     ' + Array.from(new Set(problems)).slice(0, 14).join('\n     ') : ''));

  // A phone: the menu opens with Shop in it, a tap goes to the shop, and Shop on the top bar does too.
  {
    const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await page.route('**/*', (route) => (route.request().url().startsWith(BASE) ? route.continue() : route.abort()));
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.click('.burger');
    const expanded = await page.getAttribute('.burger', 'aria-expanded');
    await page.click('.menu a[href="/shop"]');
    await page.waitForURL(/\/shop$/, { timeout: 8000 }).catch(() => {});
    ok(expanded === 'true' && /\/shop$/.test(page.url()), 'on a phone: the menu opens and Shop goes to the shop');
    await page.goBack();
    await page.waitForLoadState('load');
    await page.click('.shop-link');
    await page.waitForURL(/\/shop$/, { timeout: 8000 }).catch(() => {});
    ok(/\/shop$/.test(page.url()), 'Shop on the top bar goes to the shop');
    await page.close();
  }

  // The film plays by itself, silently, with its three chapters; no play or pause button (owner, 26 Dec 2026).
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => { const v = document.querySelector('.hero-video'); return v.readyState >= 2 && v.currentTime > 0.3; }, null, { timeout: 20000 }).catch(() => {});
    const f = await page.evaluate(() => { const v = document.querySelector('.hero-video'); return { playing: !v.paused && v.currentTime > 0.3, muted: v.muted, w: v.videoWidth, d: Math.round(v.duration) }; });
    await page.click('[data-slide="2"]'); await sleep(300);
    const chapter = await page.evaluate(() => { const v = document.querySelector('.hero-video'); return v.currentTime >= 10.4 && document.querySelector('[data-slide="2"]').getAttribute('aria-pressed') === 'true'; });
    const paused = await page.evaluate(() => !document.querySelector('.hero-video').paused && ![...document.querySelectorAll('button')].some((b) => /\b(play|pause|motion|watch again)\b/i.test(b.textContent + ' ' + (b.getAttribute('aria-label') || ''))));
    ok(f.playing && f.muted && f.w === 1920 && f.d === 18 && chapter && paused, 'the film plays by itself without sound (1920 wide, 18 s), the chapters jump, and nothing on the page is a play or pause button' + (f.playing && chapter && paused ? '' : ' ' + JSON.stringify({ f, chapter, paused })));
    await page.close();
  }

  // "Get the app" on a phone goes straight to that phone's store; on a computer, to the section with both.
  {
    const PLAY = 'https://play.google.com/store/apps/details?id=com.rrt.sos';
    const APPLE = 'https://apps.apple.com/in/app/rapid-response/id6758672498';
    const look = async (userAgent, viewport) => {
      const ctx = await browser.newContext({ userAgent, viewport });
      const page = await ctx.newPage();
      await page.goto(BASE + '/', { waitUntil: 'load' });
      const out = await page.evaluate(() => ({
        get: Array.from(document.querySelectorAll('a.get-app')).map((a) => a.getAttribute('href')),
        stores: Array.from(document.querySelectorAll('.stores a')).map((a) => a.lastChild.textContent.trim()),
        sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      }));
      await ctx.close();
      return out;
    };
    const android = await look('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36', { width: 412, height: 915 });
    ok(android.get.length === 1 && android.get[0] === PLAY && !android.sideways, 'on an Android phone: Get the app goes straight to Google Play' + (android.get[0] === PLAY ? '' : ' ' + JSON.stringify(android)));
    const iphone = await look('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', { width: 390, height: 844 });
    ok(iphone.get.length === 1 && iphone.get[0] === APPLE, 'on an iPhone: Get the app goes straight to the App Store' + (iphone.get[0] === APPLE ? '' : ' ' + JSON.stringify(iphone)));
    const mac = await look('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', { width: 1280, height: 800 });
    ok(mac.get[0] === '#get-app' && mac.stores.join() === 'Google Play,App Store', 'on a computer: Get the app goes to the section with both stores');
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL home: ' + (e && e.stack || e)); process.exit(1); });
