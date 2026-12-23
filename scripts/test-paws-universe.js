#!/usr/bin/env node
/* rapid-response.in/paws-universe: the hospital's night page as given
 * (owner, 23 Dec 2026: "use this. and ensure the font and button style aligns
 * with rrt website, change nothing else from this html ... ensure it loads
 * perfectly on all screen sizes. no text alignment issue or render or
 * anything at all"), built by scripts/paws-universe/build.py.
 *  - the RRT site's fonts: Marcellus for display text, Arial for labels and buttons
 *  - the RRT site's buttons: square, a thin light border, the site's blue on hover
 *  - the "not an advertisement, no payment" note first (owner's earlier rule)
 *  - no pause button (owner's earlier rule for this page)
 *  - the photo as a file of its own; no long dashes
 *  - at 26 screen sizes, phones, phones on their side, tablets, laptops and big
 *    screens: no text on top of other text, nothing off the sides or cut off,
 *    no sideways scroll, the footer inside the page, every font loaded
 *  - still linked from the site's footer
 * Run: node scripts/test-paws-universe.js   (the browser part skips without a browser) */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
const s = fs.readFileSync(path.join(WEB, 'paws-universe.html'), 'utf8');

ok(/<title>Paws Universe \| Every Hour Matters<\/title>/.test(s) && /class="scene"/.test(s) && /id="clockDigits"/.test(s) && (s.match(/class="service"/g) || []).length === 4,
  "the hospital's own night page");
ok(/font-family:Marcellus;src:url\('\/assets\/fonts\/home-marcellus\.[0-9a-f]+\.woff2'\)/.test(s), "the website's own Marcellus font file");
const photo = (/href="\/assets\/home\/(paws-universe-night\.[0-9a-f]{8}\.webp)"/.exec(s) || [])[1];
ok(!!photo && fs.existsSync(path.join(WEB, 'assets/home', photo)) && !/data:image\//.test(s), 'the photo is a file of its own, not inside the page');
ok(!/class="motion-control"/.test(s) && !/id="motionControl"/.test(s), 'no pause button');
const body = s.slice(s.indexOf('<body>') + 6).trimStart();
ok(/^<p class="disclose" role="note"><b>Not an advertisement\.<\/b>[^<]*no payment, referral fee or commission[^<]*<\/p>\s*<script>/.test(body), 'the no-payment note is the first thing on the page');
ok(!new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']').test(s), 'no long dashes');
ok(/href="tel:\+917945023371"/.test(s) && /Book a visit<\/a>/.test(s) && />Directions<\/a>/.test(s), 'call, book and directions are all there');
for (const f of ['index.html', 'policy.html', 'talk-to-a-vet.html', 'for-vets.html']) {
  ok(/<nav aria-label="Footer">[^]*?<a href="\/paws-universe">Paws Universe, Ahmedabad<\/a>/.test(fs.readFileSync(path.join(WEB, f), 'utf8')), f + ': the footer links the hospital');
}
const chrome = fs.readFileSync(path.join(WEB, 'scripts/site-chrome/chrome.py'), 'utf8');
ok(/<a href="\/paws-universe">Paws Universe, Ahmedabad<\/a>/.test(chrome), 'the footer template links it too (pages made later get it)');

function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }
const PW = playwright();
const SIZES = [[320, 568], [360, 640], [375, 667], [390, 844], [414, 896], [430, 932], [568, 320], [667, 375], [844, 390], [932, 430],
  [768, 1024], [820, 1180], [1024, 1366], [1024, 768], [1180, 820], [1280, 600], [1280, 720], [1280, 800], [1366, 768], [1440, 900],
  [1536, 864], [1600, 700], [1920, 1080], [2560, 1440], [900, 600], [1100, 900]];

const LAYOUT = () => {
  const q = (x) => [...document.querySelectorAll(x)];
  const out = [];
  const parts = [['the clock', '.clock'], ['"24x7 emergency care"', '.emergency'], ...q('.service').map((e, i) => ['service ' + (i + 1), e]),
    ['the helpline', '.contact'], ['the address', '.address'], ['the buttons', '.routes'], ['the note', '.disclose']]
    .map(([n, x]) => { const e = typeof x === 'string' ? document.querySelector(x) : x; return [n, e.getBoundingClientRect()]; });
  for (let i = 0; i < parts.length; i++) {
    const [n, a] = parts[i];
    if (a.left < -1 || a.right > innerWidth + 1) out.push(n + ' runs off the side');
    for (let j = i + 1; j < parts.length; j++) {
      const [m, c] = parts[j];
      if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) out.push(n + ' overlaps ' + m);
    }
  }
  for (const e of q('.service-label,.contact-number,.contact-label,.open-label,.day,.digits,.period,.address,.action,.disclose')) {
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push('cut off: ' + e.textContent.trim().slice(0, 24));
  }
  const sc = document.querySelector('.scene').getBoundingClientRect(); const ft = document.querySelector('.footer').getBoundingClientRect();
  if (ft.bottom > sc.bottom + 1 || ft.top < sc.top) out.push('the footer falls outside the page');
  if (innerWidth >= innerHeight && innerHeight > 560 && ft.bottom > innerHeight + 1) out.push('the footer is below the screen when the page opens');
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways by ' + (document.documentElement.scrollWidth - innerWidth) + ' px');
  const fam = (x) => getComputedStyle(document.querySelector(x)).fontFamily.split(',')[0].replace(/["']/g, '').trim();
  for (const x of ['.day', '.digits', '.open-label', '.service-label', '.contact-number']) if (fam(x) !== 'Marcellus') out.push(x + ' is not in Marcellus');
  for (const x of ['.action', '.contact-label', '.address', '.period', '.disclose']) if (fam(x) !== 'Arial') out.push(x + ' is not in Arial');
  if (!document.fonts.check('20px Marcellus')) out.push('Marcellus did not load');
  return out;
};

(async () => {
  if (!PW) { console.log('paws universe: browser part skipped (no Playwright)'); return; }
  const PORT = 23900 + Math.floor(Math.random() * 400), BASE = 'http://127.0.0.1:' + PORT;
  const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  let b;
  try { b = await PW.chromium.launch(); } catch (e) { console.log('paws universe: browser part skipped (no browser)'); server.kill(); return; }
  try {
    const bad = [];
    for (const [w, h] of SIZES) {
      const p = await b.newPage({ viewport: { width: w, height: h } });
      const errors = []; p.on('pageerror', (e) => errors.push(e.message));
      await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
      await p.goto(BASE + '/paws-universe.html', { waitUntil: 'load' });
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(700);
      (await p.evaluate(LAYOUT)).concat(errors.map((e) => 'script error: ' + e)).forEach((x) => bad.push(w + 'x' + h + ': ' + x));
      if (w === 1440) {
        const top = await p.evaluate(() => { const r = document.querySelector('.disclose').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.top < 40; });
        ok(top, 'the note is on screen at the top when the page opens');
        const photoOk = await p.evaluate(() => new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth > 1000); i.onerror = () => res(false); i.src = document.querySelector('#sceneArt image').getAttribute('href'); }));
        ok(photoOk, 'the photo loads from its file');
        const btn = await p.evaluate(() => { const c = getComputedStyle(document.querySelector('.action')); return { r: c.borderRadius, b: c.borderTopColor, w: c.borderTopWidth }; });
        ok(btn.r === '0px' && btn.w === '1px' && /rgba\(255, 255, 255, 0\.27/.test(btn.b), "buttons look like the RRT site's (square, thin light border)");
        await p.hover('.action');
        await p.waitForTimeout(400);
        ok(await p.evaluate(() => getComputedStyle(document.querySelector('.action:hover')).backgroundColor === 'rgb(18, 58, 122)'), "and turn the site's blue on hover");
      }
      await p.close();
    }
    ok(!bad.length, 'every screen size: nothing overlaps, nothing runs off or is cut off, no sideways scroll, the right fonts, at ' + SIZES.length + ' sizes'
      + (bad.length ? '\n     ' + bad.slice(0, 16).join('\n     ') : ''));
  } finally { await b.close(); server.kill(); }
})().then(() => { console.log(failed ? 'paws universe: ' + failed + ' failed' : 'paws universe: all passed'); process.exit(failed ? 1 : 0); });
