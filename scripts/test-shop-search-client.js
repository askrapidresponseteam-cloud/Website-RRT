#!/usr/bin/env node
/* Store search never loops, never hangs and falls back once (owner's fix, 29 Dec 2026).
 * Run: node scripts/test-shop-search-client.js */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
function client(vendor, request, fast = false) {
  const w = { RRT_SHOP_VENDOR: vendor, URLSearchParams, AbortController, clearTimeout,
    setTimeout: fast ? (fn, ms) => setTimeout(fn, ms / 100) : setTimeout };
  w.window = w;
  for (const name of ['rrt-store-vendors', 'rrt-shop']) {
    const file = name === 'rrt-shop' && process.argv[2] || path.join(__dirname, '../assets/', name + '.js');
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), w);
  }
  const s = w.RRTShop;
  assert.equal(s.vendor.key, vendor);
  s.__internal.setSleep(() => Promise.resolve());
  s.__internal.setFetch(request);
  return s;
}
const response = (data, status = 200) => Promise.resolve({status, json: async () => ({data})});
const kind = init => !init.body ? 'feed' : /RrtSearch/.test(init.body) ? 'search' : 'predict';
async function check(vendor) {
  for (const method of ['searchAll', 'suggest']) {
    const calls = [];
    const s = client(vendor, (_, init) => {
      calls.push(kind(init));
      // Cut off a recursive implementation without flooding the host or the test process.
      if (calls.length > 9) return response({search:{nodes:[]}, predictiveSearch:{products:[]}});
      return response(null, 403);
    });
    if (method === 'searchAll') await assert.rejects(s.searchAll('ichmune'));
    else assert.equal((await s.suggest('ichmune')).products.length, 0);
    console.log(vendor, method, calls.join(' > '));
    assert.equal(calls.length, new Set(calls).size);
    assert.ok(calls.includes('predict'));
  }
}
(async () => {
  for (const v of ['supertails', 'pawsandtails']) {
    await check(v);
    let aborted = 0;
    const s = client(v, (_, init) => Promise.resolve({
      status: 200, json: () => new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => { aborted++; reject(init.signal.reason); });
      })
    }), true);
    const guard = setTimeout(() => { throw Error('Stalled body never cancelled'); }, 2400);
    await assert.rejects(s.searchAll('ichmune'));
    clearTimeout(guard);
    assert.ok(aborted >= 2);
    console.log(v, 'aborted stalled bodies', aborted);
    const calls = [];
    const fallback = client(v, (_, init) => {
      calls.push(kind(init));
      if (kind(init) !== 'predict') return response(null, 403);
      return response({predictiveSearch:{products:[{
        id:'gid://shopify/Product/42', handle:'ichmune', title:'Ichmune', availableForSale:true,
        priceRange:{minVariantPrice:{amount:'100'}, maxVariantPrice:{amount:'100'}}
      }]}});
    });
    assert.equal((await fallback.searchAll('ichmune')).products[0].title, 'Ichmune');
    calls.length = 0;
    await assert.rejects(fallback.searchAll('ichmune', {after:'next'}));
    assert.deepEqual(calls, ['search']);
  }
})().catch(e => {console.error(e); process.exitCode = 1;});
process.on('exit', (c) => { if (!c) console.log('ok   shop search client: all passed'); });
