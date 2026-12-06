#!/usr/bin/env node
/**
 * The shop pages draw before the Firebase SDK arrives. The SDK (about 370 KB of script) used
 * to sit in each page's <head>: the page stayed blank until it had been fetched and run,
 * 4 to 5 seconds on a slow phone connection. Now rrt-store-config.js fetches it after the
 * page has loaded, and the page runs on the settings last read until it answers.
 *
 * Run: node scripts/test-first-paint.js   (the browser part skips when Playwright has no browser)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
let failed = 0;
const fail = (m) => { console.log('FAIL ' + m); failed++; };
const pass = (m) => console.log('ok   ' + m);

// 1. No page keeps the SDK in its markup (it would block the first paint again).
// (The shop's pages: the vet page signs people in with Firebase and keeps its own.)
const pages = ['shop.html', 'product.html', 'cart.html', 'saved.html', 'track.html'];
const withSdk = pages.filter((f) => /<script[^>]+src="[^"]*assets\/vendor\/firebase-[^"]+"/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
withSdk.length === 0 ? pass('no shop page loads the Firebase SDK from its markup (' + pages.length + ' pages)') : fail('SDK script tags in: ' + withSdk.join(', '));
const cfg = fs.readFileSync(path.join(ROOT, 'assets', 'rrt-store-config.js'), 'utf8');
const sdkDir = (cfg.match(/var SDK = '([^']+)'/) || [])[1] || '';
sdkDir && fs.existsSync(path.join(ROOT, sdkDir, 'firebase-app-compat.js')) && fs.existsSync(path.join(ROOT, sdkDir, 'firebase-firestore-compat.js'))
  ? pass('the SDK the settings script fetches is on the site (' + sdkDir + ')') : fail('SDK files missing under "' + sdkDir + '"');

function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }
const PW = playwright();
if (!PW) { console.log('first paint: browser part skipped (no Playwright)'); process.exit(failed ? 1 : 0); }
const PORT = 19980 + Math.floor(Math.random() * 15);
const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), ROOT, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });

(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/shop'); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
  let browser;
  try { browser = await PW.chromium.launch(); } catch (e) { console.log('first paint: browser part skipped (no browser)'); process.exit(failed ? 1 : 0); }
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (e) => fail('page error: ' + e.message));
  const sdk = { asked: 0, releasedAt: 0, release: null };
  const held = new Promise((r) => { sdk.release = r; });
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (/assets\/vendor\/firebase-/.test(url)) { sdk.asked++; await held; return route.continue(); }   // a very slow SDK
    if (url.startsWith(BASE + '/st-api/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ products: [{ id: 1, handle: 'pedigree', title: 'Pedigree Adult Dog Food', vendor: 'Pedigree', product_type: 'Dog Food', tags: [], images: [],
        options: [{ name: 'Title', position: 1, values: ['Default Title'] }], variants: [{ id: 10, title: 'Default Title', option1: 'Default Title', price: '100.00', available: true }] }] }) });
    }
    if (url.includes('/graphql.json')) return route.fulfill({ status: 503, body: 'down' });
    if (url.startsWith(BASE)) return route.continue();
    return route.abort();
  });
  await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#grid > :not(.skel-tile)').length > 0, null, { timeout: 15000 }).catch(() => {});
  const drawn = await page.evaluate(() => ({ tiles: document.querySelectorAll('#grid > :not(.skel-tile)').length, sdk: typeof window.firebase,
    header: !!document.querySelector('header.header .brand'), cfg: !!window.RRTStoreConfig && typeof window.RRTStoreConfig.get().vegOnly === 'boolean' }));
  drawn.tiles > 0 && drawn.header && drawn.sdk === 'undefined'
    ? pass('the shop is drawn, with products, while the SDK has still not arrived') : fail('drawn ' + JSON.stringify(drawn));
  drawn.cfg ? pass('the page runs on the settings last read until then') : fail('no settings before the SDK');
  await page.waitForTimeout(300);
  sdk.asked >= 1 ? pass('the SDK is fetched after the page has loaded') : fail('the SDK was never asked for');
  sdk.release();
  await page.waitForFunction(() => typeof window.firebase === 'object' && !!window.firebase.firestore, null, { timeout: 10000 }).catch(() => {});
  (await page.evaluate(() => typeof window.firebase === 'object' && !!window.firebase.firestore)) ? pass('and takes over when it arrives (live settings)') : fail('the SDK did not load');
  await browser.close();
  console.log(failed ? 'first paint: FAILED' : 'first paint: all passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + e.stack); process.exit(1); });
