#!/usr/bin/env node
/**
 * The homepage (index.html).
 *
 * Without a browser: Shop is one of the options on the top bar; every link on the page
 * goes to a page this site has; nothing is embedded in the page that should be a file.
 *
 * In a real browser (Chromium through Playwright), at every phone, tablet and desktop
 * width from 280 to 1440: the page never scrolls sideways, nothing reaches past the edge
 * of the screen, no text is cut by its box, the top bar's options never touch, and on a
 * phone the menu opens with Shop in it and a tap on Shop goes to the shop.
 *
 * Run: node scripts/test-home.js   (the browser part skips when Playwright has no browser)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };

const nav = (/<nav class="navlinks"[^>]*>([\s\S]*?)<\/nav>/.exec(home) || [])[1] || '';
ok(/<a href="\/shop">Shop<\/a>/.test(nav), 'Shop is one of the options on the top bar');
ok(/<a class="button" href="#get-app">Get the app<\/a>/.test(nav), 'Get the app is the top bar’s button');
ok((home.match(/href="\/shop"/g) || []).length >= 4, 'the shop is linked from the top bar, its card (picture and link) and the footer');
ok(!/base64,/.test(home), 'pictures, fonts and the app preview are files, not built into the page');
ok(home.length < 40000, 'the page itself is small (' + Math.round(home.length / 1024) + ' KB)');
ok(!new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']').test(home), 'no long dashes');

// Every link on the page leads somewhere this site has.
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const rewrites = (vercel.rewrites || []).map((r) => r.source);
const known = (href) => {
  const p = href.split('#')[0].split('?')[0];
  if (p === '/' || p === '') return true;
  if (fs.existsSync(path.join(ROOT, p)) || fs.existsSync(path.join(ROOT, p + '.html')) || fs.existsSync(path.join(ROOT, p, 'index.html'))) return true;
  return rewrites.some((s) => s === p || s.replace(/\/:.*$/, '') === p || s.replace(/\/\(.*$/, '') === p) || p === '/app';
};
const hrefs = Array.from(new Set((home.match(/(?:href|src|data-src)="([^"]+)"/g) || []).map((x) => x.replace(/^[a-z-]+="|"$/g, ''))));
const local = hrefs.filter((h) => h.startsWith('/'));
const lost = local.filter((h) => !known(h));
ok(local.length >= 15 && !lost.length, 'all ' + local.length + ' links and files on the page exist' + (lost.length ? ': missing ' + lost.join(', ') : ''));
const ids = (home.match(/href="#([a-z-]+)"/g) || []).map((x) => x.slice(7, -1));
ok(ids.every((id) => home.includes('id="' + id + '"')), 'every in-page link has its section (' + Array.from(new Set(ids)).join(', ') + ')');
const outside = hrefs.filter((h) => /^https?:/.test(h));
ok(outside.every((h) => /^https:\/\/(play\.google\.com|apps\.apple\.com)\//.test(h)), 'the only links off the site are the two app stores');

function playwright() {
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } }
  return null;
}
const PW = playwright();
if (!PW) { console.log('home: browser part skipped (no Playwright)'); process.exit(failed ? 1 : 0); }
const PORT = 19900 + Math.floor(Math.random() * 90);
const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), ROOT, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WIDTHS = [280, 320, 344, 360, 375, 390, 412, 430, 480, 540, 600, 700, 701, 768, 820, 912, 1000, 1001, 1024, 1280, 1440];

// Runs in the page: what reaches past the screen, what is cut by its box, top bar options that touch.
const MEASURE = () => {
  const W = document.documentElement.clientWidth;
  const bad = [];
  document.querySelectorAll('body *').forEach((el) => {
    if (el.closest('.phone')) return;   // the phone picture clips its screen on purpose
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const name = el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '');
    if (r.right > W + 0.5 || r.left < -0.5) bad.push('past the edge: ' + name);
    if (!el.children.length && cs.overflow !== 'visible' && el.scrollWidth > el.clientWidth + 1) bad.push('cut: ' + name);
    const p = el.parentElement;
    if (p && !el.children.length && el.textContent.trim()) {
      const pr = p.getBoundingClientRect();
      if (getComputedStyle(p).overflow !== 'visible' && (r.right > pr.right + 1 || r.bottom > pr.bottom + 1)) bad.push('cut by its box: ' + name);
    }
  });
  const kids = Array.from(document.querySelector('.nav').children).filter((k) => getComputedStyle(k).display !== 'none' && getComputedStyle(k).position !== 'absolute');
  for (let i = 1; i < kids.length; i++) if (kids[i].getBoundingClientRect().left < kids[i - 1].getBoundingClientRect().right + 8) bad.push('top bar items touch');
  const links = Array.from(document.querySelectorAll('.navlinks a')).filter((a) => a.getBoundingClientRect().width > 0);
  links.forEach((a) => { if (!a.classList.contains('button') && a.getBoundingClientRect().height > 40) bad.push('top bar option on two lines: ' + a.textContent); });
  return { sideways: document.documentElement.scrollWidth > W, bad: Array.from(new Set(bad)), options: links.map((a) => a.textContent) };
};

(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch (e) { await sleep(100); } }
  let browser;
  try { browser = await PW.chromium.launch(); } catch (e) {
    console.log('home: browser part skipped (no browser for Playwright: ' + e.message.split('\n')[0] + ')');
    process.exit(failed ? 1 : 0);
  }
  const problems = [];
  let shopEverywhere = true;
  for (const w of WIDTHS) {
    const page = await browser.newPage({ viewport: { width: w, height: 780 } });
    page.on('pageerror', (e) => problems.push(w + ' px: page error ' + e.message));
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await sleep(150);
    const closed = await page.evaluate(MEASURE);
    if (closed.sideways) problems.push(w + ' px: the page scrolls sideways');
    closed.bad.forEach((b) => problems.push(w + ' px: ' + b));
    const phone = await page.evaluate(() => getComputedStyle(document.querySelector('.menu')).display !== 'none');
    if (phone) {
      await page.click('.menu');
      const open = await page.evaluate(MEASURE);
      if (open.sideways) problems.push(w + ' px, menu open: the page scrolls sideways');
      open.bad.forEach((b) => problems.push(w + ' px, menu open: ' + b));
      if (!open.options.includes('Shop')) shopEverywhere = false;
    } else if (!closed.options.includes('Shop')) shopEverywhere = false;
    // Every FAQ answer open: still nothing cut.
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    const faq = await page.evaluate(MEASURE);
    faq.bad.filter((b) => !/top bar/.test(b)).forEach((b) => problems.push(w + ' px, answers open: ' + b));
    await page.close();
  }
  ok(!problems.length, 'at ' + WIDTHS.length + ' widths from ' + WIDTHS[0] + ' to ' + WIDTHS[WIDTHS.length - 1] + ' px: nothing past the edge, nothing cut, no sideways scroll'
    + (problems.length ? '\n     ' + problems.slice(0, 12).join('\n     ') : ''));
  ok(shopEverywhere, 'Shop is on the top bar (or in its menu on a phone) at every width');

  // A phone: the menu opens, Shop is in it, and a tap goes to the shop.
  {
    const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await page.route('**/*', (route) => (route.request().url().startsWith(BASE) ? route.continue() : route.abort()));
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.click('.menu');
    const expanded = await page.getAttribute('.menu', 'aria-expanded');
    await page.click('.navlinks a[href="/shop"]');
    await page.waitForURL(/\/shop$/, { timeout: 8000 }).catch(() => {});
    ok(expanded === 'true' && /\/shop$/.test(page.url()), 'on a phone: the menu opens and Shop goes to the shop');
    await page.goBack();
    await page.waitForLoadState('load');
    await page.evaluate(() => document.querySelector('.card a[href="/shop"]').scrollIntoView());
    await page.click('.card .text-link[href="/shop"]');
    await page.waitForURL(/\/shop$/, { timeout: 8000 }).catch(() => {});
    ok(/\/shop$/.test(page.url()), '"Visit the shop" on its card goes to the shop');
    await page.goto(BASE + '/shop', { waitUntil: 'domcontentloaded' });
    const back = await page.evaluate(() => { return !!document.querySelector('a[href="/"]'); });
    ok(back, 'the shop’s own top bar leads back to this page');
    await page.close();
  }
  // "Get the app" on a phone goes straight to that phone's store; on a computer, to the section with both.
  {
    const PLAY = 'https://play.google.com/store/apps/details?id=com.rrt.sos';
    const APPLE = 'https://apps.apple.com/in/app/rapid-response/id6758672498';
    const look = async (userAgent, viewport) => {
      const ctx = await browser.newContext({ userAgent, viewport });
      const page = await ctx.newPage();
      await page.goto(BASE + '/', { waitUntil: 'load' });
      const out = await page.evaluate(() => ({
        get: Array.from(document.querySelectorAll('a')).filter((a) => a.textContent.trim() === 'Get the app').map((a) => a.getAttribute('href')),
        stores: Array.from(document.querySelectorAll('.storelinks a')).filter((a) => a.getBoundingClientRect().width > 0).map((a) => a.textContent),
        line: document.querySelector('#get-app p').textContent,
        sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      }));
      await ctx.close();
      return out;
    };
    const android = await look('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36', { width: 412, height: 915 });
    ok(android.get.length >= 2 && android.get.every((h) => h === PLAY) && android.stores.join() === 'Google Play' && !android.sideways,
      'on an Android phone: every "Get the app" goes straight to Google Play, and only Google Play is offered' + (android.get.every((h) => h === PLAY) ? '' : ' ' + JSON.stringify(android)));
    const iphone = await look('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', { width: 390, height: 844 });
    ok(iphone.get.length >= 2 && iphone.get.every((h) => h === APPLE) && iphone.stores.join() === 'App Store' && /App Store/.test(iphone.line),
      'on an iPhone: every "Get the app" goes straight to the App Store, and only the App Store is offered' + (iphone.get.every((h) => h === APPLE) ? '' : ' ' + JSON.stringify(iphone)));
    const mac = await look('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', { width: 1280, height: 800 });
    ok(mac.get.every((h) => h === '#get-app') && mac.stores.join() === 'Google Play,App Store', 'on a computer: "Get the app" shows both stores');
  }

  // The phone on the page shows the real app screens, fetched only when it comes into view.
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
    await page.goto(BASE + '/', { waitUntil: 'load' });
    const before = await page.getAttribute('.phone iframe', 'src');
    await page.evaluate(() => document.querySelector('.phone').scrollIntoView());
    await page.waitForFunction(() => document.querySelector('.phone iframe').classList.contains('ready'), null, { timeout: 40000 }).catch(() => {});
    const after = await page.evaluate(() => { const f = document.querySelector('.phone iframe'); return { src: f.getAttribute('src'), ready: f.classList.contains('ready') }; });
    if (before || after.src !== '/app-demo' || !after.ready) console.log('     before=' + before + ' after=' + JSON.stringify(after));
    ok(!before && after.src === '/app-demo' && after.ready, 'the app preview loads only when the phone comes into view, fitted to its screen');
    await page.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL home: ' + (e && e.stack || e)); process.exit(1); });
