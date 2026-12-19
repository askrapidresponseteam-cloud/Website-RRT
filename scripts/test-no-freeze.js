#!/usr/bin/env node
/**
 * No page may freeze. A real browser (phone-sized Chromium, processor slowed four times to
 * stand in for a mid-range phone) on the screens that froze:
 *
 *  1. The shop after a long scroll (1200+ products on the page): loading more, changing the
 *     bag from a tile, a bag change made in another tab, and leaving the page. The longest
 *     stretch the page cannot respond for must stay short.
 *  2. The bag with 15 lines: priced, with the best coupon, quickly and with few asks of the
 *     store; six fast taps on + price the bag once; the page never blocks.
 *
 * "Long task" below is the browser's own measure: a stretch of 50 ms or more in which the
 * page cannot respond to a tap or a scroll.
 *
 * Run: node scripts/test-no-freeze.js   (skips when Playwright has no browser)
 *      node scripts/test-no-freeze.js --report   prints the numbers without judging them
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
if (!PW) { console.log('no freeze: skipped (no Playwright)'); process.exit(0); }
const { chromium } = PW;
const REPORT = process.argv.includes('--report');

const PORT = 19000 + Math.floor(Math.random() * 900);
const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), path.join(__dirname, '..'), String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });

const SIZE = 48;
function node(id) {
  return { id: 'gid://shopify/Product/' + id, handle: 'p' + id, title: 'Chicken and Rice Adult Dog Dry Food ' + id, vendor: 'Brand',
    productType: 'Dog Food', availableForSale: true, publishedAt: '2026-01-01T00:00:00Z', featuredImage: null, tags: ['Non-Veg', 'Dog'],
    priceRange: { minVariantPrice: { amount: '250.00' }, maxVariantPrice: { amount: '250.00' } },
    compareAtPriceRange: { maxVariantPrice: { amount: '300.00' } } };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Records every long task from the first moment of the page, readable later.
const WATCH = () => {
  window.__lt = [];
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration))))
      .observe({ type: 'longtask', buffered: true });
  } catch (e) { /* not supported */ }
};
async function longest(page, run, settleMs) {
  await page.evaluate(() => { window.__lt.length = 0; });
  await run();
  await sleep(settleMs || 1200);
  const lt = await page.evaluate(() => window.__lt.slice());
  return { max: lt.length ? Math.max.apply(null, lt) : 0, sum: lt.reduce((a, b) => a + b, 0), n: lt.length };
}

(async () => {
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + '/shop'); break; } catch (e) { await sleep(100); }
  }
  let browser;
  try { browser = await chromium.launch(); } catch (e) {
    console.log('no freeze: skipped (no browser for Playwright: ' + e.message.split('\n')[0] + ')');
    process.exit(0);
  }
  const fail = (m) => { console.log('FAIL ' + m); process.exitCode = 1; };
  const pass = (m) => console.log('ok   ' + m);
  const judge = (ok, good, bad) => { if (REPORT) console.log('     ' + (ok ? good : bad)); else if (ok) pass(good); else fail(bad); };

  // ------------------------------------------------------------ 1. the long shop page
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => fail('page error: ' + e.message));
    await page.addInitScript(WATCH);
    await page.addInitScript(() => { try { localStorage.setItem('rrt_shop_in_stock', '0'); } catch (e) { /* none */ } });
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.includes('/graphql.json')) {
        const body = JSON.parse(route.request().postData() || '{}');
        const v = body.variables || {};
        const p = v.after ? Number(String(v.after).slice(1)) : 1;
        const products = { pageInfo: { hasNextPage: p < 200, endCursor: 'c' + (p + 1) },
          nodes: Array.from({ length: SIZE }, (_, i) => node(p * 100 + i)) };
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: {
          products, collection: { id: 'gid://shopify/Collection/1', handle: 'all', title: 'All', products } } }) });
      }
      if (url.startsWith(BASE + '/st-api/')) return route.fulfill({ status: 503, body: '' });
      if (url.startsWith(BASE)) return route.continue();
      return route.abort();
    });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('#grid .product').length >= 24, null, { timeout: 15000 });

    // Scroll like a reader until 1200 products are on the page. Past 720 the list waits for
    // "Show more" (never a page that grows without end); the reader presses it.
    const TARGET = 1200;
    let stoppedAt = 0;
    // Up to 700 scroll steps: on a busy test machine (4x slower processor) 400 sometimes ran out
    // a page or two short of 1200; the page itself is the same either way.
    const growing = await longest(page, async () => {
      for (let i = 0; i < 700; i++) {
        const st = await page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight);
          const m = document.getElementById('more'); return { n: document.querySelectorAll('#grid .product').length, more: !!m && !m.hidden && !m.disabled }; });
        if (st.n >= TARGET) break;
        if (st.more) { if (!stoppedAt) stoppedAt = st.n; await page.click('#more'); }
        await sleep(120);
      }
    }, 1500);
    const tiles = await page.evaluate(() => document.querySelectorAll('#grid .product').length);
    judge(tiles >= TARGET, 'scrolling keeps loading: ' + tiles + ' products on the page', 'only ' + tiles + ' products loaded');
    judge(stoppedAt >= 600 && stoppedAt <= 720 + SIZE, 'the list rests at ' + stoppedAt + ' products and waits for "Show more"', 'the list did not rest near 720 (' + stoppedAt + ')');
    judge(growing.max <= 600, 'loading while scrolling: longest block ' + growing.max + ' ms',
      'loading while scrolling blocks the page for ' + growing.max + ' ms');

    // At rest at the bottom the page stops reading on by itself.
    await sleep(2500);
    const rest1 = await page.evaluate(() => document.querySelectorAll('#grid .product').length);
    await sleep(2500);
    const rest2 = await page.evaluate(() => document.querySelectorAll('#grid .product').length);
    judge(rest2 - rest1 <= SIZE, 'at rest the page stops loading (' + rest1 + ' then ' + rest2 + ')', 'keeps loading at rest: ' + rest1 + ' then ' + rest2);

    // A bag change (what ADD or the stepper on a tile does) with all of that on the page.
    const bag = await longest(page, () => page.evaluate(() => {
      const p = window.RRTUI.registry[Object.keys(window.RRTUI.registry)[5]];
      window.RRTShop.add(p, Object.assign({}, p.cheapestVariant, { id: 990001 }), 1);
    }));
    judge(bag.max <= 300, 'adding to the bag on the long page: longest block ' + bag.max + ' ms',
      'adding to the bag freezes the long page for ' + bag.max + ' ms');
    // The tile whose product is in the bag shows it ("- 1 +"; every other tile keeps its "- 0 +" box,
    // the - off); the others are untouched.
    const marked = await page.evaluate(() => document.querySelectorAll('#grid .add.in, #grid .tile-step:not(.zero)').length);
    judge(marked === 1, 'the tile added is marked as in the bag, the others are untouched', marked + ' tiles are marked after one add');

    // Another tab writes something of the shop's that is not the bag: nothing is redrawn.
    const other = await longest(page, () => page.evaluate(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'rrt_store_open_at', newValue: '1' }));
    }));
    judge(other.max <= 200, 'another tab’s unrelated write: longest block ' + other.max + ' ms',
      'another tab’s unrelated write freezes this page for ' + other.max + ' ms');

    // A tap anywhere (the label centring looks at the page again after every tap).
    const tap = await longest(page, () => page.evaluate(() => document.body.click()));
    judge(tap.max <= 200, 'a tap on the long page: longest block ' + tap.max + ' ms', 'a tap freezes the long page for ' + tap.max + ' ms');

    // Leaving the page (what is kept for the back button) is quick and fits the tab's storage.
    const leave = await page.evaluate(() => {
      const a = performance.now();
      window.dispatchEvent(new Event('pagehide'));
      const ms = Math.round(performance.now() - a);
      const raw = sessionStorage.getItem('rrt_shop_back') || '';
      let kept = 0;
      try { const all = JSON.parse(raw); kept = (all[location.pathname + location.search] || { products: [] }).products.length; } catch (e) { /* none */ }
      return { ms, kb: Math.round(raw.length / 1024), kept };
    });
    judge(leave.ms <= 300 && leave.kept > 0, 'leaving the long page: ' + leave.ms + ' ms, ' + leave.kept + ' products kept for Back (' + leave.kb + ' KB)',
      'leaving the long page takes ' + leave.ms + ' ms and keeps ' + leave.kept + ' products (' + leave.kb + ' KB)');
    await ctx.close();
  }

  // --------------------------------------------------------------- 2. the 15-line bag
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => fail('page error: ' + e.message));
    await page.addInitScript(WATCH);
    await page.addInitScript(() => {
      try {
        if (localStorage.getItem('rrt_store_cart_v2')) return;
        localStorage.setItem('rrt_store_vendor', 'supertails');
        const lines = [];
        for (let i = 1; i <= 15; i++) lines.push({ variant_id: 7000 + i, product_id: 500 + i, handle: 'bag' + i, title: 'Bag item ' + i,
          variant_title: '100g', price: 10000, compare_at: null, image: null, qty: 1, available: true, max_qty: null });
        localStorage.setItem('rrt_store_cart_v2', JSON.stringify(lines));
        localStorage.setItem('rrt_store_delivery_v1', JSON.stringify({ firstName: 'Asha', lastName: 'Rao', email: 'asha@example.com',
          phone: '9876543210', address1: '12 Car Street', address2: '', city: 'Udupi', state: 'Karnataka', pin: '576101' }));
      } catch (e) { /* none */ }
    });
    const asks = { create: 0, scout: 0, leaks: 0, codes: 0, select: 0, read: 0, offers: 0, at: [] };
    // The two codes the store's terms make look best do not apply to this bag: asked one
    // after another on the bag's own cart, the best one would be found third.
    const COUPONS = { NOPE20: 0, NOPE18: 0, BIG15: 0.15, SMALL5: 0.05 };
    const carts = {};
    function cartJson(c) {
      const sub = c.lines.reduce((a, l) => a + l.qty * 100, 0);
      const rate = c.code && COUPONS[c.code] ? COUPONS[c.code] : 0;
      const off = Math.round(sub * rate);
      const total = sub - off + 65;
      return { id: c.id, checkoutUrl: 'https://store.example/checkout/' + c.n,
        cost: { subtotalAmount: { amount: String(sub - off) }, totalAmount: { amount: String(total) }, totalTaxAmount: { amount: '0' } },
        discountCodes: c.code ? [{ code: c.code, applicable: rate > 0 }] : [],
        discountAllocations: [], lines: { nodes: [] },
        deliveryGroups: { nodes: [{ id: 'g1', deliveryOptions: [{ handle: 'std', title: 'Standard', estimatedCost: { amount: '65.0' }, deliveryMethodType: 'SHIPPING' }],
          selectedDeliveryOption: { handle: 'std', title: 'Standard', estimatedCost: { amount: '65.0' } } }] } };
    }
    await page.route('**/*', async (route) => {
      const req = route.request();
      const url = req.url();
      if (url.includes('/graphql.json')) {
        const body = JSON.parse(req.postData() || '{}');
        const q = String(body.query || ''), v = body.variables || {};
        await sleep(250);
        if (/RrtCouponScout/.test(q)) {
          const input = v.input || {}, code = (input.discountCodes || [])[0];
          asks.scout++; asks.at.push('scout:' + code);
          if (input.buyerIdentity || input.delivery || input.attributes) asks.leaks++;
          const sub = (input.lines || []).reduce((a, l) => a + l.quantity * 100, 0);
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { cartCreate: { cart: {
            id: 'scout' + asks.scout, cost: { totalAmount: { amount: String(sub - Math.round(sub * (COUPONS[code] || 0))) } },
            discountCodes: [{ code, applicable: (COUPONS[code] || 0) > 0 }] }, userErrors: [] } } }) });
        }
        if (/cartCreate/.test(q)) {
          asks.create++; asks.at.push('create');
          const n = Object.keys(carts).length + 1;
          const c = carts['cart' + n] = { id: 'cart' + n, n, code: ((v.input || {}).discountCodes || [])[0] || null,
            lines: ((v.input || {}).lines || []).map((l) => ({ qty: l.quantity })) };
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { cartCreate: { cart: cartJson(c), userErrors: [] } } }) });
        }
        if (/cartDiscountCodesUpdate/.test(q)) {
          asks.codes++; asks.at.push('codes:' + (v.codes || []).join('+'));
          const c = carts[v.cartId]; c.code = (v.codes || [])[0] || null;
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { cartDiscountCodesUpdate: { cart: cartJson(c), userErrors: [] } } }) });
        }
        if (/cartSelectedDeliveryOptionsUpdate/.test(q)) {
          asks.select++;
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { cartSelectedDeliveryOptionsUpdate: { cart: cartJson(carts[v.cartId]), userErrors: [] } } }) });
        }
        if (/cart\(id/.test(q)) {
          asks.read++;
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { cart: cartJson(carts[v.id]) } }) });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { product: null } }) });
      }
      if (url.includes('/offers/v3/personalize')) {
        asks.offers++;
        await sleep(150);
        const mk = (code, pct) => ({ couponCode: code, descriptionHeading: pct + '% off', mov: 0, maxDiscount: 0, discountType: 'percent',
          discountPercentage: pct, applicableCollections: [], applicableBrands: [], appOnly: false, deviceType: 'All', displayOnCart: true, disabled: false });
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ coupons: [mk('SMALL5', 5), mk('NOPE18', 18), mk('BIG15', 15), mk('NOPE20', 20)] }) });
      }
      // The re-check of each bag line as the page opens (the store's own product file).
      const m = /\/st-api\/products\/bag(\d+)\.js/.exec(url);
      if (m) {
        asks.at.push('line');
        await sleep(300);
        const i = Number(m[1]);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 500 + i, handle: 'bag' + i, title: 'Bag item ' + i,
          vendor: 'Brand', type: 'Dog Food', tags: [], description: '', images: [], options: [{ name: 'Size', position: 1, values: ['100g'] }],
          variants: [{ id: 7000 + i, title: '100g', option1: '100g', options: ['100g'], price: 10000, compare_at_price: null, available: true }] }) });
      }
      if (url.startsWith(BASE + '/st-api/')) return route.fulfill({ status: 503, body: '' });
      if (url.startsWith(BASE)) return route.continue();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      return route.abort();
    });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t0 = Date.now();
    await page.goto(BASE + '/shop/cart', { waitUntil: 'domcontentloaded' });
    const settled = () => page.waitForFunction(() => {
      const w = document.getElementById('bdCouponWait'), t = document.getElementById('bdTotal');
      return w && w.hidden && /\d/.test(t.textContent) && !document.querySelector('#bdDelivery .calc') && !document.getElementById('bdCoupon').hidden;
    }, null, { timeout: 20000 }).then(() => true, () => false);
    const priced = await page.waitForFunction(() => /\d/.test(document.getElementById('bdTotal').textContent), null, { timeout: 20000 }).then(() => Date.now() - t0, () => -1);
    const ok = await settled();
    const ms = Date.now() - t0;
    const state = await page.evaluate(() => ({ total: document.getElementById('bdTotal').textContent, code: document.getElementById('bdCouponCode').textContent,
      amt: document.getElementById('bdCouponAmt').textContent, lt: window.__lt.slice() }));
    const storeAsks = asks.codes + asks.select + asks.read;
    judge(ok && state.code === 'BIG15', 'the bag is priced with the best coupon (' + state.code + ', ' + state.amt + ', total ' + state.total + ')',
      'bag did not settle on the best coupon: ' + JSON.stringify(state) + ' ' + JSON.stringify(asks));
    judge(priced > 0 && priced <= 2500, 'the total shows in ' + priced + ' ms', 'the total took ' + priced + ' ms');
    const lineReads = asks.at.filter((x) => x === 'line').length;
    judge(lineReads === 15, 'each of the 15 lines was re-checked with the store', lineReads + ' line re-checks for 15 lines');
    judge(asks.create === 1, 'the bag is priced on one cart, though it is asked for twice as the page opens', asks.create + ' carts were made to price one bag');
    judge(asks.scout === 3 && asks.leaks === 0, 'the three likely coupons were asked about at once, on carts with no buyer details',
      'scouts: ' + asks.scout + ', with buyer details: ' + asks.leaks);
    judge(storeAsks === 1 && ms <= 3000, 'best coupon on the bag ' + ms + ' ms after opening, with 1 ask of the bag\u2019s own cart (' + asks.at.filter((x) => x !== 'line').join(', ') + ')',
      'the bag took ' + ms + ' ms and ' + storeAsks + ' asks of its own cart (' + asks.at.filter((x) => x !== 'line').join(', ') + ')');
    const maxLoad = state.lt.length ? Math.max.apply(null, state.lt) : 0;
    judge(maxLoad <= 350, 'opening the bag: longest block ' + maxLoad + ' ms', 'opening the bag blocks for ' + maxLoad + ' ms');

    // Six fast taps on +: one pricing, not six.
    asks.create = 0; asks.scout = 0; asks.codes = 0; asks.at.length = 0;
    const taps = await longest(page, async () => {
      for (let i = 0; i < 6; i++) { await page.evaluate((k) => document.querySelectorAll('.line [data-step="1"]')[k].click(), i); await sleep(80); }
      await sleep(400);
      await settled();
    }, 300);
    const qtys = await page.evaluate(() => Array.from(document.querySelectorAll('.line .qty span')).slice(0, 7).map((s) => s.textContent).join(','));
    judge(qtys === '2,2,2,2,2,2,1', 'six taps on + are all counted (' + qtys + ')', 'quantities after six taps: ' + qtys);
    judge(asks.create === 1 && asks.codes === 1, 'six fast taps price the bag once (' + asks.create + ' new cart, ' + asks.codes + ' coupon ask)',
      'six fast taps made ' + asks.create + ' new carts and ' + asks.codes + ' coupon asks');
    judge(taps.max <= 300, 'changing quantities: longest block ' + taps.max + ' ms', 'changing quantities blocks for ' + taps.max + ' ms');
    const after = await page.evaluate(() => ({ total: document.getElementById('bdTotal').textContent, code: document.getElementById('bdCouponCode').textContent }));
    judge(after.code === 'BIG15' && /1,?850/.test(after.total), 'the new total keeps the best coupon (' + after.code + ', ' + after.total + ')',
      'after the taps: ' + JSON.stringify(after));

    // Picking another coupon: one ask, and the list is usable straight after.
    asks.codes = 0; asks.at.length = 0;
    await page.evaluate(() => { document.getElementById('bdCoupons').open = true; });
    const pickT = Date.now();
    await page.click('#bdCouponList .c-use[aria-label="Use SMALL5"], #bdCouponList .c-use[aria-label="Try SMALL5"]');
    await page.waitForFunction(() => document.getElementById('bdCouponCode').textContent === 'SMALL5', null, { timeout: 8000 }).catch(() => {});
    const pick = await page.evaluate(() => ({ code: document.getElementById('bdCouponCode').textContent,
      busy: Array.from(document.querySelectorAll('#bdCouponList .c-use')).some((b) => b.disabled) }));
    judge(pick.code === 'SMALL5' && asks.codes === 1, 'picking another coupon: 1 ask, ' + (Date.now() - pickT) + ' ms',
      'picking SMALL5: ' + JSON.stringify(pick) + ', ' + asks.codes + ' asks');
    judge(!pick.busy, 'the coupon list is usable again straight after', 'coupon buttons still disabled after the pick');
    await ctx.close();
  }

  await browser.close();
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL no freeze: ' + (e && e.stack || e)); process.exit(1); });
