#!/usr/bin/env node
/**
 * The law cards on /know-the-laws (owner, 10 Dec 2026: the "Animal Law Cards" design, with the
 * Rapid Response logo and more laws, "100% factual only").
 * Checks, without a browser: every card is complete, has a unique act and section, an official
 * or published copy of the law as its source, and a photo that exists; the facts checked on
 * 10 December 2026 (and 14 December 2026 for the nine cards from the owner's PCA Act copy) are
 * still the facts on the cards (penalties, limits, dates), so an edit cannot quietly change them;
 * no long dashes.
 * In a browser: the TV sits right under the page heading with the Rapid Response logo; 50 cards;
 * browse with the buttons, a sideways swipe and the arrow keys (only while the TV has focus, so
 * the page's own search box keeps its arrow keys); an up or down scroll over the TV scrolls the
 * page; a card opens with its punishment and its source; the index finds cards; recall asks five
 * questions; sources lists every law; both themes and every width from 280 to 1440; no script
 * errors; nothing fetched from other sites.
 * Run: node scripts/test-law-cards.js   (browser checks skip without Playwright)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
const js = fs.readFileSync(path.join(WEB, 'assets/rr-lawtv.js'), 'utf8');
const css = fs.readFileSync(path.join(WEB, 'assets/rr-lawtv.css'), 'utf8');
const page = fs.readFileSync(path.join(WEB, 'know-the-laws.html'), 'utf8');
const DASH = new RegExp('[' + String.fromCharCode(0x2012, 0x2013, 0x2014, 0x2015) + ']');

const m = js.match(/var laws=(\[[\s\S]*?\]);\nvar IMG/);
const laws = m ? JSON.parse(m[1]) : [];
ok(laws.length === 50, '50 cards (' + laws.length + ')');
const FIELDS = ['section', 'title', 'category', 'cue', 'meaning', 'example', 'evidence', 'img', 'color', 'question', 'act', 'source'];
ok(laws.every((l) => FIELDS.every((f) => typeof l[f] === 'string' && l[f].trim())), 'every card has every part');
const keys = laws.map((l) => l.act + '|' + l.section);
ok(new Set(keys).size === keys.length, 'no two cards share an act and section');
const HOSTS = ['upload.indiacode.nic.in', 'www.indiacode.nic.in', 'www.india.gov.in', 'pib.gov.in', 'www.mahapolice.gov.in', 'cache.ntca.gov.in', 'awbi.gov.in', 'faolex.fao.org', 'dahd.gov.in', 'cdsco.gov.in'];
ok(laws.every((l) => { try { const u = new URL(l.source); return u.protocol === 'https:' && HOSTS.includes(u.host); } catch (e) { return false; } }), 'every card links the law on an official or published source');
ok(laws.every((l) => l.img === 'none' || fs.existsSync(path.join(WEB, 'assets/laws', l.img + '.webp'))), 'every photo exists');
ok(!DASH.test(js) && !DASH.test(css) && !DASH.test(page.slice(page.indexOf('id="law-cards"'), page.indexOf('</section>', page.indexOf('id="law-cards"')))), 'no long dashes');
ok(laws.filter((l) => /^11\(1\)\([a-o]\)$/.test(l.section)).length === 15, 'all 15 clauses of PCA section 11(1)');

// The facts, as checked on 10 December 2026. Change these only with the law.
const card = (act, section) => laws.find((l) => l.act === act && l.section === section) || {};
const has = (act, section, ...bits) => { const c = card(act, section), t = (c.meaning || '') + ' ' + (c.penalty || ''); return bits.every((b) => t.includes(b)); };
ok(has('PCA 1960', '11(1)', 'not less than ten rupees', 'fifty rupees', 'within three years', 'twenty-five rupees', 'one hundred rupees', 'three months'), 'PCA 11(1) penalty: 10 to 50 rupees; repeat within 3 years: 25 to 100 rupees, 3 months, or both');
ok(has('PCA 1960', '12', 'one thousand rupees', 'two years', 'forfeited'), 'PCA 12: up to 1000 rupees or 2 years, animal forfeited');
ok(has('PCA 1960', '36', 'three months'), 'PCA 36: three months to prosecute');
ok(has('PCA 1960', '2(a)', 'any living creature other than a human being'), 'PCA 2(a): animal defined');
ok(has('PCA 1960', '22', '14 October 1998', 'bears, monkeys, tigers, panthers and lions', '2001', 'five hundred rupees'), 'PCA 22: the 1998 notification, upheld in 2001; section 26 penalty');
ok(has('BNS 2023', '325', 'five years', '1 July 2024'), 'BNS 325: up to five years; BNS from 1 July 2024');
ok(has('BNS 2023', '291', 'six months', 'five thousand rupees'), 'BNS 291: six months or 5000 rupees');
ok(has('Constitution', '51A(g)', 'compassion for living creatures', '42nd Amendment in 1976'), 'Article 51A(g)');
ok(has('ABC Rules 2023', '11(19)', 'same place or locality'), 'ABC Rules 11(19): released where caught');
ok(has('ABC Rules 2023', '20', 'children\'s play areas', 'State Animal Welfare Board'), 'ABC Rules 20: feeding spots and appeals');
ok(has('WPA 1972', '9', 'Schedules I and II', 'sections 11 and 12'), 'WPA 9: Schedules I and II');
ok(has('WPA 1972', '51', 'three years', 'one lakh', 'seven years', 'twenty-five thousand', '1 April 2023'), 'WPA 51: penalties from 1 April 2023');
ok(has('Transport Rules 1978', '56(c)', 'six cattle', 'two square metres'), 'Transport Rules: six cattle, two square metres');
ok(has('Slaughter Rules 2001', '3', 'pregnant', 'less than three months old', 'under three months'), 'Slaughter Rules 3');
ok(has('Pet Shop Rules 2018', '3', 'eight weeks'), 'Pet Shop Rules: not below eight weeks');
ok(has('Draught Rules 1965', '6', 'nine hours', 'five hours', '12 noon and 3 pm', '37°C'), 'Draught Rules 6: hours and heat');
ok(has('PCA 1960', '2(f)', 'possession or custody', 'without the consent'), 'PCA 2(f): the keeper counts as owner');
ok(has('PCA 1960', '11(3)', 'dehorning', 'prescribed manner', 'lethal chambers', 'food for mankind', 'unnecessary pain'), 'PCA 11(3): the five exceptions');
ok(has('PCA 1960', '13', 'veterinary officer', 'No appeal'), 'PCA 13: vet-certified destruction, no appeal');
ok(has('PCA 1960', '28', 'manner required by the religion'), 'PCA 28: the religion saving is about the manner of killing');
ok(has('PCA 1960', '30', 'skin of the head', 'until the contrary is proved'), 'PCA 30: the skin presumption');
ok(has('PCA 1960', '32-33', 'sub-inspector', 'warrant'), 'PCA 32-33: search powers');
ok(has('PCA 1960', '14-20', 'CPCSEA', 'two hundred rupees'), 'PCA 14-20: experiments supervised; section 20 penalty');
ok(has('PCA 1960', '38(3)', 'one hundred rupees', 'three months'), 'PCA 38(3): breaking rules under the Act');
ok(has('Drugs Act 1940', '26A', 'G.S.R. 499(E)', '4 July 2008', '31 July 2023', 'meloxicam'), 'Drugs Act 26A: the vulture-saving bans, meloxicam the alternative');
ok(has('Cosmetics Rules 2020', '39(7)', 'rule 39(7)', 'rule 18(4)', '12 November 2014'), 'Cosmetics Rules: 39(7) and 18(4)');

function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }
const PW = playwright();
if (!PW) { console.log('law cards: browser checks skipped (no Playwright)'); process.exit(failed ? 1 : 0); }
const PORT = 24100 + Math.floor(Math.random() * 300), BASE = 'http://127.0.0.1:' + PORT;
const server = spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch (e) { /* gone */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FLAGS = /^https:\/\/firestore\.googleapis\.com\/v1\/projects\/rrt-new-backend\/databases\/\(default\)\/documents\/app_config\/flags/;

async function open(b, w, look) {
  const ctx = await b.newContext(w < 600 ? { viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: 900 } });
  if (look) await ctx.addInitScript((l) => { try { localStorage.setItem('rr-look', l); } catch (e) { /* none */ } }, look);
  const p = await ctx.newPage();
  const errs = [], foreign = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith(BASE)) return r.continue(); if (!FLAGS.test(u)) foreign.push(u); return r.abort(); });
  await p.goto(BASE + '/know-the-laws', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__lawtv && document.querySelectorAll('#law-cards .cassette').length > 0, null, { timeout: 10000 }).catch(() => {});
  await sleep(1500);
  return { ctx, p, errs, foreign };
}

// Words in the TV whose colour is too close to what is behind them (WCAG AA: 4.5, or 3 when large).
const LOW_CONTRAST = () => {
  const px = (c) => { const m = c.match(/[\d.]+/g).map(Number); return /^color\(srgb/.test(c) ? [m[0] * 255, m[1] * 255, m[2] * 255, m[3] == null ? 1 : m[3]] : [m[0], m[1], m[2], m[3] == null ? 1 : m[3]]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const root = document.getElementById('law-cards'), dlg = document.getElementById('ltDialog'), open = dlg.classList.contains('open'), bad = [];
  for (const el of (open ? dlg : root).querySelectorAll('*')) {
    if (!open && (dlg.contains(el) || el.closest('.cassette,#ltLoader,#ltToast'))) continue;
    const words = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim() || (el.placeholder || '');
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    if (!words || !r.width || s.visibility === 'hidden' || el.closest('.blank-word')) continue;
    const chain = []; let o = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const c = getComputedStyle(e); o *= +c.opacity; chain.push(px(c.backgroundColor)); if (px(c.backgroundColor)[3] === 1) break; }
    if (o < 0.05) continue;
    let bg = [6, 7, 6, 1]; for (const c of chain.reverse()) bg = over(c, bg);
    const f = px(el.placeholder && !el.value ? getComputedStyle(el, '::placeholder').color : s.color); f[3] *= o;
    const a = lum(over(f, bg)), b = lum(bg), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), big = parseFloat(s.fontSize) >= 24;
    if (k < (big ? 3 : 4.5)) bad.push((el.className && typeof el.className === 'string' ? el.className.split(' ')[0] : el.tagName.toLowerCase()) + ' "' + words.slice(0, 26) + '" ' + k.toFixed(1));
  }
  return bad;
};

(async () => {
  let b;
  try { b = await PW.chromium.launch(); } catch (e) { console.log('law cards: browser checks skipped (no browser)'); process.exit(failed ? 1 : 0); }
  for (let i = 0; i < 40; i++) { try { await (await fetch(BASE + '/know-the-laws')).text(); break; } catch (e) { await sleep(150); } }
  {
    const { ctx, p, errs, foreign } = await open(b, 1440);
    const where = await p.evaluate(() => {
      const s = document.getElementById('law-cards'), band = document.querySelector('.rr-band');
      return { after: !!band && !!(band.compareDocumentPosition(s) & 4), logo: !!s.querySelector('.lt-brand img[src*="rr-mark"]'), word: s.querySelector('.lt-brand b').textContent, n: s.querySelectorAll('.cassette').length, loader: s.querySelector('.loader').classList.contains('done') };
    });
    ok(where.after && where.n === 50, 'the TV sits under the page heading, with 50 cards');
    ok(where.logo && /rapid/i.test(where.word) && /RESPONSE/.test(where.word), 'the Rapid Response logo is on the TV');
    ok(where.loader, 'the loading screen clears');
    await p.evaluate(() => document.getElementById('law-cards').scrollIntoView());
    await p.click('#ltNext');
    ok(await p.evaluate(() => window.__lawtv.current()) === 1 && /UNFIT FOR WORK/.test(await p.textContent('#ltCapTitle')), 'next goes to the next card');
    await p.click('#ltPrev'); await p.click('#ltPrev');
    ok(await p.evaluate(() => window.__lawtv.current()) === 49 && (await p.textContent('#ltCount')) === '50 / 50', 'and back wraps round to the last');
    await p.focus('#ltOpen');
    await p.keyboard.press('ArrowRight');
    ok(await p.evaluate(() => window.__lawtv.current()) === 0, 'the right arrow browses while the TV has focus');
    const hasSearch = await p.$('#search');
    if (hasSearch) {
      await p.focus('#search'); await p.keyboard.type('feed'); await p.keyboard.press('ArrowLeft');
      ok(await p.evaluate(() => window.__lawtv.current()) === 0, 'arrow keys in the page\'s own search box leave the cards alone');
      await p.fill('#search', '');
    }
    // wheel: up or down scrolls the page, sideways browses
    const box = await p.evaluate(() => { const g = document.getElementById('ltGallery').getBoundingClientRect(); return { x: g.left + g.width / 2, y: g.top + g.height / 2 }; });
    const y0 = await p.evaluate(() => scrollY);
    await p.mouse.move(box.x, box.y); await p.mouse.wheel(0, 400); await sleep(400);
    ok((await p.evaluate(() => scrollY)) > y0 && await p.evaluate(() => window.__lawtv.current()) === 0, 'scrolling down over the TV scrolls the page, not the cards');
    await p.evaluate(() => document.getElementById('law-cards').scrollIntoView({ behavior: 'instant' }));
    await sleep(500);   // let the page settle before aiming at the TV
    const box2 = await p.evaluate(() => { const g = document.getElementById('ltGallery').getBoundingClientRect(); return { x: g.left + g.width / 2, y: g.top + g.height / 2 }; });
    await p.mouse.move(box2.x, box2.y); await p.mouse.wheel(300, 0); await sleep(300);
    ok(await p.evaluate(() => window.__lawtv.current()) === 1, 'a sideways swipe browses');
    // a card in full
    await p.evaluate(() => window.__lawtv.go(16)); await p.click('#ltOpen'); await sleep(500);
    const d = await p.evaluate(() => { const g = document.getElementById('ltDialog'); return { open: g.classList.contains('open'), text: g.innerText, href: g.querySelector('a.outline').href }; });
    ok(d.open && /OWNERS ANSWER TOO/.test(d.text) && /reasonable care and supervision/.test(d.text), 'a card opens in full');
    ok(/upload\.indiacode\.nic\.in/.test(d.href), 'with a link to the law');
    await p.keyboard.press('Escape');
    await p.evaluate(() => window.__lawtv.go(15)); await p.click('#ltOpen'); await sleep(400);
    ok(/Punishment/i.test(await p.innerText('#ltDialog')) || /PUNISHMENT/.test(await p.innerText('#ltDialog')), 'and its punishment where the law sets one');
    await p.keyboard.press('Escape');
    ok(!(await p.evaluate(() => document.getElementById('ltDialog').classList.contains('open'))), 'Escape closes it');
    // index
    await p.click('[data-panel=index]'); await sleep(300);
    await p.fill('#ltSearch', 'transport');
    const found = await p.$$eval('#ltIndex .index-item small', (n) => n.map((x) => x.textContent));
    ok(found.includes('Transport Rules 1978') && found.length >= 3, 'the index finds the transport laws (' + found.length + ')');
    await p.fill('#ltSearch', '');
    await p.click('.chip:has-text("Wildlife")');
    ok((await p.$$('#ltIndex .index-item')).length === 3, 'the Wildlife filter shows the three wildlife cards');
    ok(/WPA = Wild Life \(Protection\) Act, 1972/.test(await p.innerText('#ltDialog')), 'every short name is spelt out');
    await p.click('#ltDialog .close');
    // recall
    await p.click('[data-panel=quiz]'); await sleep(300);
    for (let q = 0; q < 5; q++) { await p.click('.answer >> nth=0'); await p.click('#ltQNext'); await sleep(150); }
    ok(/\d \/ 5 remembered\./.test(await p.innerText('#ltDialog')), 'recall asks five questions and gives a score');
    await p.click('#ltDialog .close');
    // sources
    await p.click('[data-panel=sources]'); await sleep(300);
    const links = await p.$$eval('#ltDialog .source-link', (n) => n.map((x) => x.textContent));
    ok(links.length === 12 && links.every((x) => /^\d\d · /.test(x)), 'sources lists all twelve laws (' + links.length + ')');
    await p.click('#ltDialog .close');
    ok(!DASH.test(await p.innerText('#law-cards')), 'no long dashes on screen');
    ok(!errs.length, 'no script errors' + (errs.length ? ': ' + errs.join('; ') : ''));
    ok(!foreign.length, 'nothing fetched from other sites' + (foreign.length ? ': ' + foreign.slice(0, 3).join(', ') : ''));
    await ctx.close();
  }
  for (const look of ['', 'light']) {
    for (const w of [280, 360, 390, 768, 1024, 1440]) {
      const { ctx, p, errs } = await open(b, w, look);
      const r = await p.evaluate(() => {
        const s = document.getElementById('law-cards'), sr = s.getBoundingClientRect(), bad = [];
        s.querySelectorAll('.lt-head *, .lt-foot *, .caption *').forEach((n) => { const b = n.getBoundingClientRect(); if (b.width && (b.right > sr.right + 1 || b.left < sr.left - 1)) bad.push(n.id || n.className || n.tagName); });
        const t = document.getElementById('ltCapTitle'), tv = document.getElementById('ltTv');
        const head = s.querySelector('.lt-head').getBoundingClientRect(), cap = s.querySelector('.caption').getBoundingClientRect(), card = s.querySelector('.cassette.active').getBoundingClientRect();
        return { page: document.documentElement.scrollWidth - innerWidth, bad: bad.slice(0, 4), h: sr.height, ink: getComputedStyle(t).color, tvBg: getComputedStyle(tv).backgroundColor, sBg: getComputedStyle(s).backgroundColor, headOverCard: head.bottom > card.top + 4, capOverCard: cap.top < card.bottom - card.height * 0.12 };
      });
      const tag = (look || 'dark') + ' ' + w;
      ok(r.page <= 0 && !r.bad.length, tag + ': nothing wider than the screen' + (r.bad.length ? ' (' + r.bad.join(', ') + ')' : ''));
      ok(r.h >= 600, tag + ': the TV has room (' + Math.round(r.h) + ' px)');
      ok(!r.headOverCard, tag + ': the TV header clears the card');
      ok(/rgb\(2[0-5]\d, 2[0-5]\d, 2\d\d\)|rgb\(21\d, 21\d, 20\d\)/.test(r.ink) && r.tvBg !== 'rgba(0, 0, 0, 0)', tag + ': light words on the dark screen (' + r.ink + ' on ' + r.tvBg + ')');
      if (look) ok(r.sBg === 'rgba(0, 0, 0, 0)', tag + ': the TV sits on the white page');
      ok(!errs.length, tag + ': no script errors' + (errs.length ? ': ' + errs.join('; ') : ''));
      await ctx.close();
    }
  }
  // Every word in every panel can be read, in both themes, on a computer and a phone
  // (owner, 27 Dec 2026: "work on the contrast", the title was black on black).
  for (const look of ['', 'light']) for (const w of [1440, 390]) {
    const { ctx, p } = await open(b, w, look), low = [];
    const read = async (name) => { await p.waitForTimeout(500); low.push(...(await p.evaluate(LOW_CONTRAST)).map((x) => name + ': ' + x)); };
    await read('screen');
    for (const i of [0, 10, 25, 49]) { await p.evaluate((n) => { while (window.__lawtv.current() !== n) document.querySelector('#ltNext').click(); document.querySelector('#ltOpen').click(); }, i); await read('card ' + (i + 1)); await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
    for (const n of ['index', 'act', 'sources', 'quiz']) { await p.evaluate((x) => document.querySelector('#law-cards [data-panel="' + x + '"]').click(), n); await read(n); if (n !== 'quiz') { await p.keyboard.press('Escape'); await p.waitForTimeout(400); } }
    for (let q = 0; q < 5; q++) { await p.evaluate((k) => document.querySelectorAll('#ltDialog .answer')[k % 4].click(), q); if (!q) await read('quiz answered'); await p.evaluate(() => document.querySelector('#ltQNext').click()); }
    await read('quiz result'); await p.keyboard.press('Escape'); await p.waitForTimeout(400); await p.evaluate(() => { while (window.__lawtv.current() !== 0) document.querySelector('#ltNext').click(); });
    const cut = await p.evaluate(() => { const o = []; for (let i = 0; i < 50; i++) { if (window.__lawtv.current() !== i) document.querySelector('#ltNext').click(); if (window.__lawtv.current() !== i) continue; document.querySelector('#ltOpen').click(); const w = document.querySelector('#ltDialog .art .blank-word'); if (w) { const r = document.createRange(); r.selectNodeContents(w); const a = r.getBoundingClientRect(), t = w.closest('.art').getBoundingClientRect(); if (a.left < t.left || a.right > t.right) o.push(w.textContent); } document.querySelector('#ltDialog .close').click(); } return [...new Set(o)]; });
    ok(!cut.length, (look || 'dark') + ' ' + w + ': the word on a card without a photo fits its tile' + (cut.length ? ' (' + cut.join(', ') + ')' : ''));
    const uniq = [...new Set(low)];
    ok(!uniq.length, (look || 'dark') + ' ' + w + ': every word can be read' + (uniq.length ? '\n     ' + uniq.join('\n     ') : ''));
    await ctx.close();
  }
  await b.close();
  console.log(failed ? '\n' + failed + ' law card check(s) FAILED' : '\nlaw cards: all checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL law cards: ' + e.message); process.exit(1); });
