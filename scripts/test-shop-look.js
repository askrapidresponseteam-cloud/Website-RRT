#!/usr/bin/env node
/**
 * The shop pages wear the "Rapid Response Shop" design (Dec 2026): chrome.dark_header /
 * dark_shopbar / dark_footer, assets/rr-shop-dark.css, the menu, the bag and "A closer
 * look" as dialogs (assets/shop-ui.js).
 *
 * Without a browser: each shop page has the design's top bar (menu, The shop, the paw,
 * Saved, Bag with its count), the framed column with the breadcrumb, the footer and the
 * dark stylesheet; the front page has the design's sections in the design's order.
 * In a real browser, at 22 widths from 280 to 1920 px, with the menu, the bag and "A
 * closer look" open as well: nothing past the edge, nothing cut, no sideways scroll, the
 * top bar's items never overlap and their words never wrap. Then: a card opens "A closer
 * look" at once, + adds a one-size product, the bag shows it and changes amounts, the
 * menu holds the design's four places and Get the app goes to the phone's own store.
 *
 * Run: node scripts/test-shop-look.js   (the browser part skips without Playwright)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
for (const f of ['shop.html', 'product.html', 'cart.html', 'saved.html', 'track.html']) {
  const s = fs.readFileSync(path.join(WEB, f), 'utf8');
  const hdr = (/<!-- rr:header -->([\s\S]*?)<!-- \/rr:header -->/.exec(s) || [])[1] || '';
  ok(/class="menu-button"/.test(hdr) && /<span class="shop-name">The shop<\/span>/.test(hdr) && /<b>rapid<small>RESPONSE<\/small><\/b>/.test(hdr)
    && /class="saved-button" href="\/shop\/saved"/.test(hdr) && /id="bag-button" href="\/shop\/cart"/.test(hdr) && /id="bagCount"/.test(hdr)
    && /<div class="shell">/.test(s) && /<nav class="crumb"/.test(s) && /<footer class="footer">/.test(s) && /\/assets\/rr-shop-dark\.css/.test(s)
    && /class="rr-dark"/.test(s) && !/class="rr-tabs"/.test(s) && !/rr-home\.css/.test(s),
    f + ': the design’s top bar (menu, The shop, paw, Saved, Bag), breadcrumb column, footer and stylesheet');
}
{
  const s = fs.readFileSync(path.join(WEB, 'shop.html'), 'utf8');
  // The whole page as the owner's reference (19 Dec 2026: "i need the whole acme range html theme
  // applied"): the pet guide box, the title (RRT, the shelf, its count), the copy, the one FILTER
  // button with its panel of columns, the shelves, then the foot (the app, the link columns, the
  // seller's handover). No welcome poster before the products.
  const order = ['class="ac-guide"', 'class="ac-title"', 'id="pageCopy"', 'id="acFilter"', 'id="acPop"', 'id="shelfBar"', 'id="sort"', 'id="grid"', 'class="ac-foot"', 'class="care-banner', 'class="ac-cols"', 'id="seller"', 'class="footer"'].map((k) => s.indexOf(k));
  ok(order.every((i, n) => i > 0 && (n === 0 || i > order[n - 1])) && !s.includes('id="shopHero"') && s.includes('A neighbour.<br>A little help. A lot of good.')
    && s.includes('id="pageTitle">The shelves<') && s.includes('A clear, simple handover.') && (s.match(/class="ac-gtab"/g) || []).length === 4,
    'the front page in the reference\u2019s order: guide, title, copy, FILTER and its panel, the shelves, then the foot; no poster first');
  const css = fs.readFileSync(path.join(WEB, 'assets', 'rr-shop-dark.css'), 'utf8');
  ok(/--dk-bg:#050a0e/.test(css) && /--dk-blue:#d7e6fa/.test(css) && /font-family:Marcellus/.test(css) && /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/.test(css)
    && fs.existsSync(path.join(WEB, 'assets', 'fonts', 'home-marcellus.f4adbf35.woff2')) && fs.existsSync(path.join(WEB, 'assets', 'home', 'everyday-good.8333dcdb.webp')),
    'the design’s palette, Marcellus, its four-column shelves, and its photo and font files');
  ok(!new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']').test(css + s), 'no long dashes');
}
// The shop as plates (owner, 18 Dec 2026): pure white ground (white theme) with edged white plates,
// each photo multiplied into a sand tile that is its own blend group, the bag as boxed lines
// with a cross in the corner, linked after the white theme on every shop page.
{
  const css = fs.readFileSync(path.join(WEB, 'assets', 'rr-shop-plates.css'), 'utf8');
  const pages = ['shop.html', 'product.html', 'cart.html', 'saved.html', 'track.html'].map((f) => fs.readFileSync(path.join(WEB, f), 'utf8'));
  ok(pages.every((s) => s.indexOf('/assets/rr-shop-plates.css') > s.indexOf('/assets/rr-light.css') && s.indexOf('/assets/rr-light.css') > 0),
    'every shop page links the plates stylesheet after the white theme');
  ok(/--pl-ground:var\(--dk-bg\)/.test(css) && /--pl-tile:var\(--dk-paper\)/.test(css) && /--pl-ink:var\(--dk-ink\)/.test(css) && /mix-blend-mode:multiply/.test(css)
    && !/#e7e0d8/.test(css) && !/isolation:isolate/.test(css) && !new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']').test(css),
    'the site\u2019s own colours (every --pl-* token is a site --dk-* one, no sand), photos blended into an opaque tile with no per-tile layer, no long dashes');
  const ui = fs.readFileSync(path.join(WEB, 'assets', 'shop-ui.js'), 'utf8');
  ok(/class="bag-shot"/.test(ui) && /class="bag-line-total"/.test(ui) && /class="remove" data-remove="[^"]*" aria-label="Remove ' \+ esc\(l\.title\) \+ '">' \+ icon\('close'\)/.test(ui.replace(/\s+/g, ' ').replace(/' \+ l\.variantId \+ '/, '')) || /class="remove" data-remove="' \+ l\.variantId \+ '" aria-label="Remove ' \+ esc\(l\.title\) \+ '">' \+ icon\('close'\)/.test(ui),
    'a bag line: the photo on its tile, the line total, and a cross that says what it removes');
}
function playwright() {
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } }
  return null;
}
const PW = playwright();
if (!PW) { console.log('shop look: browser part skipped (no Playwright)'); process.exit(failed ? 1 : 0); }
const PORT = 18100 + Math.floor(Math.random() * 800); const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' }); process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const amt = (a) => ({ amount: a });
function node(id, sizes) {
  const vs = sizes ? ['1kg', '3kg'] : ['Default Title'];
  return { id: 'gid://shopify/Product/' + id, handle: 'p' + id, title: 'Drools Chicken and Egg Adult Dog Dry Food ' + id, vendor: 'Drools', productType: 'Dog Food', availableForSale: true,
    publishedAt: '2026-01-01T00:00:00Z', featuredImage: null, tags: ['Dog'], priceRange: { minVariantPrice: amt('250.00'), maxVariantPrice: amt(sizes ? '650.00' : '250.00') },
    compareAtPriceRange: { maxVariantPrice: amt('300.00') },
    variants: { nodes: vs.map((t, i) => ({ id: 'gid://shopify/ProductVariant/' + (id * 10 + i), title: t, availableForSale: true, price: amt(i ? '650.00' : '250.00'), compareAtPrice: amt(i ? '700.00' : '300.00'),
      selectedOptions: [{ name: sizes ? 'Size' : 'Title', value: t }], image: null, quantityRule: { minimum: 1, maximum: null, increment: 1 } })) },
    images: { nodes: [] }, options: [{ name: sizes ? 'Size' : 'Title', values: vs }], descriptionHtml: '<p>Good food.</p>' };
}
const MEASURE = () => {
  const W = document.documentElement.clientWidth, bad = [];
  const scope = document.querySelector('dialog[open]') || document.body;
  scope.querySelectorAll('*').forEach((el) => {
    if (el.closest('.sr,.skip,.rr-icons,[hidden],svg')) return;
    if (scope === document.body && el.closest('dialog')) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const name = el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : '');
    const inScroller = el.closest('.tabs,.bag-items,.sugg,.ac-ticker');
    if (!inScroller && (r.right > W + 0.5 || r.left < -0.5)) bad.push('past the edge: ' + name);
    if (!el.children.length && cs.overflow !== 'visible' && el.scrollWidth > el.clientWidth + 1 && !/^(SELECT|INPUT)$/.test(el.tagName)) bad.push('cut: ' + name);
    const p = el.parentElement;
    if (p && !el.children.length && el.textContent.trim() && !inScroller) {
      const pr = p.getBoundingClientRect();
      if (getComputedStyle(p).overflow !== 'visible' && (r.right > pr.right + 1 || r.bottom > pr.bottom + 1)) bad.push('cut by its box: ' + name);
    }
  });
  const hdr = ['.menu-button', '.shop-name', '.header .brand', '.saved-button', '#bag-button'].map((s) => document.querySelector(s)).filter((e) => e && getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect());
  for (let i = 1; i < hdr.length; i++) if (hdr[i].left < hdr[i - 1].right - 0.5) bad.push('top bar overlaps');
  const tw = document.createTreeWalker(document.querySelector('.header'), NodeFilter.SHOW_TEXT); let t;
  while ((t = tw.nextNode())) { if (!t.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(t); if (new Set([...rg.getClientRects()].map((x) => Math.round(x.top))).size > 1) bad.push('top bar words wrap: ' + t.textContent.trim()); }
  return { side: document.documentElement.scrollWidth > W, bad: [...new Set(bad)].slice(0, 5) };
};
(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/shop'); break; } catch (e) { await sleep(100); } }
  let b; try { b = await PW.chromium.launch(); } catch (e) { console.log('shop look: browser part skipped (no browser for Playwright)'); process.exit(failed ? 1 : 0); }
  async function open(w, h, url, ua) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, userAgent: ua, hasTouch: w < 800 });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => { failed++; console.log('FAIL page error at ' + w + ' px: ' + e.message); });
    await p.addInitScript(() => { try { localStorage.setItem('rrt_store_vendor', 'supertails'); localStorage.setItem('rrt_store_cart_v2', JSON.stringify([{ variant_id: 1010, product_id: 101, handle: 'p101', title: 'Drools Chicken and Egg Adult Dog Dry Food 101', variant_title: '1kg', price: 25000, image: null, qty: 2, available: true }])); } catch (e) { /* private */ } });
    await p.route('**/*', async (route) => {
      const u = route.request().url();
      if (u.includes('graphql.json')) {
        const body = JSON.parse(route.request().postData() || '{}'); const q = String(body.query || ''); const v = body.variables || {};
        if (/product\(handle/.test(q)) { const id = Number(String(v.handle).slice(1)); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { product: node(id, id % 2 === 0) } }) }); }
        const pg = v.after ? Number(String(v.after).slice(1)) : 1;
        const products = { pageInfo: { hasNextPage: pg < 2, endCursor: 'c' + (pg + 1) }, nodes: Array.from({ length: 24 }, (_, i) => node(pg * 100 + i, i % 2 === 0)), filters: [] };
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { products, collection: { id: 'gid://shopify/Collection/1', title: 'All', products }, search: products } }) });
      }
      if (u.startsWith(BASE + '/st-api/')) return route.fulfill({ status: 503, body: '' });
      if (u.startsWith(BASE)) return route.continue();
      return route.abort();
    });
    await p.goto(BASE + url, { waitUntil: 'load' }); await sleep(1200);
    return { p, ctx };
  }
  const report = [];
  for (const w of [280, 320, 344, 360, 375, 390, 412, 430, 480, 540, 600, 700, 760, 761, 768, 820, 912, 1024, 1050, 1280, 1440, 1920]) {
    const { p, ctx } = await open(w, 820, '/shop');
    const r = await p.evaluate(MEASURE);
    if (r.side) report.push(w + ': sideways scroll'); r.bad.forEach((x) => report.push(w + ': ' + x));
    for (const [sel, what] of [['#bag-button', 'bag'], ['.menu-button', 'menu']]) {
      await p.click(sel); await sleep(350);
      const d = await p.evaluate(MEASURE); if (d.side) report.push(w + ' ' + what + ': sideways scroll'); d.bad.forEach((x) => report.push(w + ' ' + what + ': ' + x));
      await p.keyboard.press('Escape'); await sleep(200);
    // The black box: the trail of steps is kept, and a page that cannot run for 3 s is noted
    // with what it was doing and the steps before it (the next freeze reads back exactly).
    const trail = await p.evaluate(() => JSON.parse(sessionStorage.getItem('rrt_trail') || '[]'));
    ok(trail.some((t) => / click button\.\+| click .*"\+"| click button.bag-button| click /.test(t)) && trail.some((t) => /page: /.test(t)), 'the trail keeps the steps (' + trail.slice(-3).join(' | ') + ')');
    await p.evaluate(() => { const t = Date.now(); while (Date.now() - t < 3600) { /* a frozen page */ } });
    await sleep(1600);
    const stall = await p.evaluate(() => JSON.parse(localStorage.getItem('rrt_diag') || '[]').filter((x) => x.k === 'stall').pop());
    ok(!!stall && stall.ms >= 2500 && Array.isArray(stall.trail) && stall.trail.length > 0, 'a 3.6 s freeze is noted with the steps before it (' + (stall ? stall.ms + ' ms, ' + stall.doing : 'none') + ')');
    }
    await p.click('#grid .product:nth-child(2) h3 a'); await sleep(2600);
    const d = await p.evaluate(MEASURE); d.bad.forEach((x) => report.push(w + ' closer look: ' + x));
    await ctx.close();
  }
  ok(!report.length, 'the shop at 22 widths from 280 to 1920 px, with the bag, the menu and "A closer look" open too: nothing past the edge, nothing cut, the top bar never overlaps or wraps' + (report.length ? '\n     ' + report.slice(0, 14).join('\n     ') : ''));

  {
    const { p, ctx } = await open(1280, 860, '/shop');
    await p.evaluate(() => { try { localStorage.setItem('rr-look', 'light'); } catch (e) { /* private */ } }); await p.reload({ waitUntil: 'load' }); await sleep(1400);
    const look = await p.evaluate(() => { const t0 = document.querySelector('#grid .product-picture .product-open'); if (t0 && !t0.querySelector('img')) t0.appendChild(document.createElement('img')); /* the mocked store has no photos */ const g = (s, k) => { const e = document.querySelector(s); return e ? getComputedStyle(e)[k] : ''; };
      return { ground: getComputedStyle(document.body).backgroundColor, plate: g('#grid .product', 'backgroundColor'), tile: g('#grid .product-picture', 'backgroundColor'),
        blend: g('#grid .product-picture img', 'mixBlendMode'), iso: g('#grid .product-picture', 'isolation'), title: g('#grid .product h3', 'textTransform'), font: g('#grid .product h3', 'fontFamily'),
        layout: (() => { const c = document.querySelector('#grid .product'); const h = c.querySelector('.pc-head h3'), d = c.querySelector('.pc-desc'), ph = c.querySelector('.product-picture'), b = c.querySelector('.product-bottom .atc');
          if (!h || !d || !ph || !b) return 'missing'; const R = (e) => e.getBoundingClientRect(); const cs = getComputedStyle(c), bs = getComputedStyle(b);
          const order = R(h).top < R(d).top && R(d).bottom <= R(ph).top + 1 && R(ph).bottom <= R(b).top + 1 ? 'name, brand, photo, button' : 'order off';
          const btn = b.querySelector('.atc-l').textContent.trim().toUpperCase().replace(/\s+/g, ' ') + ' | ' + (R(b.querySelector('.atc-p')).right > R(b.querySelector('.atc-l')).right ? 'price at the right' : 'price not right') + ' | ' + (Math.abs(R(b).width - (R(c).width - 56)) < 2 ? 'full width' : Math.round(R(b).width) + ' of ' + Math.round(R(c).width - 56));
          return order + ', ' + btn + ', cell edge ' + cs.borderRightWidth + ' ' + cs.borderBottomWidth + ', button edge ' + bs.borderTopWidth + ' r' + bs.borderTopLeftRadius; })(),
        head: g('#grid .product h3', 'fontSize') + ' ' + g('#grid .product h3', 'fontWeight') + ' ' + g('.atc', 'fontSize'), cols: getComputedStyle(document.getElementById('grid')).gridTemplateColumns.split(' ').length }; });
    ok(look.ground === 'rgb(255, 255, 255)' && look.plate === 'rgb(255, 255, 255)' && look.blend === 'multiply' && look.title === 'uppercase' && /^"?RR Condensed/.test(look.font)
      && /^name, brand, photo, button, ADD TO BAG \| price at the right \| full width, cell edge 1px 1px, button edge 1px r0px$/.test(look.layout) && look.head === '20px 700 13px' && look.cols === 4,
      'white theme, the reference: white, condensed capitals, hairline cells 4 across; name, brand, photo, then one full-width ADD TO BAG with the price at its right (' + JSON.stringify(look) + ')');
    if (process.env.SHOTS) { // stand-in packshots (the mocked store has no photos), then a picture of the shelves
      const putShots = () => p.evaluate(() => { const svg = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 130"><rect width="100" height="130" fill="#fff"/><rect x="22" y="10" width="56" height="110" rx="6" fill="#c8102e"/><rect x="30" y="40" width="40" height="30" fill="#fff"/></svg>');
        document.querySelectorAll('#grid .product-picture .product-open').forEach((a) => { if (a.dataset.shot) return; a.dataset.shot = '1'; if (a.closest('.product') === document.querySelector('#grid .product')) { a.querySelectorAll('img:not([src])').forEach((x) => x.remove()); return; } /* the first stays photo-less: shows the no-photo panel */ a.textContent = ''; const i = document.createElement('img'); a.appendChild(i); i.src = svg; }); });
      await putShots(); await sleep(300); await p.screenshot({ path: path.join(process.env.SHOTS, 'shop-white.png') }); await p.evaluate(() => window.scrollTo(0, document.getElementById('grid').getBoundingClientRect().top + scrollY - 60)); await sleep(300); await p.screenshot({ path: path.join(process.env.SHOTS, 'shop-white-grid.png') }); await p.click('#acFilter'); await sleep(450); await p.screenshot({ path: path.join(process.env.SHOTS, 'shop-white-filter.png') }); await p.click('#acClose'); await sleep(300); for (let k = 0; k < 6; k++) { await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, document.documentElement.scrollHeight); }); await sleep(500); } await p.evaluate(() => { const f = document.querySelector('.ac-foot'); window.scrollTo(0, f.getBoundingClientRect().top + scrollY - 200); }); await sleep(500); await p.screenshot({ path: path.join(process.env.SHOTS, 'shop-white-foot.png') }); await p.click('#bag-button'); await sleep(500); await p.screenshot({ path: path.join(process.env.SHOTS, 'shop-white-bag.png') }); await p.keyboard.press('Escape'); await sleep(300); await p.evaluate(() => window.scrollTo(0, 0));
      await p.setViewportSize({ width: 390, height: 844 }); await sleep(500); await putShots(); await sleep(300); await p.screenshot({ path: path.join(process.env.SHOTS, 'shop-white-phone.png') }); await p.evaluate(() => window.scrollTo(0, document.getElementById('grid').getBoundingClientRect().top + scrollY - 60)); await sleep(300); await p.screenshot({ path: path.join(process.env.SHOTS, 'shop-white-phone-grid.png') }); await p.setViewportSize({ width: 1280, height: 860 });
    }
    await p.evaluate(() => { try { localStorage.removeItem('rr-look'); } catch (e) { /* private */ } }); await p.reload({ waitUntil: 'load' }); await sleep(1400);
    const dk = await p.evaluate(() => ({ ground: getComputedStyle(document.body).backgroundColor, plate: getComputedStyle(document.querySelector('#grid .product')).backgroundColor, photo: getComputedStyle(document.querySelector('#grid .product-picture>.product-open')).backgroundColor,
      bar: Number(getComputedStyle(document.querySelector('.header')).zIndex), guide: Number(getComputedStyle(document.getElementById('acGuide')).zIndex) }));
    // Names of different lengths (2, 3 and 5 lines): in every row the plates are one size, tops and
    // bottoms in line, flush with the button's edges and clear of it, and no name runs into the heart.
    {
      await p.evaluate(() => { const t = document.querySelectorAll('#grid .product h3 a'); if (t[1]) t[1].textContent = 'Pedigree Pro Expert Nutrition for Large Breed Puppy (3 to 18 Months) Dog Dry Food'; if (t[2]) t[2].textContent = 'Drools Cat Litter'; if (t[3]) t[3].textContent = 'Royal Canin Maxi Puppy Dog Dry Food with a very long name that runs on and on for five lines at least'; });
      await sleep(300);
      for (const [vw, cols] of [[1280, 4], [900, 3], [390, 2]]) {
        await p.setViewportSize({ width: vw, height: 900 }); await sleep(400);
        const al = await p.evaluate((cols) => [...document.querySelectorAll('#grid .product')].slice(0, cols).map((c) => { const r = (e) => e.getBoundingClientRect(); const pl = r(c.querySelector('.product-picture>.product-open')), bt = r(c.querySelector('.product-bottom')), h = r(c.querySelector('h3')), hv = r(c.querySelector('.save')), cl = r(c);
          return { top: Math.round(pl.top), bot: Math.round(pl.bottom), w: Math.round(pl.width), hgt: Math.round(pl.height), flushL: Math.round(pl.left - bt.left), flushR: Math.round(bt.right - pl.right), gap: Math.round(bt.top - pl.bottom), heart: Math.round(hv.left - h.right), edge: Math.round(h.left - cl.left) }; }), cols);
        const same = (k) => al.every((a) => Math.abs(a[k] - al[0][k]) <= 1);
        ok(same('top') && same('bot') && same('w') && al.every((a) => Math.abs(a.w - a.hgt) <= 1 && Math.abs(a.flushL) <= 1 && Math.abs(a.flushR) <= 1 && a.gap >= 9 && a.heart >= 4 && a.edge >= 14),
          'dark theme at ' + vw + ' px: plates one size, in line, flush with the button, clear of it; names clear of the heart and the edge (' + JSON.stringify(al) + ')');
      }
      await p.setViewportSize({ width: 1280, height: 860 }); await sleep(300);
    }
    if (process.env.SHOTS) {
      const svgD = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 130"><rect width="100" height="130" fill="#fff"/><rect x="22" y="10" width="56" height="110" rx="6" fill="#c8102e"/><rect x="30" y="40" width="40" height="30" fill="#f6c343"/></svg>');
      const putD = () => p.evaluate((src) => document.querySelectorAll('#grid .product-picture>.product-open').forEach((a, n) => { if (!n) return; a.textContent = ''; const i = document.createElement('img'); i.src = src; a.appendChild(i); }), svgD);
      await sleep(400); await putD(); await sleep(300); await p.screenshot({ path: path.join(process.env.SHOTS, 'shop-dark.png') });
      await p.evaluate(() => window.scrollTo(0, document.getElementById('grid').getBoundingClientRect().top + scrollY - 60)); await sleep(300); await p.screenshot({ path: path.join(process.env.SHOTS, 'shop-dark-grid.png') });
      await p.evaluate(() => { try { localStorage.setItem('rr-look', 'light'); } catch (e) {} document.documentElement.setAttribute('data-look', 'light'); }); await sleep(300); await p.screenshot({ path: path.join(process.env.SHOTS, 'shop-white-grid2.png') });
      await p.evaluate(() => { try { localStorage.removeItem('rr-look'); } catch (e) {} document.documentElement.removeAttribute('data-look'); });
      await p.setViewportSize({ width: 390, height: 844 }); await sleep(500); await putD(); await p.evaluate(() => window.scrollTo(0, document.getElementById('grid').getBoundingClientRect().top + scrollY - 60)); await sleep(300); await p.screenshot({ path: path.join(process.env.SHOTS, 'shop-dark-phone.png') });
      await p.setViewportSize({ width: 1280, height: 860 }); await sleep(400);
    }
    ok(dk.ground === 'rgb(5, 10, 14)' && dk.plate === 'rgb(5, 10, 14)', 'dark theme: the same cells on the site\u2019s night ground (' + JSON.stringify(dk) + ')');
    // Photos are shot on white and blend with multiply: on the night ground they must sit on a light plate,
    // or every product turns near black (owner, 19 Dec 2026: "items not visible"). The bar stays above the guide.
    ok(/^rgb\((2[2-5]\d), (2[2-5]\d), (2[2-5]\d)\)$/.test(dk.photo) && dk.bar > dk.guide, 'dark theme: every photo on a light plate, and the top bar above the pet guide (' + JSON.stringify(dk) + ')');
    await ctx.close();
  }
  {
    const { p, ctx } = await open(1280, 860, '/shop');
    const card = await p.$('#grid .product:nth-child(1) h3 a');
    await card.click(); await sleep(60);
    const at = await p.evaluate(() => ({ open: !!document.querySelector('dialog.product-dialog[open]'), title: document.getElementById('qaTitle').textContent, btn: document.querySelector('.qa-add').textContent }));
    await sleep(2600);
    const after = await p.evaluate(() => ({ opts: [...document.querySelectorAll('.qa-opts select option')].map((o) => o.textContent), url: location.pathname }));
    ok(at.open && /Drools/.test(at.title) && /Loading sizes/.test(at.btn) && after.opts.length >= 2 && after.url === '/shop',
      'a card opens "A closer look" at once (photo, name, price), and its sizes fill in from the store' + (at.open ? '' : ' ' + JSON.stringify({ at, after })));
    await p.keyboard.press('Escape'); await sleep(200);
    // Already in the bag (one size): its card shows "- n +", and its + adds one more.
    await p.click('#grid .product:nth-child(2) [data-add], #grid .product:nth-child(2) .tile-step [data-step="1"]'); await sleep(2600);
    const st = await p.evaluate(() => ({ n: document.getElementById('bagCount').textContent, toast: document.getElementById('toast').textContent, dlg: !!document.querySelector('dialog[open]'),
      card: (document.querySelector('#grid .product:nth-child(2) .tile-step .atc-n') || {}).textContent }));
    ok(st.n === '3' && (/added to your bag/.test(st.toast) || st.card === '3') && !st.dlg, '+ on a one-size product puts it straight in the bag, and the card says how many (count ' + st.n + ', card ' + st.card + ', "' + st.toast + '")');
    // A product with sizes (owner, 18 Dec 2026): + puts the card's size straight in the bag,
    // nothing opens; the card turns into "- n +", and - takes it out again.
    await p.click('#grid .product:nth-child(1) [data-add]'); await sleep(2600);
    const multi = await p.evaluate(() => ({ n: document.getElementById('bagCount').textContent, dlg: !!document.querySelector('dialog[open]'), path: location.pathname,
      card: (document.querySelector('#grid .product:nth-child(1) .tile-step .atc-n') || {}).textContent, toast: document.getElementById('toast').textContent }));
    ok(multi.n === '4' && !multi.dlg && multi.path === '/shop' && multi.card === '1' && /\(1kg\) added to your bag/.test(multi.toast),
      '+ on a product with sizes adds the card\u2019s size at once, opens nothing, and names the size (' + JSON.stringify(multi) + ')');
    await p.click('#grid .product:nth-child(1) .tile-step [data-step="-1"]'); await sleep(500);
    const gone = await p.evaluate(() => ({ n: document.getElementById('bagCount').textContent, add: !!document.querySelector('#grid .product:nth-child(1) [data-add]') }));
    ok(gone.n === '3' && gone.add, '- on the card takes it out again, and the + comes back (' + JSON.stringify(gone) + ')');
    // The pet guide works: a pick shows that animal's things (the seller's own search) and stays chosen.
    {
      const go = await open(1280, 800, '/shop'); const g = go.p; await sleep(600);
      await g.click('.ac-gtab[data-k="cat"]'); await g.waitForURL('**/shop?q=cat', { timeout: 8000 }); await sleep(700);
      const gd = await g.evaluate(() => ({ sel: document.querySelector('.ac-gtab[aria-selected=true]').dataset.k, tip: [...document.querySelectorAll('.ac-gdesc p')].filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.dataset.k).join(), tags: [...document.querySelectorAll('.ac-gfor .on a')].map((a) => a.getAttribute('href')).join(' ') }));
      ok(gd.sel === 'cat' && gd.tip === 'cat' && /^\/shop\?q=cat\+food /.test(gd.tags), 'the pet guide: Cat shows cat things and stays chosen; its tags search too (' + JSON.stringify(gd) + ')');
      await go.ctx.close();
    }
    await p.click('#bag-button'); await sleep(400);
    const bagHead = await p.evaluate(() => ({ n: document.getElementById('bag-n').textContent, t: document.getElementById('bag-title').firstChild.nodeValue, page: document.querySelector('#bag-dialog .bag-page').getAttribute('href'), w: Math.round(document.getElementById('bag-dialog').getBoundingClientRect().width / innerWidth * 100) }));
    ok(/^\[\d+\]$/.test(bagHead.n) && bagHead.t === 'Bag' && bagHead.page === '/shop/cart' && bagHead.w >= 55, 'the bag as the reference\u2019s cart: BAG [n], a link to the bag page, a wide sheet (' + JSON.stringify(bagHead) + ')');
    const bag = await p.evaluate(() => ({ lines: document.querySelectorAll('#bag-items .bag-item').length, total: document.getElementById('subtotal').textContent, go: document.getElementById('checkout-go').getAttribute('href') }));
    await p.click('#bag-items .bag-item:first-child [data-change="1"]'); await sleep(300);
    const more = await p.evaluate(() => document.querySelector('#bag-items .bag-item:first-child .quantity span').textContent);
    ok(bag.lines === 1 && /750/.test(bag.total) && bag.go === '/shop/cart?go=1' && more === '4', 'the bag shows what is in it, changes amounts, and goes on to the bag page’s checkout (' + JSON.stringify(bag) + ', ' + more + ')');
    await p.keyboard.press('Escape'); await sleep(200);
    await p.click('.menu-button'); await sleep(300);
    const menu = await p.evaluate(() => [...document.querySelectorAll('#menu-dialog .menu-links a')].map((a) => a.textContent).join('|'));
    ok(menu === 'Home|The shop|Talk to a vet|Get the app', 'the menu holds the design’s four places (' + menu + ')');
    await ctx.close();
  }
  const and = await open(390, 800, '/shop', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36');
  ok(await and.p.evaluate(() => [...document.querySelectorAll('#menu-dialog a')].find((a) => a.textContent === 'Get the app').href) === 'https://play.google.com/store/apps/details?id=com.rrt.sos', 'on an Android phone: Get the app goes to Google Play'); await and.ctx.close();
  const ip = await open(390, 800, '/shop', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
  ok(await ip.p.evaluate(() => [...document.querySelectorAll('#menu-dialog a')].find((a) => a.textContent === 'Get the app').href) === 'https://apps.apple.com/in/app/rapid-response/id6758672498', 'on an iPhone: Get the app goes to the App Store'); await ip.ctx.close();
  await b.close(); process.exit(failed ? 1 : 0);
})();
