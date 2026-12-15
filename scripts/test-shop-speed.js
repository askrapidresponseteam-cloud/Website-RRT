#!/usr/bin/env node
/**
 * Shop speed: "In stock only" (and the simplified display, which never shows sold out) is asked
 * of the store, so a sorted listing never walks hundreds of sold-out items on the phone (price
 * low starts with 1 paisa samples, all sold out: the shop once read 30 pages to show nothing).
 *   - the whole catalogue: the store's search syntax, available_for_sale:true;
 *   - a collection: the store's own availability filter;
 *   - the landing in the store's order with in stock only: through the API (filtered), not
 *     the feed (which cannot filter);
 *   - without in stock only nothing changes (the landing still reads the feed).
 *
 * Run: node scripts/test-shop-speed.js
 */
'use strict';
const path = require('path');

globalThis.RRT_SHOP_VENDOR = 'supertails';
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'assets', 'rrt-store-vendors.js'));
require(path.join(__dirname, '..', 'assets', 'rrt-shop.js'));
const S = globalThis.RRTShop;
S.__internal.setSleep(() => Promise.resolve());

let failed = 0;
let passed = 0;
function ok(c, m) { if (c) { passed++; } else { failed++; console.log('  FAIL  ' + m); } }

function tile(id, avail) {
  return {
    id: 'gid://shopify/Product/' + id, handle: 'item-' + id, title: 'Item ' + id, vendor: 'Brand',
    productType: 'Food', availableForSale: avail !== false, featuredImage: null, publishedAt: null, tags: [],
    priceRange: { minVariantPrice: { amount: '100.0' }, maxVariantPrice: { amount: '100.0' } },
    compareAtPriceRange: { maxVariantPrice: { amount: '0.0' } },
  };
}
function answer(body) {
  return Promise.resolve({ status: 200, headers: { get: () => null }, json: () => Promise.resolve(body) });
}
let calls = [];
let noAllCollection = false;
function setup() {
  calls = [];
  if (S.__internal.resetTransport) S.__internal.resetTransport();
  S.clearResponseCache();
  S.__internal.setFetch((url, init) => {
    const u = String(url);
    if (u.indexOf('graphql.json') !== -1) {
      const body = JSON.parse(init.body);
      calls.push({ kind: 'api', query: body.query, vars: body.variables });
      const nodes = [tile(1), tile(2)];
      const conn = { pageInfo: { hasNextPage: true, endCursor: 'c1' }, nodes: nodes, filters: [] };
      if (/collection\(handle/.test(body.query)) {
        if (noAllCollection && body.variables.handle === 'all') return answer({ data: { collection: null } });
        return answer({ data: { collection: { products: conn } } });
      }
      return answer({ data: { products: conn } });
    }
    calls.push({ kind: 'feed', url: u });
    return answer({ products: [{ id: 9, title: 'Feed item', handle: 'feed-item', vendor: 'B', product_type: 'Food', tags: [],
      variants: [{ id: 90, title: 'Default Title', option1: 'Default Title', price: '100.00', available: true }], images: [],
      options: [{ name: 'Title', position: 1, values: ['Default Title'] }] }] });
  });
}

(async () => {
  // 1. The whole catalogue, price low, in stock only: one API call with the store's filter.
  setup();
  let page = await S.collectionPage('all', { sort: 'priceLow', inStock: true });
  ok(calls.length === 1 && calls[0].kind === 'api', 'one API call (got ' + JSON.stringify(calls.map((c) => c.kind)) + ')');
  ok(calls[0].vars.query === 'available_for_sale:true', 'asks the store for in-stock items (a store without placeholder rules: nothing else added) (query ' + calls[0].vars.query + ')');
  ok(calls[0].vars.sortKey === 'PRICE' && calls[0].vars.reverse === false, 'sorted by the store, price low');
  ok(page.serverInStock === true && page.clientSort === false, 'the page says the store filtered and sorted it');

  // 2. A collection, in stock only: the store's availability filter.
  setup();
  page = await S.collectionPage('dog-food', { sort: 'priceLow', inStock: true });
  ok(calls[0].kind === 'api' && JSON.stringify(calls[0].vars.filters) === '[{"available":true}]', 'collection: filters [{available:true}] (got ' + JSON.stringify(calls[0].vars.filters) + ')');
  ok(page.serverInStock === true, 'collection page says the store filtered it');

  // 3. The landing in the store's own order: the store's own "all" collection through the API
  //    (a small, fast page), with the store's availability filter when in stock only.
  setup();
  page = await S.collectionPage('all', { sort: 'featured', inStock: true });
  ok(calls.length === 1 && calls[0].kind === 'api' && /collection\(handle/.test(calls[0].query) && JSON.stringify(calls[0].vars.filters) === '[{"available":true}]',
    'landing + in stock: the store\'s "all" collection, filtered by the store');
  ok(page.serverInStock === true, 'and the page says the store filtered it');
  setup();
  page = await S.collectionPage('all', { sort: 'featured' });
  ok(calls.length === 1 && calls[0].kind === 'api' && calls[0].vars.handle === 'all' && calls[0].vars.filters == null, 'landing: the "all" collection through the API, one small read');
  ok(page.products.length === 2 && page.endCursor === 'c1', 'with its products and cursor');
  await S.collectionPage('all', { sort: 'featured', after: 'c1' });
  ok(calls.length === 2 && calls[1].kind === 'api' && /collection\(handle/.test(calls[1].query) && calls[1].vars.after === 'c1', 'the next page goes on in the same collection');

  // 4. A store without an "all" collection on the API: the feed, as before (asked once).
  setup(); noAllCollection = true;
  page = await S.collectionPage('all', { sort: 'featured' });
  ok(calls.length === 2 && calls[1].kind === 'feed' && page.products.length === 1, 'no "all" collection: the feed');
  ok(!page.serverInStock, 'and it is not marked as filtered');
  await S.collectionPage('all', { sort: 'featured' });
  ok(calls.filter((c) => c.kind === 'api').length === 1, 'the missing collection is asked for once, not on every page');
  page = await S.collectionPage('all', { sort: 'featured', inStock: true });
  ok(calls[calls.length - 1].kind === 'api' && calls[calls.length - 1].vars.query === 'available_for_sale:true', 'there, in stock only goes to the catalogue search');
  noAllCollection = false;
  setup();
  page = await S.collectionPage('all', { sort: 'priceLow' });
  ok(calls[0].vars.query == null, 'sorted without in stock: no filter sent');
  setup();
  page = await S.collectionPage('dog-food', { sort: 'priceLow' });
  ok(calls[0].vars.filters == null, 'collection without in stock: no filter sent');

  // 5. Filtered and unfiltered pages are cached apart (switching never shows the other list).
  setup();
  await S.collectionPage('dog-food', { sort: 'priceHigh', inStock: true });
  await S.collectionPage('dog-food', { sort: 'priceHigh' });
  ok(calls.length === 2, 'in stock and all are two listings, never one cached answer (calls ' + calls.length + ')');

  // 6. Several collections (the simplified display): each asked in stock.
  setup();
  page = await S.listingPage(['dog-food', 'dog-treats'], { sort: 'featured', inStock: true });
  ok(calls[0].kind === 'api' && JSON.stringify(calls[0].vars.filters) === '[{"available":true}]' && page.serverInStock === true, 'simplified display: in stock asked of the store');

  console.log(failed ? 'shop speed: ' + failed + ' FAILED, ' + passed + ' passed' : 'shop speed: ' + passed + ' passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
