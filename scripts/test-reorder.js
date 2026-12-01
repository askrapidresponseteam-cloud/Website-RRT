#!/usr/bin/env node
/**
 * Order again (Your orders, website): a past order's items go back in the bag with their
 * quantities, added to what is there, and the bag opens. An order from another partner store
 * has no button (its product ids mean nothing in this store).
 *
 * Run: node scripts/test-reorder.js   (skips when Playwright has no browser)
 */
'use strict';
const path = require('path');
const { spawn } = require('child_process');
function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }
const PW = playwright();
if (!PW) { console.log('reorder: skipped (no Playwright)'); process.exit(0); }
const PORT = 19960 + Math.floor(Math.random() * 30);
const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), path.join(__dirname, '..'), String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });

(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/shop'); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
  let browser;
  try { browser = await PW.chromium.launch(); } catch (e) { console.log('reorder: skipped (no browser: ' + e.message.split('\n')[0] + ')'); process.exit(0); }
  const fail = (m) => { console.log('FAIL ' + m); process.exitCode = 1; };
  const pass = (m) => console.log('ok   ' + m);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (e) => fail('page error: ' + e.message));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(BASE + '/st-api/')) return route.fulfill({ status: 503, body: 'down' });
    if (url.startsWith(BASE)) return route.continue();
    return route.abort();
  });
  await page.addInitScript(() => {
    if (localStorage.getItem('rrt_store_receipts_v2')) return;
    const line = (id, title, vt, qty) => ({ variant_id: id, handle: 'h' + id, title, variant_title: vt, qty, unit_price: 1, image: null });
    localStorage.setItem('rrt_store_receipts_v2', JSON.stringify([
      { id: 'rrt-2', lines: [line(11, 'Drools Ocean Fish Adult Cat Dry Food (60g)', '60g', 2), line(12, 'Drools VET PRO Hepatic Adult Wet Food for Dogs', '150g', 3)],
        subtotalPaise: 5, createdAt: Date.now() - 3600e3, vendorOrderNumber: null, statusUrl: null, rrtRef: 'RRT-AAA111', vendor: 'supertails', status: 'handed' },
      { id: 'rrt-1', lines: [line(99, 'Something from another store', '', 1)],
        subtotalPaise: 100, createdAt: Date.now() - 9 * 86400e3, vendorOrderNumber: null, statusUrl: null, rrtRef: 'RRT-BBB222', vendor: 'zigly', status: 'handed' },
    ]));
  });
  await page.goto(BASE + '/shop/track', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.order');
  const btns = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('.order'), (o) => !!o.querySelector('[data-again]')));
  btns.join() === 'true,false' ? pass('"Order again" on this store\'s order; none on another store\'s') : fail('buttons: ' + btns.join());
  const box = await page.evaluate(() => { const b = document.querySelector('[data-again]'), a = b.parentNode.querySelector('a'); const r = b.getBoundingClientRect(), s = a.getBoundingClientRect();
    return { h: Math.round(r.height), gap: Math.round(s.top >= r.bottom ? s.top - r.bottom : s.left - r.right), fits: r.right <= innerWidth && s.right <= innerWidth }; });
  box.h >= 44 && box.gap >= 8 && box.fits ? pass('the button is a full tap target, clear of "View order status" (' + JSON.stringify(box) + ')') : fail('layout ' + JSON.stringify(box));
  // One of the items is already in the bag.
  await page.evaluate(() => window.RRTShop.add({ id: 1, handle: 'h11', title: 'Drools Ocean Fish Adult Cat Dry Food (60g)', imageUrl: null },
    { id: 11, title: '60g', pricePaise: 1, available: true, imageUrl: null }, 1));
  await page.click('[data-again]');
  await page.waitForURL('**/shop/cart', { timeout: 8000 }).catch(() => {});
  /\/shop\/cart$/.test(page.url()) ? pass('the bag opens') : fail('stayed on ' + page.url());
  const bag = await page.evaluate(() => JSON.parse(localStorage.getItem('rrt_store_cart_v2') || '[]').map((l) => l.variant_id + 'x' + l.qty).join());
  bag === '11x3,12x3' ? pass('the order\'s items are in the bag with their quantities, added to what was there (' + bag + ')') : fail('bag: ' + bag);
  await browser.close();
  console.log(process.exitCode ? 'reorder: FAILED' : 'reorder: all passed');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL ' + e.stack); process.exit(1); });
