#!/usr/bin/env node
/**
 * Shop photos that fail (owner, 10 Dec 2026: "all shopify stores get stuck", a product page
 * with an empty picture). assets/rrt-shop.js watches every shop photo on the page:
 *   - one that fails is asked for once more as the store's original file (no resize);
 *   - one that fails twice shows "Photo not available", never an empty box;
 *   - one still loading after 12 seconds is asked for again;
 *   - site pictures (the logo) are left alone.
 * Run: node scripts/test-shop-photos.js   (skips where Playwright is not installed)
 */
'use strict';
const fs = require('fs');
const path = require('path');
function playwright() {
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } }
  return null;
}
const PW = playwright();
if (!PW) { console.log('shop photos: skipped (Playwright not installed)'); process.exit(0); }
const A = path.join(__dirname, '..', 'assets');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
let failed = 0;
const check = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };

(async () => {
  let browser;
  try { browser = await PW.chromium.launch(); } catch (e) {
    // Playwright is installed but its browser is not (a Mac without "npx playwright install"): skip, as the other browser checks do
    console.log('shop photos: skipped (no browser for Playwright: ' + String(e && e.message || e).split('\n')[0] + ')');
    process.exit(0);
  }
  const page = await browser.newPage();
  // Install before the shop registers its interval. Only pause once the
  // initial images have loaded so the real browser still decodes them.
  if (page.clock) await page.clock.install();
  const asked = [];
  await page.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('http://rr.test/assets/')) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(A, u.split('/assets/')[1])) });
    if (u === 'http://rr.test/') {
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body>' +
        '<script src="/assets/rrt-store-vendors.js"></script><script src="/assets/rrt-shop.js"></script>' +
        '<img id="logo" src="http://rr.test/logo-broken.png" width="40" height="40">' +
        '<img id="flaky" src="https://cdn.shopify.com/s/files/flaky.jpg?v=1&width=900" width="200" height="200">' +
        '<img id="gone" src="https://cdn.shopify.com/s/files/gone.jpg?width=900" width="200" height="200">' +
        '</body>' });
    }
    if (u.includes('cdn.shopify.com')) {
      asked.push(u.replace('https://cdn.shopify.com/s/files/', ''));
      if (u.includes('gone.jpg')) return route.fulfill({ status: 404, body: '' });
      if (u.includes('flaky.jpg') && u.includes('width=')) return route.fulfill({ status: 500, body: '' });
      if (u.includes('stall.jpg') && !u.includes('rr=')) return; // never answered
      return route.fulfill({ contentType: 'image/png', body: PNG });
    }
    if (u.includes('logo-broken')) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto('http://rr.test/');
  await page.waitForFunction(() => document.getElementById('flaky').naturalWidth > 0 && document.getElementById('gone').getAttribute('data-rr-photo') === 'missing', null, { timeout: 8000 }).catch(() => {});
  const r = await page.evaluate(() => ({
    flaky: { w: document.getElementById('flaky').naturalWidth, src: document.getElementById('flaky').getAttribute('src') },
    gone: { mark: document.getElementById('gone').getAttribute('data-rr-photo'), src: document.getElementById('gone').getAttribute('src').slice(0, 26), w: document.getElementById('gone').naturalWidth },
    logo: { mark: document.getElementById('logo').getAttribute('data-rr-photo'), src: document.getElementById('logo').getAttribute('src') }
  }));
  check(r.flaky.w > 0 && !/width=/.test(r.flaky.src) && /v=1/.test(r.flaky.src), 'a photo that fails is asked for again as the original and shows (' + r.flaky.src + ')');
  check(r.gone.mark === 'missing' && r.gone.src.indexOf('data:image/svg+xml') === 0 && r.gone.w > 0, 'a photo that fails twice shows "Photo not available"');
  check(asked.filter((x) => x.startsWith('gone.jpg')).length === 2, 'a missing photo is asked for twice, no more (' + asked.join(', ') + ')');
  check(!r.logo.mark && r.logo.src === 'http://rr.test/logo-broken.png', 'site pictures are left alone');
  // The 3-second scan starts timing on first sight of the image, and
  // retries on the first scan strictly beyond 12 seconds. Allow two
  // extra scans for detection and the strict boundary.
  if (page.clock) await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 60000));
  const firstRequest = page.waitForRequest('**/stall.jpg?width=640', { timeout: 10000 });
  await page.evaluate(() => {
    const i = document.createElement('img');
    i.id = 'stall';
    i.width = i.height = 200;
    i.src = 'https://cdn.shopify.com/s/files/stall.jpg?width=640';
    document.body.appendChild(i);
    i.scrollIntoView();
  });
  await firstRequest;
  if (page.clock) {
    await page.clock.runFor(12000);
    check(await page.evaluate(() => !document.getElementById('stall').hasAttribute('data-rr-photo')),
      'the in-flight request is left alone for at least 12 seconds');
    await page.clock.runFor(6000);
  } else {
    // Older Playwright releases have no virtual clock. Wait for the
    // observable retry rather than sampling naturalWidth at a deadline.
    await page.waitForFunction(() => document.getElementById('stall').hasAttribute('data-rr-photo'), null, { timeout: 45000 });
  }
  const st = await page.evaluate(async () => {
    const i = document.getElementById('stall');
    if (i.getAttribute('data-rr-photo') === '1') await i.decode();
    return { w: i.naturalWidth, src: i.getAttribute('src'), mark: i.getAttribute('data-rr-photo') };
  });
  const requests = asked.filter(x => x.startsWith('stall.jpg'));
  check(st.mark === '1' && st.w > 0 && /[?&]rr=/.test(st.src) && !/width=/.test(st.src) && requests.length === 2,
    'a stalled photo retries once and displays the original (' + requests.join(', ') + ', width=' + st.w + ')');
  await browser.close();
  console.log(failed ? failed + ' shop photo check(s) FAILED' : 'shop photos: all passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
