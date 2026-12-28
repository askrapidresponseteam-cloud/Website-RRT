#!/usr/bin/env node
/**
 * Paying on the partner store never loses the RRT shop (owner, 29 Dec 2026: their logo led to
 * the Supertails homepage). Their checkout opens in a tab of its own; this one goes to /shop.
 * In a real browser, with the store played by this script.
 *
 * Run: node scripts/test-checkout-tab.js   (skips when Playwright has no browser)
 */
'use strict';
const path = require('path');
const { spawn } = require('child_process');
let PW = null; for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { PW = require(p); break; } catch (e) { /* next */ } }
if (!PW) { console.log('checkout tab: skipped (no Playwright)'); process.exit(0); }
const PORT = 19870 + Math.floor(Math.random() * 40);
const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), path.join(__dirname, '..'), String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const OFFERS = []; const RULES = {};
let failed = 0; const check = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };

/* One bag with one product and delivery filled in. */
async function bag(browser, opts, before) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 } }, opts || {}));
  if (before) await ctx.addInitScript(before);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check(false, 'page error: ' + e.message));
  const st = { codes: [], sel: 'online', cartAsks: 0, offerAsks: 0, creates: 0, scouts: 0, scoutLeaks: 0, seen: [] };
  const cart = () => {
    const off = st.codes.reduce((a, c) => a + (RULES[c] || 0), 0);
    const items = 1488 - off;
    return { id: 'gid://shopify/Cart/abc', checkoutUrl: 'https://supertails.com/checkouts/cn/abc',
      cost: { subtotalAmount: { amount: String(items) }, totalAmount: { amount: String(items + 15) }, totalTaxAmount: { amount: '0' } },
      deliveryGroups: { nodes: [{ id: 'g1', deliveryOptions: [
        { handle: 'online', title: 'Online Payment (UPI/Cards/Netbanking) + Platform Fee + Delivery fee', deliveryMethodType: 'SHIPPING', estimatedCost: { amount: '15.0' } },
        { handle: 'cod', title: 'Cash on Delivery + Platform Fee + Delivery fee', deliveryMethodType: 'SHIPPING', estimatedCost: { amount: '15.0' } }],
        selectedDeliveryOption: { handle: st.sel, estimatedCost: { amount: '15.0' } } }] },
      discountCodes: st.codes.map((c) => ({ code: c, applicable: !!RULES[c] })) };
  };
  await ctx.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.includes('/offers/')) { st.offerAsks++; return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ status: 200, coupons: OFFERS }) }); }
    if (url.includes('/graphql.json')) {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const body = JSON.parse(route.request().postData() || '{}');
      const q = body.query || '';
      await new Promise((r) => setTimeout(r, /cartDiscountCodesUpdate/.test(q) ? 900 : 300));   // the real store takes about this long
      let data;
      // A scout: a cart of its own with the items and one code, nothing about the buyer.
      if (/RrtCouponScout/.test(q)) {
        const input = body.variables.input, c = input.discountCodes[0];
        st.scouts++;
        if (input.buyerIdentity || input.delivery || input.attributes) st.scoutLeaks++;
        data = { cartCreate: { cart: { id: 'gid://shopify/Cart/scout' + st.scouts, cost: { totalAmount: { amount: String(1488 - (RULES[c] || 0)) } },
          discountCodes: [{ code: c, applicable: !!RULES[c] }] }, userErrors: [] } };
      }
      else if (/cartCreate/.test(q)) { st.creates++; st.codes = []; data = { cartCreate: { cart: cart(), userErrors: [] } }; }
      else if (/cartDiscountCodesUpdate/.test(q)) { st.cartAsks++; st.codes = body.variables.codes.slice(); data = { cartDiscountCodesUpdate: { cart: cart(), userErrors: [] } }; }
      else if (/cartSelectedDeliveryOptionsUpdate/.test(q)) { st.sel = body.variables.sel[0].deliveryOptionHandle; data = { cartSelectedDeliveryOptionsUpdate: { cart: cart(), userErrors: [] } }; }
      else if (/cart\(id/.test(q)) data = { cart: cart() };
      else data = { product: { id: 'gid://shopify/Product/1', handle: 'meatiful', title: 'Meatiful Premium Chicken Adult Dog Dry Food', vendor: 'Meatiful',
        productType: 'Dog Food', descriptionHtml: '', publishedAt: '2026-01-01T00:00:00Z', tags: [], featuredImage: null, images: { nodes: [] }, options: [{ name: 'Size' }],
        variants: { nodes: [{ id: 'gid://shopify/ProductVariant/11', title: '20kg', availableForSale: true, price: { amount: '1488.0' }, compareAtPrice: { amount: '1999.0' },
          image: null, selectedOptions: [{ name: 'Size', value: '20kg' }], quantityRule: { maximum: null, minimum: 1, increment: 1 } }] } },
        products: { nodes: [], pageInfo: { hasNextPage: false } }, nodes: [] };
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ data }) });
    }
    if (url.startsWith('https://supertails.com/')) { st.seen.push(url); return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Supertails checkout</title><a id=logo href="https://supertails.com/">supertails</a>' }); }
    if (url.startsWith(BASE + '/st-api/')) return route.fulfill({ status: 503, body: 'down' });
    if (url.startsWith(BASE)) return route.continue();
    return route.abort();
  });
  await page.goto(BASE + '/shop/cart', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    const S = window.RRTShop;
    S.add({ id: 1, handle: 'meatiful', title: 'Meatiful Premium Chicken Adult Dog Dry Food', imageUrl: null },
      { id: 11, title: '20kg', pricePaise: 148800, compareAtPaise: 199900, available: true, imageUrl: null }, 1);
    S.saveDelivery({ firstName: 'Test', lastName: 'Buyer', email: 'buyer@example.com', phone: '9876543210', address1: '12 Test Road', city: 'Kundapur', state: 'Karnataka', pin: '576222' });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => /^Pay /.test(document.getElementById('checkout').textContent), null, { timeout: 15000 }).catch(() => {});
  return { ctx, page, st };
}

(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/shop'); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
  let browser;
  try { browser = await PW.chromium.launch(); } catch (e) { console.log('checkout tab: skipped (no browser)'); process.exit(0); }
  const path_ = (p) => new URL(p.url()).pathname;

  for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
    const { ctx, page, st } = await bag(browser, { viewport });
    // A slow price check, so the note in the new tab can be read.
    await page.evaluate(() => { const S = window.RRTShop, was = S.revalidateCart; S.revalidateCart = () => new Promise((r) => setTimeout(r, 1200)).then(() => was.call(S)); });
    const [pop] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }), page.click('#checkout')]);
    check(/Opening Supertails.s secure checkout/.test(await pop.evaluate(() => document.body.textContent)), name + ': a tab opens at once and says what is coming');
    await pop.waitForURL(/supertails\.com/, { timeout: 15000 }).catch(() => {});
    check(/supertails\.com\/checkouts\/cn\/abc/.test(pop.url()), name + ': it holds the priced checkout (' + pop.url() + ')');
    await page.waitForURL(/\/shop$/, { timeout: 8000 }).catch(() => {});
    check(path_(page) === '/shop', name + ': the first tab is on the RRT shop (' + path_(page) + ')');
    check((await pop.evaluate(() => window.opener)) === null, name + ': the store\u2019s page has no hold on the RRT tab');
    await pop.click('#logo'); await pop.waitForLoadState();
    check(pop.url() === 'https://supertails.com/' && path_(page) === '/shop' && !page.isClosed(), name + ': their logo goes to their homepage, and the RRT shop is still open');
    check(ctx.pages().length === 2, name + ': two tabs, no empty one left');
    await pop.close();
    await page.goto(BASE + '/shop/cart', { waitUntil: 'domcontentloaded' });
    check((await page.evaluate(() => window.RRTShop.cart().lines.length)) === 1, name + ': an unpaid bag is still in the bag');
    await ctx.close();
  }
  for (const [name, opts, before] of [
    ['the browser blocks the tab', {}, 'window.open = function () { return null; };'],
    ['inside Instagram', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A Instagram 350.0' }],
    ['inside an Android app', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36' }],
  ]) {
    const { ctx, page } = await bag(browser, opts, before);
    await page.click('#checkout'); await page.waitForURL(/supertails\.com/, { timeout: 15000 }).catch(() => {});
    check(/checkouts\/cn\/abc/.test(page.url()) && ctx.pages().length === 1, name + ': the checkout opens in the same tab, as before');
    await ctx.close();
  }
  {
    const { ctx, page } = await bag(browser);
    await page.evaluate(() => { window.RRTShop.revalidateCart = () => new Promise((r, j) => setTimeout(() => j(new Error('The store is not answering')), 300)); });
    await page.click('#checkout'); await page.waitForTimeout(1500);
    check(ctx.pages().length === 1 && path_(page) === '/shop/cart' && (await page.evaluate(() => !document.getElementById('checkout').disabled)), 'the price check fails: the tab closes again, the bag stays, the button works');
    await page.evaluate(() => { localStorage.clear(); }); await ctx.close();
  }
  {
    const { ctx, page } = await bag(browser);
    await page.evaluate(() => { window.RRTShop.deliveryComplete = () => false; });
    await page.click('#checkout'); await page.waitForFunction(() => !document.getElementById('deliveryForm').hidden, null, { timeout: 8000 }).catch(() => {});
    check(ctx.pages().length === 1 && (await page.evaluate(() => !document.getElementById('deliveryForm').hidden)), 'delivery details missing: no tab, the form opens');
    await ctx.close();
  }
  await browser.close();
  console.log(failed ? 'checkout tab: ' + failed + ' FAILED' : 'checkout tab: all passed'); process.exit(failed ? 1 : 0);
})();
