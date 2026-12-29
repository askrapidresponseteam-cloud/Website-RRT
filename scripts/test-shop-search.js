#!/usr/bin/env node
/* Searching inside the shop (owner's fix, 29 Dec 2026): no page load, the newest search wins,
 * Back returns to the same product. Run: node scripts/test-shop-search.js (skips without a browser) */
'use strict';
const path = require('path'); const { spawn } = require('child_process');
let PW = null; for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { PW = require(p); break; } catch (e) { /* next */ } }
if (!PW) { console.log('shop search: skipped (no Playwright)'); process.exit(0); }
const PORT = 19930 + Math.floor(Math.random() * 40); const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), path.join(__dirname, '..'), String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
let failed = 0; const check = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
const SIZE = 24;
const node = (tag, base, p, i) => { const id = base + p * 100 + i; return { id: 'gid://shopify/Product/' + id, handle: tag + '-' + id, title: tag + ' item ' + id, productType: 'Dog Food', vendor: 'Brand', tags: ['Dog'], availableForSale: true, totalInventory: 5, featuredImage: null,
  priceRange: { minVariantPrice: { amount: '100' }, maxVariantPrice: { amount: '100' } }, compareAtPriceRange: { minVariantPrice: { amount: '0' }, maxVariantPrice: { amount: '0' } }, options: [{ name: 'Title', values: ['Default Title'] }],
  variants: { nodes: [{ id: 'gid://shopify/ProductVariant/' + (id + 500000), title: 'Default Title', availableForSale: true, quantityAvailable: 5, price: { amount: '100' }, compareAtPrice: null, selectedOptions: [] }] } }; };
const feed = (p, i) => { const id = 1000 + p * 100 + i; return { id, handle: 'range-' + id, title: 'range item ' + id, vendor: 'Brand', product_type: 'Dog Food', tags: ['Dog'], images: [], options: [{ name: 'Title', values: ['Default Title'] }], variants: [{ id: id + 500000, title: 'Default Title', price: '100', compare_at_price: null, available: true }] }; };
(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/shop'); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
  let browser; try { browser = await PW.chromium.launch(); } catch (e) { console.log('shop search: skipped (no browser)'); process.exit(0); }
  for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
    const page = await browser.newPage({ viewport }); page.on('pageerror', (e) => check(false, name + ': page error: ' + e.message));
    const delay = { slow: 1500 };
    await page.route('**/*', async (route) => {
      const url = route.request().url(); const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) }).catch(() => {});
      if (url.startsWith(BASE + '/st-api/')) { const one = /\/products\/([a-z]+)-(\d+)\.js/.exec(url); if (one) { const id = Number(one[2]); return json({ id, handle: one[1] + '-' + id, title: one[1] + ' item ' + id, vendor: 'Brand', type: 'Dog Food', tags: ['Dog'], images: [], options: [], variants: [{ id: id + 500000, title: 'Default Title', price: 10000, available: true }] }); }
        if (/products\.json/.test(url)) { const p = Number(new URL(url).searchParams.get('page') || 1); return json({ products: p <= 6 ? Array.from({ length: SIZE }, (_, i) => feed(p, i)) : [] }); } return json({ resources: { results: { products: [], collections: [] } } }); }
      if (url.startsWith(BASE)) return route.continue();
      if (url.includes('/graphql.json')) {
        const b = JSON.parse(route.request().postData() || '{}'); const v = b.variables || {};
        if (/RrtSearch/.test(b.query)) { const p = v.after ? Number(v.after.slice(1)) : 1; await new Promise((r) => setTimeout(r, delay[v.q] || 60)); const base = { cat: 20000, dog: 30000, slow: 40000 }[v.q] || 50000;
          return json({ data: { search: { totalCount: 96, pageInfo: { hasNextPage: p < 4, endCursor: 'c' + (p + 1) }, nodes: Array.from({ length: SIZE }, (_, i) => node(v.q, base, p, i)) } } }); }
        return json({ data: { collection: null, products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] }, predictiveSearch: { products: [], collections: [] } } });
      }
      return route.abort();
    });
    const shows = (t) => page.waitForFunction((x) => { const a = document.querySelector('#grid a[href^="/shop/p/"]'); return a && a.getAttribute('href').indexOf('/shop/p/' + x + '-') === 0; }, t, { timeout: 9000 }).then(() => true, () => false);
    const only = (t) => page.evaluate((x) => [...document.querySelectorAll('#grid a[href^="/shop/p/"]')].every((a) => a.getAttribute('href').indexOf('/shop/p/' + x + '-') === 0), t);
    const search = (t) => page.evaluate((x) => { const f = document.getElementById('search'); f.querySelector('input').value = x; f.dispatchEvent(new Event('submit', { cancelable: true })); }, t);
    const down = async () => { for (let i = 0; i < 6; i++) { await page.evaluate(() => window.scrollBy({ top: 500, behavior: 'instant' })); await page.waitForTimeout(160); } await page.waitForTimeout(500);
      return page.evaluate(() => { for (const el of document.getElementById('grid').children) { const r = el.getBoundingClientRect(); const a = el.querySelector('a[href^="/shop/p/"]'); if (a && r.bottom > 120) return { href: a.getAttribute('href'), top: Math.round(r.top) }; } return null; }); };
    const topOf = (at) => page.evaluate((h) => { const a = document.querySelector('#grid a[href="' + h + '"]'); return a ? Math.round(a.closest('#grid > *').getBoundingClientRect().top) : null; }, at.href);
    const near = (a, b) => a !== null && Math.abs(a - b) <= 4;

    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' }); check(await shows('range'), name + ': the shop opens');
    const inShop = await down(); await page.evaluate(() => { window.__same = 1; });
    await search('cat'); check(await shows('cat') && await only('cat') && await page.evaluate(() => window.__same === 1 && location.search === '?q=cat' && window.scrollY < 5), name + ': a search answers on the same page, from the top');
    const inCat = await down();
    await search('dog'); check(await shows('dog') && await only('dog'), name + ': a second search replaces the first');
    await page.goBack(); check(await shows('cat') && await only('cat'), name + ': Back: the earlier search'); await page.waitForTimeout(1000);
    let t = await topOf(inCat); check(near(t, inCat.top), name + ': at the same product (' + t + ' of ' + inCat.top + ')');
    await page.goBack(); check(await shows('range') && await only('range'), name + ': Back again: the shop, not search results'); await page.waitForTimeout(1200);
    t = await topOf(inShop); check(near(t, inShop.top), name + ': at the same product (' + t + ' of ' + inShop.top + ')');
    await page.evaluate(() => { location.href = '/shop/p/range-1100'; }); await page.waitForURL(/\/shop\/p\//); await page.waitForTimeout(400); await page.goBack(); check(await shows('range') && await only('range'), name + ': and after a product, still the shop\'s own list');
    await search('slow'); await page.waitForTimeout(150); await search('dog'); check(await shows('dog'), name + ': a newer search does not wait for a slow one'); await page.waitForTimeout(1900); check(await only('dog') && await page.evaluate(() => document.getElementById('pageTitle').textContent.includes('dog')), name + ': the slow answer never replaces it');
    // Read before the background check with the store, which this made-up one cannot answer.
    const n = await page.evaluate(async () => { const el = document.querySelector('#grid [data-add]'); const id = el.getAttribute('data-add'); el.click(); const count = window.RRTShop.cart().count;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return { count, step: !!document.querySelector('#grid [data-act="' + id + '"] [data-step]'), badge: document.body.textContent.includes('added to your bag') }; });
    check(n.count === 1 && n.step && n.badge, name + ': + after a search: in the bag at once, the tile shows its quantity, and it says so ' + JSON.stringify(n));
    await page.close();
  }
  await browser.close(); console.log(failed ? 'shop search: ' + failed + ' FAILED' : 'shop search: all passed'); process.exit(failed ? 1 : 0);
})();
