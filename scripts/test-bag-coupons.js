#!/usr/bin/env node
/**
 * The bag page with the store's live coupon list, in a real browser (phone-sized Chromium):
 * the page must never freeze, and changing the coupon is one tap: the code the buyer picks
 * replaces the applied one, stays picked through a re-price, and can be taken off.
 *
 * Run: node scripts/test-bag-coupons.js   (skips when Playwright has no browser)
 */
'use strict';
const path = require('path');
const { spawn } = require('child_process');
function playwright() {
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } }
  return null;
}
const PW = playwright();
if (!PW) { console.log('bag coupons: skipped (no Playwright)'); process.exit(0); }
const PORT = 19950 + Math.floor(Math.random() * 40);
const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), path.join(__dirname, '..'), String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });

// As the store really answers when it is not told the bag's contents: its best code comes last,
// with no collection named and marked "disabled".
const offer = (code, heading, mov, cols, type, pct, max, disabled) => ({ couponCode: code, name: code, descriptionHeading: heading, mov, applicableCollections: cols,
  applicableBrands: cols === '' ? null : '', appOnly: 0, deviceType: 'both', displayOnCart: 1, startDateTime: '2026-01-01T00:00:00.000Z', endDateTime: null,
  termsAndConditions: '[]', discountType: type, discountPercentage: pct, maxDiscount: max, disabled: !!disabled });
const OFFERS = [
  offer('NEW100', 'New User Offer - Extra ₹100 off on orders above ₹799', 799, 'All', 'flat', 100, 100),
  offer('NEW50', 'New User Offer - Extra ₹50 off on orders above ₹499', 499, 'All', 'flat', 50, 50),
  offer('PAWFECT5', 'Extra 5% off on first Pawfectly Made By Licious order above ₹250', 250, 'Pawfectly Made By Licious', 'percent', 5, 100000, true),
  offer('MEOWWET6', 'Extra 6% off up to ₹200 on Cat Wet Food orders above ₹400', 400, 'Cat Wet Food', 'percent', 6, 200, true),
  offer('NYOTA15', 'Extra 15% off up to ₹300 on first order above ₹1,299', 1299, '', 'percent', 15, 300, true),
  offer('FURRY150', 'Extra ₹150 off on select Skatrs product', 1800, 'Skatrs Selected Cat Trees', 'flat', 150, 150, true),
];
const RULES = { NYOTA15: 223.2, NEW100: 100, NEW50: 50 };

(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/shop'); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
  let browser;
  try { browser = await PW.chromium.launch(); } catch (e) { console.log('bag coupons: skipped (no browser: ' + e.message.split('\n')[0] + ')'); process.exit(0); }
  const fail = (m) => { console.log('FAIL ' + m); process.exitCode = 1; };
  const pass = (m) => console.log('ok   ' + m);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (e) => fail('page error: ' + e.message));
  const st = { codes: [], sel: 'online', cartAsks: 0, offerAsks: 0, creates: 0, scouts: 0, scoutLeaks: 0 };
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
  await page.route('**/*', async (route) => {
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
  // Alive: the page answers within 2 s, whatever it is doing.
  const alive = async (what) => {
    const okNow = await Promise.race([page.evaluate(() => 1).then(() => true), new Promise((r) => setTimeout(() => r(false), 2000))]);
    okNow ? pass('page responsive ' + what) : fail('PAGE FROZEN ' + what);
    return okNow;
  };
  // The price shows as soon as delivery is priced, before any coupon is checked.
  const tLoad = Date.now();
  await page.waitForFunction(() => /₹1,?503/.test(document.getElementById('bdTotal').textContent), null, { timeout: 15000 }).catch(() => {});
  const firstTotal = await page.evaluate(() => document.getElementById('bdTotal').textContent);
  /1,?503/.test(firstTotal) && st.cartAsks === 0 ? pass('the total shows before any coupon check (' + firstTotal + ')') : fail('first paint: ' + firstTotal + ' after ' + st.cartAsks + ' coupon asks');
  (await page.evaluate(() => !document.getElementById('bdCouponWait').hidden)) ? pass('"Checking coupons with the seller" shows meanwhile') : fail('no sign that coupons are being checked');
  await page.waitForFunction(() => document.getElementById('bdCouponCode').textContent === 'NYOTA15', null, { timeout: 15000 }).catch(() => {});
  const loadMs = Date.now() - tLoad;
  if (!(await alive('after pricing the bag'))) { await browser.close(); process.exit(1); }
  st.cartAsks === 1 ? pass('one ask of the store found the best coupon (' + loadMs + ' ms after the total)') : fail('coupon asks on load: ' + st.cartAsks);
  const txt = (id) => page.evaluate((i) => document.getElementById(i).textContent, id);
  (await txt('bdCouponCode')) === 'NYOTA15' && /223\.20/.test(await txt('bdCouponAmt')) ? pass('best coupon applied: NYOTA15, - ₹223.20') : fail('applied: ' + (await txt('bdCouponCode')) + ' ' + (await txt('bdCouponAmt')));
  if (process.env.DEBUG) console.log(await page.evaluate(() => ({ lines: window.RRTShop.cart().lines, total: document.getElementById('bdTotal').textContent, note: document.getElementById('bdNote').textContent, hidden: document.getElementById('bdCoupon').hidden, del: window.RRTShop.deliveryComplete() })), st);
  const asksAfterLoad = st.cartAsks;
  await page.waitForTimeout(1500);
  st.cartAsks === asksAfterLoad && st.creates === 1 ? pass('the bag settles: no repeated pricing (' + st.creates + ' cart, ' + st.cartAsks + ' coupon ask)') : fail('keeps asking: carts ' + st.creates + ', coupon asks ' + asksAfterLoad + ' -> ' + st.cartAsks);

  await page.click('#bdCoupons summary');
  const rows = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#bdCouponList .bd-coupon-item'), (li) => li.textContent.replace(/\s+/g, ' ').trim().slice(0, 60)));
  rows.length === 6 ? pass('all 6 coupons listed') : fail('rows ' + JSON.stringify(rows));
  /^NYOTA15/.test(rows[0]) ? pass('the applied coupon is first: ' + rows[0]) : fail('first row: ' + rows[0]);

  // One tap changes the coupon.
  const t0 = Date.now();
  // The likely codes were each asked on a cart of their own while delivery was priced: the
  // list already says what each saves, and those carts say nothing about the buyer.
  const new100 = rows.filter((r) => /^NEW100/.test(r))[0] || '';
  st.scouts >= 2 && /Saves ₹100/.test(new100) ? pass('the other likely coupons already show their saving (' + st.scouts + ' asked at once): ' + new100.slice(0, 22)) : fail('scouts ' + st.scouts + ', NEW100 row: ' + new100);
  st.scoutLeaks === 0 ? pass('those carts carry the items and the code only: no name, address or phone') : fail(st.scoutLeaks + ' scout carts carried buyer details');
  await page.click('#bdCouponList button[aria-label$=" NEW100"]');
  await page.waitForFunction(() => document.getElementById('bdCouponCode').textContent === 'NEW100', null, { timeout: 5000 }).catch(() => {});
  await alive('after picking another coupon');
  (await txt('bdCouponCode')) === 'NEW100' && /100/.test(await txt('bdCouponAmt')) ? pass('one tap: NEW100 applied in ' + (Date.now() - t0) + ' ms') : fail('after Use NEW100: ' + (await txt('bdCouponCode')));
  (await page.evaluate(() => document.getElementById('bdCoupons').open)) ? pass('the list stays open') : fail('the list closed');
  /1,?403/.test(await txt('bdTotal')) ? pass('total follows: ' + (await txt('bdTotal'))) : fail('total ' + (await txt('bdTotal')));

  // Taps in a hurry: one change at a time, and the page always shows what the store's cart holds.
  await page.evaluate(() => {
    const tap = (re) => { const b = Array.prototype.find.call(document.querySelectorAll('#bdCouponList button'), (x) => re.test(x.getAttribute('aria-label'))); if (b) b.click(); };
    tap(/PAWFECT5/); tap(/MEOWWET6/); tap(/NEW50/); tap(/NYOTA15/);
  });
  await page.waitForTimeout(600);
  (await page.evaluate(() => Array.prototype.every.call(document.querySelectorAll('#bdCouponList .c-use'), (b) => b.disabled))) ? pass('while one is checked the other buttons wait') : fail('buttons still live during a check');
  await page.waitForFunction(() => Array.prototype.some.call(document.querySelectorAll('#bdCouponList .c-use'), (b) => !b.disabled), null, { timeout: 8000 }).catch(() => {});
  await alive('after four quick taps');
  const shown = await txt('bdCouponCode');
  shown === st.codes.join() && shown === 'NEW100' ? pass('four quick taps: only the first was asked; page and store agree (' + shown + ')') : fail('page shows ' + shown + ', the store\'s cart holds ' + st.codes.join());

  // The pick survives a re-price (a delivery change, a quantity change).
  await page.click('#bdOptions input[value="cod"]');
  await page.waitForTimeout(1200);
  await alive('after changing delivery');
  (await txt('bdCouponCode')) === 'NEW100' && st.codes.join() === 'NEW100' ? pass('the picked coupon stays through a delivery change') : fail('after delivery change: ' + (await txt('bdCouponCode')) + ' cart ' + st.codes.join());
  await page.click('#lines button[data-step="1"]');
  await page.waitForFunction(() => document.getElementById('bdCouponCode').textContent === 'NEW100' && !document.getElementById('bdCoupon').hidden && document.getElementById('bdCouponWait').hidden, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(400);
  await alive('after changing quantity');
  st.creates === 2 ? pass('the quantity change priced a new cart') : fail('carts priced: ' + st.creates);
  (await txt('bdCouponCode')) === 'NEW100' && st.codes.join() === 'NEW100' ? pass('and through a quantity change (the buyer chose it)') : fail('after quantity change: ' + (await txt('bdCouponCode')) + ' cart ' + st.codes.join());

  // A code the store refuses says so and changes nothing.
  await page.click('#bdCouponList button[aria-label="Try PAWFECT5"]');
  await page.waitForTimeout(2600);
  await alive('after trying a code the store refuses');
  const paw = await page.evaluate(() => Array.prototype.find.call(document.querySelectorAll('#bdCouponList .bd-coupon-item'), (li) => /PAWFECT5/.test(li.textContent)).textContent);
  /Not for this bag/.test(paw) && (await txt('bdCouponCode')) === 'NEW100' ? pass('refused code: "Not for this bag", NEW100 kept') : fail('refused code row: ' + paw + ' applied ' + (await txt('bdCouponCode')));

  // Remove: none applied, list still there to pick from.
  await page.click('#bdCouponBtn');
  await page.waitForTimeout(1500);
  st.codes.length === 0 && (await page.evaluate(() => !document.getElementById('bdCoupons').hidden)) ? pass('Remove takes it off; the list stays') : fail('after remove: cart ' + st.codes.join());
  await alive('at the end');
  st.offerAsks >= 1 && st.offerAsks <= 4 ? pass('the store\'s list was asked ' + st.offerAsks + ' time(s), never in a loop') : fail('offer asks ' + st.offerAsks);
  await browser.close();
  console.log(process.exitCode ? 'bag coupons: FAILED' : 'bag coupons: all passed');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL ' + e.stack); process.exit(1); });
