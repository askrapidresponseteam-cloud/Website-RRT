#!/usr/bin/env node
/**
 * The site's two themes (6 Dec 2026, owner: "every page should be in the new theme ...
 * have dark and white theme working perfectly. white theme to have pure white bg.. and
 * ensure no text become invisible in either themes").
 *
 * Every page in a real browser, in the dark theme and the white theme, in English and in
 * Hindi where the page speaks it, on a 320, 390 and 1280 px screen:
 *   - the page wears the new look (the homepage's top bar with the theme switch);
 *   - the white theme's ground is pure white, the dark theme's the homepage's near-black;
 *   - every piece of text reads against what is behind it (contrast 3:1 or more, the
 *     floor for large text; nothing white on white or black on black);
 *   - nothing is wider than the screen.
 * And the switch: it turns the theme, says what it will do, is kept on the device and
 * is there before the first paint on the next page. assets/rr-light.css matches what
 * scripts/site-chrome/make_light.py makes from the dark stylesheets.
 *
 * Run: node scripts/test-site-themes.js   (skips the browser part without Playwright)
 */
'use strict';
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };

try { execFileSync('python3', [path.join(WEB, 'scripts/site-chrome/make_light.py'), '--check'], { stdio: 'pipe' }); ok(true, 'the white theme is made from the current dark look'); }
catch (e) { ok(false, String(e.stdout || e.message).trim()); }

function playwright() {
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } }
  return null;
}
const PW = playwright();
if (!PW) { console.log('site themes: browser part skipped (no Playwright)'); process.exit(failed ? 1 : 0); }
const PORT = 20500 + Math.floor(Math.random() * 400), BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PAGES = ['/', '/shop', '/product', '/cart', '/saved', '/track', '/faq', '/know-the-laws', '/report/index.html', '/report/manage',
  '/preview', '/talk-to-a-vet', '/policy', '/vet-terms', '/explainer', '/lab-animal-rules', '/network', '/invite', '/vet', '/app-guide'];

// In the page: every text that does not read against what is behind it.
function scan() {
  const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return [0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]), m[3] === undefined ? 1 : m[3]]; };
  const bgOf = (e) => { for (let n = e; n; n = n.parentElement) { const bg = getComputedStyle(n).backgroundColor; const m = bg.match(/[\d.]+/g); if (m && (m[3] === undefined || +m[3] > 0.5)) return bg; } return getComputedStyle(document.documentElement).backgroundColor; };
  const out = [];
  for (const e of document.querySelectorAll('body *')) {
    // On the film or a photo the words are white over the picture; a closed menu or dialog is not drawn.
    if (e.closest('body:not(.rr-darksite):not(.rr-dark):not(:has(.menu.open)) .header:not(.scrolled),.menu,.leaflet-container,svg,iframe,.pv-phone,body:not(.rr-dark):not(.rr-darksite) .hero,.network-photo,[hidden],dialog:not([open])')) continue;
    const t = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
    if (!t) continue;
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity < 0.2) continue;
    const [l1, a] = lum(cs.color); const [l2] = lum(bgOf(e));
    const cr = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    if (cr < 3 && a > 0.4) out.push(cr.toFixed(1) + ' "' + t.slice(0, 32) + '" ' + cs.color + ' on ' + bgOf(e));
  }
  return [...new Set(out)];
}
function wide() {
  return [...document.querySelectorAll('body *')].filter((e) => {
    const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    if (r.width <= 2 || /\b(sr|skip|sr-only)\b/.test(String(e.className)) || cs.visibility === 'hidden' || e.closest('.menu,.leaflet-container,dialog:not([open]),[hidden]')) return false;
    for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return false; }
    return r.right > innerWidth + 1 || r.left < -1;
  }).slice(0, 3).map((e) => e.tagName + '.' + String(e.className).slice(0, 24));
}

async function one(b, look, pg, w) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.route('**/*', (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
  await p.addInitScript((l) => { try { localStorage.setItem('rr-look', l); localStorage.setItem('rr_vet_web_guide_v1', '{"seen":true}'); } catch (e) { /* private */ } }, look);
  await p.goto(BASE + pg, { waitUntil: 'load' }).catch(() => {});
  await sleep(900);
  await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  // Read the page at rest: once its fades and moves have ended (a spinner never does).
  const settle = () => p.evaluate(() => Promise.race([new Promise((r) => setTimeout(r, 2500)),
    Promise.all(document.getAnimations().filter((a) => { const t = a.effect && a.effect.getComputedTiming(); return t && t.iterations !== Infinity; }).map((a) => a.finished.catch(() => {})))]));
  await settle();
  const res = { look, pg, w, bad: [], wide: [], sw: false, ground: '' };
  res.sw = await p.evaluate(() => !!document.querySelector('[data-look-switch]') && document.documentElement.getAttribute('data-look') === (localStorage.getItem('rr-look') === 'light' ? 'light' : null));
  res.ground = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  res.bad.push(...(await p.evaluate(scan)));
  if (w !== 1280) res.wide = await p.evaluate(wide);
  if (await p.evaluate(() => typeof setLang === 'function' && !!document.querySelector('[data-lang=hi]'))) {
    await p.evaluate(() => setLang('hi')); await sleep(300); await settle();
    res.bad.push(...(await p.evaluate(scan)).map((x) => 'hi ' + x));
  }
  await p.close();
  return res;
}

(async () => {
  await sleep(700);
  let b;
  try { b = await PW.chromium.launch(); }
  catch (e) {
    // Playwright without its browser (as on a Mac where it was never downloaded): skip, like the other browser tests.
    console.log('site themes: browser part skipped (no browser for Playwright: ' + String(e.message || e).split('\n')[0] + ')');
    process.exit(failed ? 1 : 0);
  }
  const jobs = [];
  for (const look of ['dark', 'light']) for (const pg of PAGES) for (const w of [320, 390, 1280]) jobs.push([look, pg, w]);
  const results = [];
  let i = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { while (i < jobs.length) { const j = jobs[i++]; results.push(await one(b, ...j)); } }));
  for (const look of ['dark', 'light']) {
    const rs = results.filter((r) => r.look === look);
    const bad = rs.filter((r) => r.bad.length);
    ok(!bad.length, `${look} theme: every text reads on every page (${PAGES.length} pages, 320/390/1280, English and Hindi)` +
      (bad.length ? '\n     ' + bad.slice(0, 6).map((r) => `${r.pg} ${r.w}: ${r.bad.slice(0, 3).join(' ; ')}`).join('\n     ') : ''));
    const noSw = rs.filter((r) => !r.sw);
    ok(!noSw.length, `${look} theme: every page has the switch and opens in the chosen theme` + (noSw.length ? ': ' + [...new Set(noSw.map((r) => r.pg))].join(', ') : ''));
    const want = look === 'light' ? 'rgb(255, 255, 255)' : 'rgb(5, 10, 14)';
    const off = rs.filter((r) => r.ground !== want);
    ok(!off.length, `${look} theme: the ground is ${look === 'light' ? 'pure white' : 'the homepage near-black'} on every page` + (off.length ? ': ' + off.slice(0, 5).map((r) => r.pg + ' ' + r.ground).join(', ') : ''));
    const wid = rs.filter((r) => r.wide.length);
    ok(!wid.length, `${look} theme: nothing is wider than a 320 or 390 px screen` + (wid.length ? ': ' + wid.slice(0, 5).map((r) => `${r.pg} ${r.w} ${r.wide.join(' ')}`).join(', ') : ''));
  }

  // The switch itself.
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.route('**/*', (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
  await p.goto(BASE + '/faq'); await sleep(600);
  const before = await p.evaluate(() => [document.documentElement.getAttribute('data-look'), document.querySelector('[data-look-switch]').getAttribute('aria-label')]);
  ok(before[0] === null && /white/.test(before[1]), 'a first visit is in the dark theme, and the switch offers the white one');
  await p.click('[data-look-switch]'); await sleep(250);
  const after = await p.evaluate(() => [document.documentElement.getAttribute('data-look'), localStorage.getItem('rr-look'), document.querySelector('[data-look-switch]').getAttribute('aria-label'), document.querySelector('meta[name=theme-color]').content]);
  ok(after[0] === 'light' && after[1] === 'light' && /dark/.test(after[2]) && after[3] === '#ffffff', 'the switch turns the page white at once, is kept, and then offers the dark one');
  await p.goto(BASE + '/shop'); await sleep(50);
  ok(await p.evaluate(() => document.documentElement.getAttribute('data-look') === 'light'), 'the next page opens white before its first paint');
  await p.click('[data-look-switch]'); await sleep(250);
  ok(await p.evaluate(() => document.documentElement.getAttribute('data-look') === null && localStorage.getItem('rr-look') === 'dark'), 'and the switch turns it back to dark');
  await p.close();
  await b.close();
  console.log(failed ? `site themes: ${failed} failed` : 'site themes: all passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
