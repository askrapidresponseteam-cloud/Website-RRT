#!/usr/bin/env node
/* The AI-search pages (tools/geo-pages.js): one page per question and per
 * law, written from the site's own vetted material and nothing else.
 *
 *   - up to date with know-the-laws.html and the law cards (--check)
 *   - every question page: the question is the one h1, the direct answer and
 *     the steps are word for word the laws page's own, readable with no
 *     JavaScript, canonical and structured data (WebPage, FAQPage,
 *     BreadcrumbList) agree with each other and with the page
 *   - every law page: what it says is the card's own wording; the official
 *     source is the card's own link (Legislation.url too); no "See card"
 *   - every /laws link on every page leads to a page that exists
 *   - sitemap.xml lists every page once; llms.txt links every page
 *   - know-the-laws.html still has its 53 questions and 7 sections, and links
 *     every page from one block that is not a question or a section
 *   - robots.txt blocks none of it; no page is noindex; no long dashes
 *   - in a browser (skipped without Playwright): no script errors, nothing
 *     wider than a phone, the answer visible
 *
 * Run: node scripts/test-geo.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const G = require(path.join(ROOT, 'tools', 'geo-pages.js'));
let failed = 0, passed = 0;
const ok = (c, m) => { if (c) { passed++; } else { failed++; console.log('  FAIL ' + m); } };
const readF = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// 1. Up to date.
try { execFileSync(process.execPath, [path.join(ROOT, 'tools', 'geo-pages.js'), '--check'], { stdio: 'pipe' }); ok(true); }
catch (e) { ok(false, 'generated pages are stale: ' + String(e.stdout || e.stderr || e.message).slice(0, 200)); }

const { qs, laws } = G.build();
ok(qs.length === 53, 'expected 53 questions, read ' + qs.length);
ok(laws.length === 50, 'expected 50 laws, read ' + laws.length);

const pages = fs.readdirSync(path.join(ROOT, 'laws')).filter((f) => f.endsWith('.html'));
ok(pages.length === qs.length + laws.length, 'pages on disk ' + pages.length + ' vs ' + (qs.length + laws.length));

const noJs = (h) => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
const ldOf = (h) => {
  const m = h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  try { return m ? JSON.parse(m[1]) : null; } catch (e) { return null; }
};
const graphType = (ld, t) => (ld && ld['@graph'] || []).find((n) => n['@type'] === t);
const h1s = (h) => [...h.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1]);
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');

// 2. Question pages.
for (const q of qs) {
  const f = 'laws/' + q.slug + '.html';
  if (!fs.existsSync(path.join(ROOT, f))) { ok(false, 'missing ' + f); continue; }
  const h = readF(f), plain = noJs(h);
  const url = 'https://rapid-response.in/laws/' + q.slug;
  const hs = h1s(h);
  ok(hs.length === 1 && decode(hs[0]) === q.question, q.qn + ': one h1, the question itself');
  ok(plain.includes(q.lead), q.qn + ': the direct answer is the laws page’s own, word for word, without JavaScript');
  ok(q.steps.every((o) => plain.includes(o)), q.qn + ': the steps are word for word');
  ok(q.cites.every((u) => plain.includes(u)), q.qn + ': the laws and rulings are word for word');
  ok(h.includes('<link href="' + url + '" rel="canonical">'), q.qn + ': canonical');
  const ld = ldOf(h);
  ok(!!ld, q.qn + ': structured data parses');
  const faq = graphType(ld, 'FAQPage'), wp = graphType(ld, 'WebPage');
  ok(faq && faq.mainEntity[0].name === q.question && faq.mainEntity[0].acceptedAnswer.text.length > 40, q.qn + ': FAQPage question and answer');
  ok(wp && wp.url === url && graphType(ld, 'BreadcrumbList'), q.qn + ': WebPage url and breadcrumbs');
}

// 3. Law pages.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
for (const l of laws) {
  const f = 'laws/' + l.slug + '.html';
  if (!fs.existsSync(path.join(ROOT, f))) { ok(false, 'missing ' + f); continue; }
  const h = readF(f), plain = noJs(h);
  const id = l.act + ' ' + l.section;
  ok(plain.includes(esc(l.meaning)), id + ': what it says is the card’s own wording');
  ok(plain.includes(esc(l.example)) && plain.includes(esc(l.evidence)), id + ': example and what to record are the card’s');
  ok(h.includes('href="' + esc(l.source) + '"'), id + ': links the card’s official source');
  ok(!/See card/.test(h), id + ': no "See card" on a page of its own');
  const ld = ldOf(h), leg = graphType(ld, 'Legislation');
  ok(leg && leg.url === l.source && leg.name === l.actName && leg.legislationIdentifier === l.ref, id + ': Legislation names the act, the provision and the official source');
  ok(h1s(h).length === 1, id + ': one h1');
}

// 4. Every /laws link resolves.
const all = new Set(pages.map((p) => p.replace(/\.html$/, '')));
let dead = [];
for (const p of pages.concat(['../know-the-laws.html'])) {
  const h = readF(p.startsWith('../') ? p.slice(3) : 'laws/' + p);
  for (const m of h.matchAll(/href="\/laws\/([^"#?]+)"/g)) if (!all.has(m[1])) dead.push(p + ' -> ' + m[1]);
}
ok(!dead.length, 'dead /laws links: ' + dead.slice(0, 3).join(', '));

// 5. Sitemap and llms.txt.
const sm = readF('sitemap.xml');
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
ok(new Set(locs).size === locs.length, 'sitemap: no address twice');
ok(pages.every((p) => locs.includes('https://rapid-response.in/laws/' + p.replace(/\.html$/, ''))), 'sitemap: every page listed');
ok(locs.includes('https://rapid-response.in/know-the-laws') && locs.includes('https://rapid-response.in/'), 'sitemap: the main pages stay');
const lt = readF('llms.txt');
ok(lt.startsWith('# Rapid Response\n\n> '), 'llms.txt: title and summary first');
ok(pages.every((p) => lt.includes('](https://rapid-response.in/laws/' + p.replace(/\.html$/, '') + ')')), 'llms.txt: links every page');

// 6. The laws page itself.
const klt = readF('know-the-laws.html');
ok((klt.match(/<details class=qa /g) || []).length === 53, 'know-the-laws: still 53 questions');
ok((klt.match(/<section class=sec data-sec=/g) || []).length === 7, 'know-the-laws: still 7 sections');
const block = (klt.split('<!-- geo:links -->')[1] || '').split('<!-- /geo:links -->')[0];
ok(block && !/class=(qa|sec)\b/.test(block), 'know-the-laws: the link block is neither a question nor a section (the page counts those)');
ok(pages.every((p) => block.includes('href="/laws/' + p.replace(/\.html$/, '') + '"')), 'know-the-laws: links every page');

// 7. Nothing blocks it; no long dashes.
const robots = readF('robots.txt');
ok(/User-agent: \*\nAllow: \//.test(robots) && !/Disallow: \/laws|Disallow: \/llms/.test(robots) && /Sitemap: https:\/\/rapid-response\.in\/sitemap\.xml/.test(robots), 'robots.txt lets crawlers in and names the sitemap');
ok(!pages.some((p) => /noindex/i.test(readF('laws/' + p))), 'no page is noindex');
const DASH = new RegExp('[' + String.fromCharCode(0x2012, 0x2013, 0x2014, 0x2015) + ']');
ok(!pages.some((p) => DASH.test(readF('laws/' + p))) && !DASH.test(lt) && !DASH.test(sm), 'no long dashes');

// 7b. A wrong address gets the site's own "not here" page, not Firebase's.
ok(fs.existsSync(path.join(ROOT, 'vet.html')), 'the vet page exists');
const nf = readF('404.html');
ok(/<meta content="noindex" name="robots">/.test(nf), '404 page is noindex');
ok(h1s(nf).length === 1 && /<!-- rr:header -->/.test(nf) && /<!-- rr:footer -->/.test(nf), '404 page has one h1 and the site header and footer');
const nfLinks = [...nf.matchAll(/<main[\s\S]*?<\/main>/g)][0][0].match(/href="([^"]+)"/g).map((h) => h.slice(6, -1));
ok(nfLinks.length === 5 && nfLinks.every((h) => h === '/' || fs.existsSync(path.join(ROOT, h.slice(1) + '.html'))), '404 page links only to pages that exist: ' + nfLinks.join(' '));
ok(!DASH.test(nf), '404 page: no long dashes');

// 7c. /for-vets and its video (lost once when two lines of work were deployed
// over each other; this keeps it from going missing again).
ok(fs.existsSync(path.join(ROOT, 'for-vets.html')), '/for-vets page exists');
const fv = fs.existsSync(path.join(ROOT, 'for-vets.html')) ? readF('for-vets.html') : '';
ok(/src="\/assets\/video\/vet-onboarding\.mp4"/.test(fv) && fs.statSync(path.join(ROOT, 'assets/video/vet-onboarding.mp4')).size > 1000000, '/for-vets plays the onboarding video, and the video file is there');
ok(fs.existsSync(path.join(ROOT, 'assets/video/vet-onboarding-poster.jpg')), 'the video poster is there');
ok(/₹199/.test(fv), '/for-vets says the fixed 199 rupees');
ok(locs.includes('https://rapid-response.in/for-vets'), '/for-vets is in the sitemap');
ok(/href="\/for-vets"/.test(readF('index.html')) && /id="vets"/.test(readF('index.html')), 'the homepage links to /for-vets and has its For vets section');
for (const f of ['policy.html', 'talk-to-a-vet.html', 'know-the-laws.html', 'vet.html', 'faq.html']) ok(/href="\/for-vets"/.test(readF(f)), f + ' links to /for-vets (menu and footer)');
ok(/href="\/for-vets"/.test(readF('laws/' + pages[0])), 'the AI search pages link to /for-vets too');
ok(/A fixed ₹199, paid before the chat opens/.test(readF('talk-to-a-vet.html')), 'Talk to a vet says the fixed 199 rupees, paid first');
ok(!/some vets ask before the chat opens/.test(readF('talk-to-a-vet.html')), 'Talk to a vet no longer says some vets ask later');

// 8. In a browser.
(async () => {
  let PW = null;
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { PW = require(p); break; } catch (e) { /* next */ } }
  if (PW) {
    let browser = null;
    try { browser = await PW.chromium.launch(); } catch (e) { console.log('  (browser part skipped: ' + e.message.split('\n')[0] + ')'); }
    if (browser) {
      const PORT = 19500 + Math.floor(Math.random() * 80), BASE = 'http://127.0.0.1:' + PORT;
      const srv = require('child_process').spawn(process.execPath, [path.join(__dirname, 'dev-serve.js'), ROOT, String(PORT)], { stdio: 'ignore' });
      for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
      const pick = [qs[0], qs[qs.length - 1], laws[0], laws[laws.length - 1]];
      for (const it of pick) {
        for (const [w, hgt] of [[1280, 900], [390, 844]]) {
          const ctx = await browser.newContext({ viewport: { width: w, height: hgt } });
          await ctx.route('**/*', (r) => r.request().url().startsWith(BASE) ? r.continue() : r.abort());
          const p = await ctx.newPage(); const errs = [];
          p.on('pageerror', (e) => errs.push(e.message));
          const res = await p.goto(BASE + '/laws/' + it.slug, { waitUntil: 'load' });
          await p.waitForTimeout(300);
          const m = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth,
            ans: (() => { const a = document.querySelector('.ga-answer'); const r = a && a.getBoundingClientRect(); return !!(r && r.height > 0 && r.top < innerHeight * 1.2); })(),
            cut: [...document.querySelectorAll('.ga p, .ga li, .ga a, .ga h1, .ga h2')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length }));
          ok(res.status() === 200 && !errs.length, it.slug + ' @' + w + ': loads without script errors ' + errs.join('|'));
          ok(m.over <= 0 && m.cut === 0, it.slug + ' @' + w + ': nothing wider than the screen, nothing cut off');
          ok(m.ans, it.slug + ' @' + w + ': the answer is on the first screen');
          await ctx.close();
        }
      }
      srv.kill(); await browser.close();
    }
  } else console.log('  (browser part skipped: no Playwright)');
  console.log(failed ? 'geo pages: ' + failed + ' FAILED, ' + passed + ' passed' : 'geo pages: all passed (' + passed + ' checks)');
  process.exit(failed ? 1 : 0);
})();
