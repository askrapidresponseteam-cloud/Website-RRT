#!/usr/bin/env node
/**
 * The freeze flight recorder (owner, 15 Dec 2026: "the shop page still
 * freezes ... page stops responding all together. find a new way to solve
 * this"). A real browser on the real pages, the store stubbed:
 *
 *  1. STUCK: the page's main thread is locked solid for 11 s. The watchdog
 *     worker, on its own thread, must report the freeze to the backend
 *     WHILE it is happening - with the page, what it was doing and the bag.
 *  2. RECOVERED: when the page comes back, it must report how long it sat,
 *     and the black box must hold the stall.
 *  3. KILLED + SAFE MODE: a page that finds the page before it was killed
 *     must report that page's last recorded state, and open gently
 *     (safeMode() on) for the next ten minutes.
 *  4. A line with no real variant id is never written to the bag (the +
 *     that used to do nothing), and real adds still work.
 *  5. The bag drawer redraws only the line that changed: the other rows'
 *     pictures are the same DOM nodes after a + tap.
 *
 * Run: node scripts/test-shop-stall-watchdog.js   (skips without Playwright)
 */
'use strict';
const path = require('path');
const { spawn } = require('child_process');

function playwright() {
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) {
    try { return require(p); } catch (e) { /* next */ }
  }
  return null;
}
const PW = playwright();
if (!PW) { console.log('stall watchdog: skipped (no Playwright)'); process.exit(0); }
const { chromium } = PW;

const PORT = 19900 + Math.floor(Math.random() * 90);
const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), path.join(__dirname, '..'), String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });

function node(id) {
  return { id: 'gid://shopify/Product/' + id, handle: 'p' + id, title: 'Chicken and Rice Adult Dog Dry Food ' + id, vendor: 'Brand',
    productType: 'Dog Food', availableForSale: true, publishedAt: '2026-01-01T00:00:00Z', featuredImage: null, tags: ['Non-Veg', 'Dog'],
    priceRange: { minVariantPrice: { amount: '250.00' }, maxVariantPrice: { amount: '250.00' } },
    compareAtPriceRange: { maxVariantPrice: { amount: '300.00' } } };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
const check = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };

(async () => {
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + '/shop'); break; } catch (e) { await sleep(100); }
  }
  let browser;
  try { browser = await chromium.launch(); } catch (e) {
    console.log('stall watchdog: skipped (no browser for Playwright: ' + e.message.split('\n')[0] + ')');
    process.exit(0);
  }

  const beacons = [];
  async function newPage(ctx) {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => check(false, 'page error: ' + e.message));
    await ctx.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.includes('/store/stall')) {
        try { beacons.push(JSON.parse(route.request().postData() || '{}')); } catch (e) { beacons.push({ bad: true }); }
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
      }
      if (url.includes('/graphql.json')) {
        const products = { pageInfo: { hasNextPage: false, endCursor: null },
          nodes: Array.from({ length: 24 }, (_, i) => node(100 + i)) };
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: {
          products, collection: { id: 'gid://shopify/Collection/1', handle: 'all', title: 'All', products },
          search: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: products.nodes, totalCount: 24 } } }) });
      }
      if (url.startsWith(BASE + '/st-api/')) return route.fulfill({ status: 503, body: '' });
      if (url.startsWith(BASE)) return route.continue();
      return route.abort();
    });
    return page;
  }

  // ----------------------------------------- 1 + 2: stuck, then recovered
  {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
    const page = await newPage(ctx);
    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('#grid .product').length >= 12, null, { timeout: 15000 });
    // A bag, so the report carries it; then two beats so the worker knows.
    await page.evaluate(() => {
      RRTShop.add({ id: 1, handle: 'h1', title: 'Item', imageUrl: null },
        { id: 11, title: 'Default Title', pricePaise: 10000, compareAtPaise: null, available: true, imageUrl: null, maxQty: null }, 3);
    });
    await sleep(4500);
    beacons.length = 0;
    // Lock the main thread solid for 11 s, a moment from now.
    await page.evaluate(() => { setTimeout(() => { const t = Date.now(); while (Date.now() - t < 11000) { /* locked */ } }, 100); });
    await sleep(10500);   // 9 s threshold + slack, while the page is still locked
    const stuck = beacons.filter((b) => b.kind === 'stuck');
    check(stuck.length === 1, 'the worker reports the freeze while the page is locked (' + beacons.map((b) => b.kind).join(',') + ')');
    if (stuck.length) {
      const s = stuck[0];
      check(s.page === '/shop' && s.bag === 3 && s.tiles >= 12 && typeof s.doing === 'string',
        'the report carries the page, the bag and the tiles (' + JSON.stringify({ page: s.page, bag: s.bag, tiles: s.tiles, doing: s.doing }) + ')');
      check(Array.isArray(s.trail) && s.trail.length > 0 && /^[A-Za-z0-9_-]{16,64}$/.test(String(s.vid || '')),
        'with the shopper\'s last steps and the visit counter\'s random id');
    }
    await sleep(3500);    // the page is free again: recovery runs
    const rec = beacons.filter((b) => b.kind === 'recovered');
    check(rec.length === 1 && rec[0].stalled_ms >= 9000, 'back alive, it reports how long it sat (' + (rec[0] ? rec[0].stalled_ms : 'none') + ' ms)');
    const stalls = await page.evaluate(() => RRTUI.diag().filter((e) => e.k === 'stall'));
    check(stalls.length >= 1 && stalls[stalls.length - 1].ms >= 9000, 'and the black box holds the stall');
    check(stuck.length === 1, 'one report per freeze, not a stream (' + beacons.filter((b) => b.kind === 'stuck').length + ')');
    await ctx.close();
  }

  // ------------------------------------------------ 3: killed + safe mode
  {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
    const page = await newPage(ctx);
    beacons.length = 0;
    await page.addInitScript(() => {
      sessionStorage.setItem('rrt_alive', JSON.stringify({ p: '/shop?q=pedigree', t: Date.now() - 20000, d: 'reading page 1 of a search', n: 0, b: 39, m: 21 }));
      sessionStorage.setItem('rrt_trail', JSON.stringify(['18:52:39 submit form', '18:52:39 open /shop?q=pedigree']));
    });
    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('#grid .product').length >= 12, null, { timeout: 15000 });
    await sleep(600);
    const killed = beacons.filter((b) => b.kind === 'killed');
    check(killed.length === 1 && killed[0].page === '/shop?q=pedigree' && killed[0].bag === 39 &&
      killed[0].doing === 'reading page 1 of a search' && killed[0].trail.length === 2,
      'a killed page is reported by the next one, with its last recorded state');
    const safe = await page.evaluate(() => ({ on: RRTUI.safeMode(), noted: RRTUI.diag().some((e) => e.k === 'safe-mode') }));
    check(safe.on === true && safe.noted === true, 'and the next ten minutes open gently (safeMode on, noted in the black box)');
    await ctx.close();
  }

  // ------------------------- 4 + 5: no vanishing line; the drawer patches
  {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
    const page = await newPage(ctx);
    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('#grid .product').length >= 12, null, { timeout: 15000 });

    const ghost = await page.evaluate(() => {
      const S = RRTShop;
      const p = { id: 7, handle: 'h7', title: 'Lean Tile', imageUrl: null };
      S.add(p, { id: 0, title: 'Default Title', pricePaise: 10000, compareAtPaise: null, available: true, imageUrl: null, maxQty: null }, 1);
      const afterBad = S.cart().count;
      const raw = localStorage.getItem('rrt_store_cart_v2') || '[]';
      S.add(p, { id: 77, title: 'Default Title', pricePaise: 10000, compareAtPaise: null, available: true, imageUrl: null, maxQty: null }, 1);
      return { afterBad, rawHadGhost: raw.indexOf('"variant_id":0') >= 0, afterGood: S.cart().count };
    });
    check(ghost.afterBad === 0 && ghost.rawHadGhost === false && ghost.afterGood === 1,
      'a variant with no real id is never written; a real one still goes in');

    // Three lines, the drawer open: + on the middle line must leave the
    // other rows' picture nodes untouched.
    await page.evaluate(() => {
      const S = RRTShop;
      [1, 2, 3].forEach((n) => S.add({ id: 20 + n, handle: 'h' + (20 + n), title: 'Line ' + n, imageUrl: 'https://img.example/' + n + '.jpg' },
        { id: 200 + n, title: 'Default Title', pricePaise: 10000 * n, compareAtPaise: null, available: true, imageUrl: 'https://img.example/' + n + '.jpg', maxQty: null }, 1));
    });
    await page.click('#bag-button');
    await page.waitForSelector('#bag-dialog[open] .bag-item', { timeout: 5000 });
    const drawer = await page.evaluate(async () => {
      const items = document.querySelectorAll('#bag-items .bag-item');
      items.forEach((el, i) => { const img = el.querySelector('img'); if (img) img.setAttribute('data-marker', 'kept' + i); });
      RRTShop.setQuantity(202, 2);   // the middle line
      // The open bag shows each tap at once (29 Dec 2026).
      const after = [...document.querySelectorAll('#bag-items .bag-item')];
      return {
        rows: after.length,
        markers: after.map((el) => { const img = el.querySelector('img'); return img ? img.getAttribute('data-marker') : null; }),
        qty: after.map((el) => el.querySelector('.quantity span').textContent),
        vids: after.map((el) => el.getAttribute('data-vid')),
      };
    });
    check(drawer.rows === 4 && drawer.markers[1] === 'kept1' && drawer.markers[3] === 'kept3' && drawer.markers[2] === null,
      'a + tap redraws only its own row; the other pictures are the same nodes (' + drawer.markers.join(',') + ')');
    check(drawer.qty[2] === '2', 'and the changed row shows the new amount');
    await ctx.close();
  }

  await browser.close();
  console.log(failed ? 'stall watchdog: FAILED' : 'stall watchdog: all passed');
  process.exit(failed ? 1 : 0);
})();
