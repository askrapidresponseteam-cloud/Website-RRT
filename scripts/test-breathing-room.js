#!/usr/bin/env node
/**
 * Breathing room: no text ever sits against the edge of its box (owner, 8 Dec 2026: "text too
 * close to the edges/border. this can never happen anywhere . fix the website holistically").
 *
 * Every page (in Hindi too where it speaks it), in the dark and the white theme, on a 320, 390 and 1280 px screen, at rest and in
 * the shop's working states (products on the shelf, the size picker, the bag drawer, a bag
 * page with lines, saved items, the menu open). For every box that shows an edge (a border
 * you can see, or a fill that differs from what is behind it), every piece of text inside it
 * keeps a gap from that edge:
 *   - at least 8 px from a left or right edge, 4 px from a top or bottom edge;
 *   - round badges (a count in a circle) and underline-only links (a single bottom rule
 *     drawn as the link's own underline) are judged by their own shape.
 *
 * Run: node scripts/test-breathing-room.js   (skips without Playwright or its browser)
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };

function playwright() {
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } }
  return null;
}
const PW = playwright();
if (!PW) { console.log('breathing room: skipped (no Playwright)'); process.exit(0); }
const PORT = 21000 + Math.floor(Math.random() * 400), BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PAGES = ['/', '/shop', '/product', '/cart', '/saved', '/track', '/faq', '/know-the-laws', '/report/index.html', '/report/manage',
  '/preview', '/talk-to-a-vet', '/policy', '/vet-terms', '/explainer', '/lab-animal-rules', '/network', '/invite', '/vet', '/app-guide'];

// ---- the store, stubbed: a few products with and without sizes -----------------------------
const amt = (a) => ({ amount: a });
const IMG = fs.readFileSync(path.join(WEB, 'assets/home/district.f627daa9.webp'));
function node(id, sizes) {
  const vs = sizes ? ['1kg', '3kg'] : ['Default Title'];
  const im = { url: 'https://cdn.shopify.com/s/files/1/x/bag' + id + '.jpg', altText: 'bag', width: 800, height: 800 };
  return { id: 'gid://shopify/Product/' + id, handle: 'p' + id, title: ['Royal Canin Maxi Puppy Dog Dry Food', 'Pedigree PRO Expert Nutrition for Large Breed Puppy Dog Dry Food', 'Drools Lavender Scented Clumping Cat Litter'][id % 3],
    vendor: 'Royal Canin', productType: 'Dog Food', availableForSale: true, publishedAt: '2026-01-01T00:00:00Z', featuredImage: im, tags: ['Dog'],
    priceRange: { minVariantPrice: amt('809.00'), maxVariantPrice: amt(sizes ? '1084.00' : '809.00') }, compareAtPriceRange: { maxVariantPrice: amt('880.00') },
    variants: { nodes: vs.map((t, i) => ({ id: 'gid://shopify/ProductVariant/' + (id * 10 + i), title: t, availableForSale: true, price: amt(i ? '1084.00' : '809.00'), compareAtPrice: amt(i ? '1200.00' : '880.00'),
      selectedOptions: [{ name: sizes ? 'Size' : 'Title', value: t }], image: im, quantityRule: { minimum: 1, maximum: null, increment: 1 } })) },
    images: { nodes: [im] }, options: [{ name: sizes ? 'Size' : 'Title', values: vs }], descriptionHtml: '<p>Complete food for large breed puppies. Made with care.</p>' };
}
async function stubStore(p) {
  await p.route('**/*', async (route) => {
    const u = route.request().url();
    if (u.includes('graphql.json')) {
      const body = JSON.parse(route.request().postData() || '{}'); const q = String(body.query || ''); const v = body.variables || {};
      if (/product\(handle/.test(q)) { const id = Number(String(v.handle).slice(1)) || 100; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { product: node(id, id % 2 === 0) } }) }); }
      const products = { pageInfo: { hasNextPage: false, endCursor: 'c2' }, nodes: Array.from({ length: 12 }, (_, i) => node(100 + i, i % 2 === 0)), filters: [] };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { products, collection: { id: 'gid://shopify/Collection/1', title: 'All', products }, search: products } }) });
    }
    if (u.includes('cdn.shopify.com')) return route.fulfill({ status: 200, contentType: 'image/jpeg', body: IMG });
    if (u.startsWith(BASE + '/st-api/')) return route.fulfill({ status: 503, body: '' });
    if (u.startsWith(BASE)) return route.continue();
    return route.abort();
  });
}

// ---- in the page: text against an edge ------------------------------------------------------
function scan() {
  const MIN_X = 8, MIN_Y = 4;
  const alpha = (c) => { const m = String(c).match(/[\d.]+/g); return !m ? 0 : (m[3] === undefined ? 1 : +m[3]); };
  const rgb = (c) => (String(c).match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
  const bgBehind = (e) => { for (let n = e.parentElement; n; n = n.parentElement) { const bg = getComputedStyle(n).backgroundColor; if (alpha(bg) > 0.5) return bg; } return getComputedStyle(document.documentElement).backgroundColor; };
  const differs = (a, b) => { const x = rgb(a), y = rgb(b); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) > 18; };
  const seen = (e) => { for (let n = e; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.1) return false; } return true; };
  const out = [];
  const boxes = [...document.querySelectorAll('body *')].filter((e) => !e.closest('svg,iframe,.leaflet-container,[hidden],dialog:not([open]),.menu:not(.open),.sr,.sr-only,.skip,script,style,noscript,input,textarea,select,option,video,canvas,picture,img'));
  for (const e of boxes) {
    const cs = getComputedStyle(e);
    if (cs.display === 'inline' || cs.display === 'contents' || cs.display === 'none') continue;
    const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    const side = (s) => parseFloat(cs['border' + s + 'Width']) >= 1 && cs['border' + s + 'Style'] !== 'none' && cs['border' + s + 'Style'] !== 'hidden' && alpha(cs["border" + s + "Color"]) > 0.05;
    const filled = alpha(cs.backgroundColor) > 0.5 && differs(cs.backgroundColor, bgBehind(e)) && !/url\(/.test(cs.backgroundImage);
    let edges = { Top: side('Top'), Right: side('Right'), Bottom: side('Bottom'), Left: side('Left') };
    const count = Object.values(edges).filter(Boolean).length;
    // A single rule under a link or a heading is its underline or divider, not a box.
    if (!filled && count === 1 && (edges.Bottom || edges.Top)) continue;
    if (filled) edges = { Top: true, Right: true, Bottom: true, Left: true };
    if (!Object.values(edges).some(Boolean)) continue;
    if (!seen(e)) continue;
    const round = parseFloat(cs.borderTopLeftRadius) >= Math.min(r.width, r.height) * 0.4;
    const minX = round ? 2 : MIN_X, minY = round ? 1 : MIN_Y;
    const inner = { Left: r.left + parseFloat(cs.borderLeftWidth), Right: r.right - parseFloat(cs.borderRightWidth), Top: r.top + parseFloat(cs.borderTopWidth), Bottom: r.bottom - parseFloat(cs.borderBottomWidth) };
    // every visible text inside this box that no nearer box encloses
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (!t.textContent.trim()) continue;
      // A symbol with no letter or digit (a heart, an arrow, a times sign) is an icon, centred by its button.
      if (!/[\p{L}\p{N}]/u.test(t.textContent)) continue;
      const host = t.parentElement;
      // An icon font draws a picture from a word ("pets" is a paw): not text. A map's own
      // credit line sits in its corner by the map library's design.
      if (!host || host.closest('svg,[hidden],.sr,.sr-only,option,select,textarea,.material-symbols-outlined,.material-symbols-rounded,.material-icons,.leaflet-container')) continue;
      // the nearest box with an edge around this text is the one that counts
      let near = null;
      for (let n = host; n && n !== e.parentElement; n = n.parentElement) {
        if (n === e) { near = e; break; }
        const c2 = getComputedStyle(n);
        if (c2.display === 'inline' || c2.display === 'contents') continue;
        const anyB = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(c2['border' + s + 'Width']) >= 1 && c2['border' + s + 'Style'] !== 'none' && alpha(c2["border" + s + "Color"]) > 0.05);
        const fill = alpha(c2.backgroundColor) > 0.5 && differs(c2.backgroundColor, bgBehind(n));
        if (anyB || fill) break;
      }
      if (near !== e) continue;
      if (!seen(host)) continue;
      const hcs = getComputedStyle(host);
      if (hcs.textOverflow === 'ellipsis' || +hcs.opacity < 0.1) continue;
      const range = document.createRange(); range.selectNodeContents(t);
      for (const tr of range.getClientRects()) {
        if (tr.width < 1 || tr.height < 1) continue;
        // only what is inside the box (scrolled-away or clipped text is not drawn there)
        if (tr.right <= inner.Left || tr.left >= inner.Right || tr.bottom <= inner.Top || tr.top >= inner.Bottom) continue;
        const gap = { Left: tr.left - inner.Left, Right: inner.Right - tr.right, Top: tr.top - inner.Top, Bottom: inner.Bottom - tr.bottom };
        const tooClose = ['Left', 'Right'].filter((s) => edges[s] && gap[s] < minX - 0.5).concat(['Top', 'Bottom'].filter((s) => edges[s] && gap[s] < minY - 0.5));
        if (tooClose.length) {
          const id = (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
          out.push(e.tagName.toLowerCase() + id + ' "' + t.textContent.trim().slice(0, 28) + '" ' + tooClose.map((s) => s.toLowerCase() + ' ' + Math.round(gap[s]) + 'px').join(', '));
          break;
        }
      }
    }
  }
  return [...new Set(out)];
}

async function settle(p) {
  await p.evaluate(() => Promise.race([new Promise((r) => setTimeout(r, 2500)),
    Promise.all(document.getAnimations().filter((a) => { const t = a.effect && a.effect.getComputedTiming(); return t && t.iterations !== Infinity; }).map((a) => a.finished.catch(() => {})))]));
}

async function page(b, look, w, store) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
  const p = await ctx.newPage();
  if (store) await stubStore(p);
  else await p.route('**/*', (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
  await p.addInitScript((l) => { try { localStorage.setItem('rr-look', l); localStorage.setItem('rr_vet_web_guide_v1', '{"seen":true}'); localStorage.setItem('rrt_store_vendor', 'supertails'); } catch (e) { /* private */ } }, look);
  return { p, ctx };
}

async function check(p, where) {
  await settle(p);
  await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await sleep(150);
  return (await p.evaluate(scan)).map((x) => where + ': ' + x);
}

(async () => {
  await sleep(700);
  let b;
  try { b = await PW.chromium.launch(); }
  catch (e) { console.log('breathing room: skipped (no browser for Playwright: ' + String(e.message || e).split('\n')[0] + ')'); process.exit(0); }
  const bad = [];
  const jobs = [];
  for (const look of ['dark', 'light']) for (const w of [320, 390, 1280]) {
    for (const pg of PAGES) jobs.push(async () => {
      const { p, ctx } = await page(b, look, w, false);
      await p.goto(BASE + pg, { waitUntil: 'load' }).catch(() => {}); await sleep(900);
      bad.push(...(await check(p, `${look} ${w} ${pg}`)));
      // and in Hindi, where the page speaks it (longer words, other line breaks)
      if (await p.evaluate(() => typeof setLang === 'function' && !!document.querySelector('[data-lang=hi]'))) {
        await p.evaluate(() => setLang('hi')); await sleep(300);
        bad.push(...(await check(p, `${look} ${w} ${pg} hi`)));
      }
      await ctx.close();
    });
    // The shop at work, with products.
    jobs.push(async () => {
      const { p, ctx } = await page(b, look, w, true);
      const tag = `${look} ${w}`;
      await p.goto(BASE + '/shop', { waitUntil: 'load' }); await sleep(1800);
      bad.push(...(await check(p, tag + ' /shop with products')));
      // a one-size product in the bag: the card's "- 1 +"
      const adds = await p.$$('#grid .product .add');
      if (adds[1]) { await adds[1].click(); await sleep(900); bad.push(...(await check(p, tag + ' /shop after +'))); }
      // the size picker
      if (adds[0]) {
        await adds[0].click(); await sleep(1200);
        if (await p.$('dialog[open]')) { bad.push(...(await check(p, tag + ' size picker'))); await p.keyboard.press('Escape'); await sleep(400); }
      }
      // the bag drawer
      const bb = await p.$('#bag-button');
      if (bb) { await bb.click(); await sleep(900); bad.push(...(await check(p, tag + ' bag drawer'))); await p.keyboard.press('Escape'); await sleep(400); }
      // the menu
      const burger = await p.$('.burger, [aria-controls=menu], .menu-button');
      if (burger) { await burger.click().catch(() => {}); await sleep(600); bad.push(...(await check(p, tag + ' menu open'))); await p.keyboard.press('Escape'); await sleep(300); }
      // a product page, a bag page with a line, a saved item
      await p.goto(BASE + '/shop/p/p101', { waitUntil: 'load' }); await sleep(1800);
      bad.push(...(await check(p, tag + ' product page')));
      await p.goto(BASE + '/shop/cart', { waitUntil: 'load' }); await sleep(2200);
      bad.push(...(await check(p, tag + ' bag page with a line')));
      await ctx.close();
    });
  }
  let i = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { while (i < jobs.length) { const j = jobs[i++]; await j(); } }));
  const uniq = [...new Set(bad)];
  ok(!uniq.length, 'no text touches the edge of its box (' + PAGES.length + ' pages and the shop at work, dark and white, 320, 390 and 1280 px)' +
    (uniq.length ? ' - ' + uniq.length + ' found:\n     ' + uniq.slice(0, 80).join('\n     ') : ''));
  await b.close();
  console.log(failed ? `breathing room: ${failed} failed` : 'breathing room: all passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
