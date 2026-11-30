#!/usr/bin/env node
/**
 * Coupons fetched live from the partner store (Supertails' own list, the one its cart shows
 * under "View all coupons"): nothing saved, asked each time; every code listed; the ones for
 * any product whose minimum the bag meets are tried on the buyer's bag and the best is applied;
 * the buyer can pick any other code and the store decides.
 *
 * Run: node scripts/test-shop-coupons-live.js
 */
'use strict';
const path = require('path');
const mem = {};
globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.RRT_SHOP_VENDOR = 'supertails';
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'assets', 'rrt-store-vendors.js'));
require(path.join(__dirname, '..', 'assets', 'rrt-shop.js'));
const S = globalThis.RRTShop;
S.__internal.setSleep(() => Promise.resolve());

let failed = 0, passed = 0;
function ok(c, m) { if (c) passed++; else { failed++; console.log('  FAIL  ' + m); } }

const offer = (code, heading, mov, cols, extra) => Object.assign({ ID: 1, name: code, couponCode: code, descriptionHeading: heading, mov,
  applicableCollections: cols, applicableBrands: '', appOnly: 0, deviceType: 'both', displayOnCart: 1, startDateTime: '2026-01-01T00:00:00.000Z',
  endDateTime: null, termsAndConditions: '["Limited period offer"]', disabled: false }, extra || {});
// As the store answers: its best code last, with no collection named and marked disabled
// (it is not told the bag's contents), so those fields are never trusted.
const STORE_LIST = [
  offer('NEW100', 'New User Offer - Extra ₹100 off on orders above ₹799', 799, 'All', { discountType: 'flat', discountPercentage: 100, maxDiscount: 100 }),
  offer('NEW50', 'New User Offer - Extra ₹50 off on orders above ₹499', 499, 'All', { discountType: 'flat', discountPercentage: 50, maxDiscount: 50 }),
  offer('PAWFECT5', 'Extra 5% off on first Pawfectly Made By Licious order above ₹250', 250, 'Pawfectly Made By Licious', { discountType: 'percent', discountPercentage: 5, maxDiscount: 100000, disabled: true }),
  offer('NYOTA15', 'Extra 15% off up to ₹300 on first order above ₹1,299', 1299, '', { applicableBrands: null, discountType: 'percent', discountPercentage: 15, maxDiscount: 300, disabled: true }),
  offer('FURRY150', 'Extra ₹150 off on select Skatrs product', 1800, 'Skatrs Selected Cat Trees', { discountType: 'flat', discountPercentage: 150, maxDiscount: 150, disabled: true }),
  offer('APPONLY', 'App only', 0, 'All', { appOnly: 1 }),
  offer('ENDED10', 'Ended', 0, 'All', { endDateTime: '2026-01-02T00:00:00.000Z' }),
  offer('HIDDEN', 'Not shown on the cart', 0, 'All', { displayOnCart: 0 }),
  offer('bad code!', 'x', 0, 'All'),
];
// Shopify: items 1679.00, free delivery. `rules`: code -> rupees off, or false.
function store(rules, opts) {
  const o = opts || {};
  const st = { codes: [], offerAsks: [], cartAsks: [], offersDown: !!o.offersDown };
  S.__internal.setFetch((url, init) => {
    const body = JSON.parse(init.body);
    if (String(url).indexOf('/offers/') !== -1) {
      st.offerAsks.push(body);
      if (st.offersDown) return Promise.resolve({ status: 503, json: () => Promise.resolve({}) });
      return Promise.resolve({ status: 200, json: () => Promise.resolve({ status: 200, coupons: o.list || STORE_LIST }) });
    }
    st.cartAsks.push(body.variables.codes);
    st.codes = body.variables.codes.slice();
    const off = st.codes.reduce((a, c) => a + (rules[c] || 0), 0);
    const items = 1679 - off;
    return Promise.resolve({ status: 200, headers: { get: () => null }, json: () => Promise.resolve({ data: { cartDiscountCodesUpdate: { userErrors: [], cart: {
      id: 'gid://shopify/Cart/abc', checkoutUrl: 'https://supertails.com/checkouts/cn/abc',
      cost: { subtotalAmount: { amount: String(items) }, totalAmount: { amount: String(items) }, totalTaxAmount: { amount: '0' } },
      deliveryGroups: { nodes: [{ id: 'g1', deliveryOptions: [{ handle: 'std', title: 'Standard', deliveryMethodType: 'SHIPPING', estimatedCost: { amount: '0.0' } }],
        selectedDeliveryOption: { handle: 'std', estimatedCost: { amount: '0.0' } } }] },
      discountCodes: st.codes.map((c) => ({ code: c, applicable: !!rules[c] })) } } } }) });
  });
  S.__internal.setLiveOffers({ supertails: 'https://store.example/offers/v3/personalize' });
  return st;
}
const quote = () => ({ key: 'k' + Math.random(), at: Date.now(), cartId: 'gid://shopify/Cart/abc', checkoutUrl: 'https://supertails.com/checkouts/cn/abc',
  rrtRef: 'RRT-X', itemsPaise: 167900, listedPaise: 167900, offersPaise: 0, taxPaise: 0, options: [],
  selected: { groupId: 'g1', handle: 'std', paise: 0 }, deliveryPaise: 0, totalPaise: 167900, groupsPendingSelection: false });
const RULES = { NYOTA15: 251.85, NEW100: 100, NEW50: 50, PAWFECT5: false, FURRY150: false };

(async () => {
  // 1. The list is the store's, asked live, with nothing about the buyer and nothing saved.
  let st = store(RULES);
  let list = await S.couponList(167900);
  ok(list.map((c) => c.code).join() === 'NEW100,NEW50,PAWFECT5,NYOTA15,FURRY150', 'every coupon the store lists for its cart (got ' + list.map((c) => c.code).join() + ')');
  ok(!list.some((c) => /APPONLY|ENDED10|HIDDEN/.test(c.code)), 'app-only, ended and hidden codes are left out');
  ok(st.offerAsks.length === 1 && st.offerAsks[0].AOV === 1679 && st.offerAsks[0].pincode === '' && st.offerAsks[0].line_items.length === 0, 'the store is told the bag\'s value only');
  ok(Object.keys(mem).filter((k) => /coupon/i.test(k)).length === 0, 'nothing is saved on the device');
  mem.rrt_store_coupons = JSON.stringify({ schemaVersion: 1, checked_at: Date.now(), stores: { supertails: { codes: [{ code: 'OLD99', confirmed: true }] } } });
  st = store(RULES);
  list = await S.couponList(167900);
  ok(!list.some((c) => c.code === 'OLD99'), 'a saved copy is never used for a store with a live list');
  delete mem.rrt_store_coupons;

  // 2. The bag: codes for any product whose minimum the bag meets are tried; the best is applied.
  st = store(RULES);
  let q = await S.applyBestCoupon(quote());
  ok(q.coupon && q.coupon.code === 'NYOTA15' && q.coupon.savingPaise === 25185, 'the best code is applied with the store\'s own saving (got ' + JSON.stringify(q.coupon) + ')');
  ok(q.totalPaise === 167900 - 25185, 'the total is the store\'s');
  ok(st.cartAsks.length === 1 && st.cartAsks[0].join() === 'NYOTA15', 'one ask of the store: the code that could save most (15% of the bag), which the store\'s list had marked disabled (asks: ' + JSON.stringify(st.cartAsks) + ')');
  ok(st.codes.join() === 'NYOTA15', 'the cart handed to checkout carries exactly that code');
  const rows = Object.fromEntries(q.coupons.map((r) => [r.code, r]));
  ok(q.coupons.length === 5, 'the bag lists every coupon (' + q.coupons.length + ')');
  ok(rows.NYOTA15.tried && rows.NYOTA15.savingPaise === 25185, 'with what the applied code saves on this bag');
  ok(!rows.NEW100.tried && !rows.PAWFECT5.tried && rows.PAWFECT5.title.indexOf('Pawfectly') !== -1 && rows.FURRY150.movPaise === 180000, 'and the others in the store\'s words, asked when picked');

  // 2b. The most promising code is refused (not a first order): the next is asked, then the next.
  st = store({ NEW100: 100, NEW50: 50 });
  q = await S.applyBestCoupon(quote());
  ok(q.coupon && q.coupon.code === 'NEW100' && st.cartAsks.map((c) => c.join()).join('|') === 'NYOTA15|NEW100', 'refused by the store: the next best is asked and applied (asks ' + st.cartAsks.map((c) => c.join()).join('|') + ')');
  // 2c. A code the buyer picked earlier is asked first and kept, even if another saves more.
  st = store(RULES);
  q = await S.applyBestCoupon(quote(), { prefer: 'NEW50' });
  ok(q.coupon && q.coupon.code === 'NEW50' && st.cartAsks.length === 1, 'the buyer\'s pick is kept when the bag is priced again (' + (q.coupon && q.coupon.code) + ', ' + st.cartAsks.length + ' ask)');
  // (the bag for the next checks: best code applied)
  st = store(RULES);
  q = await S.applyBestCoupon(quote());

  // 3. The buyer picks another code: the store decides.
  let q2 = await S.useCoupon(q, 'NEW100');
  ok(q2.coupon.code === 'NEW100' && q2.coupon.savingPaise === 10000 && q2.totalPaise === 157900 && st.codes.join() === 'NEW100', 'picking NEW100 swaps it in, with its real saving');
  ok(q2.coupon.baseListedPaise === 167900, 'items still show the price before the coupon');
  let err = null;
  let q3 = await S.useCoupon(q2, 'PAWFECT5').catch((e) => { err = e; return null; });
  ok(q3 === null && err && /does not apply PAWFECT5/.test(err.message), 'a code the store refuses says so (' + (err && err.message) + ')');
  ok(st.codes.join() === 'NEW100', 'and the bag keeps the code it had');
  ok(q2.coupons.find((r) => r.code === 'PAWFECT5').tried === true && q2.coupons.find((r) => r.code === 'PAWFECT5').savingPaise === null, 'the list remembers it did not apply');

  // 4. Fresh every time: a new bag view asks the store again; a changed list is what shows.
  st = store({ NEW100: 100 }, { list: [STORE_LIST[0]] });
  q = await S.applyBestCoupon(quote());
  ok(st.offerAsks.length === 1 && q.coupons.length === 1 && q.coupon.code === 'NEW100', 'a code the store dropped from its list is gone at once');

  // 5. The store's list cannot be reached: no coupons, the bag is still priced.
  st = store(RULES, { offersDown: true });
  q = await S.applyBestCoupon(quote());
  ok(q.coupon === null && q.coupons.length === 0 && q.totalPaise === 167900 && st.cartAsks.length === 0, 'list down: no coupon shown, nothing guessed');

  console.log(failed ? 'shop coupons live: ' + failed + ' FAILED, ' + passed + ' passed' : 'shop coupons live: ' + passed + ' passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
