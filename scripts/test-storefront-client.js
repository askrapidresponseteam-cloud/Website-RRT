#!/usr/bin/env node
/**
 * Tests for web/assets/rrt-shop.js - the web twin of the app's store layer.
 *
 * These mirror the app's client/test/store_models_test.dart: money, parsing,
 * the whole-word label rules, the checkout link, references, the cart and
 * the pre-checkout revalidation. Where a case exists in the Dart tests, the
 * expected value here is the same value, so the two clients cannot drift
 * apart silently.
 *
 * Run: node scripts/test-storefront-client.js
 */
'use strict';

/* The live store is chosen in rrt-shop.js (ACTIVE_VENDOR). Load a second,
 * unpinned copy in a fresh context and check it points at that store. */
function activeVendorTests() {
  const vm = require('vm');
  const fs = require('fs');
  const src = fs.readFileSync(require('path').join(__dirname, '..', 'assets', 'rrt-shop.js'), 'utf8');
  const bundle = fs.readFileSync(require('path').join(__dirname, '..', 'assets', 'rrt-store-vendors.js'), 'utf8');
  function load(published) {
    const store = {};
    if (published) store.rrt_store_active_v1 = JSON.stringify(published);
    const ctx = { console, setTimeout, clearTimeout, URLSearchParams, encodeURIComponent, decodeURIComponent,
      localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } };
    ctx.globalThis = ctx; ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(bundle, ctx);
    vm.runInContext(src, ctx);
    return ctx.RRTShop;
  }
  const A = load(null);
  eq(A.vendor.key, 'supertails', 'active store is Supertails');
  eq(A.vendor.domain, 'supertails.com', 'active store domain');
  eq(A.vendor.storefrontApiUrl, 'https://supertails.com/api/2026-01/graphql.json', 'Storefront API on the store domain');
  eq(A.vendor.feedUrl('/products.json'), '/st-api/products.json', 'feeds go through the /st-api proxy');
  eq(A.shelves.length, 8, 'eight shelves for this store');
  eq(A.shelfForAisle('pet-pharmacy-dewormer').key, 'pharmacy', 'store aisle handles map to shelves');
  const seen = {};
  A.shelves.forEach(function (sh) { sh.aisles.forEach(function (a) {
    ok(!seen[a.handle], 'aisle handle used once: ' + a.handle); seen[a.handle] = 1; }); });
  eq(A.vendor.whatsAppUrl('x'), null, 'no WhatsApp published: none offered');
  eq(A.vendor.phoneUrl, 'tel:18005723575', 'support phone offered instead');
  ok(A.vendor.url('/cart/1:2').indexOf('https://supertails.com/cart/1:2') === 0, 'cart permalink on the store');
  // The backend-published config wins over the bundle's default.
  const bundleObj = JSON.parse(bundle.slice(bundle.indexOf('{'), bundle.lastIndexOf(';')));
  const P = load({ configVersion: 7, active: bundleObj.vendors.petslifestyle });
  eq(P.vendor.key, 'petslifestyle', 'published vendor is used');
  eq(P.vendor.feedUrl('/x.json'), '/pl-api/x.json', 'with its own proxy route');
  eq(P.shelves.length, 10, 'and its own shelves');
  // As published through Firestore: aisles are {label, handle}, not pairs.
  const stored = JSON.parse(JSON.stringify(bundleObj.vendors.petslifestyle));
  stored.shelves.forEach(function (sh) { sh.aisles = sh.aisles.map(function (a) { return { label: a[0], handle: a[1] }; }); });
  const F = load({ configVersion: 10, active: stored });
  eq(F.vendor.key, 'petslifestyle', 'Firestore-shaped publish is used');
  eq(F.shelfByKey('pharmacy').aisles[0].label, 'Flea & Tick', 'aisle label read from {label, handle}');
  eq(F.shelfByKey('pharmacy').aisles[0].handle, 'dog-fleas-ticks', 'aisle handle read from {label, handle}');
  eq(F.shelfForAisle('dewormers').key, 'pharmacy', 'aisle lookup works on the stored shape');
  // A malformed or unroutable publish never takes the shop down.
  const broken = JSON.parse(JSON.stringify(bundleObj.vendors.petslifestyle)); broken.web.proxyBase = '/zz-api';
  eq(load({ configVersion: 8, active: broken }).vendor.key, 'supertails', 'unknown proxy route: bundle default used');
  eq(load({ configVersion: 9, active: { id: 'x' } }).vendor.key, 'supertails', 'malformed publish: bundle default used');
  // A publish can only point at the store its proxy route forwards to: never
  // another checkout domain, Storefront API host or policy link.
  const variant = (fn) => { const d = JSON.parse(JSON.stringify(bundleObj.vendors.petslifestyle)); fn(d); return load({ configVersion: 11, active: d }).vendor; };
  eq(variant((d) => { d.domain = 'evil.example'; }).key, 'supertails', 'domain other than the proxy target: bundle default used');
  eq(variant((d) => { d.web.proxyBase = '/st-api'; }).key, 'supertails', 'proxy route of another store: bundle default used');
  eq(variant((d) => { d.storefrontApi.host = 'evil.example'; }).key, 'supertails', 'Storefront API host off Shopify: bundle default used');
  eq(variant((d) => { d.storefrontApi.host = 'attacker-shop.myshopify.com'; }).key, 'supertails', 'another Shopify store as the API: bundle default used');
  eq(variant((d) => { d.storefrontApi.version = '../x'; }).key, 'supertails', 'odd API version: bundle default used');
  eq(variant((d) => { d.policies.account = '//evil.example/login'; }).key, 'supertails', 'protocol-relative account link: bundle default used');
  eq(variant((d) => { d.policies.refund = '@evil.example/x'; }).key, 'supertails', 'user-info trick in a policy link: bundle default used');
  eq(variant((d) => { d.shopId = '1/../../x'; }).key, 'supertails', 'non-numeric shop id: bundle default used');
  eq(variant((d) => { d.web.proxyBase = 'constructor'; }).key, 'supertails', 'prototype key as a proxy route: bundle default used');
  eq(variant(() => {}).key, 'petslifestyle', 'the untouched descriptor is still accepted');
}

// These tests pin the original partner store so every expected URL stays
// exact; the active store (see ACTIVE_VENDOR) is checked separately below.
globalThis.RRT_SHOP_VENDOR = 'petslifestyle';
globalThis.window = globalThis;
require(require('path').join(__dirname, '..', 'assets', 'rrt-store-vendors.js'));
require(require('path').join(__dirname, '..', 'assets', 'rrt-shop.js'));
const S = globalThis.RRTShop;

let passed = 0;
let failed = 0;
function eq(actual, expected, name) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed++; return; }
  failed++;
  console.log(`  FAIL  ${name}\n        expected ${b}\n        got      ${a}`);
}
function ok(cond, name) { eq(!!cond, true, name); }

/* ------------------------------------------------------------------ money */

eq(S.money(123400), '₹1234', 'formatPaise: plain digits, no commas');
eq(S.money(11719), '₹117.19', 'formatPaise keeps paisa pricing');
eq(S.money(100000000), '₹1000000', 'formatPaise: a lakh, still no commas');
eq(S.money(123456789), '₹1234567.89', 'formatPaise: a crore with paise, no commas');
eq(S.money(0), '₹0', 'formatPaise zero');
eq(S.money(-50), '-₹0.50', 'formatPaise negative paise');

eq(S.paiseFromDecimal('245.00'), 24500, 'decimal string to paise');
eq(S.paiseFromDecimal('245'), 24500, 'integer string to paise');
eq(S.paiseFromDecimal('0.29'), 29, 'text parse never 28.999…');
eq(S.paiseFromDecimal(245.5), 24550, 'double to paise');
eq(S.paiseFromDecimal('1,245.00'), 124500, 'comma-grouped input');
eq(S.paiseFromDecimal('245.0'), 24500, 'Storefront API one-decimal amounts');
eq(S.paiseFromDecimal('abc'), null, 'junk is null, not zero');
eq(S.paiseFromDecimal(null), null, 'null stays null');

eq(S.paiseFromSubunits(24500), 24500, 'subunits pass through');
eq(S.paiseFromSubunits('24500'), 24500, 'numeric-string subunits');
eq(S.paiseFromSubunits('x'), null, 'junk subunits are null');

/* ----------------------------------------------------------------- images */

eq(S.imageUrl('//cdn.shopify.com/a.png'), 'https://cdn.shopify.com/a.png', 'protocol-relative image');
eq(S.imageUrl('/cdn/shop/a.png'), 'https://www.pets-lifestyle.com/cdn/shop/a.png', 'site-relative image');
eq(S.imageUrl('http://cdn.shopify.com/a.png'), 'https://cdn.shopify.com/a.png', 'http upgraded');
eq(S.sizedImage('https://cdn.shopify.com/a.png?v=1', 480), 'https://cdn.shopify.com/a.png?v=1&width=480', 'sized image keeps query');
eq(S.sizedImage('https://cdn.shopify.com/a.png?width=900', 480), 'https://cdn.shopify.com/a.png?width=480', 'sized image replaces width');
eq(S.sizedImage('https://elsewhere.example/a.png', 480), 'https://elsewhere.example/a.png', 'non-Shopify image untouched');

/* -------------------------------------------------- whole-word label rules */

/* The veg-only switch against real listings: shared/store-diet-cases.json,
 * the same cases the app's test/store_diet_test.dart runs, so the website
 * and the app can never disagree about a product. */
function dietCases() {
  const cases = JSON.parse(require('fs').readFileSync(
    require('path').join(__dirname, '..', '..', '..', 'shared', 'store-diet-cases.json'), 'utf8')).cases;
  ok(cases.length >= 30, 'the shared diet cases are there');
  cases.forEach(function (c) {
    const p = Object.assign({ title: '', tags: [], productType: '', descriptionHtml: '' }, c.product);
    const d = S.rules.diet(p);
    const got = { diet: d.diet, category: d.category, hidden: S.rules.hideWhenVegOnly(p), isVeg: S.rules.isVeg(p) };
    if (c.expect.term) got.term = d.term;
    eq(got, c.expect, 'diet: ' + c.name);
  });
}

function fakeProduct(title, extra) {
  return Object.assign({
    title, tags: [], productType: '', descriptionHtml: ''
  }, extra || {});
}
ok(!S.rules.isVeg(fakeProduct('Herbal Shampoo')), '"shampoo" is not ham');
ok(S.rules.diet(fakeProduct('Same-day delivery biscuits')).diet !== 'non_veg', '"delivery" is not liver');
ok(S.rules.isVeg(fakeProduct('Vegetarian Dog Biscuits')), 'vegetarian in title marks veg');
ok(!S.rules.isVeg(fakeProduct('Veggie & Chicken Treats')), 'chicken in title blocks veg');
ok(!S.rules.hideWhenVegOnly(fakeProduct('Plush Duck Dog Toy')), 'a plush duck is not a duck');
ok(S.rules.hideWhenVegOnly(fakeProduct('Chicken Flavoured Dental Chew Toy')), 'flavoured gear is edible after all');
ok(!S.rules.hideWhenVegOnly(fakeProduct('Vegetarian Training Treats')), 'veg-marked food stays under veg-only');
ok(S.rules.hideWhenVegOnly(fakeProduct('Puppy Starter', { descriptionHtml: '<p>Made with real chicken.</p>' })),
  'animal ingredient in opening description hides under veg-only');
ok(S.rules.hideWhenVegOnly(fakeProduct('Royal Canin Maxi Adult', { productType: 'Dogs- Dry Food', tags: ['Non-Veg', 'Veg/Non-Veg:Non-Veg'] })),
  'a Non-Veg tag is never read as Veg');
ok(!S.rules.isVeg(fakeProduct('Royal Canin Maxi Adult', { productType: 'Dogs- Dry Food', tags: ['Non-Veg'] })),
  'and never earns the VEG label');
dietCases();
ok(S.rules.isRx(fakeProduct('Amoxicillin 250', { tags: ['Schedule H'] })), 'Schedule H tag marks Rx');
ok(!S.rules.isRx(fakeProduct('Multivitamin syrup')), 'plain product is not Rx');

/* ------------------------------------------------------------ description */

const blocks = S.descriptionBlocks(
  '<p><strong>Composition</strong></p><ul><li>Item &amp; one</li><li>Item two</li></ul>' +
  '<h3>Dosage</h3><p>Twice a day.</p><table><tr><td>A</td><td>B</td></tr></table>'
);
eq(blocks[0], { kind: 'heading', text: 'Composition' }, 'bold-only paragraph becomes heading');
eq(blocks[1], { kind: 'bullet', text: 'Item & one' }, 'list item becomes bullet, entities decoded');
eq(blocks[3], { kind: 'heading', text: 'Dosage' }, 'h3 becomes heading');
eq(blocks[4], { kind: 'paragraph', text: 'Twice a day.' }, 'paragraph kept');
ok(blocks.every((b) => !/[<>]/.test(b.text)), 'no markup survives into blocks');
eq(S.decodeEntities('R&amp;D &#8377; &frac12;'), 'R&D ₹ ½', 'entity decoding, named and numeric');

/* -------------------------------------------------------- GraphQL parsing */

const tileNode = {
  id: 'gid://shopify/Product/101',
  handle: 'puppy-food-1kg',
  title: ' Puppy Food ',
  vendor: 'Acme',
  productType: 'Food',
  availableForSale: true,
  publishedAt: '2026-01-05T00:00:00Z',
  featuredImage: { url: '//cdn.shopify.com/p.png' },
  priceRange: { minVariantPrice: { amount: '245.0' }, maxVariantPrice: { amount: '540.0' } },
  compareAtPriceRange: { maxVariantPrice: { amount: '600.0' } }
};
const tile = S.__internal.productFromGraphTile(tileNode);
eq(tile.id, 101, 'tile: numeric id from gid');
eq(tile.title, 'Puppy Food', 'tile: title trimmed');
eq(tile.cheapestVariant.pricePaise, 24500, 'tile: from-price is the range minimum');
eq(tile.priceVaries, true, 'tile: price range means price varies');
eq(tile.cheapestVariant.compareAtPaise, null, 'tile: no strikethrough against a price range');
ok(tile.partial, 'tile products are partial');

const singleTile = S.__internal.productFromGraphTile(Object.assign({}, tileNode, {
  priceRange: { minVariantPrice: { amount: '245.0' }, maxVariantPrice: { amount: '245.0' } }
}));
eq(singleTile.cheapestVariant.compareAtPaise, 60000, 'tile: single price shows honest strikethrough');

const fullNode = {
  id: 'gid://shopify/Product/7',
  handle: 'wormer',
  title: 'Wormer',
  vendor: 'Acme',
  productType: 'Pharmacy',
  tags: ['dogs'],
  descriptionHtml: '<p>Broad spectrum.</p>',
  publishedAt: '2026-02-01T00:00:00Z',
  featuredImage: { url: '//cdn.shopify.com/f.png' },
  images: { nodes: [{ url: '//cdn.shopify.com/1.png' }, { url: '//cdn.shopify.com/2.png' }] },
  options: [{ name: 'Size' }],
  variants: { nodes: [
    { id: 'gid://shopify/ProductVariant/71', title: '1 kg', availableForSale: true,
      price: { amount: '117.19' }, compareAtPrice: { amount: '117.19' },
      image: { url: '//cdn.shopify.com/v1.png' }, selectedOptions: [{ name: 'Size', value: '1 kg' }] },
    { id: 'gid://shopify/ProductVariant/72', title: '3 kg', availableForSale: false,
      price: { amount: '300.00' }, compareAtPrice: { amount: '350.00' },
      image: null, selectedOptions: [{ name: 'Size', value: '3 kg' }],
      quantityRule: { maximum: 2, minimum: 1, increment: 1 } }
  ] }
};
const full = S.__internal.productFromGraphFull(fullNode);
eq(full.variants[0].pricePaise, 11719, 'full: paisa-priced variant exact');
eq(full.variants[0].compareAtPaise, null, 'full: compare-at at price is noise, not a sale');
eq(full.variants[1].compareAtPaise, 35000, 'full: real compare-at kept');
eq(full.variants[1].maxQty, 2, 'full: vendor quantity rule respected');
eq(full.optionCount, 1, 'full: one option picker');
eq(full.valuesForOption(0), ['1 kg', '3 kg'], 'full: option values in vendor order');
eq(full.variantMatching(['3 kg']).id, 72, 'full: variant matched by option values');
ok(full.isValueAvailable(0, '1 kg', ['1 kg']), 'full: sellable value not struck');
ok(!full.isValueAvailable(0, '3 kg', ['3 kg']), 'full: sold-out value struck');
eq(full.defaultVariant.id, 71, 'full: default variant is first available');
eq(full.cheapestVariant.id, 71, 'full: cheapest counts only in-stock variants');

/* --------------------------------------- vendor feed parsers (app parity) */

// /collections/{handle}/products.json - decimal-string prices, body_html.
const feedProd = S.__internal.productFromFeed({
  id: 7, handle: 'wormer', title: ' Wormer ', vendor: 'Acme',
  product_type: 'Pharmacy', tags: 'dogs, Prescription only',
  body_html: '<p>Broad spectrum.</p>',
  published_at: '2026-02-01T00:00:00Z',
  images: [{ src: '//cdn.shopify.com/1.png' }, { src: '/cdn/shop/2.png' }],
  options: [{ name: 'Size', values: ['1 kg', '3 kg'] }],
  variants: [
    { id: 71, title: '1 kg', option1: '1 kg', price: '117.19', compare_at_price: '117.19', available: true,
      featured_image: { src: '//cdn.shopify.com/v1.png' } },
    { id: 72, title: '3 kg', option1: '3 kg', price: '300.00', compare_at_price: '350.00', available: false }
  ]
});
eq(feedProd.title, 'Wormer', 'feed: title trimmed');
eq(feedProd.variants[0].pricePaise, 11719, 'feed: decimal string parsed to exact paise');
eq(feedProd.variants[0].compareAtPaise, null, 'feed: compare-at at price is noise');
eq(feedProd.variants[1].compareAtPaise, 35000, 'feed: real compare-at kept');
eq(feedProd.tags, ['dogs', 'Prescription only'], 'feed: CSV tags split');
ok(feedProd.isRx, 'feed: rx read from the vendor tags');
eq(feedProd.images[1], 'https://www.pets-lifestyle.com/cdn/shop/2.png', 'feed: site-relative image absolutised');
ok(feedProd.createdAtMs > 0, 'feed: published_at kept for newest sort');
ok(!feedProd.partial, 'feed products are complete');
eq(S.__internal.productFromFeed({ id: 9, handle: 'x', variants: [] }), null,
  'feed: a product with no priced variant cannot be sold');

// /products/{handle}.js - integer paise, quantity rules, string images.
const ajaxProd = S.__internal.productFromAjax({
  id: 7, handle: 'wormer', title: 'Wormer', vendor: 'Acme', type: 'Pharmacy',
  tags: ['dogs'], description: '<p>Broad spectrum.</p>',
  images: ['//cdn.shopify.com/1.png'],
  options: ['Size'],
  variants: [
    { id: 71, title: '1 kg', option1: '1 kg', price: 11719, compare_at_price: 11719, available: true },
    { id: 72, title: '3 kg', option1: '3 kg', price: 30000, compare_at_price: 35000, available: false,
      quantity_rule: { max: 2, min: 1, increment: 1 } }
  ]
});
eq(ajaxProd.variants[0].pricePaise, 11719, 'ajax: integer paise kept as-is');
eq(ajaxProd.variants[1].maxQty, 2, 'ajax: vendor quantity rule respected');
eq(ajaxProd.productType, 'Pharmacy', 'ajax: `type` field read');
eq(ajaxProd.valuesForOption(0), ['1 kg', '3 kg'], 'ajax: values read off variants for bare option names');
eq(ajaxProd.descriptionHtml, '<p>Broad spectrum.</p>', 'ajax: description field read');

// /search/suggest.json - partial tiles with a price range.
const sugProd = S.__internal.productFromSuggest({
  id: 5, handle: 'gravy', title: 'Gravy &amp; Chunks', vendor: 'JerHigh',
  price_min: '70.00', price_max: '3072.00', compare_at_price_max: '90.00',
  available: true, featured_image: { url: '//cdn.shopify.com/s.png' }
});
eq(sugProd.title, 'Gravy & Chunks', 'suggest: entities decoded');
eq(sugProd.cheapestVariant.pricePaise, 7000, 'suggest: from-price is price_min');
eq(sugProd.priceVaries, true, 'suggest: range means price varies');
eq(sugProd.cheapestVariant.compareAtPaise, null, 'suggest: no strikethrough against a range');
ok(sugProd.partial, 'suggest products are partial');

/* ----------------------------------------------------------- browse rules */

function tileWith(price, opts) {
  opts = opts || {};
  return S.__internal.wrapProduct({
    id: opts.id || price, handle: 'h' + price, title: opts.title || 'P' + price,
    brand: '', productType: '', tags: [], descriptionHtml: '',
    images: [], options: [],
    variants: [{ id: 0, title: 'Default Title', optionValues: [], pricePaise: price, available: opts.available !== false,
      compareAtPaise: opts.compareAt || null }],
    partial: true, createdAtMs: opts.createdAtMs || null
  });
}
const listing = [tileWith(300), tileWith(100), tileWith(200, { available: false }), tileWith(50, { createdAtMs: 5 })];
eq(S.visibleProducts(listing, { sort: 'priceLow' }).map((p) => p.cheapestVariant.pricePaise),
  [50, 100, 200, 300], 'sort price low');
eq(S.visibleProducts(listing, { sort: 'priceHigh' })[0].cheapestVariant.pricePaise, 300, 'sort price high');
eq(S.visibleProducts(listing, { sort: 'featured' }).length, 4, 'everything listed is shown, sold out included');
eq(S.visibleProducts(listing, { sort: 'newest' })[0].createdAtMs, 5, 'newest first; undated keep order after');
// Clinic visits and other services the store lists as products: never shown (owner, 8 Dec 2026),
// by their type or a clinic brand only; a post-surgery cone or a vet-recommended food stays.
const svc = (id, productType, brand, title) => Object.assign(tileWith(id, { id, title: title || 'Item ' + id }), { productType, brand: brand || '' });
const withServices = [svc(901, 'Services-Clinic'), svc(902, 'Clinic'), svc(903, 'Service'), svc(904, 'Consultation'),
  svc(905, 'Grooming', 'Supertails Clinic'), svc(906, 'Dog Accessories', 'Petsafe', 'Post Surgery Recovery Cone'),
  svc(907, 'Dog Food', 'Royal Canin', 'Vet recommended diet'), svc(908, 'Dog Toys', 'Servicemate')];
eq(S.visibleProducts(withServices, { sort: 'featured' }).map((p) => p.id), [906, 907, 908], 'services and clinic items are left out; real products stay');
eq([S.isServiceItem(withServices[0]), S.isServiceItem(withServices[5])], [true, false], 'isServiceItem');
// Highest discount: the % off the tile shows, biggest first, then the rest,
// sold out last (its tile shows no discount); equal ones keep the store's
// order. The same cases as the app's store_models_test.
const onSale = [
  tileWith(100, { id: 4, compareAt: 400, available: false }), tileWith(100, { id: 1 }),
  tileWith(100, { id: 2, compareAt: 200 }), tileWith(100, { id: 3, compareAt: 125 }),
  tileWith(300, { id: 5, compareAt: 600 }), tileWith(90, { id: 6, compareAt: 100 })
];
eq(S.visibleProducts(onSale, { sort: 'discount' }).map((p) => p.id), [2, 5, 3, 6, 1, 4], 'sort highest discount, sold out last');
eq(S.visibleProducts(onSale, { sort: 'featured' }).map((p) => p.id), [4, 1, 2, 3, 5, 6], 'featured keeps the store order');
eq(S.discountOf(onSale[2]), 0.5, 'the discount a tile shows');
eq(S.discountOf(onSale[0]), 0, 'sold out: no discount to show');
eq(S.sorts, ['featured', 'newest', 'priceLow', 'priceHigh', 'discount'], 'the current display offers highest discount');
eq(S.simpleSorts, ['featured', 'newest'], 'the simplified display does not');
eq(S.storeOrder('discount'), 'featured', 'no store sorts by discount: its own order, sorted here');
eq(S.storeOrder('priceLow'), 'priceLow', 'other sorts are the store\u2019s');

/* ---------------------------------------------------------------- shelves */

eq(S.shelves.length, 10, 'ten shelves, as in the app');
eq(S.shelves.reduce((a, s) => a + s.aisles.length, 0), 71, '71 aisle handles, as in the app');
eq(S.shelfByKey('pharmacy').aisles[0].handle, 'dog-fleas-ticks', 'shelf lookup by key');
eq(S.shelfForAisle('clearance-sale').key, 'sale', 'shelf lookup by aisle handle');
eq(S.shelfByKey('pharmacy').preview, 'Flea & Tick · Deworming · Antibiotics +13', 'hub preview line matches the app');

/* ------------------------------------------------------ checkout permalink */

const lines = [
  { variantId: 111, qty: 2, available: true, handle: 'a', title: 'A', variantTitle: '', pricePaise: 100, productId: 1, imageUrl: null },
  { variantId: 222, qty: 1, available: true, handle: 'b', title: 'B', variantTitle: '', pricePaise: 200, productId: 2, imageUrl: null },
  { variantId: 333, qty: 0, available: true, handle: 'c', title: 'C', variantTitle: '', pricePaise: 300, productId: 3, imageUrl: null },
  { variantId: 444, qty: 1, available: false, handle: 'd', title: 'D', variantTitle: '', pricePaise: 400, productId: 4, imageUrl: null }
];
const url = S.checkoutUrl(lines, { rrtRef: 'RRT-TEST123456', buyerName: 'Asha Rao', buyerPhone: '+91 98765-43210' });
ok(url.indexOf('https://www.pets-lifestyle.com/cart/111:2,222:1?') === 0,
  'permalink lists only sellable lines, in order');
ok(url.indexOf(encodeURIComponent('attributes[source]') + '=' + encodeURIComponent('RRT website')) !== -1,
  'source attribute says RRT website');
ok(url.indexOf('ref=rrt-web') !== -1, 'ref says rrt-web');
ok(url.indexOf(encodeURIComponent('attributes[rrt_ref]') + '=RRT-TEST123456') !== -1,
  'rrt_ref rides as a cart attribute');
ok(url.indexOf(encodeURIComponent('checkout[shipping_address][first_name]') + '=Asha') !== -1,
  'first name prefilled');
ok(url.indexOf(encodeURIComponent('checkout[shipping_address][phone]') + '=' + encodeURIComponent('+919876543210')) !== -1,
  'phone prefilled digits-only');
const cartUrl = S.checkoutUrl(lines, { toVendorCart: true });
ok(cartUrl.indexOf('storefront=true') !== -1, 'vendor-cart fallback flagged');
ok(cartUrl.indexOf('first_name') === -1, 'no prefill on the vendor-cart fallback');

for (let i = 0; i < 200; i++) {
  const ref = S.newRrtRef();
  if (!/^RRT-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/.test(ref)) {
    failed++; console.log('  FAIL  rrt_ref alphabet/format: ' + ref); break;
  }
}
passed++;

/* ------------------------------------------------------------------- cart */

S.clearCart();
S.add(full, full.variants[0], 1);
S.add(full, full.variants[0], 1);
eq(S.cart().lines[0].qty, 2, 'adding same variant merges quantity');
eq(S.cart().subtotalPaise, 23438, 'subtotal in paise, to the paisa');
S.add(full, full.variants[1], 5);
eq(S.cart().lines[1].qty, 2, 'vendor max quantity caps the add');
S.setQuantity(71, 99 + 5);
eq(S.cart().lines[0].qty, 99, 'stepper hard cap at 99 without a vendor rule');
S.setQuantity(71, 0);
eq(S.cart().lines.length, 1, 'zero quantity removes the line');
S.clearCart();
eq(S.cart().count, 0, 'clear empties the cart');

/* -------------------------------------------------------- delivery quote */
// Shopify's own delivery charge for this cart at this address, shown before
// payment; the hand-off is the quoted cart so the vendor's page agrees.
function deliveryQuoteTests() {
  const cartJson = (over) => Object.assign({
    id: 'gid://shopify/Cart/c1-abc?key=k', checkoutUrl: 'https://www.pets-lifestyle.com/checkouts/cn/abc',
    cost: { subtotalAmount: { amount: '234.38' }, totalAmount: { amount: '234.38' }, totalTaxAmount: { amount: '0.0' } },
    deliveryGroups: { nodes: [{ id: 'gid://shopify/CartDeliveryGroup/g1',
      deliveryOptions: [{ handle: 'std', title: 'Standard', deliveryMethodType: 'SHIPPING', estimatedCost: { amount: '80.0' } }],
      selectedDeliveryOption: { handle: 'std', estimatedCost: { amount: '80.0' } } }] }
  }, over || {});
  let calls = [];
  function stub(handlers) {
    S.__internal.setFetch(function (url, init) {
      const body = init && init.body ? JSON.parse(init.body) : {};
      calls.push(body);
      for (const [name, fn] of handlers) {
        if (String(body.query).indexOf(name) !== -1) {
          const out = fn(body.variables);
          return Promise.resolve({ status: 200, json: () => Promise.resolve({ data: out }) });
        }
      }
      return Promise.reject(new Error('unexpected: ' + String(body.query).slice(0, 40)));
    });
  }
  const addr = { firstName: 'Karthik', lastName: 'Dhanya', email: 'k@example.com', phone: '8105250299',
    address1: '4/232 Ashraya', address2: '', city: 'Udupi', state: 'Karnataka', pin: '576222' };
  S.saveDelivery(addr);
  S.clearCart();
  S.add(full, full.variants[0], 2);
  const lines = S.cart().lines;

  // 1) One rate: quoted, selected by Shopify, total = items + delivery.
  stub([['RrtCartQuote', () => ({ cartCreate: { cart: cartJson(), userErrors: [] } })]]);
  return S.quoteDelivery(lines, S.delivery()).then((q) => {
    eq(q.itemsPaise, 23438, 'items total from Shopify');
    eq(q.deliveryPaise, 8000, 'delivery charge from Shopify');
    eq(q.totalPaise, 31438, 'total payable = items + delivery');
    eq(q.options.length, 1, 'one option offered');
    eq(q.selected.handle, 'std', 'and it is the one Shopify selected');
    ok(/^RRT-/.test(q.rrtRef), 'the quote minted the order reference');
    const input = calls[0].variables.input;
    eq(input.delivery.addresses[0].address.deliveryAddress.provinceCode, 'KA', 'state sent as Shopify province code');
    eq(input.delivery.addresses[0].address.deliveryAddress.zip, '576222', 'PIN sent');
    eq(input.buyerIdentity.countryCode, 'IN', 'country IN');
    eq(input.attributes.find(a => a.key === 'rrt_ref').value, q.rrtRef, 'attribution rides the cart');
    eq(input.lines[0].merchandiseId, 'gid://shopify/ProductVariant/71', 'lines carry variant gids');

    // Hand-off uses THAT cart, so the vendor's page cannot disagree.
    const h = S.beginCheckout(lines, { fromCart: true, quote: q });
    eq(h.quoted, true, 'checkout hands off the quoted cart');
    eq(h.url, 'https://www.pets-lifestyle.com/checkouts/cn/abc', 'via its checkoutUrl');
    eq(h.order.rrtRef, q.rrtRef, 'with the same reference');
    eq(h.order.deliveryPaise, 8000, 'the receipt records the delivery charge');
    eq(h.order.totalPaise, 31438, 'and the total the buyer saw');
    // A checkout link that is not on the store's own site is never followed:
    // the buyer gets the store cart link we build instead.
    const evil = Object.assign({}, q, { checkoutUrl: 'https://evil.example/cart/c/abc' });
    const he = S.beginCheckout(lines, { fromCart: true, quote: evil });
    ok(he.url.indexOf('https://www.pets-lifestyle.com/cart/') === 0, 'a foreign checkout link is replaced: ' + he.url);
    const tricky = Object.assign({}, q, { checkoutUrl: 'https://www.pets-lifestyle.com@evil.example/x' });
    ok(S.beginCheckout(lines, { fromCart: true, quote: tricky }).url.indexOf('https://www.pets-lifestyle.com/cart/') === 0, 'user-info trick refused');

    // 2) Cached: a re-render does not create a second cart.
    const n = calls.length;
    return S.quoteDelivery(lines, S.delivery()).then((q2) => {
      eq(calls.length, n, 'a fresh quote for the same cart+address is served from cache');
      eq(q2.cartId, q.cartId, 'same cart');
    });
  }).then(() => {
    // 3) Several rates: Shopify selects none; we pin the cheapest, and the
    //    buyer can switch, which re-pins on the same cart.
    calls = [];
    const multi = cartJson({ deliveryGroups: { nodes: [{ id: 'gid://shopify/CartDeliveryGroup/g1',
      deliveryOptions: [
        { handle: 'exp', title: 'Express', deliveryMethodType: 'SHIPPING', estimatedCost: { amount: '150.0' } },
        { handle: 'std', title: 'Standard', deliveryMethodType: 'SHIPPING', estimatedCost: { amount: '60.0' } }],
      selectedDeliveryOption: null }] } });
    stub([
      ['RrtCartQuote', () => ({ cartCreate: { cart: multi, userErrors: [] } })],
      ['RrtCartSelect', (v) => {
        const h = v.sel[0].deliveryOptionHandle;
        const c = cartJson({ deliveryGroups: { nodes: [{ id: 'gid://shopify/CartDeliveryGroup/g1',
          deliveryOptions: multi.deliveryGroups.nodes[0].deliveryOptions,
          selectedDeliveryOption: { handle: h, estimatedCost: { amount: h === 'exp' ? '150.0' : '60.0' } } }] } });
        return { cartSelectedDeliveryOptionsUpdate: { cart: c, userErrors: [] } };
      }]
    ]);
    S.add(full, full.variants[0], 1); // change the cart so the cache misses
    const lines3 = S.cart().lines;
    return S.quoteDelivery(lines3, S.delivery()).then((q) => {
      eq(q.selected.handle, 'std', 'with no selection, the cheapest is pinned');
      eq(q.deliveryPaise, 6000, 'cheapest charge');
      eq(calls.length, 2, 'quote + one selection call');
      return S.selectDeliveryOption(q, 'exp');
    }).then((q) => {
      eq(q.selected.handle, 'exp', 'the buyer switched to Express');
      eq(q.deliveryPaise, 15000, 'charge follows the choice');
      eq(q.totalPaise, 23438 + 15000, 'total follows the choice');
      eq(calls[calls.length - 1].variables.cartId, 'gid://shopify/Cart/c1-abc?key=k', 're-pinned on the same cart');
    });
  }).then(() => {
    // 3b) The live order that exposed the double count: items 1,534.15,
    //     delivery 65, Shopify totalAmount 1,599.15 (delivery included).
    calls = [];
    S.add(full, full.variants[0], 1);
    stub([['RrtCartQuote', () => ({ cartCreate: { cart: cartJson({
      cost: { subtotalAmount: { amount: '1534.15' }, totalAmount: { amount: '1599.15' }, totalTaxAmount: { amount: '22.88' } },
      deliveryGroups: { nodes: [{ id: 'g1',
        deliveryOptions: [{ handle: 'std', title: 'Standard', deliveryMethodType: 'SHIPPING', estimatedCost: { amount: '65.0' } }],
        selectedDeliveryOption: { handle: 'std', estimatedCost: { amount: '65.0' } } }] }
    }), userErrors: [] } })]]);
    return S.quoteDelivery(S.cart().lines, S.delivery()).then((q) => {
      eq(q.totalPaise, 159915, 'total payable is Shopify\u2019s total, which already includes delivery');
      eq(q.deliveryPaise, 6500, 'delivery shown once');
      eq(q.itemsPaise, 153415, 'items = total minus delivery');
      eq(q.offersPaise, 0, 'no phantom offer');
      eq(q.taxPaise, 2288, 'tax carried as included');
    });
  }).then(() => {
    // 3c) Offers: listed 300, charged 270 for items, delivery 80 -> Shopify
    //     total 350. The gap between listed and items is the offer.
    calls = [];
    S.add(full, full.variants[0], 1);
    stub([['RrtCartQuote', () => ({ cartCreate: { cart: cartJson({
      cost: { subtotalAmount: { amount: '300.00' }, totalAmount: { amount: '350.00' }, totalTaxAmount: { amount: '0.0' } }
    }), userErrors: [] } })]]);
    return S.quoteDelivery(S.cart().lines, S.delivery()).then((q) => {
      eq(q.listedPaise, 30000, 'listed before offers');
      eq(q.itemsPaise, 27000, 'items after offers');
      eq(q.offersPaise, 3000, 'the offer is the gap');
      eq(q.deliveryPaise, 8000, 'delivery once');
      eq(q.totalPaise, 35000, 'total is what Shopify will charge');
    });
  }).then(() => {
    // 4) Free delivery is a real zero, shown as such.
    calls = [];
    S.add(full, full.variants[0], 1);
    stub([['RrtCartQuote', () => ({ cartCreate: { cart: cartJson({ deliveryGroups: { nodes: [{ id: 'g1',
      deliveryOptions: [{ handle: 'free', title: 'Free delivery', deliveryMethodType: 'SHIPPING', estimatedCost: { amount: '0.0' } }],
      selectedDeliveryOption: { handle: 'free', estimatedCost: { amount: '0.0' } } }] } }), userErrors: [] } })]]);
    return S.quoteDelivery(S.cart().lines, S.delivery()).then((q) => {
      eq(q.deliveryPaise, 0, 'free delivery quotes as zero');
      eq(q.totalPaise, q.itemsPaise, 'and the total is the items total');
    });
  }).then(() => {
    // 5) Options lag the cart: the follow-up read supplies them.
    calls = [];
    S.add(full, full.variants[0], 1);
    stub([
      ['RrtCartQuote', () => ({ cartCreate: { cart: cartJson({ deliveryGroups: { nodes: [] } }), userErrors: [] } })],
      ['RrtCartRead', () => ({ cart: cartJson() })]
    ]);
    return S.quoteDelivery(S.cart().lines, S.delivery()).then((q) => {
      eq(q.deliveryPaise, 8000, 'delivery found on the follow-up read');
      eq(calls.length, 2, 'exactly one follow-up');
    });
  }).then(() => {
    // 6) Unserviceable: Shopify offers nothing, the shop says so.
    calls = [];
    S.add(full, full.variants[0], 1);
    stub([
      ['RrtCartQuote', () => ({ cartCreate: { cart: cartJson({ deliveryGroups: { nodes: [] } }), userErrors: [] } })],
      ['RrtCartRead', () => ({ cart: cartJson({ deliveryGroups: { nodes: [] } }) })]
    ]);
    return S.quoteDelivery(S.cart().lines, S.delivery()).then(() => {
      ok(false, 'should have rejected');
    }, (e) => {
      ok(/does not deliver/.test(e.message), 'an unserviceable address is named as such');
    });
  }).then(() => {
    // 7) Shopify user error (e.g. address rejected) surfaces its message.
    S.add(full, full.variants[0], 1);
    stub([['RrtCartQuote', () => ({ cartCreate: { cart: null, userErrors: [{ message: 'Zip is invalid for the province', field: ['input'] } ] } })]]);
    return S.quoteDelivery(S.cart().lines, S.delivery()).then(() => ok(false, 'should reject'), (e) => {
      eq(e.message, 'Zip is invalid for the province', 'the vendor\u2019s own message is shown');
    });
  }).then(() => {
    // 8) No quote (API down): checkout still happens, by permalink, with a
    //    fresh reference - and is marked unquoted so the UI can say delivery
    //    will show on the vendor's page.
    S.__internal.setFetch(() => Promise.reject(new Error('down')));
    const h = S.beginCheckout(S.cart().lines, { fromCart: true, quote: null });
    eq(h.quoted, false, 'unquoted hand-off is flagged');
    ok(h.url.indexOf('/cart/') !== -1, 'and goes by permalink');
    // A stale quote for a different cart is ignored, never handed off.
    const stale = { key: 'other|x', at: Date.now(), checkoutUrl: 'https://x', rrtRef: 'RRT-ABCDEFGHJK' };
    const h2 = S.beginCheckout(S.cart().lines, { fromCart: true, quote: stale });
    eq(h2.quoted, false, 'a quote for another cart or address is never used');
    S.clearDelivery();
    S.clearCart();
  });
}

/* --------------------------------------------------------- hub previews */
function hubPreviewTests() {
  S.__internal.resetTransport();
  var urls = [];
  S.__internal.setFetch(function (url) {
    urls.push(String(url));
    return Promise.resolve({ status: 200, json: function () { return Promise.resolve({ products: [
      { id: 11, handle: 'kong-toy', title: 'Kong Classic', vendor: 'Kong', product_type: 'Toys',
        images: [{ src: '//cdn.shopify.com/s/files/toy.jpg' }], options: [], tags: [],
        body_html: '', published_at: '2026-01-01T00:00:00Z',
        variants: [{ id: 1, title: 'Default Title', price: '450.00', compare_at_price: '900.00',
                     available: true, featured_image: null }] },
      { id: 12, handle: 'gone-toy', title: 'Gone Toy', vendor: 'Kong', product_type: 'Toys',
        images: [{ src: '//cdn.shopify.com/s/files/gone.jpg' }], options: [], tags: [],
        body_html: '', published_at: '2026-01-01T00:00:00Z',
        variants: [{ id: 2, title: 'Default Title', price: '100.00', compare_at_price: '990.00',
                     available: false, featured_image: null }] }
    ] }); } });
  });
  return S.previewCollection('dog-toys').then(function (tiles) {
    eq(tiles.length, 2, 'preview parses the feed');
    ok(urls[0].indexOf('/pl-api/collections/dog-toys/products.json') === 0 &&
       urls[0].indexOf('limit=10') !== -1, 'one light call, ten items');
    var face = S.previewFace(tiles);
    eq(face.maxOff, 50, 'the pill is the best LIVE discount, in-stock only');
    ok(face.image.indexOf('toy.jpg') !== -1, 'faced by an in-stock product');
    S.__internal.setFetch(function () { return Promise.reject(new Error('down')); });
    return S.previewCollection('cat-toys');
  }).then(function (tiles) {
    eq(tiles, null, 'a failed preview is null, never an error');
    eq(S.previewFace(null), null, 'and faces nothing');
  });
}

/* ------------------------------------------- tiles carry what veg-only reads */
function vegTileTests() {
  var bodies = [];
  var refuseTags = false;
  function tileNode(id, title, extra) {
    return Object.assign({ id: 'gid://shopify/Product/' + id, handle: 'h' + id, title: title, vendor: 'X',
      productType: 'Dogs- Dry Food', featuredImage: null, availableForSale: true,
      priceRange: { minVariantPrice: { amount: '100.0' }, maxVariantPrice: { amount: '100.0' } },
      compareAtPriceRange: { maxVariantPrice: { amount: '0' } } }, extra || {});
  }
  S.__internal.setFetch(function (url, init) {
    var body = init && init.body ? String(init.body) : '';
    bodies.push(body);
    if (body.indexOf('RrtSearch') === -1) return Promise.reject(new Error('unexpected: ' + body.slice(0, 40)));
    var q = JSON.parse(body).query;
    if (refuseTags && /\btags\b/.test(q)) {
      return jsonRes({ errors: [{ message: 'Access denied for tags field.' }] });
    }
    var withTags = /\btags\b/.test(q), withDesc = q.indexOf('description(truncateAt') !== -1;
    return gqlResponse({ search: { totalCount: 2, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [
      tileNode(1, 'Royal Canin Maxi Adult', withTags ? { tags: ['Non-Veg', 'Veg/Non-Veg:Non-Veg'] } : {}),
      tileNode(2, 'Paneer & Rice Bowl', Object.assign(withTags ? { tags: ['Veg'] } : {},
        withDesc ? { description: 'Ingredients: paneer, rice, carrots <fresh>' } : {}))
    ] } });
  });
  S.setVegOnly(false);
  return S.searchAll('dog food veg-a').then(function (page) {
    ok(/\btags\b/.test(JSON.parse(bodies[0]).query), 'tiles ask for the store tags');
    ok(JSON.parse(bodies[0]).query.indexOf('description(') === -1, 'but not the description while veg-only is off');
    eq(page.products[0].tags, ['Non-Veg', 'Veg/Non-Veg:Non-Veg'], 'tile tags are read');
    ok(S.rules.hideWhenVegOnly(page.products[0]), 'so a Non-Veg tile is hidden under veg-only');
    ok(page.products[1].isVeg, 'and a Veg tile carries the VEG label');
    S.setVegOnly(true);
    return S.searchAll('dog food veg-a');
  }).then(function (page) {
    ok(JSON.parse(bodies[bodies.length - 1]).query.indexOf('description(truncateAt') !== -1,
      'veg-only on: tiles carry the description, not a cached tile without it');
    ok(page.products[1].descriptionHtml.indexOf('&lt;fresh&gt;') !== -1, 'the tile description is kept as escaped text');
    refuseTags = true;
    bodies = [];
    return S.searchAll('dog food veg-b');
  }).then(function (page) {
    eq(bodies.length, 2, 'a store that refuses tags: one retry');
    ok(!/\btags\b/.test(JSON.parse(bodies[1]).query), 'the retry is the lean tile');
    eq(page.products.length, 2, 'and the listing still loads');
    bodies = [];
    return S.searchAll('dog food veg-c');
  }).then(function () {
    eq(bodies.length, 1, 'the lean tile is remembered');
    S.setVegOnly(false);
    try { S.__internal.stores.local.removeItem('rrt_sf_caps_v2'); } catch (e) { /* ignore */ }
    // A passing store error is not a refused field: it fails this one read
    // and the next one still asks for tags (the old rule went lean for good).
    refuseTags = false;
    S.__internal.setFetch(function (url, init) {
      var body = init && init.body ? String(init.body) : '';
      bodies.push(body);
      return jsonRes({ errors: [{ message: 'Internal error. Looks like something went wrong on our end.',
        extensions: { code: 'INTERNAL_SERVER_ERROR' } }] });
    });
    bodies = [];
    return S.searchAll('dog food veg-d').then(function () { return 'loaded'; }, function () { return 'failed'; });
  }).then(function (outcome) {
    eq(outcome, 'failed', 'a store error fails the read');
    eq(bodies.filter(function (b) { return b.indexOf('RrtSearch') !== -1; }).length, 1,
      'with no lean retry (the suggestions it falls back to are not a retry)');
    eq(S.__internal.stores.local.getItem('rrt_sf_caps_v2'), null, 'and nothing remembered');
  });
}

/* --------------------------------------------------------- brand page */
function brandPageTests() {
  var calls = [];
  S.__internal.setFetch(function (url, init) {
    var body = init && init.body ? String(init.body) : '';
    calls.push(body);
    if (body.indexOf('RrtBrand') !== -1) {
      var vars = JSON.parse(body).variables;
      if (vars.q !== "vendor:'Zoetis'") throw new Error('wrong vendor query: ' + vars.q);
      return Promise.resolve({ status: 200, json: function () { return Promise.resolve({ data: { products: {
        pageInfo: { hasNextPage: true, endCursor: 'c2' },
        nodes: [{ id: 'gid://shopify/Product/9', handle: 'apoquel-16', title: 'Zoetis Apoquel 16mg',
          vendor: 'Zoetis', productType: 'Pharmacy', tags: [],
          featuredImage: null,
          priceRange: { minVariantPrice: { amount: '2490.0' }, maxVariantPrice: { amount: '2490.0' } },
          compareAtPriceRange: { minVariantPrice: { amount: '3216.0' } },
          availableForSale: true, totalInventory: 5 }]
      } } }); } });
    }
    throw new Error('unexpected fetch: ' + body.slice(0, 60));
  });
  return S.brandPage('Zoetis', {}).then(function (page) {
    eq(page.products.length, 1, 'brand page parses tiles');
    eq(page.products[0].brand, 'Zoetis', 'and they are the brand');
    eq(page.hasMore, true, 'brand pages paginate');
    eq(page.endCursor, 'c2', 'with the server cursor');
    ok(calls[0].indexOf('query: $q') !== -1, 'the filter is server-side');

    // The fallback: filtered read breaks, search stands in, brand-strict.
    S.__internal.setFetch(function (url, init) {
      var body = init && init.body ? String(init.body) : '';
      if (body.indexOf('RrtBrand') !== -1) return Promise.reject(new Error('down'));
      if (body.indexOf('RrtSearch') !== -1) {
        return Promise.resolve({ status: 200, json: function () { return Promise.resolve({ data: { search: {
          totalCount: 2, pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [
            { id: 'gid://shopify/Product/9', handle: 'apoquel-16', title: 'Zoetis Apoquel 16mg',
              vendor: 'Zoetis', productType: '', tags: [], featuredImage: null,
              priceRange: { minVariantPrice: { amount: '2490.0' }, maxVariantPrice: { amount: '2490.0' } },
              compareAtPriceRange: { minVariantPrice: { amount: '0' } },
              availableForSale: true, totalInventory: 5 },
            { id: 'gid://shopify/Product/10', handle: 'zoetis-brush', title: 'Zoetis Style Brush by Acme',
              vendor: 'Acme', productType: '', tags: [], featuredImage: null,
              priceRange: { minVariantPrice: { amount: '100.0' }, maxVariantPrice: { amount: '100.0' } },
              compareAtPriceRange: { minVariantPrice: { amount: '0' } },
              availableForSale: true, totalInventory: 5 }
          ]
        } } }); } });
      }
      return Promise.reject(new Error('no feed in this test'));
    });
    return S.brandPage('Zoetis', { sort: 'newest' });
  }).then(function (page) {
    eq(page.products.map(function (p) { return p.handle; }), ['apoquel-16'],
      'fallback keeps only the exact brand');
    eq(page.hasMore, false, 'and does not pretend to paginate');
    S.__internal.setFetch(function () { return Promise.reject(new Error('offline')); });
  });
}

/* ------------------------------------------------------ delivery details */
// What the vendor's checkout asks for, validated here so the buyer only
// presses Pay there. Same rules as the app's delivery_details.dart.
(function () {
  S.clearDelivery();
  eq(S.delivery(), null, 'nothing saved to begin with');
  eq(S.deliveryComplete(), false, 'so checkout is not yet press-Pay-only');

  const good = {
    firstName: ' Karthik ', lastName: 'Dhanya', email: 'Karthik.Dhanya11@Gmail.com',
    phone: '+91 81052 50299', address1: '4/232 Ashraya, Ankadakatte', address2: '',
    city: 'Udupi', state: 'Karnataka', pin: '576222'
  };
  const r = S.saveDelivery(good);
  eq(r.ok, true, 'a complete record saves');
  eq(r.details.firstName, 'Karthik', 'names are trimmed');
  eq(r.details.email, 'karthik.dhanya11@gmail.com', 'email is lowercased');
  eq(r.details.phone, '8105250299', 'phone becomes ten digits from +91 and spaces');
  eq(S.deliveryComplete(), true, 'and checkout becomes press-Pay-only');

  // The permalink carries every documented prefill key.
  S.clearCart();
  S.add(full, full.variants[0], 1);
  const url = S.beginCheckout(S.cart().lines, { fromCart: true }).url;
  const q = decodeURIComponent(url.split('?')[1]);
  const has = (frag) => q.indexOf(frag) !== -1;
  ok(has('checkout[email]=karthik.dhanya11@gmail.com'), 'email prefilled');
  ok(has('checkout[shipping_address][first_name]=Karthik'), 'first name prefilled');
  ok(has('checkout[shipping_address][last_name]=Dhanya'), 'last name prefilled');
  ok(has('checkout[shipping_address][address1]=4/232 Ashraya, Ankadakatte'), 'address prefilled');
  ok(!has('checkout[shipping_address][address2]='), 'an empty apartment line is not sent');
  ok(has('checkout[shipping_address][city]=Udupi'), 'city prefilled');
  ok(has('checkout[shipping_address][province]=Karnataka'), 'state prefilled by name');
  ok(has('checkout[shipping_address][zip]=576222'), 'PIN prefilled');
  ok(has('checkout[shipping_address][country]=India'), 'country prefilled');
  ok(has('checkout[shipping_address][phone]=+918105250299'), 'phone prefilled in +91 form');
  ok(has('attributes[rrt_ref]=RRT-'), 'attribution still rides along');

  // Validation: each rule, each message.
  const bad = S.validateDelivery({ firstName: '', lastName: '', email: 'nope', phone: '12345',
    address1: 'x', city: '', state: 'Mars', pin: '01234' });
  eq(bad.ok, false, 'a bad record fails');
  eq(Object.keys(bad.errors).sort(),
    ['address1', 'city', 'email', 'firstName', 'lastName', 'phone', 'pin', 'state'],
    'every broken field is named');
  ok(/list/.test(bad.errors.state), 'an unknown state points to the list');
  eq(S.validateDelivery(Object.assign({}, good, { phone: '5105250299' })).ok, false,
    'an Indian mobile starts with 6-9');
  eq(S.validateDelivery(Object.assign({}, good, { phone: '08105250299' })).ok, true,
    'a leading 0 is tolerated');
  eq(S.validateDelivery(Object.assign({}, good, { pin: '57622' })).ok, false, 'PIN is six digits');

  // Nothing partial is ever saved, and a partial record never half-fills.
  const partial = S.saveDelivery(Object.assign({}, good, { pin: '' }));
  eq(partial.ok, false, 'an incomplete record is refused');
  eq(S.delivery().pin, '576222', 'and the previous complete record stays');
  S.clearDelivery();
  const url2 = S.beginCheckout(S.cart().lines, { fromCart: true }).url;
  ok(url2.indexOf('checkout[email]') === -1 && url2.indexOf('checkout%5Bemail%5D') === -1,
    'with nothing saved, no prefill keys are sent');
  ok(url2.indexOf('/cart/71:1?') !== -1, 'but the sale still goes through');

  // Control characters cannot reach the vendor.
  const dirty = S.saveDelivery(Object.assign({}, good, { address1: '4/232\nAshraya\u0007 Road' }));
  eq(dirty.details.address1, '4/232 Ashraya Road', 'newlines and control characters are scrubbed');

  eq(S.indiaStates.length, 37, 'the state list matches the vendor\u2019s checkout');
  S.deleteMyData();
  eq(S.delivery(), null, 'delete-my-data wipes delivery details');
})();

/* ---------------------------------------------------------- veg only */
(function () {
  function tile(title, ptype, tags) {
    return S.__internal.wrapProduct({
      id: Math.floor(Math.random() * 1e6), handle: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      title: title, brand: 'B', productType: ptype || '', tags: tags || [],
      descriptionHtml: '', images: [], options: [], partial: true, createdAtMs: null,
      variants: [{ id: 1, title: 'Default Title', optionValues: [], pricePaise: 100,
                   compareAtPaise: null, available: true, imageUrl: null, maxQty: null }]
    });
  }
  var pool = [
    tile('Chicken Jerky Treats', 'Dog Treats'),
    tile('Veg Biscuits For Dogs', 'Dog Treats'),
    tile('Rope Tug Toy', 'Dog Toys'),
    tile('Salmon Oil Supplement', 'Supplements')
  ];
  var vis = S.visibleProducts(pool, { vegOnly: true, sort: 'featured' });
  eq(vis.map(function (p) { return p.title; }),
    ['Veg Biscuits For Dogs', 'Rope Tug Toy'],
    'veg only hides animal-ingredient food, keeps veg food and non-food');
  S.setVegOnly(true);
  eq(S.vegOnly(), true, 'the veg choice persists like the app');
  S.setVegOnly(false);
  eq(S.vegOnly(), false, 'and clears');
})();

/* ------------------------------------------------------- size siblings */
// The vendor lists each size of some products as its own listing. The
// grouper must find the family and nothing but the family.
(function () {
  function tile(title, handle, brand, paise, avail) {
    return S.__internal.wrapProduct({
      id: Math.floor(Math.random() * 1e6), handle: handle, title: title,
      brand: brand, productType: '', tags: [], descriptionHtml: '',
      images: [], options: [], partial: true, createdAtMs: null,
      variants: [{ id: 1, title: 'Default Title', optionValues: [],
                   pricePaise: paise, compareAtPaise: null,
                   available: avail !== false, imageUrl: null, maxQty: null }]
    });
  }
  var cur = tile('Farmina Vet Life UltraHypo Hydrolyzed Fish Monoprotein 12 Kg',
    'ultrahypo-12-kg', 'Vet Life', 1300000);
  var fam = S.sizeSiblings(cur, [
    tile('Farmina Vet Life UltraHypo Hydrolyzed Fish Monoprotein 2 Kg',
      'ultrahypo-2-kg', 'Vet Life', 315000),
    tile('Farmina Vet Life UltraHypo Hydrolyzed Fish Monoprotein 400 Gm',
      'ultrahypo-400-gm', 'Vet Life', 90000, false),
    cur, // the search returns the page's own product too: dedupe
    tile('Farmina Vet Life UltraHypo Cat Hydrolyzed Fish Monoprotein 2 Kg',
      'ultrahypo-cat-2-kg', 'Vet Life', 320000),     // different base
    tile('Royal Canin Hypoallergenic 12 Kg', 'rc-hypo-12', 'Royal Canin', 1100000),
    tile('Farmina Vet Life UltraHypo Hydrolyzed Fish Monoprotein', 'no-size', 'Vet Life', 100)
  ]);
  eq(fam.map(function (m) { return m.label; }), ['400 Gm', '2 Kg', '12 Kg'],
    'size family found and sorted small to large across units');
  eq(fam.map(function (m) { return m.current; }), [false, false, true],
    'the open listing is marked current');
  eq(fam[0].available, false, 'a sold-out size keeps its truth');
  eq(fam[1].handle, 'ultrahypo-2-kg', 'chips link the sibling listings');
  eq(S.sizeSiblings(tile('Just A Toy', 'toy', 'Acme', 500), [cur]), [],
    'no size token, no family');
  eq(S.sizeSiblings(cur, []), [], 'a lone size is not a family');
  eq(S.sizeQuery('Farmina Vet Life UltraHypo Hydrolyzed Fish Monoprotein 12 Kg'),
    'farmina vet life ultrahypo hydrolyzed fish monoprotein',
    'the sibling search asks for the base title');
})();

/* ------------------------------------- the simplified display (store_simple) */

/* What every partner store gets: shared/store-simple-cases.json, the same
 * cases the app's test/simple_shop_test.dart runs. */
/* The Filters display (flags.store_filters): shared/store-filters-cases.json,
 * the same cases the app's test/store_filters_test.dart runs. */
function filtersTests() {
  const fs = require('fs');
  const path = require('path');
  const cases = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'shared', 'store-filters-cases.json'), 'utf8'));
  const F = S.filters;
  const M = require('./../../../scripts/simple-shop-cases.js');
  const shop = M.shopFor('supertails');
  const SF = shop.filters;
  const list = cases.products.map(function (p) {
    return { id: p.id, title: p.title, productType: p.productType, tags: p.tags, brand: p.brand, descriptionHtml: '',
      available: p.available, cheapestVariant: { pricePaise: p.price * 100 } };
  });
  const norm = function (fs2) {
    return fs2.map(function (f) {
      if (f.kind === 'price') return { id: f.id, label: f.label, kind: 'price', min: f.min, max: f.max };
      const o = { id: f.id, label: f.label, kind: 'list', values: f.values.map(function (v) { return { id: v.id, label: v.label, count: v.count, input: v.input }; }) };
      if (f.availability) o.availability = true;
      return o;
    });
  };
  eq(norm(SF.basicFacets(list)), cases.basicFacets, 'filters: the basic set from what is listed');
  cases.matches.forEach(function (m) {
    eq(list.filter(function (p) { return SF.basicMatch(p, m.state, false); }).map(function (p) { return p.id; }), m.ids, 'filters: ' + m.name);
    eq(list.filter(function (p) { return SF.basicMatch(p, m.state, true); }).map(function (p) { return p.id; }), m.storeIds,
      'filters, applied by the store: ' + m.name);
  });
  eq(norm(F.fromShopify(cases.shopify.filters)), cases.shopify.facets, 'filters: a Shopify store\u2019s own');
  eq(F.shopifyInputs(cases.shopify.state), cases.shopify.inputs, 'filters: what a Shopify store is asked');
  cases.woo.forEach(function (w) { eq(S.wooFilterParams(w.state, w.minorUnit), w.params, 'filters, WooCommerce: ' + w.name); });
  cases.chips.forEach(function (c) {
    eq(F.count(c.state), c.count, 'filters count: ' + c.name);
    eq(F.chips(c.state).map(function (x) { return [x.key, x.label]; }), c.chips, 'filters chips: ' + c.name);
    if (c.afterRemove) eq(F.count(F.remove(c.state, c.afterRemove.key)), c.afterRemove.count, 'filters chip removed: ' + c.name);
  });
  // The link carries the choices: what comes back is what went in.
  const st = cases.shopify.state;
  eq(F.decode(F.encode(st)), F.clean(st), 'filters: the ?f= text round trip');
  eq(F.encode(F.empty()), '', 'filters: nothing chosen, nothing in the link');
  eq(F.decode('{nope'), F.empty(), 'filters: a broken link is no filters');
  const on = F.toggle(F.empty(), { id: 'rrt.brand' }, { id: 'Drools', label: 'Drools', input: { brand: 'Drools' } }, true);
  eq(F.count(on), 1, 'filters: a tick adds one');
  eq(F.count(F.toggle(on, { id: 'rrt.brand' }, { id: 'Drools', label: 'Drools' }, false)), 0, 'filters: untick takes it off');
  ok(F.hasStoreChoices(st) && !F.hasStoreChoices({ values: { 'rrt.animal': st.values['rrt.animal'] } }), 'filters: the store\u2019s own choices told apart');
}

function simpleShopTests() {
  const fs = require('fs');
  const path = require('path');
  const cases = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'shared', 'store-simple-cases.json'), 'utf8'));
  ok(cases.products.length >= 30, 'the shared animal cases are there');
  cases.products.forEach(function (c) {
    const p = { title: c.title, productType: c.productType || '', tags: c.tags || [] };
    eq(S.simple.animalsOf(p), c.animals, 'animals: ' + c.title);
    ['dog', 'cat', 'small', 'farm'].forEach(function (a) {
      eq(S.simple.forAnimal(p, a), !c.animals.length || c.animals.indexOf(a) !== -1, 'for ' + a + ': ' + c.title);
    });
  });

  const M = require('./../../../scripts/simple-shop-cases.js');
  const vendors = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'shared', 'store-vendors.json'), 'utf8')).vendors;
  eq(Object.keys(cases.stores).sort(), Object.keys(vendors).sort(), 'every partner store has its simplified filters in the cases');
  Object.keys(vendors).forEach(function (id) {
    const shop = M.shopFor(id);
    const got = M.storeMatrix(shop);
    eq(got, cases.stores[id], id + ': the filters and collections are the ones in the cases' +
      ' (after a shelf change: node scripts/simple-shop-cases.js --write)');
    // Whatever the store: dogs and cats, medicines and food for both, and
    // only the store's own collections are read.
    ok(got.animals.indexOf('dog') !== -1 && got.animals.indexOf('cat') !== -1, id + ': dogs and cats');
    ['dog', 'cat'].forEach(function (a) {
      ok(got.categoriesFor[a].indexOf('medicines') !== -1 && got.categoriesFor[a].indexOf('food') !== -1,
        id + ': medicines and food for ' + a);
    });
    const real = {}; real[shop.vendor.catalogHandle] = 1;
    shop.shelves.forEach(function (sh) { sh.aisles.forEach(function (a) { real[a.handle] = 1; }); });
    Object.keys(got.sources).forEach(function (k) {
      const h = got.sources[k];
      ok(h.length >= 1 && h.length <= 16, id + ' ' + k + ': 1 to 16 collections');
      ok(h.every(function (x) { return real[x] === 1; }), id + ' ' + k + ': only the store’s own collections');
      eq(h.length, new Set(h).size, id + ' ' + k + ': each collection once');
    });
  });
  const st = cases.stores;
  eq(st.supertails.sources['|'], ['all'], 'everything for every animal: the whole catalogue');
  eq(st.supertails.sources['medicines|'], ['pet-pharmacy'], 'an "All Medicines" aisle stands for the whole shelf');
  eq(st.supertails.sources['food|dog'], ['dog-food'], 'dog food is the dog food shelf');
  eq(st.supertails.sources['food|small'], ['fish-food'], 'food for small pets: the food aisles of their shelf');
  eq(st.supertails.categoriesFor.small, ['food'], 'small pets get only the categories their aisles name');
  eq(st.supertails.sources['grooming|dog'], ['dog-grooming'], 'an "All Dog" aisle stands for dogs on that shelf');
  ok(st.supertails.sources['gear|cat'].indexOf('dog-collars') === -1, 'cat gear never reads dog-only aisles');
  eq(st.justdogs.sources['gear|dog'], ['dog-accessories'], 'JustDogs: "All" accessories are its dog accessories');
  ok(st.justdogs.sources['gear|'].indexOf('cat-toys') !== -1, 'so all gear reads every aisle, cat toys included');
  eq(st.justdogs.sources['medicines|cat'], ['pharmacy-for-cats'], 'a "For Cats" aisle stands for cats');
  eq(st.whiskee.sources['|dog'], ['dog-shop'], 'Whiskee: its own "All Dog" shop');
  ok(st.whiskee.categories.indexOf('treats') === -1, 'a category the store has no shelf for is not offered');
  ok(st.petslifestyle.animals.indexOf('farm') !== -1, 'Pets Lifestyle: farm animals, from its farm shelf');
  ok(st.pawsandtails.categories.indexOf('vaccines') !== -1, 'Paws & Tails: vaccines, from its own shelf');

  // The grid: sold out hidden, the animal filter, veg-only still applies.
  const mk = (id, title, available, extra) => Object.assign({ id, title, tags: [], productType: '', descriptionHtml: '',
    available, cheapestVariant: { pricePaise: id * 100 }, createdAtMs: id }, extra || {});
  const list = [mk(1, 'Dog Shampoo', true), mk(2, 'Cat Litter Scoop', true), mk(3, 'Pet Bowl', false), mk(4, 'Pet Bowl Large', true),
    mk(5, 'Chicken Jerky for Dogs', true)];
  eq(S.visibleProducts(list, {}).map((p) => p.id), [1, 2, 3, 4, 5], 'current display: everything, sold out included');
  eq(S.visibleProducts(list, { hideSoldOut: true }).map((p) => p.id), [1, 2, 4, 5], 'simplified: sold out hidden');
  eq(S.visibleProducts(list, { hideSoldOut: true, animal: 'dog' }).map((p) => p.id), [1, 4, 5], 'dogs: dog things and things for any pet');
  eq(S.visibleProducts(list, { hideSoldOut: true, animal: 'cat' }).map((p) => p.id), [2, 4], 'cats');
  eq(S.visibleProducts(list, { hideSoldOut: true, animal: 'dog', vegOnly: true }).map((p) => p.id), [1, 4], 'veg-only still applies');
  eq(S.simpleSorts, ['featured', 'newest'], 'simplified: no price sort');

  // Several collections, one after the other, as one listing.
  const node = (h, n, sold) => ({ id: 'gid://shopify/Product/' + n, handle: h + n, title: 'Item ' + n, vendor: 'B', productType: '',
    availableForSale: !sold, publishedAt: '2026-01-01T00:00:00Z', featuredImage: null, tags: [],
    priceRange: { minVariantPrice: { amount: '10.0' }, maxVariantPrice: { amount: '10.0' } },
    compareAtPriceRange: { maxVariantPrice: { amount: '0' } } });
  const cols = { a: [[node('a', 1), node('a', 2)], [node('a', 3)]], c: [[node('c', 4), node('a', 2)]] };
  const asked = [];
  S.__internal.setFetch(function (url, init) {
    const body = JSON.parse((init && init.body) || '{}');
    const v = body.variables || {};
    asked.push(v.handle + ':' + (v.after || '-'));
    const pages = cols[v.handle];
    if (!pages) return gqlResponse({ collection: null });
    const i = v.after ? Number(v.after.slice(1)) : 0;
    return gqlResponse({ collection: { products: { pageInfo: { hasNextPage: i + 1 < pages.length, endCursor: 'p' + (i + 1) }, nodes: pages[i] } } });
  });
  S.__internal.resetTransport();
  S.clearResponseCache();
  const ids = [];
  function readAll(after, n) {
    return S.listingPage(['a', 'gone', 'c'], { sort: 'featured', after: after }).then(function (page) {
      page.products.forEach(function (p) { ids.push(p.handle); });
      ok(page.clientSort === true, 'several collections: any sort other than the stores’ own is done on the page');
      if (page.hasMore && n < 10) return readAll(page.endCursor, n + 1);
      return page;
    });
  }
  return readAll(null, 0).then(function (last) {
    eq(ids, ['a1', 'a2', 'a3', 'c4', 'a2'], 'every collection in turn, every page of each (repeats are dropped by the page)');
    eq(last.hasMore, false, 'and then the listing ends');
    ok(asked.indexOf('gone:-') !== -1, 'a collection the store removed is passed over');
    eq(asked.filter(function (x) { return x === 'a:-'; }).length, 1, 'no collection is read from the start twice');
    return S.listingPage(['a'], { sort: 'featured' });
  }).then(function (one) {
    eq(one.products.map(function (p) { return p.handle; }), ['a1', 'a2'], 'one collection: just that collection');
    S.__internal.resetTransport();
    S.clearResponseCache();
  });
}

/* ------------------------------------------- revalidation (stubbed vendor) */

function jsonRes(body, status) {
  return Promise.resolve({
    status: status || 200,
    json: () => Promise.resolve(body)
  });
}

function gqlResponse(data) { return jsonRes({ data }); }

/** Answer like the vendor: feed URLs get feed bodies, everything else the
 *  Storefront API shape. Cart re-checks read /products/{handle}.js - the
 *  same read the app makes before money moves. */
function vendorStub(routes) {
  return function (url) {
    for (const prefix of Object.keys(routes)) {
      if (String(url).indexOf(prefix) === 0) return routes[prefix](String(url));
    }
    throw new Error('unexpected fetch in test: ' + url);
  };
}

// The vendor raised 1 kg to ₹120.00 and sold out of 3 kg since the snapshot.
const movedAjax = {
  id: 7, handle: 'wormer', title: 'Wormer', vendor: 'Acme', type: 'Pharmacy',
  variants: [
    { id: 71, title: '1 kg', option1: '1 kg', price: 12000, available: true },
    { id: 72, title: '3 kg', option1: '3 kg', price: 30000, compare_at_price: 35000, available: false }
  ]
};

S.clearCart();
S.add(full, full.variants[0], 1);
S.add(Object.assign({}, full, { variants: [Object.assign({}, full.variants[1], { available: true })] }),
  Object.assign({}, full.variants[1], { available: true }), 1);

S.__internal.setFetch(vendorStub({ '/pl-api/products/wormer.js': () => jsonRes(movedAjax) }));

S.revalidateCart().then((r) => {
  const types = r.changes.map((c) => c.type).sort();
  eq(types, ['price', 'stock'], 'revalidate reports the price move and the stock-out');
  const priceChange = r.changes.filter((c) => c.type === 'price')[0];
  eq(priceChange.from, 11719, 'price change reports the old paise');
  eq(priceChange.to, 12000, 'price change reports the new paise');
  eq(r.lines[0].pricePaise, 12000, 'line snapshot updated to the live price');
  eq(r.lines[0].previousPricePaise, 11719, 'previous price kept so the cart can say so');
  eq(r.lines[1].available, false, 'sold-out line marked, not deleted');

  // Vendor removed the product entirely: their feed answers 404.
  S.__internal.setFetch(vendorStub({ '/pl-api/products/wormer.js': () => jsonRes({}, 404) }));
  return S.revalidateCart();
}).then((r) => {
  eq(r.changes.filter((c) => c.type === 'gone').length, 1,
    'a removed product reports gone once (already-unavailable lines stay quiet)');

  // Vendor unreachable: snapshots stand, nothing invented.
  S.__internal.setFetch(() => Promise.reject(new Error('offline')));
  return S.revalidateCart();
}).then((r) => {
  eq(r.changes.length, 0, 'an unreachable vendor changes nothing');

  /* ------------------------------------------------- checkout + receipts */

  S.clearCart();
  S.add(full, full.variants[0], 2);

  // The hand-off is a synchronous redirect to the vendor's cart permalink:
  // no API round-trip, so pressing PAY is instant.
  const handoff = S.beginCheckout(S.cart().lines, { fromCart: true });
  ok(handoff && typeof handoff.then !== 'function', 'beginCheckout is synchronous - no waiting on anyone');
  ok(handoff.url.indexOf('https://www.pets-lifestyle.com/cart/71:2?') === 0,
    'and builds the permalink from the cart');
  ok(handoff.url.indexOf('attributes%5Bsource%5D=RRT%20website') !== -1
     || handoff.url.indexOf('attributes[source]=RRT+website') !== -1
     || handoff.url.indexOf('attributes%5Bsource%5D=RRT+website') !== -1,
    'with attribution intact');
  ok(/rrt_ref%5D=RRT-|rrt_ref\]=RRT-/.test(handoff.url), 'and the order reference on the cart');
  eq(S.receipts()[0].status, 'handed', 'the receipt records the hand-off itself');
  eq(S.receipts()[0].subtotalPaise, 23438, 'receipt keeps the item subtotal shown');
  eq(S.cart().count, 2, 'the bag is never cleared behind the buyer\u2019s back');
  eq(S.orderStatusUrl(S.receipts()[0]), 'https://www.pets-lifestyle.com/account',
    'order status falls back to the vendor account page');
  ok(!('pendingCheckout' in S) && !('resolvePendingCheckout' in S),
    'nobody gets interrogated about how checkout went');

  S.beginCheckout(S.cart().lines, { fromCart: true });
  eq(S.receipts().length, 2, 'every hand-off keeps its own receipt');

  S.deleteMyData();
  eq(S.cart().count, 0, 'delete-my-data clears the cart');
  eq(S.receipts().length, 0, 'delete-my-data clears receipts');
  eq(S.saved().length, 0, 'delete-my-data clears saved items');

  /* --------------------------------------------- catalogue transport
   * Regression: reading the whole range through collection(handle:"all")
   * shipped an EMPTY landing grid in production (19 Sep 2026) - through
   * the Storefront API that handle resolves to the merchant's own "all"
   * collection, not Shopify's virtual everything-collection. The catalogue
   * must therefore use the top-level products connection. */
  var captured = [];
  var feedReads = [];
  // Everything the store lists, its Rs 1 and Rs 10 listings too (Vivaldis'
  // were missing from the API's whole-catalogue read in 2.23.2).
  var landingFeed = [
    { id: 900, handle: 'ten-percent-off', title: '10% off on First Food Order', vendor: 'Supertails',
      variants: [{ id: 9001, title: 'Default Title', price: '0.01', available: false }] },
    { id: 901, handle: 'vivaldis-one', title: 'Vivaldis One Rupee', vendor: 'Vivaldis',
      variants: [{ id: 9011, title: 'Default Title', price: '1.00', available: true }] },
    { id: 902, handle: 'vivaldis-ten', title: 'Vivaldis Ten Rupees', vendor: 'Vivaldis',
      variants: [{ id: 9021, title: 'Default Title', price: '10.00', available: true }] }
  ];
  S.__internal.setFetch(function (url, init) {
    if (!init || !init.body) {
      feedReads.push(String(url));
      return jsonRes({ products: landingFeed });
    }
    captured.push(JSON.parse(init.body));
    // This store keeps no "all" collection on the API (most do not): its landing is the feed.
    var asked = JSON.parse(init.body);
    return gqlResponse({
      products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [tileNode] },
      collection: asked.variables && asked.variables.handle === 'all' ? null
        : { products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [tileNode] } }
    });
  });
  S.clearResponseCache();
  S.__internal.resetTransport();
  return S.collectionPage('all', { sort: 'featured' }).then(function (page) {
    ok(feedReads.some(function (u) {
      return u.indexOf('/pl-api/collections/all/products.json') === 0 &&
        u.indexOf('limit=24') !== -1 && u.indexOf('page=1') !== -1;
    }), 'the landing in the store\u2019s own order reads its "all" feed, as the app (24 a page)');
    ok(captured.length === 1 && captured[0].query.indexOf('collection(handle') !== -1,
      'after asking the API once whether the store keeps an "all" collection (it does not)');
    eq(page.products.map(function (p) { return p.cheapestVariant.pricePaise; }), [1, 100, 1000],
      'Rs 0.01, Rs 1 and Rs 10 listings are on it');
    eq(S.money(page.products[0].cheapestVariant.pricePaise), '\u20b90.01', 'Rs 0.01 is shown as such');
    eq(S.visibleProducts(page.products, { sort: 'featured' }).length, 3, 'and all three are listed, sold out too');
    eq(page.endCursor, 'fp:2', 'it pages by feed cursor');
    eq(page.clientSort, false, 'with the API healthy, a new order reloads through the API');
    return S.collectionPage('all', { sort: 'newest' });
  }).then(function () {
    var q = captured[captured.length - 1];
    ok(q.query.indexOf('products(first:') !== -1 && q.query.indexOf('collection(handle') === -1,
      'another order reads the top-level products connection, never a collection handle');
    ok(q.variables.sortKey === 'CREATED_AT' && q.variables.reverse === true,
      'catalogue newest maps to CREATED_AT reversed');
    // The landing's feed failing: the API stands in for its first page; a
    // later feed page failing is an error to retry, never another order.
    S.__internal.setFetch(function (url, init) {
      if (!init || !init.body) return jsonRes({}, 503);
      return gqlResponse({ products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [tileNode] } });
    });
    S.clearResponseCache();
    return S.collectionPage('all', { sort: 'featured' });
  }).then(function (page) {
    eq(page.products.length, 1, 'feed down on the first page: the API stands in');
    return S.collectionPage('all', { sort: 'featured', after: 'fp:3' }).then(function () { return 'loaded'; },
      function () { return 'failed'; });
  }).then(function (outcome) {
    eq(outcome, 'failed', 'a later feed page failing fails that page');
    S.__internal.setFetch(function (url, init) {
      captured.push(JSON.parse(init.body));
      return gqlResponse({
        products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [tileNode] },
        collection: { products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [tileNode] } }
      });
    });
    S.clearResponseCache();
    return S.collectionPage('dog-treats', { sort: 'featured' });
  }).then(function () {
    var q = captured[captured.length - 1];
    ok(q.query.indexOf('collection(handle') !== -1,
      'a real aisle still reads its collection');
    ok(q.variables.sortKey === 'COLLECTION_DEFAULT',
      'aisle featured order is the vendor\u2019s own collection order');
  });
}).then(function () {

  /* -------------------------------------- feed fallback (app's endpoints)
   * When the Storefront API errors - or answers the catalogue with an
   * empty page while the live store lists thousands of products - the shop
   * switches to the vendor's own storefront feeds through the same-origin
   * /pl-api proxy: the byte-identical endpoints the app reads. If
   * pets-lifestyle.com shows it, the shop shows it. */

  var urls = [];
  var feedItem = {
    id: 7, handle: 'wormer', title: 'Wormer', vendor: 'Acme',
    variants: [{ id: 71, title: 'Default Title', price: '158.00', available: true }]
  };
  S.__internal.resetTransport();
  S.clearResponseCache();
  S.__internal.setFetch(function (url) {
    urls.push(String(url));
    if (String(url).indexOf('/pl-api/collections/') === 0) {
      return jsonRes({ products: [feedItem] });
    }
    // The API answers, but with nothing in it.
    return gqlResponse({
      products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
      collection: { products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } }
    });
  });

  eq(S.__internal.transport(), 'sf', 'the API answers first');
  return S.collectionPage('dog-treats', { sort: 'featured' }).then(function (page) {
    eq(page.products.length, 1, 'an empty API aisle falls through to the vendor feed');
    eq(page.products[0].cheapestVariant.pricePaise, 15800, 'feed tile priced from the decimal string');
    ok(page.clientSort, 'feed pages sort on the client');
    eq(S.__internal.transport(), 'feeds', 'and the feeds keep the session');
    urls.length = 0;
    return S.collectionPage('all', { sort: 'featured' });
  }).then(function (page) {
    ok(urls.length === 1 && urls[0].indexOf('/pl-api/collections/all/products.json') === 0 &&
      urls[0].indexOf('limit=24') !== -1 && urls[0].indexOf('page=1') !== -1,
      'catalogue feed read is the app\u2019s: 24 a page');
    ok(page.clientSort, 'with the API down, the landing\u2019s pages sort on the page');
    eq(page.endCursor, 'fp:2', 'feed catalogue pages by feed cursor');

    urls.length = 0;
    return S.collectionPage('all', { after: 'fp:2' });
  }).then(function () {
    ok(urls.length === 1 && urls[0].indexOf('page=2') !== -1 &&
      urls[0].indexOf('/pl-api/') === 0,
      'the feed cursor continues on the feed, no API retry');

    urls.length = 0;
    S.clearResponseCache(); // read above already: ask the feed again
    return S.collectionPage('dog-treats', {});
  }).then(function (page) {
    ok(urls[0].indexOf('/pl-api/collections/dog-treats/products.json') === 0 &&
      urls[0].indexOf('limit=250') !== -1,
      'an aisle on feeds loads whole, like the app\u2019s sort');
    eq(page.hasMore, false, 'a whole aisle has no more pages');

    // A removed aisle is an empty shelf, not an error page.
    S.__internal.setFetch(function () { return jsonRes({}, 404); });
    return S.collectionPage('gone-aisle', {});
  }).then(function (page) {
    ok(page.missing, 'a 404 feed marks the aisle missing');

    // Search-as-you-type is the vendor's own suggest.json, app parameters.
    urls.length = 0;
    S.__internal.setFetch(function (url) {
      urls.push(String(url));
      return jsonRes({ resources: { results: {
        products: [{ id: 5, handle: 'gravy', title: 'Gravy', price_min: '70.00', available: true }],
        collections: [{ handle: 'jerhigh', title: 'JerHigh' }]
      } } });
    });
    S.clearResponseCache();
    return S.suggest('gravy');
  }).then(function (r) {
    ok(urls[0].indexOf('/pl-api/search/suggest.json') === 0 &&
      urls[0].indexOf('resources%5Blimit%5D=10') !== -1 &&
      urls[0].indexOf('unavailable_products%5D=last') !== -1,
      'suggest is the vendor\u2019s suggest.json with the app\u2019s parameters');
    eq(r.products[0].cheapestVariant.pricePaise, 7000, 'suggested product priced');
    eq(r.collections[0].handle, 'jerhigh', 'matching collections offered');
    S.__internal.resetTransport();
  });
}).then(deliveryQuoteTests).then(hubPreviewTests).then(brandPageTests).then(vegTileTests).then(simpleShopTests).then(filtersTests).then(activeVendorTests).then(function () {
  console.log(`\n${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}).catch((e) => {
  console.error('  FAIL  unhandled: ' + (e && e.stack || e));
  process.exit(1);
});
