#!/usr/bin/env node
/**
 * The admin panel's shop switch on the website (owner, 10 Dec 2026: "if shop is turned off in
 * admin panel, can you make the shop page go away on the website?"). assets/rr-shop-switch.js,
 * fed here by a stand-in for Firestore's app_config/flags:
 *   - shop off: no link to the shop shows on any page (the homepage included, which loads none
 *     of the site's shared stylesheets), and every shop page (/shop, a product, the bag, saved,
 *     track) goes to the homepage;
 *   - the next page within 3 minutes (no new read) still hides it: the bug this fixes;
 *   - shop on: links back, shop pages open;
 *   - no answer or an error: the device keeps what it last knew; a device that never heard
 *     "off" keeps the shop open (an outage never closes it).
 * Run: node scripts/test-shop-switch.js   (skips without Playwright)
 */
'use strict';
const path = require('path');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }
const PW = playwright();
if (!PW) { console.log('shop switch: skipped (no Playwright)'); process.exit(0); }
const PORT = 24400 + Math.floor(Math.random() * 300), BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PAGES = ['/', '/network', '/know-the-laws', '/faq', '/talk-to-a-vet', '/vet', '/app-guide', '/app-demo', '/explainer', '/invite', '/lab-animal-rules', '/policy', '/vet-terms'];
const SHOP = ['/shop', '/shop/p/some-product', '/shop/cart', '/shop/saved', '/shop/track'];

async function context(b, mode) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const state = { mode, reads: 0 };
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith(BASE)) return r.continue();
    if (/firestore\.googleapis\.com\/v1\/projects\/rrt-new-backend\/databases\/\(default\)\/documents\/app_config\/flags/.test(u)) {
      state.reads++;
      if (state.mode === 'error') return r.abort();
      const fields = state.mode === 'missing' ? {} : { 'flags.store': { booleanValue: state.mode === 'on' } };
      return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ fields }) });
    }
    return r.abort();
  });
  return { ctx, state };
}
const shopLinks = (p) => p.evaluate(() => Array.from(document.querySelectorAll('a[href]')).filter((a) => /^\/shop(\/|\?|#|$)/.test(a.getAttribute('href')) && a.getClientRects().length && getComputedStyle(a).visibility !== 'hidden').map((a) => a.textContent.trim() || a.getAttribute('href')));

(async () => {
  let b;
  try { b = await PW.chromium.launch(); } catch (e) { console.log('shop switch: skipped (no browser)'); process.exit(0); }
  for (let i = 0; i < 40; i++) { try { await (await fetch(BASE + '/')).text(); break; } catch (e) { await sleep(150); } }

  // ---- the shop is off -------------------------------------------------------------
  {
    const { ctx, state } = await context(b, 'off');
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    const shown = [];
    for (const u of PAGES) {
      await p.goto(BASE + u, { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => document.documentElement.classList.contains('rr-shop-off'), null, { timeout: 5000 }).catch(() => {});
      await sleep(200);
      const l = await shopLinks(p);
      if (l.length) shown.push(u + ': ' + l.slice(0, 3).join(', '));
    }
    ok(!shown.length, 'shop off: no link to the shop on any of ' + PAGES.length + ' pages' + (shown.length ? ' (' + shown.join('; ') + ')' : ''));
    ok(state.reads <= 2, 'the switch is read once and remembered for 3 minutes (' + state.reads + ' reads for ' + PAGES.length + ' pages)');
    const left = [];
    for (const u of SHOP) {
      await p.goto(BASE + u, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await p.waitForURL((x) => new URL(x).pathname === '/', { timeout: 6000 }).catch(() => {});
      if (new URL(p.url()).pathname !== '/') left.push(u);
    }
    ok(!left.length, 'shop off: every shop page goes to the homepage' + (left.length ? ' (stayed: ' + left.join(', ') + ')' : ''));
    await p.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await p.waitForURL((x) => new URL(x).pathname === '/', { timeout: 6000 }).catch(() => {});
    await p.goBack().catch(() => {});
    await sleep(500);
    ok(new URL(p.url()).pathname !== '/shop', 'Back does not return to the closed shop (' + new URL(p.url()).pathname + ')');
    ok(!errs.length, 'no script errors' + (errs.length ? ': ' + errs.slice(0, 2).join('; ') : ''));

    // the switch is turned back on: after the 3 minutes, the next page brings the shop back
    state.mode = 'on';
    await p.evaluate(() => localStorage.setItem('rrt_store_open_at', '1'));
    await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => !document.documentElement.classList.contains('rr-shop-off'), null, { timeout: 5000 }).catch(() => {});
    ok((await shopLinks(p)).length > 0, 'turned back on: the shop links return');
    await p.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    await sleep(1500);
    ok(new URL(p.url()).pathname === '/shop', 'and the shop page opens');
    await ctx.close();
  }

  // ---- no answer: keep what the device knew; never close on an outage --------------
  {
    const { ctx } = await context(b, 'error');
    const p = await ctx.newPage();
    await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await sleep(800);
    ok((await shopLinks(p)).length > 0, 'no answer and never told "off": the shop stays');
    await p.evaluate(() => { localStorage.setItem('rrt_store_open', 'false'); localStorage.setItem('rrt_store_open_at', '1'); });
    await p.goto(BASE + '/network', { waitUntil: 'domcontentloaded' });
    await sleep(800);
    ok((await shopLinks(p)).length === 0, 'no answer after being told "off": it stays hidden');
    await ctx.close();
  }
  {
    const { ctx } = await context(b, 'missing');
    const p = await ctx.newPage();
    await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await sleep(800);
    ok((await shopLinks(p)).length > 0, 'a switch that was never set keeps the shop open');
    await ctx.close();
  }
  await b.close();
  console.log(failed ? '\n' + failed + ' shop switch check(s) FAILED' : '\nshop switch: all checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL shop switch: ' + e.message); process.exit(1); });
