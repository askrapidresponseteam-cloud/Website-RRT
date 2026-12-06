#!/usr/bin/env node
/**
 * The vet guide on the website (vet.html with assets/rr-coach.js), the app's coaching
 * guide in the browser (6 Dec 2026).
 *
 * In a real browser: the first time the application opens, the guide lights up the five
 * steps on the bar, "applied before?", the step's own part and Next, in that order, with
 * the app's words; a click outside the card presses nothing; it does not start again
 * once done; Skip guide is remembered; "Guide me through it" brings it back; in Hindi it
 * speaks Hindi; the card stays inside the screen from 280 px up. A verified vet is shown
 * where consultations happen, how one goes, the PIN and the account, once.
 *
 * Run: node scripts/test-vet-guide-web.js   (skips without Playwright)
 */
'use strict';
const path = require('path');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
function playwright() {
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } }
  return null;
}
const PW = playwright();
if (!PW) { console.log('vet guide (web): skipped (no Playwright)'); process.exit(0); }
const PORT = 20100 + Math.floor(Math.random() * 400), BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const card = () => { const r = document.querySelector('.rrc'); if (!r) return null; const c = r.querySelector('.rrc-card').getBoundingClientRect();
  return { k: r.querySelector('.rrc-k').textContent, t: r.querySelector('.rrc-t').textContent, inside: c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight }; };

(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/vet'); break; } catch (e) { await sleep(100); } }
  let b; try { b = await PW.chromium.launch(); } catch (e) { console.log('vet guide (web): skipped (no browser)'); process.exit(0); }
  const open = async (w, lang) => {
    const p = await b.newPage({ viewport: { width: w, height: 800 } });
    p.on('pageerror', (e) => { failed++; console.log('FAIL page error: ' + e.message); });
    await p.route('**/*', (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
    if (lang) await p.addInitScript((l) => { try { localStorage.setItem('lang', l); localStorage.setItem('rr-lang', l); } catch (e) { /* none */ } }, lang);
    await p.goto(BASE + '/vet', { waitUntil: 'load' }); await sleep(500);
    return p;
  };
  const walk = async (p) => { const seen = []; for (let i = 0; i < 14; i++) { const c = await p.evaluate(card); if (!c) break; seen.push(c); await p.click('.rrc-next'); await sleep(300); } return seen; };

  const WANT = ['Step 1: Practice', 'Step 2: Registration', 'Step 3: About you', 'Step 4: Documents', 'Step 5: Check and submit', 'Applied before?', 'Where you practise', 'Next checks each step'];
  {
    const p = await open(1280);
    await p.evaluate(() => showJoin()); await sleep(800);
    const first = await p.evaluate(card);
    ok(first && first.k === 'Vet guide · step 1 of 5', 'the guide starts by itself the first time, "Vet guide · step 1 of 5"' + (first ? '' : ' (not shown)'));
    const before = await p.evaluate(() => stage);
    await p.mouse.click(640, 120); await sleep(200);
    ok(await p.evaluate(card) !== null && await p.evaluate(() => stage) === before, 'a click outside the card presses nothing and keeps the guide');
    const seen = await walk(p);
    ok(seen.map((c) => c.t).join('|') === WANT.join('|'), 'the five steps, applied before, the step and Next, with the app’s words (' + seen.map((c) => c.t).join(' > ') + ')');
    await p.reload({ waitUntil: 'load' }); await sleep(400); await p.evaluate(() => showJoin()); await sleep(800);
    ok(!(await p.evaluate(card)), 'done: it does not start again on the first step');
    await p.click('.vg-link a'); await sleep(600);
    ok((await p.evaluate(card) || {}).t === WANT[0], '"Guide me through it" brings it back from the start');
    await p.click('.rrc-skip'); await sleep(300);
    await p.evaluate(() => { stage = 1; reached = 1; showStage(); }); await sleep(800);
    ok(!(await p.evaluate(card)), 'Skip guide is remembered: the next step is not lit up');
    // A verified vet.
    await p.evaluate(() => { localStorage.removeItem('rr_vet_web_ready_v1'); renderStatus({ status: 'approved', profile: { phone: '9876543210' }, pin_set: false }); });
    await sleep(1400);
    const ready = await walk(p);
    const titles = ready.map((c) => c.t);
    ok(titles[0] === 'Consultations happen in the app' && titles.includes('How a consultation goes') && titles.includes('Set your PIN first') && titles[titles.length - 1] === 'Your account',
      'a verified vet: where consultations happen, how one goes, the PIN, the account (' + titles.join(' > ') + ')');
    ok(await p.evaluate(() => document.querySelectorAll('#vhow li').length) === 4, '"How a consultation goes": four steps on the page');
    await p.evaluate(() => renderStatus({ status: 'approved', profile: { phone: '9876543210' }, pin_set: true })); await sleep(1400);
    ok(!(await p.evaluate(card)), 'and only once');
    await p.close();
  }
  {
    const p = await open(390, 'hi');
    await p.evaluate(() => { if (typeof setLang === 'function') setLang('hi'); document.documentElement.lang = 'hi'; showJoin(); }); await sleep(800);
    const c = await p.evaluate(card);
    ok(c && /चरण 1/.test(c.t) && /वेट गाइड/.test(c.k), 'in Hindi it speaks Hindi (' + (c && c.t) + ')');
    await p.close();
  }
  const outside = [];
  for (const w of [280, 320, 360, 390, 768]) {
    const p = await open(w);
    await p.evaluate(() => showJoin()); await sleep(700);
    for (let i = 0; i < 8; i++) { const c = await p.evaluate(card); if (!c) break; if (!c.inside) outside.push(w + ' px: ' + c.t); await p.click('.rrc-next'); await sleep(450); }
    await p.close();
  }
  ok(!outside.length, 'the card stays inside the screen from 280 px up' + (outside.length ? ': ' + outside.join(', ') : ''));
  await b.close();
  console.log(failed ? 'vet guide (web): ' + failed + ' FAILED' : 'vet guide (web): all passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
