#!/usr/bin/env node
/**
 * Standing rule: no right-click menu anywhere on the website (text fields and a phone's
 * long-press excepted). Every page must carry the blocker, and on the homepage and a shop
 * page a real right-click must be refused while a right-click in a text field is not.
 * Run: node scripts/test-no-right-click.js   (the browser part skips without Playwright)
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
const pages = fs.readdirSync(WEB).filter((f) => f.endsWith('.html')).concat(fs.readdirSync(path.join(WEB, 'report')).filter((f) => f.endsWith('.html')).map((f) => 'report/' + f));
// Kept exactly as the owner gave it, apart from the font and the logo
// (owner, 22 Dec 2026: "ditto this html only - only diff being font").
const AS_GIVEN = ['paws-universe.html'];
const missing = pages.filter((f) => AS_GIVEN.includes(f) ? false : true).filter((f) => { const s = fs.readFileSync(path.join(WEB, f), 'utf8'); return !/rr-site\.js/.test(s) && !/addEventListener\('contextmenu'/.test(s); });
ok(!missing.length, 'every one of the ' + pages.length + ' pages blocks the right-click menu' + (missing.length ? ': not ' + missing.join(', ') : ''));
function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }
const PW = playwright();
(async () => {
  if (!PW) { console.log('no right-click: browser part skipped (no Playwright)'); return; }
  const PORT = 23100 + Math.floor(Math.random() * 400), BASE = 'http://127.0.0.1:' + PORT;
  const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  let b;
  try { b = await PW.chromium.launch(); } catch (e) { console.log('no right-click: browser part skipped (no browser)'); server.kill(); return; }
  for (const pg of ['/', '/shop', '/faq']) {
    const p = await b.newPage();
    await p.route('**/*', (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
    await p.goto(BASE + pg, { waitUntil: 'load' }); await new Promise((r) => setTimeout(r, 600));
    const res = await p.evaluate(() => {
      const fire = (el) => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }); el.dispatchEvent(e); return e.defaultPrevented; };
      const field = document.querySelector('input:not([type=hidden]), textarea') || Object.assign(document.body.appendChild(document.createElement('input')), {});
      return { page: fire(document.querySelector('h1, h2, p') || document.body), field: fire(field) };
    });
    // (The FAQ's own protected script refuses it in its search box too: allowed.)
    ok(res.page && (pg === '/faq' || !res.field), pg + ': a right-click is refused' + (pg === '/faq' ? '' : ', but not in a text field') + ' (' + JSON.stringify(res) + ')');
    await p.close();
  }
  await b.close(); server.kill();
})().then(() => { console.log(failed ? `no right-click: ${failed} failed` : 'no right-click: all passed'); process.exit(failed ? 1 : 0); });
