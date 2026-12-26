#!/usr/bin/env node
/**
 * Films on the site just play (owner, 26 Dec 2026): no play or pause button anywhere.
 * The vets' film and the videos on the reports page; the homepage's are in test-home.js,
 * test-hero-reel.js and test-why-film.js.
 * Run: node scripts/test-just-plays.js   (skips without Playwright or its browser)
 */
'use strict';
const path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
let PW = null; for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { PW = PW || require(p); } catch (e) { /* next */ } }
if (!PW) { console.log('just plays: skipped (no Playwright)'); process.exit(0); }
const PORT = 23100 + Math.floor(Math.random() * 400), BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const FILM = fs.readFileSync(path.join(WEB, 'assets/home/film-wide.3db56dff.mp4'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let b; try { b = await PW.chromium.launch(); } catch (e) { console.log('just plays: skipped (no browser)'); process.exit(0); }
  for (let i = 0; i < 40; i++) { try { await fetch(BASE + '/'); break; } catch (e) { await sleep(150); } }
  const open = async (w, url) => {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.route('**/*', (r) => { const u = r.request().url(); if (/film-under-test\.mp4/.test(u) || /vet-onboarding\.mp4/.test(u)) return r.fulfill({ status: 200, contentType: 'video/mp4', body: FILM }); return u.startsWith(BASE) ? r.continue() : r.abort(); });
    await p.goto(BASE + url, { waitUntil: 'domcontentloaded' }); return { ctx, p, errs };
  };
  for (const w of [390, 1280]) {
    const { ctx, p, errs } = await open(w, '/for-vets');
    await p.locator('#fvVideo').scrollIntoViewIfNeeded();
    const on = await p.waitForFunction(() => { const v = document.getElementById('fvVideo'); return !v.paused && v.currentTime > 0.2 && v.muted && !v.controls; }, null, { timeout: 10000 }).then(() => true, () => false);
    ok(on, w + ' px: the vets film plays by itself, silent, no player buttons');
    await p.click('#fvSound'); ok(await p.evaluate(() => { const v = document.getElementById('fvVideo'); return !v.muted && !v.paused; }), w + ' px: Sound on turns its sound on');
    await p.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' })); await sleep(600); ok(await p.evaluate(() => document.getElementById('fvVideo').paused), w + ' px: off the screen it stops');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !errs.length, w + ' px: fits, no errors ' + errs.join());
    await ctx.close();
  }
  {
    const { ctx, p, errs } = await open(390, '/report/'); await p.waitForFunction(() => typeof slideHTML === 'function' && typeof lbRender === 'function');
    const r = await p.evaluate(() => { const m = { url: '/film-under-test.mp4', kind: 'video' }; const h = slideHTML(m, { cat: 'cruelty', district: 'Udupi' }, false);
      const d = document.createElement('div'); d.id = 'jp'; d.style.cssText = 'position:fixed;inset:0;z-index:9999;height:300px'; d.innerHTML = h; document.body.appendChild(d); wireMedia(d); return { play: /vplay|play_circle/.test(h) || /vplay|play_circle/.test(slideHTML(m, { cat: 'cruelty', district: 'Udupi' }, true)) }; });
    ok(!r.play, 'reports: no play button on a video, blurred or not');
    ok(await p.waitForFunction(() => { const v = document.querySelector('#jp video'); return !v.paused && v.currentTime > 0.1; }, null, { timeout: 10000 }).then(() => true, () => false), 'reports: a video in the list plays by itself');
    await p.evaluate(() => { document.getElementById('jp').remove(); lbState = { caseId: 'x', idx: 0, pics: [{ url: '/film-under-test.mp4', kind: 'video' }] }; lbRender(); document.getElementById('lbox').classList.add('open'); });
    ok(await p.waitForFunction(() => { const v = document.getElementById('lbVid'); return !v.paused && !v.controls && v.loop; }, null, { timeout: 10000 }).then(() => true, () => false), 'reports: full screen, it plays by itself');
    const was = await p.evaluate(() => document.getElementById('lbVid').muted); await p.click('#lbSound');
    ok(await p.evaluate((x) => { const v = document.getElementById('lbVid'); return v.muted === !x && !v.paused; }, was), 'reports: sound is the one control there');
    ok(!errs.length, 'reports: no script errors ' + errs.join('; ')); await ctx.close();
  }
  await b.close(); console.log(failed ? 'just plays: ' + failed + ' failed' : 'just plays: all passed'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
