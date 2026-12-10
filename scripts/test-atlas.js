#!/usr/bin/env node
/**
 * The district atlas on the homepage (owner, 10 Dec 2026): India's districts on a live map,
 * coloured by their published member totals (GET /public/network), a leaderboard that thanks
 * the strong districts, and a nudge for districts still waiting for their first member.
 * Checks: where it sits, that the 330 KB map waits until the section comes near, the colours,
 * the leaderboard (true ranks, medals), the "be the beginning" list, picking a district on the
 * list and on the map, search, numbers without commas, labels that never overlap, both themes,
 * every width from 280 to 1440, and a calm fallback when the totals cannot be fetched.
 * Run: node scripts/test-atlas.js   (skips without Playwright or its browser)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }

// Files first: these need no browser.
const home = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(WEB, 'assets/rr-atlas.css'), 'utf8');
const js = fs.readFileSync(path.join(WEB, 'assets/rr-atlas.js'), 'utf8');
const light = fs.readFileSync(path.join(WEB, 'assets/rr-light.css'), 'utf8');
const dash = new RegExp('[' + String.fromCharCode(0x2012, 0x2013, 0x2014, 0x2015) + ']');
ok(!dash.test(css) && !dash.test(js), 'no long dashes in the atlas files');
ok(home.indexOf('href="/assets/rr-atlas.css"') > 0 && home.indexOf('href="/assets/rr-atlas.css"') < home.indexOf('href="/assets/rr-light.css"'),
  'the atlas styles load before the white theme, so the white theme wins');
ok(/:where\(html\[data-look=light\]\) \.rr-atlas\{/.test(light), 'the white theme has the atlas (make_light.py)');
ok(!/toLocaleString\('en-IN'\)\+|n\.toLocaleString/.test(js), 'numbers are written without commas');
ok(!/id="ra-geo"/.test(home), 'the district outlines are a separate file, not inside the page');

const PW = playwright();
if (!PW) { console.log('atlas: browser checks skipped (no Playwright)'); process.exit(failed ? 1 : 0); }
const PORT = 23300 + Math.floor(Math.random() * 400), BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DATA = fs.readFileSync(path.join(__dirname, 'fixtures/network-sample.json'), 'utf8');
const sample = JSON.parse(DATA);

async function open(b, w, opts = {}) {
  const phone = w < 600;
  const ctx = await b.newContext(phone ? { viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: w, height: 900 } });
  if (opts.look) await ctx.addInitScript((l) => { try { localStorage.setItem('rr-look', l); } catch (e) { /* none */ } }, opts.look);
  const p = await ctx.newPage();
  const errs = [], asked = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/*', (r) => {
    const u = r.request().url();
    if (u.includes('india-districts.json')) asked.push(u);
    if (u.startsWith(BASE)) return r.continue();
    if (/cloudfunctions\.net\/api\/public\/network/.test(u)) {
      if (opts.down) return r.abort();
      return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: DATA });
    }
    return r.abort();
  });
  await p.goto(BASE + '/' + (opts.query || ''), { waitUntil: 'domcontentloaded' });
  return { ctx, p, errs, asked };
}
async function reach(p) {
  await p.evaluate(() => document.querySelector('#districts').scrollIntoView());
  await p.waitForFunction(() => document.querySelectorAll('#districts .ra-district').length > 600, null, { timeout: 15000 }).catch(() => {});
  await p.waitForFunction(() => /\d/.test(document.querySelector('[data-ra=people]').textContent), null, { timeout: 8000 }).catch(() => {});
  await sleep(300);
}

(async () => {
  let b;
  try { b = await PW.chromium.launch(); } catch (e) { console.log('atlas: browser checks skipped (no browser)'); process.exit(failed ? 1 : 0); }
  for (let i = 0; i < 40; i++) { try { await (await fetch(BASE + '/')).text(); break; } catch (e) { await sleep(150); } }

  // Where it sits; the map waits until the section comes near; the totals and the colours
  {
    const { ctx, p, errs, asked } = await open(b, 1440);
    const order = await p.evaluate(() => Array.from(document.querySelectorAll('section[id]')).map((s) => s.id));
    ok(order.indexOf('districts') === order.indexOf('network') + 1, 'the atlas comes right after "Your district" (' + order.join(', ') + ')');
    ok(await p.evaluate(() => !!document.querySelector('.menu a[href="#districts"]') && !!document.querySelector('.rail a[href="#districts"]')), 'the menu and the side rail lead to it');
    await sleep(800);
    ok(!asked.length, 'the 330 KB map is not fetched while the visitor is at the top');
    await reach(p);
    ok(asked.length === 1, 'it is fetched once the section comes near');
    const n = await p.evaluate(() => ({
      districts: document.querySelectorAll('#districts .ra-district').length,
      people: document.querySelector('[data-ra=people]').textContent,
      count: document.querySelector('[data-ra=districts]').textContent,
      bands: ['strong', 'growing', 'early'].map((b) => document.querySelectorAll('#districts .ra-district[data-band=' + b + ']').length),
      fills: ['strong', 'growing', 'early'].map((b) => getComputedStyle(document.querySelector('#districts .ra-district[data-band=' + b + ']')).fill),
    }));
    ok(n.districts === 641, 'every district is drawn (' + n.districts + ')');
    ok(n.people === sample.people + (sample.approx ? '+' : ''), 'the people total, written plainly (' + n.people + ')');
    ok(n.count === String(sample.list.length), 'the districts total (' + n.count + ')');
    ok(n.bands.every((x) => x > 0), 'all three colours are on the map: 100+ ' + n.bands[0] + ', 1-99 ' + n.bands[1] + ', waiting ' + n.bands[2]);
    ok(new Set(n.fills).size === 3, 'each band has its own colour (' + n.fills.join(', ') + ')');
    const text = await p.evaluate(() => document.querySelector('#districts').innerText);
    ok(!/\d,\d{3}/.test(text), 'no commas in any number');
    ok(!dash.test(text), 'no long dashes on screen');

    // the leaderboard: true ranks and medals
    const rows = await p.evaluate(() => Array.from(document.querySelectorAll('.ra-row')).map((r) => ({ rank: r.querySelector('.ra-rank').textContent, medal: r.querySelector('.ra-rank').className, name: r.querySelector('b').textContent, n: r.querySelector('.ra-number').textContent })));
    const top = sample.list.slice().sort((a, c) => c.people - a.people);
    ok(rows[0] && rows[0].name === top[0].name && rows[0].rank === '01' && /m1/.test(rows[0].medal), 'the leader comes first with the gold medal (' + (rows[0] && rows[0].name) + ')');
    ok(rows[1] && /m2/.test(rows[1].medal) && rows[2] && /m3/.test(rows[2].medal) && rows[3] && !/medal/.test(rows[3].medal), 'silver and bronze for 2 and 3, none for 4');
    await p.click('[data-page="1"]');
    ok(await p.evaluate(() => document.querySelector('.ra-row .ra-rank').textContent === '05' && !/medal/.test(document.querySelector('.ra-row .ra-rank').className)), 'the next page carries on at 05, with no medal');

    // a strong district: thanks
    await p.click('[data-page="-1"]');
    await p.click('.ra-row');
    const thanks = await p.evaluate(() => [document.querySelector('[data-ra=selected-kicker]').textContent, document.querySelector('[data-ra=selected-title]').textContent, document.querySelector('[data-ra=join-label]').textContent]);
    ok(/CELEBRATE/.test(thanks[0]) && thanks[1] === 'Thank you, ' + top[0].name + '.', 'a strong district is thanked (' + thanks[1] + ')');
    ok(thanks[2] === 'Join ' + top[0].name, 'and invites one more (' + thanks[2] + ')');
    ok(await p.evaluate(() => !document.querySelector('.ra-share').disabled && getComputedStyle(document.querySelector('.ra-share')).display !== 'none'), 'sharing appears once a district is chosen');
    ok(/district=/.test(p.url()), 'the address keeps the district, so the link can be shared');

    // search keeps true ranks
    const third = top[2];
    await p.fill('.ra-search input', third.name.toLowerCase());
    await sleep(150);
    const found = await p.evaluate(() => { const r = document.querySelector('.ra-row'); return r && [r.querySelector('b').textContent, r.querySelector('.ra-rank').textContent]; });
    ok(found && found[0] === third.name && found[1] === '03', 'search shows a district with its real rank (' + found + ')');
    await p.fill('.ra-search input', '');

    // the waiting districts: a nudge to be the first
    await p.click('[data-mode="early"]');
    await sleep(150);
    const early = await p.evaluate(() => ({ title: document.querySelector('[data-ra=list-title]').textContent, count: document.querySelector('[data-ra=list-count]').textContent, n: document.querySelector('.ra-row .ra-number').textContent }));
    ok(/starts with someone/.test(early.title) && /waiting$/.test(early.count) && early.n === 'Join early', 'the waiting districts are listed, each with "Join early" (' + early.count + ')');
    await p.click('.ra-row');
    const nudge = await p.evaluate(() => [document.querySelector('[data-ra=selected-title]').textContent, document.querySelector('[data-ra=join-label]').textContent, document.querySelector('.ra-join').getAttribute('href')]);
    ok(/ starts with you\.$/.test(nudge[0]) && nudge[1] === 'Be an early member' && nudge[2] === '#get-app', 'a waiting district is asked to be the first (' + nudge[0] + ')');

    // the map itself: tap a waiting district
    const box = await p.evaluate(() => { const d = document.querySelector('#districts .ra-district[data-band=early]'); const r = d.getBoundingClientRect(); d.scrollIntoView({ block: 'center' }); return !!r.width; });
    ok(box, 'waiting districts are on the map');
    await p.evaluate(() => document.querySelector('#districts .ra-district[data-band=early]').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    ok(await p.evaluate(() => / starts with you\.$/.test(document.querySelector('[data-ra=selected-title]').textContent) && !!document.querySelector('#districts .ra-district.selected')), 'tapping a district on the map picks it');

    // the colour key filters
    await p.click('.ra-legend [data-band=strong]');
    ok(await p.evaluate(() => document.querySelectorAll('#districts .ra-district.muted').length > 500 && !document.querySelector('#districts .ra-district[data-band=strong].muted')), 'the colour key shows one band at a time');
    await p.click('.ra-legend [data-band=all]');

    // labels: named beacons never overlap
    const clash = await p.evaluate(() => {
      const t = Array.from(document.querySelectorAll('#districts .ra-labels text')).map((n) => n.getBoundingClientRect());
      let c = 0; for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const a = t[i], d = t[j]; if (a.left < d.right && a.right > d.left && a.top < d.bottom && a.bottom > d.top) c++; }
      return [t.length, c];
    });
    ok(clash[0] >= 6 && clash[1] === 0, 'the map names its brightest districts with no label on another (' + clash[0] / 2 + ' names)');
    ok(!errs.length, 'no script errors' + (errs.length ? ': ' + errs.join('; ') : ''));
    await ctx.close();
  }

  // A shared link opens on its district
  {
    const id = encodeURIComponent(sample.list[0].state + '|' + sample.list[0].key);
    const { ctx, p } = await open(b, 1280, { query: '?district=' + id + '#districts' });
    await reach(p);
    ok(await p.evaluate(() => /^Thank you, /.test(document.querySelector('[data-ra=selected-title]').textContent)), 'a shared link opens with its district chosen');
    await ctx.close();
  }

  // Every width, both themes: nothing spills sideways, text stays readable
  for (const look of ['', 'light']) {
    for (const w of [280, 360, 390, 768, 1024, 1440]) {
      const { ctx, p, errs } = await open(b, w, { look });
      await reach(p);
      const r = await p.evaluate(() => {
        const s = document.querySelector('#districts');
        const bad = [];
        const sr = s.getBoundingClientRect();
        s.querySelectorAll('h2,h3,p,b,small,span,a,button,strong,input').forEach((n) => {
          const b = n.getBoundingClientRect();
          if (!b.width || getComputedStyle(n).visibility === 'hidden') return;
          if (b.right > sr.right + 1 || b.left < sr.left - 1) bad.push(n.className || n.tagName);
        });
        const bg = getComputedStyle(s).backgroundColor, ink = getComputedStyle(s.querySelector('h2')).color, row = getComputedStyle(s.querySelector('.ra-name b') || s).color;
        return { over: s.scrollWidth - s.clientWidth, page: document.documentElement.scrollWidth - innerWidth, bad: bad.slice(0, 4), bg, ink, row };
      });
      const tag = (look || 'dark') + ' ' + w;
      // the section clips its own glow (overflow hidden), so what counts is the page and the words
      ok(r.page <= 1 && !r.bad.length, tag + ': nothing spills sideways' + (r.bad.length ? ' (' + r.bad.join(', ') + ')' : ''));
      const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
      ok(look ? r.bg === 'rgb(255, 255, 255)' : lum(r.bg) < 0.1, tag + ': the ground is ' + (look ? 'pure white' : 'night dark') + ' (' + r.bg + ')');
      ok(Math.abs(lum(r.ink) - lum(r.bg)) > 0.6 && Math.abs(lum(r.row) - lum(r.bg)) > 0.5, tag + ': the heading and the names stand out from the ground');
      ok(!errs.length, tag + ': no script errors' + (errs.length ? ': ' + errs.join('; ') : ''));
      await ctx.close();
    }
  }

  // The totals cannot be fetched: the map still draws, and says so plainly
  {
    const { ctx, p, errs } = await open(b, 1280, { down: true });
    await p.evaluate(() => document.querySelector('#districts').scrollIntoView());
    await p.waitForFunction(() => /unavailable/.test(document.querySelector('[data-ra=status]').textContent), null, { timeout: 15000 }).catch(() => {});
    const s = await p.evaluate(() => ({ status: document.querySelector('[data-ra=status]').textContent, map: document.querySelectorAll('#districts .ra-district').length, empty: (document.querySelector('.ra-empty') || {}).textContent || '' }));
    ok(/Totals unavailable/.test(s.status) && s.map > 600, 'with the totals down, the map still draws and says why (' + s.status + ')');
    ok(/loading|join link/.test(s.empty), 'the list explains itself instead of standing empty');
    ok(!errs.length, 'no script errors with the totals down');
    await ctx.close();
  }

  await b.close();
  console.log(failed ? '\n' + failed + ' atlas check(s) FAILED' : '\natlas: all checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL atlas: ' + e.message); process.exit(1); });
