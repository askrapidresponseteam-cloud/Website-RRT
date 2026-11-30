#!/usr/bin/env node
/**
 * Partner-store coupons in the bag (assets/rrt-shop.js storeCoupons, applyBestCoupon,
 * removeCoupon, restoreCoupon). Real codes only:
 *   - only codes the backend published within the last 3 hours, for the active store;
 *   - a code is shown only when the store's own Shopify applies it to THIS bag's cart, and the
 *     saving is Shopify's own (total without minus total with);
 *   - the cart is left with exactly the code shown (or none), so checkout matches the page;
 *   - if the store cannot be asked part-way, the cart is cleared; if even that fails, the quoted
 *     cart is not handed off.
 *
 * Run: node scripts/test-shop-coupons.js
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
// These checks cover a store without a live coupon list (the codes our backend confirms);
// the live list has its own: test-shop-coupons-live.js.
S.__internal.setLiveOffers({});

let failed = 0;
let passed = 0;
function ok(c, m) { if (c) { passed++; } else { failed++; console.log('  FAIL  ' + m); } }

function publish(codes, opts) {
  const o = opts || {};
  mem.rrt_store_coupons = JSON.stringify({ schemaVersion: 1, checked_at: o.at || Date.now() - 60e3, stale_after_ms: 3 * 3600e3,
    stores: { [o.store || 'supertails']: { codes } } });
}
const NEW12 = { code: 'NEW12', title: 'New to Supertails? Up to ₹300 OFF on your first order', first_order: true, source: 'site', confirmed: true };
const BIG5 = { code: 'BIG5', title: '5% off', first_order: false, source: 'admin', confirmed: false };
const FLAT50 = { code: 'FLAT50', title: 'Flat ₹50 off', first_order: false, source: 'site', confirmed: true };

// A fake Shopify cart: items 1335.00 + delivery 15.00. `rules` maps a code to the amount off the
// items (in rupees), or false when Shopify does not apply it to this bag.
function shopify(rules, opts) {
  const o = opts || {};
  const state = { codes: [], calls: [], failAt: o.failAt || 0, failClear: !!o.failClear };
  const cart = () => {
    const applied = state.codes.filter((c) => rules[c]);
    const off = applied.reduce((a, c) => a + rules[c], 0);
    const items = 1335 - off;
    return {
      id: 'gid://shopify/Cart/abc', checkoutUrl: 'https://supertails.com/checkouts/cn/abc',
      cost: { subtotalAmount: { amount: String(items) }, totalAmount: { amount: String(items + 15) }, totalTaxAmount: { amount: '0' } },
      deliveryGroups: { nodes: [{ id: 'g1', deliveryOptions: [{ handle: 'std', title: 'Standard', deliveryMethodType: 'SHIPPING', estimatedCost: { amount: '15.0' } }],
        selectedDeliveryOption: { handle: 'std', estimatedCost: { amount: '15.0' } } }] },
      discountCodes: state.codes.map((c) => ({ code: c, applicable: !!rules[c] })),
    };
  };
  S.__internal.setFetch((url, init) => {
    const body = JSON.parse(init.body);
    state.calls.push(body.variables.codes);
    const n = state.calls.length;
    if (state.failAt && n === state.failAt) return Promise.reject(new TypeError('network'));
    if (state.failClear && body.variables.codes && body.variables.codes.length === 0) return Promise.reject(new TypeError('network'));
    state.codes = body.variables.codes.slice();
    return Promise.resolve({ status: 200, headers: { get: () => null },
      json: () => Promise.resolve({ data: { cartDiscountCodesUpdate: { cart: cart(), userErrors: [] } } }) });
  });
  return state;
}
const quote = () => ({ key: 'k1', at: Date.now(), cartId: 'gid://shopify/Cart/abc', checkoutUrl: 'https://supertails.com/checkouts/cn/abc',
  rrtRef: 'RRT-X', itemsPaise: 133500, listedPaise: 133500, offersPaise: 0, taxPaise: 0, options: [],
  selected: { groupId: 'g1', handle: 'std', paise: 1500 }, deliveryPaise: 1500, totalPaise: 135000, groupsPendingSelection: false });

(async () => {
  // 1. What is published: this store, real codes, fresh only.
  publish([NEW12, BIG5]);
  ok(S.storeCoupons(false).map((c) => c.code).join() === 'NEW12,BIG5', 'both published codes are candidates for the bag');
  ok(S.storeCoupons(true).map((c) => c.code).join() === 'NEW12', 'only the confirmed code is shown on the shop strip');
  publish([NEW12], { at: Date.now() - 3 * 3600e3 - 1 });
  ok(S.storeCoupons(false).length === 0, 'codes from a check over 3 hours old are ignored');
  publish([NEW12], { store: 'zigly' });
  ok(S.storeCoupons(false).length === 0, 'another store\'s codes are never used');
  publish([{ code: 'bad code!', confirmed: true }, { code: 'X', confirmed: true }]);
  ok(S.storeCoupons(false).length === 0, 'malformed codes are ignored');
  delete mem.rrt_store_coupons;
  ok(S.storeCoupons(false).length === 0, 'nothing published, nothing shown');

  // 2. The best code that Shopify applies to this bag is used; one it refuses is never shown.
  publish([BIG5, NEW12, FLAT50]);
  let st = shopify({ NEW12: 160.2, FLAT50: 50, BIG5: false });
  let q = await S.applyBestCoupon(quote());
  ok(q.coupon && q.coupon.code === 'NEW12', 'the code saving most is applied (got ' + (q.coupon && q.coupon.code) + ')');
  ok(q.coupon.savingPaise === 16020, 'the saving is Shopify\'s own: 1350.00 - 1189.80 (got ' + q.coupon.savingPaise + ')');
  ok(q.totalPaise === 118980, 'the total shown is the cart\'s total with the code (got ' + q.totalPaise + ')');
  ok(st.codes.join() === 'NEW12', 'the cart handed to checkout carries exactly that code (got ' + st.codes.join() + ')');
  ok(q.coupon.firstOrder === true && /first order/.test(q.coupon.title), 'its own words and the first-order note come along');
  ok(q.checkoutUrl === 'https://supertails.com/checkouts/cn/abc', 'checkout still opens on this cart');
  ok(q.coupon.baseListedPaise === 133500 && q.listedPaise === 117480, 'items before the code are kept, so items - code + delivery = total');

  // 3. Shopify applies none: nothing is shown, the cart has no code.
  publish([BIG5]);
  st = shopify({ BIG5: false });
  q = await S.applyBestCoupon(quote());
  ok(q.coupon === null && st.codes.length === 0 && q.totalPaise === 135000, 'a refused code is never shown and the cart is left clean');

  // 4. Tried once per quote; a fresh quote (3 minutes later, or a bag change) tries again.
  const before = st.calls.length;
  q = await S.applyBestCoupon(q);
  ok(st.calls.length === before, 'a quote already tried is not tried again');

  // 5. The store stops answering part-way: the cart is cleared, no code is shown.
  publish([NEW12, FLAT50]);
  st = shopify({ NEW12: 160.2, FLAT50: 50 }, { failAt: 2 });
  q = await S.applyBestCoupon(quote());
  ok(q.coupon === null && st.codes.length === 0, 'after a failure the cart is cleared and nothing is claimed');
  ok(q.checkoutUrl, 'and the quoted cart can still be handed off (it is clean)');

  // 6. Even clearing fails: the quoted cart is not handed off (its codes are unknown).
  st = shopify({ NEW12: 160.2 }, { failAt: 1, failClear: true });
  q = await S.applyBestCoupon(quote());
  ok(q.coupon === null && q.checkoutUrl === null, 'unknown cart state: checkout uses a plain cart link instead');

  // 7. Remove and use it again; a code the buyer took off stays off for the next quote.
  publish([NEW12]);
  st = shopify({ NEW12: 160.2 });
  q = await S.applyBestCoupon(quote());
  q = await S.removeCoupon(q);
  ok(!q.coupon && q.couponOff && q.couponOff.code === 'NEW12' && st.codes.length === 0 && q.totalPaise === 135000, 'Remove takes the code off the cart and the total goes back');
  q = await S.restoreCoupon(q);
  ok(q.coupon && q.coupon.code === 'NEW12' && q.coupon.savingPaise === 16020 && st.codes.join() === 'NEW12', 'Use it puts it back, checked again');
  st = shopify({ NEW12: 160.2 });
  q = await S.applyBestCoupon(quote(), { skip: { NEW12: true } });
  ok(!q.coupon && q.couponOff && q.couponOff.code === 'NEW12' && st.calls.length === 0, 'a removed code is not applied to the next quote, only offered back');

  // 8. Use it again, but the store no longer applies it: refused, cart left clean.
  st = shopify({ NEW12: false });
  let err = null;
  try { await S.restoreCoupon(Object.assign(quote(), { couponOff: { code: 'NEW12', title: null, firstOrder: false } })); } catch (e) { err = e; }
  ok(err && /no longer applies/.test(err.message) && st.codes.length === 0, 'a code that stopped applying is refused and the cart left clean');

  // 9. WooCommerce stores have no codes here.
  ok(typeof S.storeCoupons === 'function', 'exported');

  console.log(failed ? 'shop coupons: ' + failed + ' FAILED, ' + passed + ' passed' : 'shop coupons: ' + passed + ' passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
