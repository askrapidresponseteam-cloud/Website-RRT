#!/usr/bin/env node
/**
 * The network page (/network), in the homepage atlas's look (rebuilt 10 Dec 2026), in a real
 * browser, fed by the backend's own answer (backend/functions/public_network.js view()), so
 * what is tested is what ships:
 *   - the hero: people, districts lit, districts waiting, states; the next milestone; when it
 *     was counted; today's line (a different one each visit, every number true) and Join;
 *   - the map: every Census 2011 district drawn and coloured (100+, 1 to 99, waiting), lights
 *     inside lit districts, the brightest named with no label on another, the colour key,
 *     zooming to a district or a state and back; West in Delhi, not Sikkim; a district made
 *     after 2011 drawn in the one it came from; no map server asked for anything;
 *   - the card: all of India, a district (thanks or "be the first", ranks, next milestone,
 *     Join, WhatsApp invite, link), a state (lit of total, the districts waiting);
 *   - search (districts and states), shared links (?district=, ?state=);
 *   - the leaderboards: top districts (podium), top states, most connected, be the first;
 *   - Hindi; phones (an Android phone gets one Join today button); every width, both themes;
 *   - a failed load says so and can be tried again; an empty network; one GET, nothing sent.
 *
 * Run: node scripts/test-network.js   (SHOTS=dir saves screenshots)
 * Skips (exit 0) where Playwright is not installed.
 */
'use strict';
const path = require('path');
const { spawn } = require('child_process');

function playwright() {
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) {
    try { return require(p); } catch (e) { /* next */ }
  }
  return null;
}
const PW = playwright();
if (!PW) { console.log('network page: skipped (Playwright not installed)'); process.exit(0); }

const PN = require(path.join(__dirname, '..', '..', '..', 'backend', 'functions', 'public_network.js'));
const NOW = Date.now();
const ANSWER = PN.view({
  districts: { udupi: 48, dakshina_kannada: 254, pune: 1213, nowhere_land: 2 },
  states: { udupi: { name: 'Karnataka' }, dakshina_kannada: { name: 'Karnataka' }, pune: { name: 'Maharashtra' }, nowhere_land: { name: '' } },
  built_at: NOW - 40 * 60e3,
});
const EMPTY = PN.view({ districts: {}, states: {}, built_at: NOW });
const DELHI = PN.view({ districts: { west: 40, medchal_malkajgiri: 26 }, states: { west: { name: 'Delhi' }, medchal_malkajgiri: { name: 'Telangana' } }, built_at: NOW });
/* Every number a line may say: the total, the number of districts, a
   district's count, or one more than it. */
const TRUE_NUMBERS = new Set(['1500+', '4']);
ANSWER.list.forEach((r) => { TRUE_NUMBERS.add(String(r.people) + (r.approx ? '+' : '')); if (!r.approx) TRUE_NUMBERS.add(String(r.people + 1)); });
const numbersIn = (t) => (t.match(/\d[\d,]*\+?/g) || []);

// The map has every district the app and backend can name.
{
  const fs = require('fs');
  const BF = path.join(__dirname, '..', '..', '..', 'backend', 'functions');
  const { districtKey } = require(path.join(BF, 'lib', 'district_geo.js'));
  const src = JSON.parse(fs.readFileSync(path.join(BF, 'assets', 'dists11.geojson'), 'utf8')).features.map((f) => districtKey(f.properties.DISTRICT));
  const mapKeys = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'network', 'india-districts.json'), 'utf8')).districts.features.map((f) => f.properties.k));
  const missing = [...new Set(src)].filter((k) => !mapKeys.has(k));
  if (missing.length) { console.log('FAIL the map lacks districts: ' + missing.slice(0, 5).join(', ') + ' (run scripts/build-network-map.js)'); process.exit(1); }
  console.log('ok   the map has all ' + mapKeys.size + ' district keys the app and backend use');
}

const API = 'https://asia-south1-rrt-new-backend.cloudfunctions.net/api/public/network';
const PORT = 19000 + Math.floor(Math.random() * 1000);
const BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), path.join(__dirname, '..'), String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });

let failed = 0;
const check = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
// What a person sees: the shown text, with a space between elements.
const SEEN = (e) => {
  const parts = [];
  (function walk(n) {
    n.childNodes.forEach((c) => {
      if (c.nodeType === 3) parts.push(c.textContent);
      else if (c.nodeType === 1 && getComputedStyle(c).display !== 'none' && !c.hidden) walk(c);
    });
  })(e);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
};
const text = (page, sel) => page.$eval(sel, SEEN).catch(() => '');

async function open(browser, size, opts = {}) {
  const ctx = await browser.newContext({ viewport: size, userAgent: opts.ua });
  if (opts.look) await ctx.addInitScript((l) => { try { localStorage.setItem('rr-look', l); } catch (e) { /* none */ } }, opts.look);
  const calls = [];
  const foreign = [];
  let mode = opts.mode || 'ok';
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u === API) {
      calls.push(r.request().method());
      if (mode === 'fail') return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"internal"}', headers: { 'access-control-allow-origin': '*' } });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mode === 'empty' ? EMPTY : mode === 'delhi' ? DELHI : ANSWER), headers: { 'access-control-allow-origin': '*' } });
    }
    if (u.startsWith(BASE)) return r.continue();
    foreign.push(u);
    return r.abort();
  });
  if (opts.hindi) await ctx.addInitScript(() => { try { localStorage.setItem('lang', 'hi'); } catch (e) { /* none */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page, calls, foreign, errors, setMode: (m) => { mode = m; } };
}

const FLAGS = /^https:\/\/firestore\.googleapis\.com\/v1\/projects\/rrt-new-backend\/databases\/\(default\)\/documents\/app_config\/flags/;
const ready = (page) => page.waitForFunction(() => document.querySelectorAll('.nwx-d').length > 600 && /\d/.test((document.querySelector('[data-n=people]') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DASH = new RegExp('[' + String.fromCharCode(0x2012, 0x2013, 0x2014, 0x2015) + ']');

(async () => {
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + '/network'); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); }
  }
  let browser;
  try { browser = await PW.chromium.launch(); } catch (e) { console.log('network page: skipped (no browser: ' + e.message.split('\n')[0] + ')'); process.exit(0); }
  const shots = process.env.SHOTS;
  const lit = ANSWER.list.filter((r) => r.people > 0);
  const byPeople = lit.slice().sort((a, b) => b.people - a.people);
  const label = (r) => String(r.people) + (r.approx ? '+' : '');

  // ---- desktop: the hero, the map, the card, the leaderboards ---------------
  {
    const { page, calls, foreign, errors, ctx } = await open(browser, { width: 1366, height: 860 });
    await page.goto(BASE + '/network', { waitUntil: 'domcontentloaded' });
    await ready(page);
    await sleep(1300);   // the count-up
    check(/People helping animals\. District by district\./.test(await text(page, 'h1')), 'the heading');
    const hero = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-n]')].map((n) => [n.getAttribute('data-n'), n.textContent])));
    const mapKeys = await page.evaluate(() => document.querySelectorAll('.nwx-d').length);
    check(hero.people === '1500+' && hero.lit === '4' && hero.states === String(ANSWER.states), 'the hero: 1500+ people, 4 districts lit, ' + ANSWER.states + ' states (' + JSON.stringify(hero) + ')');
    check(hero.waiting === String(mapKeys - 3), 'districts waiting: every map district with nobody yet (' + hero.waiting + ' of ' + mapKeys + ')');
    check(/Next milestone for India: 2000/.test(await text(page, '#nwGoal')) && /500 more people/.test(await text(page, '#nwGoal')), 'the next milestone for India (' + await text(page, '#nwGoal') + ')');
    check(/^Updated at /.test(await text(page, '#nwStatus')), 'when it was counted (' + await text(page, '#nwStatus') + ')');
    check(/^ALL OF INDIA|^All of India/i.test(await text(page, '.nwx-card-k')) && await text(page, '#nwNum') === '1500+ people', 'the card: all of India, 1500+ people');
    check(/in 4 districts across 2 states/.test(await text(page, '.nwx-card-sub')), 'in how many districts and states (' + await text(page, '.nwx-card-sub') + ')');
    const mini = await page.$$eval('.nwx-mini-row b', (n) => n.map((x) => x.textContent));
    check(mini.join('|') === byPeople.slice(0, 3).map((r) => r.name).join('|'), 'the card names the three leading districts (' + mini.join(', ') + ')');

    // the map
    const m = await page.evaluate(() => {
      const bands = {}; document.querySelectorAll('.nwx-d').forEach((d) => { bands[d.getAttribute('data-band')] = (bands[d.getAttribute('data-band')] || 0) + 1; });
      const fill = (b) => getComputedStyle(document.querySelector('.nwx-d[data-band=' + b + ']')).fill;
      const t = [...document.querySelectorAll('.nwx-labels text')].map((n) => n.getBoundingClientRect());
      let clash = 0; for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const a = t[i], b = t[j]; if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) clash++; }
      const box = document.querySelector('.nwx-universe').getBoundingClientRect();
      return { bands, fills: [fill('strong'), fill('growing'), fill('early')], lights: Number(document.getElementById('nwMap').getAttribute('data-lights')), names: t.length / 2, clash, w: box.width, h: box.height };
    });
    check(m.bands.strong === 2 && m.bands.growing === 1 && m.bands.early === mapKeys - 3, 'colours: Pune and Dakshina Kannada 100+, Udupi 1 to 99, the rest waiting (' + JSON.stringify(m.bands) + ')');
    check(new Set(m.fills).size === 3, 'three colours (' + m.fills.join(', ') + ')');
    check(m.lights > mapKeys, 'lights inside the districts (' + m.lights + ')');
    // Udupi sits next to Dakshina Kannada, so only the brighter of the two carries a name
    check(m.names === 2 && m.clash === 0, 'the brightest districts are named on the map, spread out, no label on another (' + m.names + ')');
    check(m.w > 600 && m.h > 600, 'the map is big beside the card (' + Math.round(m.w) + 'x' + Math.round(m.h) + ')');
    await page.click('.nwx-legend [data-band=early]');
    check(await page.evaluate(() => document.querySelectorAll('.nwx-d.muted').length === 3), 'the colour key shows one colour at a time');
    await page.click('.nwx-legend [data-band=all]');

    // search, a district, back
    await page.fill('#nwSearch', 'udu');
    const res = await page.$$eval('.nwx-res b', (n) => n.map((x) => x.textContent));
    check(res[0] === 'Udupi', 'search: what starts with the words comes first (' + res.join(', ') + ')');
    await page.click('.nwx-res');
    await sleep(900);
    const u = await page.evaluate(() => ({
      t: document.getElementById('nwPlace').textContent, n: document.getElementById('nwNum').textContent,
      badges: [...document.querySelectorAll('.nwx-badge')].map((b) => b.textContent), goal: document.querySelector('.nwx-card .nwx-goal').textContent,
      join: document.querySelector('.nwx-card .nwx-btn').textContent, wa: document.querySelector('.nwx-wa').href,
      vb: document.getElementById('nwMap').getAttribute('viewBox').split(' ').map(Number), picked: document.getElementById('nwMap').getAttribute('data-picked'),
      url: location.search,
    }));
    check(u.t === 'Udupi' && u.n === '48people', 'a district picked: Udupi, 48 people (' + u.n + ')');
    check(u.badges.includes('#3 in India') && u.badges.includes('#2 in Karnataka') && u.badges.includes('Growing circle'), 'its ranks and its level (' + u.badges.join(', ') + ')');
    check(/Next milestone: 50/.test(u.goal) && /2 more people to reach 50/.test(u.goal), 'its next milestone (' + u.goal + ')');
    check(u.join === 'Join Udupi', 'and Join Udupi');
    check(/^https:\/\/wa\.me\/\?text=/.test(u.wa) && decodeURIComponent(u.wa).includes('https://rapid-response.in/network?district=Karnataka%7Cudupi'), 'invite on WhatsApp, with a link to Udupi (' + decodeURIComponent(u.wa).slice(0, 90) + ')');
    check(u.vb[2] < 300 && u.picked === 'Karnataka|udupi', 'the map zooms to it (' + u.vb.map(Math.round).join(' ') + ')');
    check(/district=Karnataka%7Cudupi/.test(u.url), 'the address keeps it, so the link can be shared');
    await page.click('.nwx-back');
    // The zoom-out ANIMATES the viewBox: wait for it to settle (reading it
    // mid-flight failed this check once under parallel-suite load, 15 Dec).
    await page.waitForFunction(() => document.getElementById('nwMap').getAttribute('viewBox') === '40.00 40.00 760.00 800.00', null, { timeout: 8000 }).catch(() => { /* judged below */ });
    check(await text(page, '#nwNum') === '1500+ people' && (await page.getAttribute('#nwMap', 'viewBox')) === '40.00 40.00 760.00 800.00', 'and back to all of India');

    // a district with nobody yet, picked on the map
    await page.evaluate(() => document.querySelector('.nwx-d[data-k=lucknow]').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await sleep(700);
    check(await text(page, '#nwPlace') === 'Lucknow' && await text(page, '#nwNum') === '0 people' && /Nobody here yet\. Be the first\./.test(await text(page, '.nwx-card-sub')), 'a district with nobody yet asks for its first person');
    check(await text(page, '.nwx-card .nwx-btn') === 'Be the first in Lucknow', 'with Be the first in Lucknow');
    await page.evaluate(() => document.querySelector('.nwx-d[data-k=dakshina_kannada]').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await sleep(500);
    check(await text(page, '#nwPlace') === 'Dakshina Kannada' && await text(page, '#nwNum') === '250+ people' && /Thank you, Dakshina Kannada/.test(await text(page, '.nwx-card-sub')), 'a strong district is thanked');

    // a state
    await page.fill('#nwSearch', 'karna');
    await page.click('.nwx-res');
    await sleep(800);
    const k = await page.evaluate(() => ({ t: document.getElementById('nwPlace').textContent, goal: document.querySelector('.nwx-card .nwx-goal').textContent, chips: document.querySelectorAll('.nwx-chip').length, more: (document.querySelector('.nwx-chip-more') || {}).textContent, vb: document.getElementById('nwMap').getAttribute('viewBox').split(' ').map(Number) }));
    check(k.t === 'Karnataka' && /2 of 30 districts lit/.test(k.goal) && /28 still waiting/.test(k.goal), 'a state: 2 of 30 districts lit, 28 waiting (' + k.goal + ')');
    check(k.chips === 8 && k.more === 'and 20 more', 'with the districts waiting there, to pick');
    check(k.vb[2] < 400, 'the map zooms to the state');
    await page.click('.nwx-chip');
    await sleep(500);
    check(/^Be the first in /.test(await text(page, '.nwx-card .nwx-btn')), 'tapping one picks it');

    // the leaderboards
    await page.evaluate(() => document.getElementById('leaderboards').scrollIntoView());
    const pod = await page.$$eval('.nwx-pod', (n) => n.map((x) => x.className.match(/p\d/)[0] + ':' + x.querySelector('b').textContent + ':' + x.querySelector('strong').textContent));
    check(pod.join('|') === 'p2:' + byPeople[1].name + ':' + label(byPeople[1]) + '|p1:' + byPeople[0].name + ':' + label(byPeople[0]) + '|p3:' + byPeople[2].name + ':' + label(byPeople[2]), 'top districts: a podium, gold in the middle (' + pod.join(', ') + ')');
    check(await page.$$eval('.nwx-row b', (n) => n.map((x) => x.textContent).join('|')) === byPeople.slice(3).map((r) => r.name).join('|'), 'then the rest, ranked');
    await page.click('[data-board=states]');
    check((await page.$$eval('.nwx-pod.p1 b', (n) => n.map((x) => x.textContent)))[0] === 'Maharashtra', 'top states: Maharashtra first');
    await page.click('[data-board=reach]');
    const reach = await page.$$eval('.nwx-row', (n) => n.map((x) => x.querySelector('b').textContent + ' ' + x.querySelector('.nwx-row-n').textContent));
    check(reach[0] === 'Karnataka 7%' && reach[1] === 'Maharashtra 3%', 'most connected: the share of districts lit (' + reach.join(', ') + ')');
    await page.click('[data-board=waiting]');
    check(new RegExp('^' + (mapKeys - 3) + ' districts have nobody yet').test(await text(page, '#nwBoardNote')) && (await page.$$('.nwx-wait-d')).length === 20, 'be the first: the districts waiting, 20 at a time');
    await page.selectOption('.nwx-wait-pick select', 'Karnataka');
    check((await page.$$('.nwx-wait-d')).length === 20 && await page.isVisible('#nwMore'), 'by state');
    await page.click('#nwMore');
    check((await page.$$('.nwx-wait-d')).length === 28 && !(await page.isVisible('#nwMore')), '+ Show more shows the rest');
    await page.click('.nwx-wait-d');
    await sleep(600);
    check(/^Be the first in /.test(await text(page, '.nwx-card .nwx-btn')), 'and tapping one takes you to it on the map');

    const all = await page.evaluate(() => document.getElementById('nw').innerText);
    check(!/\d,\d{3}/.test(all), 'no commas in numbers');
    check(!DASH.test(all), 'no long dashes');
    check(/href="\/network"/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8')), 'the homepage links here');
    if (shots) await page.screenshot({ path: path.join(shots, 'network-desktop.png'), fullPage: true });

    // Hindi
    await page.click('.rr-lang button[data-l=hi]');
    await page.click('.nwx-back').catch(() => {});
    await sleep(300);
    check(/जानवरों की मदद करते लोग/.test(await text(page, 'h1')) && /लोग$/.test(await text(page, '#nwNum')) && /पूरा भारत/.test(await text(page, '.nwx-card-k')), 'Hindi: the heading and the card');
    check(/पर अपडेट$/.test(await text(page, '#nwStatus')) && /[ऀ-ॿ]/.test(await text(page, '#nwJoinLine')) && await text(page, '#nwJoinK') === 'आज', 'Hindi: when it was counted, today\'s line');
    check(/[ऀ-ॿ]/.test(await text(page, '#nwBoardNote')) && /भारत का अगला पड़ाव/.test(await text(page, '#nwGoal')), 'Hindi: the leaderboards and the milestone');
    check(calls.length === 1 && calls[0] === 'GET', 'one GET, nothing sent (' + calls.join(',') + ')');
    const other = foreign.filter((x) => !FLAGS.test(x));
    check(other.length === 0, 'no other server asked for anything: no map tiles (' + other.slice(0, 3).join(', ') + ')');
    check(errors.length === 0, 'desktop: no script errors ' + JSON.stringify(errors));
    await ctx.close();
  }

  // ---- shared links ------------------------------------------------------------
  {
    const r = await open(browser, { width: 1280, height: 800 });
    await r.page.goto(BASE + '/network?district=Maharashtra%7Cpune', { waitUntil: 'domcontentloaded' });
    await ready(r.page); await sleep(800);
    check(await text(r.page, '#nwPlace') === 'Pune', 'a shared district link opens on it');
    await r.page.goto(BASE + '/network?state=Karnataka', { waitUntil: 'domcontentloaded' });
    await ready(r.page); await sleep(800);
    check(await text(r.page, '#nwPlace') === 'Karnataka', 'a shared state link opens on it');
    await r.ctx.close();
  }

  // ---- phones, every width, both themes ------------------------------------------
  for (const look of ['', 'light']) {
    for (const w of [280, 360, 390, 768, 1024, 1440]) {
      const r = await open(browser, { width: w, height: w < 700 ? 844 : 900 }, { look });
      await r.page.goto(BASE + '/network', { waitUntil: 'domcontentloaded' });
      await ready(r.page); await sleep(300);
      const lay = await r.page.evaluate(() => {
        const vw = innerWidth, bad = [];
        document.querySelectorAll('#nw *').forEach((n) => {
          if (n.closest('svg')) return;
          const b = n.getBoundingClientRect();
          if (b.width && (b.right > vw + 1 || b.left < -1)) bad.push(n.className || n.tagName);
        });
        const map = document.querySelector('.nwx-universe').getBoundingClientRect(), main = document.getElementById('nw').getBoundingClientRect();
        const card = document.getElementById('nwCard'), t = document.querySelector('.nwx-card-n strong');
        return { over: document.documentElement.scrollWidth - vw, bad: bad.slice(0, 4), mapW: map.width, vw: main.width, bg: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.querySelector('#nw h1')).color, num: getComputedStyle(t).color, cardBg: getComputedStyle(card).backgroundColor };
      });
      const tag = (look || 'dark') + ' ' + w;
      check(lay.over <= 0 && !lay.bad.length, tag + ': nothing wider than the screen' + (lay.bad.length ? ' (' + lay.bad.join(', ') + ')' : ''));
      if (w < 800) check(lay.mapW >= lay.vw - 2, tag + ': the map spans the page (' + Math.round(lay.mapW) + ' of ' + Math.round(lay.vw) + ')');
      const lum = (c) => { const x = c.match(/[\d.]+/g).map(Number); return (0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2]) / 255; };
      check(look ? lum(lay.bg) > 0.95 && lum(lay.ink) < 0.2 : lum(lay.bg) < 0.06 && lum(lay.ink) > 0.8, tag + ': ' + (look ? 'white ground, dark words' : 'night ground, light words'));
      check(Math.abs(lum(lay.num) - (look ? 1 : 0.05)) > 0.35, tag + ': the big figure stands out (' + lay.num + ')');
      check(r.errors.length === 0, tag + ': no script errors ' + JSON.stringify(r.errors));
      if (shots && (w === 390 || w === 1440)) await r.page.screenshot({ path: path.join(shots, 'network-' + tag.replace(' ', '-') + '.png'), fullPage: true });
      await r.ctx.close();
    }
  }

  // ---- today's line: a different one each visit; a forced one; an Android phone; Delhi ----
  {
    const r = await open(browser, { width: 1280, height: 800 });
    const seen = [];
    let allTrue = true;
    for (let v = 0; v < 6; v++) {
      await r.page.goto(BASE + '/network', { waitUntil: 'domcontentloaded' });
      await r.page.waitForFunction(() => !document.getElementById('nwJoin').hidden, null, { timeout: 8000 });
      const x = await r.page.evaluate(() => [document.getElementById('nwJoin').getAttribute('data-line'), document.getElementById('nwJoinLine').textContent]);
      seen.push(x[0]);
      if (!numbersIn(x[1]).every((n) => TRUE_NUMBERS.has(n))) { allTrue = false; console.log('     untrue: ' + x[1]); }
    }
    check(seen.every((x, i) => i === 0 || x !== seen[i - 1]) && new Set(seen).size >= 3, 'a different line on every visit (' + seen.join(',') + ')');
    check(allTrue, 'and every number in every one is true');
    await r.page.goto(BASE + '/network?join=0', { waitUntil: 'domcontentloaded' });
    await r.page.waitForFunction(() => !document.getElementById('nwJoin').hidden, null, { timeout: 8000 });
    check(await text(r.page, '#nwJoinLine') === '1500+ people already said yes. The next yes could be yours.', 'a line can be shown on purpose (?join=0)');
    const j = await r.page.evaluate(() => [document.getElementById('nwJoinA').textContent, document.getElementById('nwJoinA').href, document.getElementById('nwJoinB').hidden, document.getElementById('nwJoinB').href]);
    check(j[0] === 'Join on Android' && /play\.google\.com/.test(j[1]) && !j[2] && /apps\.apple\.com/.test(j[3]), 'on a computer: both stores');
    check(/at least one kind of help/.test(await text(r.page, '#nwJoinSmall')), 'join if you can help, as RRT asks');
    await r.ctx.close();

    const p = await open(browser, { width: 390, height: 844 }, { ua: 'Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36' });
    await p.page.goto(BASE + '/network', { waitUntil: 'domcontentloaded' });
    await p.page.waitForFunction(() => !document.getElementById('nwJoin').hidden, null, { timeout: 8000 });
    await ready(p.page);
    const pj = await p.page.evaluate(() => [document.getElementById('nwJoinA').textContent, document.getElementById('nwJoinA').href, document.getElementById('nwJoinB').hidden, document.querySelectorAll('.nwx-card .nwx-btn').length, document.getElementById('nwCallB').hidden]);
    check(pj[0] === 'Join today' && /play\.google\.com/.test(pj[1]) && pj[2] && pj[3] === 1 && pj[4], 'on an Android phone: one Join today button, to Google Play, everywhere on the page');
    await p.ctx.close();

    const dl = await open(browser, { width: 1280, height: 800 }, { mode: 'delhi' });
    await dl.page.goto(BASE + '/network', { waitUntil: 'domcontentloaded' });
    await ready(dl.page);
    const where = await dl.page.evaluate(() => ({
      delhi: document.querySelector('.nwx-d[data-k=west][data-s=Delhi]').getAttribute('data-band'),
      sikkim: document.querySelector('.nwx-d[data-k=west][data-s=Sikkim]').getAttribute('data-band'),
      ranga: document.querySelector('.nwx-d[data-k=rangareddy]').getAttribute('data-band'),
    }));
    check(where.delhi === 'growing' && where.sikkim === 'early', 'West is drawn in Delhi, not Sikkim');
    check(where.ranga === 'growing', 'Medchal Malkajgiri (made in 2016) is drawn in Rangareddy, the district it came from');
    await dl.page.fill('#nwSearch', 'medchal');
    await dl.page.click('.nwx-res');
    await sleep(900);
    check(await text(dl.page, '#nwPlace') === 'Medchal Malkajgiri' && /drawn inside Rangareddy/.test(await text(dl.page, '.nwx-card-st')) && (await dl.page.getAttribute('#nwMap', 'viewBox')).split(' ').map(Number)[2] < 300, 'picking it shows it there, and says so');
    await dl.page.click('.nwx-back');
    await dl.page.evaluate(() => document.querySelector('.nwx-d[data-k=rangareddy]').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await sleep(300);
    check(await text(dl.page, '#nwPlace') === 'Medchal Malkajgiri', 'tapping Rangareddy on the map shows the district lit inside it');
    check(dl.errors.length === 0, 'no script errors ' + JSON.stringify(dl.errors));
    await dl.ctx.close();
  }

  // ---- a failed load, then trying again; an empty network --------------------
  {
    const t = await open(browser, { width: 1280, height: 800 }, { mode: 'fail' });
    await t.page.goto(BASE + '/network', { waitUntil: 'domcontentloaded' });
    await t.page.waitForFunction(() => /could not be loaded/.test(document.getElementById('nwStatus').textContent), null, { timeout: 8000 });
    check(await t.page.isVisible('#nwStatus button') && !(await t.page.$('#nwNum strong')), 'a failed load says so, with no figure');
    check(await t.page.isVisible('#nwJoin') && !/\d/.test(await text(t.page, '#nwJoinLine')), 'today\'s line is still there, one without figures (' + await text(t.page, '#nwJoinLine') + ')');
    check(/once the numbers load/.test(await text(t.page, '#nwBoard')), 'the leaderboard says it waits for the numbers');
    t.setMode('ok');
    await t.page.click('#nwStatus button');
    await t.page.waitForFunction(() => /1500\+/.test(document.getElementById('nwNum').textContent), null, { timeout: 8000 });
    check(!(await t.page.isVisible('#nwStatus button')), 'and trying again brings the figures');
    check(t.errors.length === 0, 'no script errors on failure');
    await t.ctx.close();

    const e = await open(browser, { width: 1280, height: 800 }, { mode: 'empty' });
    await e.page.goto(BASE + '/network', { waitUntil: 'domcontentloaded' });
    await e.page.waitForFunction(() => /Counting starts/.test(document.querySelector('.nwx-card-sub').textContent), null, { timeout: 8000 });
    check(await text(e.page, '#nwBoard') === 'No districts yet. Be the first in yours.', 'an empty network: no districts yet');
    check(e.errors.length === 0, 'no script errors on an empty network');
    await e.ctx.close();
  }

  await browser.close();
  console.log(failed ? 'network page: FAILED' : 'network page: all passed');
  process.exit(failed ? 1 : 0);
})();
