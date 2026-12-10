#!/usr/bin/env node
/**
 * "Why RRT today" on the homepage (owner, 10 Dec 2026): right after "The idea", a short
 * description (4 lines at most on a computer) and NDTV's feature, which plays right on the page,
 * with sound, from 0:14 at the tap; the page never leaves for YouTube. Fits every width.
 * Run: node scripts/test-why-film.js   (skips without Playwright or its browser)
 */
'use strict';
const path = require('path');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }
const PW = playwright();
if (!PW) { console.log('why film: skipped (no Playwright)'); process.exit(0); }
const PORT = 22900 + Math.floor(Math.random() * 400), BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// a stand-in picture for YouTube's, so the check needs no network
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function page(b, w, phone, look) {
  const ctx = await b.newContext(phone ? { viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: w, height: 900 } });
  if (look) await ctx.addInitScript((l) => { try { localStorage.setItem('rr-look', l); } catch (e) { /* none */ } }, look);
  const p = await ctx.newPage();
  const left = [], frames = [];
  p.on('framenavigated', (f) => { if (f === p.mainFrame() && !f.url().startsWith(BASE)) left.push(f.url()); });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith(BASE)) return r.continue();
    if (u.startsWith('https://i.ytimg.com/')) return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (u.startsWith('https://www.youtube-nocookie.com/embed/')) { frames.push(u); return r.fulfill({ status: 200, contentType: 'text/html', body: '<body style="background:#000;color:#fff">YouTube player</body>' }); }
    return r.abort();
  });
  await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  return { ctx, p, left, frames, errs };
}

(async () => {
  let b;
  try { b = await PW.chromium.launch(); } catch (e) { console.log('why film: skipped (no browser)'); process.exit(0); }
  for (let i = 0; i < 40; i++) { try { await (await fetch(BASE + '/')).text(); break; } catch (e) { await sleep(150); } }

  // where it sits, what it says, how long the words run
  {
    const { ctx, p, errs } = await page(b, 1280, false);
    const order = await p.evaluate(() => Array.from(document.querySelectorAll('main section[id], section[id]')).map((s) => s.id));
    ok(order.indexOf('why') === order.indexOf('about') + 1, 'it comes right after "The idea" (' + order.join(', ') + ')');
    ok(await p.evaluate(() => /why rrt\s*today/i.test(document.querySelector('#why h2').textContent)), 'its heading is "Why RRT today"');
    ok(await p.evaluate(() => !!document.querySelector('a[href="#why"]')), 'the menu has "Why RRT today"');
    await p.evaluate(() => { document.querySelector('#why').scrollIntoView(); document.querySelectorAll('.reveal').forEach((r) => r.classList.add('in', 'visible', 'shown')); });
    await sleep(900);
    const lines = await p.evaluate(() => { const t = document.querySelector('#why .why-text'); return Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)); });
    ok(lines >= 2 && lines <= 4, 'the description runs ' + lines + ' lines on a computer (4 at most)');
    const words = await p.evaluate(() => document.querySelector('#why .why-text').textContent);
    ok(/NDTV/.test(words) && !/[\u2012-\u2015]/.test(words), 'it says the feature is NDTV’s, with no long dashes');
    ok(await p.evaluate(() => /NDTV/.test(document.querySelector('.why-credit').textContent)), 'the video is credited to NDTV');
    ok(!errs.length, 'no script errors' + (errs.length ? ': ' + errs.join('; ') : ''));
    await ctx.close();
  }

  // tap to play: YouTube's player right there, with sound, from 0:14; the page stays
  for (const [w, phone] of [[1280, false], [390, true]]) {
    const { ctx, p, left, frames, errs } = await page(b, w, phone);
    await p.locator('#why-film').scrollIntoViewIfNeeded();
    ok(!(await p.locator('#why iframe').count()), (phone ? 'phone' : w) + ': nothing from YouTube loads until the tap');
    if (phone) await p.tap('#why-film'); else await p.click('#why-film');
    await sleep(700);
    const src = await p.locator('#why iframe').getAttribute('src').catch(() => '');
    ok(/^https:\/\/www\.youtube-nocookie\.com\/embed\/_vttKohpF-U\?/.test(src || ''), (phone ? 'phone' : w) + ': the tap plays the feature on the page (' + src + ')');
    ok(/autoplay=1/.test(src) && /start=14/.test(src) && /playsinline=1/.test(src), (phone ? 'phone' : w) + ': it starts at once, from 0:14, inside the page on a phone');
    ok(frames.length === 1, (phone ? 'phone' : w) + ': YouTube’s player opened once');
    const allow = await p.locator('#why iframe').getAttribute('allow');
    ok(/autoplay/.test(allow || '') && /fullscreen/.test(allow || ''), (phone ? 'phone' : w) + ': the player may play with sound and go full screen');
    const box = await p.locator('#why iframe').boundingBox();
    ok(box && Math.abs(box.width / box.height - 16 / 9) < 0.05 && box.width <= w, (phone ? 'phone' : w) + ': the player is 16:9 and fits (' + (box ? Math.round(box.width) + ' x ' + Math.round(box.height) : 'none') + ')');
    ok(!left.length, (phone ? 'phone' : w) + ': the page never leaves for YouTube');
    ok(!errs.length, (phone ? 'phone' : w) + ': no script errors' + (errs.length ? ': ' + errs.join('; ') : ''));
    await ctx.close();
  }

  // every width, both themes: nothing past the edge, nothing cut, no overlap
  for (const look of ['dark', 'light']) {
    for (const w of [280, 320, 360, 390, 430, 600, 768, 900, 1024, 1280, 1440]) {
      const { ctx, p } = await page(b, w, w < 600, look === 'light' ? 'light' : null);
      await p.evaluate(() => { document.querySelector('#why').scrollIntoView(); document.querySelectorAll('.reveal').forEach((r) => { r.style.opacity = 1; r.style.transform = 'none'; }); });
      await sleep(250);
      const bad = await p.evaluate(() => {
        const out = [], sec = document.querySelector('#why'), W = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth > W + 1) out.push('sideways scroll');
        for (const el of sec.querySelectorAll('h2, p, .why-film, .why-film-tag, .why-film-play')) {
          const r = el.getBoundingClientRect();
          if (r.left < -0.5 || r.right > W + 0.5) out.push(el.className || el.tagName);
          if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'hidden') out.push('cut: ' + (el.className || el.tagName));
        }
        const t = sec.querySelector('.why-text').getBoundingClientRect(), f = sec.querySelector('.why-film').getBoundingClientRect();
        if (!(t.bottom <= f.top + 1 || t.right <= f.left + 1)) out.push('words over the video');
        const tag = sec.querySelector('.why-film-tag').getBoundingClientRect(), play = sec.querySelector('.why-film-play').getBoundingClientRect();
        if (!(tag.right <= play.left || tag.top >= play.bottom || tag.bottom <= play.top)) out.push('label over the play button');
        const c = getComputedStyle(sec.querySelector('.why-text')).color, bg = getComputedStyle(document.body).backgroundColor;
        return { out, c, bg };
      });
      ok(!bad.out.length, look + ' ' + w + ' px: fits, nothing cut or covered' + (bad.out.length ? ': ' + bad.out.join(', ') : ''));
      if (w === 1280) ok(bad.c !== bad.bg, look + ': the words show on the ground (' + bad.c + ' on ' + bad.bg + ')');
      await ctx.close();
    }
  }
  await b.close();
  console.log(failed ? '\nwhy film: ' + failed + ' FAILED' : '\nwhy film: all passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
