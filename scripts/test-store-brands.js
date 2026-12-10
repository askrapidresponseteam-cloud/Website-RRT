#!/usr/bin/env node
/**
 * The brand a shop product shows (owner, 10 Dec 2026: "stores and names are not matching"):
 * Paws & Tails puts its own name in every product's brand field, so every tile read
 * "PAWS & TAILS". assets/rrt-shop.js displayBrand() must answer every case in
 * shared/store-brands-cases.json (the app's test/store_brands_test.dart checks the same cases).
 * Run: node scripts/test-store-brands.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'rrt-shop.js'), 'utf8');
const a = src.indexOf('var STORE_BRANDS ='), b = src.indexOf('/** Attach the app\'s derived accessors');
if (a < 0 || b < a) { console.log('FAIL displayBrand not found in rrt-shop.js'); process.exit(1); }
const displayBrand = new Function(src.slice(a, b).replace('/* /rr:store-brands */', '') + '; return displayBrand;')();
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'shared', 'store-brands-cases.json'), 'utf8')).cases;
let failed = 0;
for (const c of cases) {
  const got = displayBrand(c.vendor, c.title, c.store, c.storeId);
  const ok = got === c.brand;
  if (!ok) failed++;
  console.log((ok ? 'ok   ' : 'FAIL ') + c.store + ' | ' + JSON.stringify(c.vendor) + ' | ' + c.title.slice(0, 50) + ' -> ' + JSON.stringify(got) + (ok ? '' : ' (want ' + JSON.stringify(c.brand) + ')'));
}
console.log(failed ? failed + ' brand case(s) FAILED' : 'store brands: all ' + cases.length + ' cases pass');
process.exit(failed ? 1 : 0);
