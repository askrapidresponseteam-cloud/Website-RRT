#!/usr/bin/env node
/* The site menu (the burger) fits the screen with no scrolling, and no
 * rule cuts a line's letters (owner, 23 Dec 2026: "dont need scroll and ensure
 * lines dont cut anything"). For the homepage's menu (9 lines) and the shared
 * menu on the other pages, at phone, tablet, laptop and desktop sizes, in the
 * dark and the white look:
 *  - the open menu needs no scrolling
 *  - every line sits below the top bar, inside the screen
 *  - each line's letters, descenders (y, p, J) included, end above the rule
 *    under it, and start below the rule above it */
'use strict';
const path = require('path');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }
const PW = playwright();
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
const SIZES = [[320, 568], [360, 640], [390, 844], [414, 896], [768, 1024], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080]];
(async () => {
  if (!PW) { console.log('menu fit: skipped (no Playwright)'); return; }
  const PORT = 24100 + Math.floor(Math.random() * 400), BASE = 'http://127.0.0.1:' + PORT;
  const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  let b;
  try { b = await PW.chromium.launch(); } catch (e) { console.log('menu fit: skipped (no browser)'); server.kill(); return; }
  try {
    for (const page of ['/index.html', '/faq.html']) {
      for (const look of ['dark', 'light']) {
        const bad = [];
        for (const [w, h] of SIZES) {
          const p = await b.newPage({ viewport: { width: w, height: h } });
          await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
          await p.addInitScript((l) => { try { localStorage.setItem('rr-look', l); } catch (e) { /* none */ } }, look);
          await p.goto(BASE + page, { waitUntil: 'load' });
          await p.evaluate((l) => document.documentElement.setAttribute('data-look', l), look);
          await p.click('.burger');
          await p.waitForTimeout(500);
          const r = await p.evaluate(() => {
            const m = document.querySelector('.menu'); const hb = document.querySelector('.header').getBoundingClientRect().bottom;
            const out = { scroll: m.scrollHeight - m.clientHeight, lines: [] };
            const links = [...m.querySelectorAll('nav a')];
            links.forEach((a, i) => {
              const box = a.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(a);
              const ink = range.getBoundingClientRect(); const bw = parseFloat(getComputedStyle(a).borderBottomWidth) || 0;
              const ruleTop = box.bottom - bw; const above = i ? links[i - 1].getBoundingClientRect().bottom : hb;
              out.lines.push({ t: a.textContent.trim(), underBar: ink.top < hb, outside: box.bottom > innerHeight, cutBelow: ink.bottom > ruleTop, cutAbove: ink.top < above });
            });
            return out;
          });
          if (r.scroll > 0) bad.push(w + 'x' + h + ': the menu scrolls ' + r.scroll + ' px');
          r.lines.forEach((l) => { if (l.underBar || l.outside || l.cutBelow || l.cutAbove) bad.push(w + 'x' + h + ': "' + l.t + '"' + (l.underBar ? ' under the top bar' : '') + (l.outside ? ' off the screen' : '') + (l.cutBelow ? ' touches the rule below' : '') + (l.cutAbove ? ' touches the rule above' : '')); });
          await p.close();
        }
        ok(!bad.length, page + ' (' + look + '): the menu fits with no scrolling and no rule cuts a line, at ' + SIZES.length + ' sizes' + (bad.length ? '\n     ' + bad.slice(0, 12).join('\n     ') : ''));
      }
    }
  } finally { await b.close(); server.kill(); }
})().then(() => { console.log(failed ? 'menu fit: ' + failed + ' failed' : 'menu fit: all passed'); process.exit(failed ? 1 : 0); });
