#!/usr/bin/env node
/**
 * Shop speed in a real browser (a phone-sized Chromium), the two screens that were slow:
 *
 *  1. "In stock only" + "Sort: price low" on the whole catalogue. Price low starts with
 *     hundreds of sold-out Rs 0.01 samples; the shop once read page after page of them
 *     ("Finding more products... 0 so far"). Now the store is asked for in-stock items:
 *     products show from the first page, and switching the box off brings sold-out
 *     items back (the listing is read afresh).
 *  2. A listing the page thins (veg-only) that runs past the old 30-page cap: scrolling
 *     keeps loading products, with no "Show more" button to press.
 *
 * Run: node scripts/test-shop-endless.js   (skips when Playwright has no browser)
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
if (!PW) { console.log('shop endless: skipped (no Playwright)'); process.exit(0); }
const { chromium } = PW;

const SIZE = 24;
const PORT = 19000 + Math.floor(Math.random() * 900);
const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), path.join(__dirname, '..'), String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });

function node(id, avail, price) {
  return { id: 'gid://shopify/Product/' + id, handle: 'p' + id, title: 'Product ' + id, vendor: 'Brand',
    productType: 'Dog Food', availableForSale: avail, publishedAt: '2026-01-01T00:00:00Z', featuredImage: null, tags: ['Veg'],
    priceRange: { minVariantPrice: { amount: price }, maxVariantPrice: { amount: price } },
    compareAtPriceRange: { maxVariantPrice: { amount: '0' } } };
}
function feedItem(p, i) {
  const id = p * 100 + i;
  const veg = i === 0; // one vegetarian item a page: veg-only thins every page to one tile
  return { id, handle: 'p' + id, title: veg ? 'Paneer Dog Biscuits ' + id : 'Chicken Dog Food ' + id, vendor: 'Brand',
    product_type: 'Dog Food', tags: veg ? ['Veg'] : ['Non-Veg'], images: [],
    options: [{ name: 'Title', position: 1, values: ['Default Title'] }],
    variants: [{ id: id * 10, title: 'Default Title', option1: 'Default Title', price: '100.00', available: true }] };
}

(async () => {
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + '/shop'); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); }
  }
  let browser;
  try { browser = await chromium.launch(); } catch (e) {
    console.log('shop endless: skipped (no browser for Playwright: ' + e.message.split('\n')[0] + ')');
    process.exit(0);
  }
  const fail = (m) => { console.log('FAIL ' + m); process.exitCode = 1; };
  const pass = (m) => console.log('ok   ' + m);

  // ------------------------------------------------ 1. in stock only, price low
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => fail('page error: ' + e.message));
    await page.addInitScript(() => {
      try { localStorage.setItem('rrt_shop_in_stock', '1'); } catch (e) { /* none */ }
    });
    const asks = [];
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.includes('/graphql.json')) {
        const body = JSON.parse(route.request().postData() || '{}');
        const v = body.variables || {};
        asks.push({ query: v.query || null, sortKey: v.sortKey || null, after: v.after || null });
        await new Promise((r) => setTimeout(r, 150));
        const p = v.after ? Number(String(v.after).slice(1)) : 1;
        // The store's catalogue: asked for in-stock items, three pages of them; asked for
        // everything in price order, the first 40 pages are sold-out Rs 0.01 samples.
        const inStock = v.query === 'available_for_sale:true';
        const nodes = Array.from({ length: SIZE }, (_, i) => inStock
          ? node(p * 100 + i, true, String(50 + p * 10 + i))
          : (p <= 40 ? node(9000 + p * 100 + i, false, '0.01') : node(p * 100 + i, true, '200')));
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { products: {
          pageInfo: { hasNextPage: inStock ? p < 3 : p < 60, endCursor: 'c' + (p + 1) }, nodes } } }) });
      }
      if (url.startsWith(BASE + '/st-api/')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ products: [] }) });
      }
      if (url.startsWith(BASE)) return route.continue();
      return route.abort();
    });
    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    const t0 = Date.now();
    await page.selectOption('#sort', 'priceLow');
    await page.waitForFunction(() => document.querySelectorAll('#grid > :not(.skel-tile)').length >= 12, null, { timeout: 8000 })
      .catch(() => {});
    const ms = Date.now() - t0;
    const shown = await page.evaluate(() => document.querySelectorAll('#grid > :not(.skel-tile)').length);
    shown >= 12 ? pass('in stock + price low: ' + shown + ' products on screen in ' + ms + ' ms') : fail('in stock + price low shows ' + shown);
    const priced = asks.filter((a) => a.sortKey === 'PRICE');
    priced.length && priced.every((a) => a.query === 'available_for_sale:true')
      ? pass('the store was asked for in-stock items, sorted by price (' + priced.length + ' reads)')
      : fail('price reads: ' + JSON.stringify(priced.slice(0, 3)));
    priced.length <= 3 ? pass('no walk through sold-out pages (' + priced.length + ' pages read)') : fail('read ' + priced.length + ' pages');
    const soldShown = await page.evaluate(() => /Sold out/.test(document.getElementById('grid').textContent));
    !soldShown ? pass('nothing sold out shown') : fail('a sold-out tile is shown');
    const finding = await page.evaluate(() => /Finding more products/.test(document.body.textContent) && !document.getElementById('grid').children.length);
    !finding ? pass('no "Finding more products... 0 so far"') : fail('still finding with nothing shown');

    // Off again: the sold-out items come back (the listing is read afresh, without the filter).
    asks.length = 0;
    await page.click('#stockOnly');
    await page.waitForFunction(() => /Sold out/.test(document.getElementById('grid').textContent), null, { timeout: 8000 }).catch(() => {});
    const back = await page.evaluate(() => /Sold out/.test(document.getElementById('grid').textContent));
    back && asks.some((a) => a.query == null) ? pass('switching in stock off reads everything again (sold out shown)') : fail('after switching off: ' + JSON.stringify({ back, asks: asks.slice(0, 2) }));
    await ctx.close();
  }

  // ----------------------------------- 2. a thinned listing past the old 30-page cap
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => fail('page error: ' + e.message));
    await page.addInitScript(() => {
      try { localStorage.setItem('rrt_store_veg_only', 'true'); localStorage.setItem('rrt_shop_in_stock', '0'); } catch (e) { /* none */ }
    });
    const feedPages = [];
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.startsWith(BASE + '/st-api/collections/all/products.json')) {
        const p = Number(new URL(url).searchParams.get('page') || '1');
        feedPages.push(p);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
          products: p <= 45 ? Array.from({ length: SIZE }, (_, i) => feedItem(p, i)) : [] }) });
      }
      if (url.includes('/graphql.json')) return route.fulfill({ status: 503, body: 'down' });
      if (url.startsWith(BASE)) return route.continue();
      return route.abort();
    });
    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('#grid > :not(.skel-tile)').length > 0, null, { timeout: 15000 });
    // Let it fill on its own up to the cap.
    for (let i = 0; i < 60; i++) {
      await page.waitForTimeout(150);
      if (Math.max(0, ...feedPages) >= 30) break;
    }
    await page.waitForTimeout(600);
    const capPages = Math.max(0, ...feedPages);
    const tilesAtCap = await page.evaluate(() => document.querySelectorAll('#grid > :not(.skel-tile)').length);
    capPages >= 12 ? pass('veg-only filled on its own: ' + capPages + ' pages, ' + tilesAtCap + ' vegetarian products') : fail('veg-only fill read ' + capPages + ' pages');
    let buttonSeen = 0;
    for (let i = 0; i < 120; i++) {
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(80);
      const btn = await page.evaluate(() => { const m = document.getElementById('more'); return !!m && !m.hidden; });
      if (btn) buttonSeen++;
      if (await page.evaluate(() => !document.getElementById('done').hidden)) break;
    }
    await page.waitForTimeout(500);
    const lastPage = Math.max(0, ...feedPages);
    const tilesEnd = await page.evaluate(() => document.querySelectorAll('#grid > :not(.skel-tile)').length);
    lastPage > 30 && tilesEnd > tilesAtCap
      ? pass('scrolling past the old cap keeps loading: page ' + lastPage + ', ' + tilesEnd + ' products')
      : fail('stopped at page ' + lastPage + ' with ' + tilesEnd + ' products');
    buttonSeen === 0 ? pass('no "Show more" button to press') : fail('"Show more" shown ' + buttonSeen + ' times');
    await ctx.close();
  }

  // ------------------------------------------- 3. "Free and Rs 1 items": all of them
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => fail('page error: ' + e.message));
    const asks = [];
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.includes('/graphql.json')) {
        const body = JSON.parse(route.request().postData() || '{}');
        const v = body.variables || {};
        if (/collection\(handle/.test(body.query || '')) {
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { collection: { products: {
            pageInfo: { hasNextPage: false, endCursor: null }, nodes: Array.from({ length: SIZE }, (_, i) => node(500 + i, true, '300')) } } } }) });
        }
        asks.push({ query: v.query || null, sortKey: v.sortKey || null, after: v.after || null });
        const p = v.after ? Number(String(v.after).slice(1)) : 1;
        // The store's price order, in stock: 7 free, then Rs 0.01 samples, Rs 1 deals from item 50,
        // Rs 5 and up from item 60; hundreds more after that.
        const priceAt = (n) => (n < 7 ? '0.0' : n < 50 ? '0.01' : n < 60 ? '1.0' : String(5 + n));
        const nodes = Array.from({ length: SIZE }, (_, i) => node(7000 + (p - 1) * SIZE + i, true, priceAt((p - 1) * SIZE + i)));
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { products: {
          pageInfo: { hasNextPage: p < 30, endCursor: 'c' + (p + 1) }, nodes } } }) });
      }
      if (url.startsWith(BASE + '/st-api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ products: [] }) });
      if (url.startsWith(BASE)) return route.continue();
      return route.abort();
    });
    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('#grid > :not(.skel-tile)').length > 0, null, { timeout: 15000 });
    (await page.evaluate(() => !document.getElementById('dealsBtn').hidden)) ? pass('"Free and ₹1 items" is offered beside the sort') : fail('no deals switch');
    await page.click('#dealsBtn');
    for (let i = 0; i < 60; i++) {
      await page.mouse.wheel(0, 700); await page.waitForTimeout(80);
      if (await page.evaluate(() => !document.getElementById('done').hidden)) break;
    }
    await page.waitForTimeout(400);
    const got = await page.evaluate(() => ({ n: document.querySelectorAll('#grid > :not(.skel-tile)').length, count: document.getElementById('count').textContent,
      text: document.getElementById('grid').textContent, sortOff: document.getElementById('sort').disabled, done: !document.getElementById('done').hidden }));
    got.n === 60 ? pass('every item at ₹1 or less is listed: ' + got.n + ' (free, ₹0.01 and ₹1)') : fail('listed ' + got.n + ' of 60');
    /₹0\.01/.test(got.text) && /₹0(?![0-9.])/.test(got.text) && /₹1(?![0-9.])/.test(got.text) ? pass('free, ₹0.01 and ₹1 prices are all shown') : fail('prices missing');
    !/₹6[5-9]/.test(got.text) ? pass('nothing dearer than ₹1') : fail('a dearer item is listed');
    /^60 free and ₹1 items$/.test(got.count) && got.done ? pass('count: "' + got.count + '", and the list ends there') : fail('count "' + got.count + '" done ' + got.done);
    asks.length === 3 && asks.every((a) => a.sortKey === 'PRICE' && a.query === 'available_for_sale:true') ? pass('read from the store in price order, in stock, and no further than needed (3 pages)') : fail('asks ' + JSON.stringify(asks.map((a) => a.after)));
    got.sortOff ? pass('the sort waits while it is on') : fail('sort still active');
    await page.click('#dealsBtn');
    await page.waitForTimeout(900);
    const back = await page.evaluate(() => ({ t: document.getElementById('grid').textContent, c: document.getElementById('count').textContent }));
    /₹300/.test(back.t) && /products/.test(back.c) ? pass('off again: the shop as before') : fail('after switching off: ' + back.c);
    await ctx.close();
  }

  await browser.close();
  console.log(process.exitCode ? 'shop endless: FAILED' : 'shop endless: all passed');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL ' + e.stack); process.exit(1); });
