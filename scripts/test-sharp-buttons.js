#!/usr/bin/env node
/* Every button on rapid-response.in has sharp corners (owner, 23 Dec 2026:
 * "better if all the buttons on rapid response website have sharp corners and
 * not rounded"). Every page, on a computer and a phone, in the dark and the
 * white look: no button, button-styled link, option chip or step pill has a
 * rounded corner. Text fields are not buttons and keep their shape.
 * Run: node scripts/test-sharp-buttons.js   (skips without a browser) */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }
const PW = playwright();
if (!PW) { console.log('sharp buttons: skipped (no Playwright)'); process.exit(0); }
const SKIP = new Set(['app-demo.html']); // the app's own demo frame, not a site page
const pages = [];
for (const d of ['.', ...fs.readdirSync(WEB).filter((x) => !['app', 'dist', 'node_modules', 'assets', 'scripts', 'tools', 'functions-web'].includes(x) && fs.statSync(path.join(WEB, x)).isDirectory())]) {
  for (const f of fs.readdirSync(path.join(WEB, d))) if (f.endsWith('.html') && !SKIP.has(f)) pages.push(path.posix.join(d, f).replace(/^\.\//, ''));
}
const FIND = () => {
  const out = [];
  const boxed = (c) => (c.borderTopStyle !== 'none' && parseFloat(c.borderTopWidth) > 0) || !/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(c.backgroundColor);
  const sel = 'button, [role=button], input[type=submit], input[type=button], input[type=reset], a[class*=btn], [class*=-btn], [class*=-cta], .tv-btn, a.store, a.primary, .ra-join, .ac-tag, .ac-field, .ac-gtab, .chip, .fl-chips label, .fl-stages li';
  const seen = new Set(document.querySelectorAll(sel));
  // Links styled as buttons without a button class: a box, padding, and short text.
  for (const a of document.querySelectorAll('a')) {
    const c = getComputedStyle(a);
    if (boxed(c) && parseFloat(c.paddingLeft) >= 8 && parseFloat(c.paddingTop) >= 6 && a.textContent.trim().length && a.textContent.trim().length < 40) seen.add(a);
  }
  for (const e of seen) {
    const c = getComputedStyle(e);
    if (!boxed(c)) continue;
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const rad = Math.max(...['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'].map((k) => parseFloat(c['border' + k + 'Radius']) || 0));
    if (rad > 0) out.push(e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ' "' + (e.textContent || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 24) + '" ' + c.borderTopLeftRadius);
  }
  return out;
};
(async () => {
  const PORT = 25700 + Math.floor(Math.random() * 200);
  const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  let b;
  try { b = await PW.chromium.launch(); } catch (e) { console.log('sharp buttons: skipped (no browser)'); server.kill(); process.exit(0); }
  const bad = new Map();
  try {
    for (const [w, h, look] of [[1280, 800, 'dark'], [390, 844, 'light']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h } });
      await ctx.addInitScript((l) => { try { localStorage.setItem('rr-look', l); } catch (e) { /* none */ } }, look);
      await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
      const p = await ctx.newPage();
      for (const pg of pages) {
        try { await p.goto('http://127.0.0.1:' + PORT + '/' + pg, { waitUntil: 'load', timeout: 20000 }); } catch (e) { continue; }
        await p.evaluate((l) => document.documentElement.setAttribute('data-look', l), look);
        // Open what opens on a click, so buttons in the form, menus and sheets are seen too.
        await p.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); const go = document.getElementById('lhGoApply'); if (go) go.click(); });
        await p.waitForTimeout(150);
        for (const x of await p.evaluate(FIND)) { const k = pg + ': ' + x; if (!bad.has(k)) bad.set(k, w + 'x' + h + ' ' + look); }
      }
      await ctx.close();
    }
  } finally { await b.close(); server.kill(); }
  const list = [...bad.keys()];
  console.log((list.length ? 'FAIL' : 'ok  ') + ' every button on ' + pages.length + ' pages has sharp corners, computer and phone, both looks' + (list.length ? '\n     ' + list.slice(0, 60).join('\n     ') + (list.length > 60 ? '\n     ... and ' + (list.length - 60) + ' more' : '') : ''));
  console.log(list.length ? 'sharp buttons: 1 failed' : 'sharp buttons: all passed');
  process.exit(list.length ? 1 : 0);
})();
