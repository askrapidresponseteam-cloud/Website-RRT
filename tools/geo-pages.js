#!/usr/bin/env node
'use strict';
/**
 * Pages for AI search (owner, 16 Dec 2026: "build for being cited by AI
 * search"). ChatGPT, Gemini, Perplexity, Claude and Google's AI answers quote
 * pages that answer ONE question plainly, near the top, with the source named.
 * The site already holds that material, written and checked:
 *
 *   know-the-laws.html   53 questions, each with a direct answer, the laws and
 *                        cases (cites) and what to do (steps), in plain HTML
 *   assets/rr-lawtv.js   50 law cards, each with what it says, an example,
 *                        the penalty, what to record and the official source;
 *                        drawn by JavaScript only, so crawlers never saw them
 *
 * This writes, from those two and nothing else (no new legal wording: the
 * owner's rule is "100% factual only"):
 *
 *   laws/<slug>.html     one page per question and one per law, in the site's
 *                        own chrome (copied from policy.html), the answer
 *                        first, with structured data (schema.org) that answer
 *                        engines read: WebPage, FAQPage, BreadcrumbList, and
 *                        Legislation for the law pages
 *   know-the-laws.html   one block near the end: "+ Every answer on its own
 *                        page", linking all of them (crawlers follow links)
 *   sitemap.xml          every public page, these included
 *   llms.txt             the plain map AI tools read first (llmstxt.org)
 *
 *   node tools/geo-pages.js          write
 *   node tools/geo-pages.js --check  fail if anything written is stale
 * build-site.js runs it before building, so dist/ is never out of step.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://rapid-response.in';
const OUT_DIR = path.join(ROOT, 'laws');
const QA_UPDATED = '2026-05-19';      // know-the-laws: "Updated 19 May 2026"

// ---------------------------------------------------------------- helpers
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function decode(s) {
  return String(s)
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&middot;/g, '·')
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n)));
}
const text = (html) => decode(String(html).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
function slugify(s, words) {
  const w = text(s).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  return (words ? w.slice(0, words) : w).join('-');
}
// JSON inside <script>: never let the data close the tag.
const ld = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');
const clip = (s, n) => { const t = text(s); return t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n - 1)) + '...'; };

// ------------------------------------------------------- the two sources
function readQuestions() {
  const s = read('know-the-laws.html');
  const sections = {};
  for (const m of s.matchAll(/<section class=sec data-sec=([a-z-]+)[^>]*><h2 class=sec-title><span class=sec-num>\d+<\/span><span class=sec-name>([^<]+)<\/span>/g)) {
    sections[m[1]] = decode(m[2]);
  }
  const out = [];
  for (const m of s.matchAll(/<details class=qa data-n=(\d+) data-sec=([a-z-]+)><summary><span class=qn>([^<]+)<\/span> <span class=qt>([\s\S]*?)<\/span><span[^>]*class=chev>\+<\/span><\/summary><div class=answer>([\s\S]*?)<\/div><\/details>/g)) {
    const [, n, sec, qn, qt, body] = m;
    const paras = [...body.matchAll(/<p(?: class=([a-z]+))?>([\s\S]*?)<\/p>/g)].map((p) => ({ cls: p[1] || '', html: p[2] }));
    const lead = paras.find((p) => !p.cls);
    const more = paras.filter((p) => !p.cls && p !== lead);
    const escalate = paras.filter((p) => p.cls === 'escalate');
    const cites = [...body.matchAll(/<ul class=cites>([\s\S]*?)<\/ul>/g)].map((u) => u[1]);
    const steps = [...body.matchAll(/<ol class=steps>([\s\S]*?)<\/ol>/g)].map((o) => o[1]);
    if (!lead) throw new Error('question ' + qn + ' has no direct answer paragraph');
    out.push({ n: Number(n), sec, section: sections[sec] || sec, qn: qn.replace(/\.$/, ''), question: text(qt), lead: lead.html, more, escalate, cites, steps });
  }
  if (out.length !== (s.match(/<details class=qa /g) || []).length) {
    throw new Error('know-the-laws: read ' + out.length + ' questions but the page holds ' + (s.match(/<details class=qa /g) || []).length);
  }
  return out;
}

const ACT = {
  'PCA 1960': { name: 'Prevention of Cruelty to Animals Act, 1960', unit: 'Section' },
  'BNS 2023': { name: 'Bharatiya Nyaya Sanhita, 2023', unit: 'Section' },
  'Constitution': { name: 'Constitution of India', unit: 'Article' },
  'ABC Rules 2023': { name: 'Animal Birth Control Rules, 2023', unit: 'Rule' },
  'WPA 1972': { name: 'Wild Life (Protection) Act, 1972', unit: 'Section' },
  'Transport Rules 1978': { name: 'Transport of Animals Rules, 1978', unit: 'Rule' },
  'Slaughter Rules 2001': { name: 'Prevention of Cruelty to Animals (Slaughter House) Rules, 2001', unit: 'Rule' },
  'Pet Shop Rules 2018': { name: 'Prevention of Cruelty to Animals (Pet Shop) Rules, 2018', unit: 'Rule' },
  'Breeding Rules 2017': { name: 'Prevention of Cruelty to Animals (Dog Breeding and Marketing) Rules, 2017', unit: 'Rule' },
  'Draught Rules 1965': { name: 'Prevention of Cruelty to Draught and Pack Animals Rules, 1965', unit: 'Rule' },
  'Cosmetics Rules 2020': { name: 'Cosmetics Rules, 2020', unit: 'Rule' },
  'Drugs Act 1940': { name: 'Drugs and Cosmetics Act, 1940', unit: 'Section' },
};
function readLaws() {
  const s = read('assets/rr-lawtv.js');
  const m = s.match(/var laws=(\[.*?\]);\n/s);
  if (!m) throw new Error('rr-lawtv.js: no laws array');
  return JSON.parse(m[1]).map((l) => {
    const a = ACT[l.act];
    if (!a) throw new Error('law card act not named: ' + l.act + ' (add it to ACT in geo-pages.js)');
    const range = /-/.test(l.section);
    const unit = range ? a.unit + 's' : a.unit;
    const sec = range ? l.section.replace('-', ' to ') : l.section;
    const ref = unit + ' ' + sec;
    const title = l.title.charAt(0) + l.title.slice(1).toLowerCase();
    return Object.assign({}, l, { actName: a.name, ref, label: ref + ', ' + a.name, plain: title });
  });
}

// ------------------------------------------------- the site's own chrome
function chrome() {
  const p = read('policy.html');
  const cut = (a, b, keepB) => {
    const i = p.indexOf(a); const j = p.indexOf(b, i + a.length);
    if (i < 0 || j < 0) throw new Error('policy.html: template marker missing: ' + a);
    return p.slice(i, keepB ? j + b.length : j);
  };
  const head = cut('<!-- rr:head -->', '</head>');
  let header = cut('<!-- rr:header -->', '<div class="rr-lang');
  header += '\n<!-- /rr:header -->';
  const footer = cut('<!-- rr:footer -->', '</body></html>', true);
  return { head, header, footer };
}

const CSS = `*,*:before,*:after{box-sizing:border-box}
html,body{margin:0;background:var(--sg-paper);color:var(--sg-ink)}
body{font-family:var(--sg-sans);-webkit-font-smoothing:antialiased;line-height:1.6;font-size:16px;font-weight:500}
a{color:inherit}
.ga{max-width:820px;margin:0 auto;padding:clamp(28px,5vh,56px) clamp(18px,6vw,48px) 72px}
.ga-crumb{font-size:13px;color:var(--sg-slate);margin:0 0 14px}
.ga-crumb a{color:var(--sg-slate);text-decoration:none}.ga-crumb a:hover{text-decoration:underline}
.ga-eye{font-family:var(--sg-mono);font-size:12px;letter-spacing:var(--sg-track-label);color:var(--sg-slate);margin:0 0 12px}
.ga h1{font-family:var(--sg-display);font-weight:800;font-size:clamp(28px,4.2vw,42px);line-height:1.12;letter-spacing:var(--sg-track-display);margin:0;color:var(--sg-ink)}
.ga-answer{font-size:clamp(17px,1.9vw,19px);line-height:1.6;color:var(--sg-ink);margin:18px 0 0}
.ga-sect{margin-top:28px;padding:clamp(18px,3vw,26px);background:var(--sg-paper);border-radius:var(--sg-rc);box-shadow:var(--sg-shadow-card)}
.ga-sect h2{font-family:var(--sg-display);font-weight:800;font-size:clamp(19px,2.3vw,23px);line-height:1.25;margin:0 0 12px;color:var(--sg-ink)}
.ga-sect p,.ga-sect li{color:var(--sg-graphite);font-size:15.5px}
.ga-sect p{margin:0 0 12px}.ga-sect p:last-child{margin-bottom:0}
.ga-sect ul,.ga-sect ol{margin:0 0 12px;padding-left:22px}.ga-sect li{margin-bottom:8px}
.ga-sect a{color:var(--sg-link);font-weight:700;text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}
.ga-more{margin-top:28px;padding:clamp(16px,3vw,22px) clamp(18px,3vw,26px);border-radius:var(--sg-rc);box-shadow:var(--sg-shadow-card)}
.ga-more>summary{cursor:pointer;list-style:none;font-weight:700;color:var(--sg-ink);font-size:16px}
.ga-more>summary::-webkit-details-marker{display:none}
.ga-more>summary::before{content:'+';display:inline-block;width:1.4em;font-family:var(--sg-mono)}
.ga-more[open]>summary::before{content:'-'}
.ga-more ul{margin:14px 0 0;padding-left:22px}.ga-more li{color:var(--sg-graphite);font-size:15px;margin-bottom:8px}
.ga-note{margin-top:28px;padding:14px 18px;background:var(--sg-mist);border-radius:var(--sg-rc);font-size:14.5px;color:var(--sg-graphite)}
.ga-note b{color:var(--sg-ink)}
.ga-cta{display:inline-block;margin-top:14px;padding:12px 20px;background:var(--sg-ink);color:var(--sg-paper);border-radius:var(--sg-rc);font-weight:700;text-decoration:none}
.ga-nav{display:flex;flex-wrap:wrap;gap:12px 24px;justify-content:space-between;margin-top:32px;font-size:14.5px}
.ga-nav a{color:var(--sg-link);font-weight:700;text-decoration:none;max-width:46%}
.ga-nav a:hover{text-decoration:underline}
@media(max-width:600px){.ga-nav a{max-width:100%}}`;

function page(c, o) {
  const url = SITE + '/laws/' + o.slug;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta content="width=device-width,initial-scale=1.0,viewport-fit=cover" name="viewport">
<meta content="#FFFFFF" name="theme-color">
<title>${esc(o.title)} - Rapid Response</title>
<link href="/assets/favicon.svg" rel="icon" type="image/svg+xml">
<link href="/assets/favicon-32.png" rel="icon" sizes="32x32" type="image/png">
<link href="/assets/apple-touch-icon.png" rel="apple-touch-icon">
<link href="${url}" rel="canonical">
<meta content="${esc(o.description)}" name="description">
<meta content="${esc(o.title)}" property="og:title">
<meta content="${esc(o.description)}" property="og:description">
<meta content="${url}" property="og:url">
<meta content="https://rapid-response.in/assets/og-cover.jpg" property="og:image">
<meta content="article" property="og:type">
<script type="application/ld+json">${ld(o.jsonld(url))}</script>
<style>
${CSS}
</style>
${c.head}</head>
<body class="rr-darksite rr-night" data-page="laws-answer">
${c.header}
<main class="ga" id="answer">
<p class="ga-crumb"><a href="/">Rapid Response</a> / <a href="/know-the-laws">Know the laws</a> / <span>${esc(o.crumb)}</span></p>
${o.body}
</main>
${c.footer}`;
}

const GRAPH_BASE = (url, title, description, modified, crumb) => ([
  { '@type': 'WebPage', '@id': url + '#webpage', url, name: title, description, inLanguage: 'en-IN',
    dateModified: modified, isPartOf: { '@id': SITE + '/#website' }, publisher: { '@id': SITE + '/#org' } },
  { '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
    { '@type': 'ListItem', position: 2, name: 'Know the laws', item: SITE + '/know-the-laws' },
    { '@type': 'ListItem', position: 3, name: crumb, item: url }] },
  { '@type': 'Organization', '@id': SITE + '/#org', name: 'Rapid Response', url: SITE + '/' },
]);

const DISCLAIM = '<div class="ga-note"><b>This page is information, not legal advice.</b> If an animal is in danger right now, raise an SOS in the Rapid Response app: people in your district are told at once.<br><a class="ga-cta" href="/#get-app">Get the app</a></div>';

function questionPage(q, all, i) {
  const title = q.question;
  const description = clip(q.lead, 158);
  const prev = all[i - 1], next = all[i + 1];
  const body = [
    `<p class="ga-eye">${esc(q.section)} &middot; ${esc(q.qn)} &middot; Updated 19 May 2026</p>`,
    `<h1>${esc(q.question)}</h1>`,
    `<p class="ga-answer">${q.lead}</p>`,
    q.more.length ? `<section class="ga-sect"><h2>In detail</h2>${q.more.map((p) => `<p>${p.html}</p>`).join('')}</section>` : '',
    q.steps.length ? `<section class="ga-sect"><h2>What to do</h2>${q.steps.map((o) => `<ol>${o}</ol>`).join('')}</section>` : '',
    q.cites.length ? `<details class="ga-more"><summary>The laws and the court rulings</summary>${q.cites.map((u) => `<ul>${u}</ul>`).join('')}</details>` : '',
    q.escalate.length ? `<section class="ga-sect"><h2>Who to write to</h2>${q.escalate.map((p) => `<p>${p.html}</p>`).join('')}</section>` : '',
    DISCLAIM,
    `<nav class="ga-nav" aria-label="More questions">${prev ? `<a href="/laws/${prev.slug}">&larr; ${esc(prev.question)}</a>` : '<span></span>'}${next ? `<a href="/laws/${next.slug}">${esc(next.question)} &rarr;</a>` : ''}</nav>`,
    `<p class="ga-crumb" style="margin-top:22px"><a href="/know-the-laws">All questions on the law, in one place</a></p>`,
  ].join('\n');
  const answerText = [text(q.lead)].concat(q.more.map((p) => text(p.html)), q.steps.map((o) => text(o))).join(' ');
  return {
    slug: q.slug, title, description, crumb: q.qn, body,
    jsonld: (url) => ({ '@context': 'https://schema.org', '@graph': GRAPH_BASE(url, title, description, QA_UPDATED, q.qn).concat([
      { '@type': 'FAQPage', '@id': url + '#faq', mainEntity: [{ '@type': 'Question', name: q.question,
        acceptedAnswer: { '@type': 'Answer', text: answerText, url } }] }]) }),
  };
}

function lawPage(l, all, i) {
  const title = l.label + ': ' + l.plain;
  const description = clip(l.meaning, 158);
  const prev = all[i - 1], next = all[i + 1];
  const body = [
    `<p class="ga-eye">${esc(l.category)} &middot; ${esc(l.act)} ${esc(l.section)}</p>`,
    `<h1>${esc(l.ref)} of the ${esc(l.actName)}</h1>`,
    `<p class="ga-answer">${esc(l.meaning)}</p>`,
    l.penalty ? `<section class="ga-sect"><h2>Penalty</h2><p>${penaltyHtml(l, all)}</p></section>` : '',
    `<section class="ga-sect"><h2>For example</h2><p>${esc(l.example)}</p></section>`,
    `<section class="ga-sect"><h2>What to record</h2><p>${esc(l.evidence)}</p></section>`,
    `<section class="ga-sect"><h2>Read the law</h2><p>The official text: <a href="${esc(l.source)}" rel="noopener">${esc(l.actName)}</a></p></section>`,
    DISCLAIM,
    `<nav class="ga-nav" aria-label="More laws">${prev ? `<a href="/laws/${prev.slug}">&larr; ${esc(prev.ref)}, ${esc(prev.act)}</a>` : '<span></span>'}${next ? `<a href="/laws/${next.slug}">${esc(next.ref)}, ${esc(next.act)} &rarr;</a>` : ''}</nav>`,
    `<p class="ga-crumb" style="margin-top:22px"><a href="/know-the-laws">All of animal law in India, in one place</a></p>`,
  ].join('\n');
  const q = 'What does ' + l.ref + ' of the ' + l.actName + ' say?';
  return {
    slug: l.slug, title, description, crumb: l.act + ' ' + l.section, body,
    jsonld: (url) => ({ '@context': 'https://schema.org', '@graph': GRAPH_BASE(url, title, description, LAWS_UPDATED, l.act + ' ' + l.section).concat([
      { '@type': 'Legislation', '@id': url + '#law', name: l.actName, legislationIdentifier: l.ref,
        legislationJurisdiction: 'IN', url: l.source, description: l.meaning },
      { '@type': 'FAQPage', '@id': url + '#faq', mainEntity: [{ '@type': 'Question', name: q,
        acceptedAnswer: { '@type': 'Answer', text: l.meaning + (l.penalty ? ' Penalty: ' + text(penaltyHtml(l, all)) : ''), url } }] }]) }),
  };
}
const LAWS_UPDATED = '2026-12-14';
/* The cards say "See card 11(1): ..." (a card in the viewer). On a page of its
 * own that reads as "See Section 11(1)", linked to that law's page. Nothing
 * else in the wording changes. */
function penaltyHtml(l, all) {
  const m = /^See card ([0-9A-Za-z().-]+):\s*/.exec(l.penalty);
  if (!m) return esc(l.penalty);
  const to = all.find((x) => x.act === l.act && x.section === m[1]);
  if (!to) return esc(l.penalty);
  return 'See <a href="/laws/' + to.slug + '">' + esc(to.ref) + '</a>: ' + esc(l.penalty.slice(m[0].length));
}   // rr-lawtv.js: the last cards added (r58)

// ------------------------------------------------------------- outputs
const LINKS_START = '<!-- geo:links -->';
const LINKS_END = '<!-- /geo:links -->';
function linksBlock(qs, laws) {
  const bySec = [];
  for (const q of qs) {
    let g = bySec.find((x) => x.sec === q.sec);
    if (!g) { g = { sec: q.sec, name: q.section, items: [] }; bySec.push(g); }
    g.items.push(q);
  }
  // Its own classes, never .qa or .sec: the page's script counts those
  // ("53 questions", "7 sections") and searches them.
  return LINKS_START + '<details class=kl-pages style="margin:32px 0 0;padding:18px 20px;border:1px solid var(--border);border-radius:14px"><summary style="cursor:pointer;font-weight:600;font-size:16px">+ Every answer and every law, on its own page</summary><div class=kl-pages-body style="margin-top:12px;font-size:14.5px;line-height:1.6">' +
    bySec.map((g) => '<p style="margin:14px 0 6px"><b>' + esc(g.name) + '</b></p><ul style="margin:0;padding-left:20px">' + g.items.map((q) => '<li><a href="/laws/' + q.slug + '">' + esc(q.question) + '</a></li>').join('') + '</ul>').join('') +
    '<p style="margin:14px 0 6px"><b>The laws, section by section</b></p><ul style="margin:0;padding-left:20px">' + laws.map((l) => '<li><a href="/laws/' + l.slug + '">' + esc(l.ref) + ', ' + esc(l.actName) + ': ' + esc(l.plain) + '</a></li>').join('') + '</ul>' +
    '</div></details>' + LINKS_END;
}

const STATIC_PAGES = ['/', '/know-the-laws', '/talk-to-a-vet', '/for-vets', '/explainer', '/faq', '/network', '/app-guide', '/preview', '/lab-animal-rules', '/pack', '/shop', '/policy', '/vet-terms', '/paws-universe', '/list-your-hospital', '/for-lawyers'];
function sitemap(qs, laws, today) {
  const row = (loc, mod) => '  <url><loc>' + SITE + loc + '</loc><lastmod>' + mod + '</lastmod></url>';
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!-- Only pages Google should index, each at its canonical address.\n' +
    '     Shop filters (?shelf=, ?b=) are left out: they canonicalise to /shop.\n' +
    '     Pages that are noindex (vet, invite, cart, saved, track, app) stay out.\n' +
    '     The /laws pages are written by tools/geo-pages.js; do not edit this file by hand. -->\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    STATIC_PAGES.map((p) => row(p, p === '/know-the-laws' || p === '/for-vets' ? today : '2026-11-23')).join('\n') + '\n' +
    qs.map((q) => row('/laws/' + q.slug, QA_UPDATED)).join('\n') + '\n' +
    laws.map((l) => row('/laws/' + l.slug, LAWS_UPDATED)).join('\n') + '\n' +
    '</urlset>\n';
}

function llms(qs, laws) {
  const bySec = [];
  for (const q of qs) {
    let g = bySec.find((x) => x.sec === q.sec);
    if (!g) { g = { name: q.section, items: [] }; bySec.push(g); }
    g.items.push(q);
  }
  return '# Rapid Response\n\n' +
    '> A free, peer-to-peer network for animal welfare in India. Members in each district get an alert when someone near them raises an SOS for an animal in danger, and respond themselves. No fees of any kind. Also: plain answers on Indian animal law, each with its official source.\n\n' +
    'Everything on the law pages is information, not legal advice. Each law page links the official text (India Code, the Gazette of India, AWBI, CDSCO and other government sources).\n\n' +
    '## Get help\n\n' +
    '- [Rapid Response home](' + SITE + '/): what the network is and how to join\n' +
    '- [Get the app](' + SITE + '/#get-app): raise an SOS for an animal in danger\n' +
    '- [Help and FAQ](' + SITE + '/faq): how the app works\n' +
    '- [Talk to a vet](' + SITE + '/talk-to-a-vet): online consultations with verified vets\n\n' +
    '## Animal law in India: questions and answers\n\n' +
    bySec.map((g) => '### ' + g.name + '\n\n' + g.items.map((q) => '- [' + q.question + '](' + SITE + '/laws/' + q.slug + '): ' + clip(q.lead, 150)).join('\n')).join('\n\n') +
    '\n\n## Animal law in India: section by section\n\n' +
    laws.map((l) => '- [' + l.ref + ', ' + l.actName + '](' + SITE + '/laws/' + l.slug + '): ' + clip(l.meaning, 150)).join('\n') +
    '\n\n## Optional\n\n' +
    '- [All questions on one page](' + SITE + '/know-the-laws)\n' +
    '- [Lab animal rules](' + SITE + '/lab-animal-rules)\n' +
    '- [The network by district](' + SITE + '/network)\n';
}

function build() {
  const qs = readQuestions();
  const laws = readLaws();
  const used = new Set();
  const pick = (base) => { let s = base, k = 2; while (used.has(s)) s = base + '-' + (k++); used.add(s); return s; };
  // Six questions were reworded on 27 Dec 2026 (RRT says "community dogs"); their
  // addresses stay as they were, so links from Google and chats keep working.
  const KEPT_ADDRESS = ['authorities-are-saying-they-will-euthanise-', 'can-my-rwa-stop-me-from-feeding-', 'can-stray-dogs-be-relocated-',
    'stray-dogs-in-my-colony-bark-', 'the-municipality-is-catching-', 'the-rwa-has-fined-me-for-feeding-'];
  const addressOf = (q) => {
    const before = slugify(q.replace(/\bcommunity dogs\b/i, 'stray dogs'), 12);
    return KEPT_ADDRESS.some((k) => before.startsWith(k)) ? before : slugify(q, 12);
  };
  qs.forEach((q) => { q.slug = pick(addressOf(q.question)); });
  laws.forEach((l) => { l.slug = pick(slugify(l.act + ' ' + l.ref)); });
  const c = chrome();
  const files = {};
  qs.forEach((q, i) => { files['laws/' + q.slug + '.html'] = page(c, questionPage(q, qs, i)); });
  laws.forEach((l, i) => { files['laws/' + l.slug + '.html'] = page(c, lawPage(l, laws, i)); });
  // The laws page: one link block, replaced in place on every run.
  let klt = read('know-the-laws.html');
  const block = linksBlock(qs, laws);
  const a = klt.indexOf(LINKS_START), b = klt.indexOf(LINKS_END);
  if (a >= 0 && b > a) klt = klt.slice(0, a) + block + klt.slice(b + LINKS_END.length);
  else {
    // After the last section, before the "No matches found" box.
    const anchor = '</details></section><div class="noresults';
    const at = klt.lastIndexOf(anchor);
    if (at < 0) throw new Error('know-the-laws.html: no place after the last section for the link block');
    const cut = at + '</details></section>'.length;
    klt = klt.slice(0, cut) + block + klt.slice(cut);
  }
  files['know-the-laws.html'] = klt;
  files['sitemap.xml'] = sitemap(qs, laws, LINKS_TODAY);
  files['llms.txt'] = llms(qs, laws);
  files['404.html'] = notFoundPage(c);
  return { files, qs, laws };
}
const LINKS_TODAY = '2026-12-16';

/* 404.html: what Firebase Hosting shows for any address that is not a page
 * (without it, visitors get Firebase's own grey "Page Not Found"). Same header,
 * footer and fonts as every page; one line, then the places people look for. */
function notFoundPage(c) {
  const go = [['/', 'Home', '\u0939\u094b\u092e'], ['/for-vets', 'For vets', '\u0935\u0947\u091f \u0915\u0947 \u0932\u093f\u090f'],
    ['/talk-to-a-vet', 'Talk to a vet', '\u0935\u0947\u091f \u0938\u0947 \u092c\u093e\u0924 \u0915\u0930\u0947\u0902'], ['/know-the-laws', 'Know the laws', '\u0915\u093e\u0928\u0942\u0928 \u091c\u093e\u0928\u0947\u0902'], ['/shop', 'Shop', '\u0936\u0949\u092a']];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta content="width=device-width,initial-scale=1.0,viewport-fit=cover" name="viewport">
<meta content="#FFFFFF" name="theme-color">
<meta content="noindex" name="robots">
<title>Page not found - Rapid Response</title>
<link href="/assets/favicon.svg" rel="icon" type="image/svg+xml">
<link href="/assets/favicon-32.png" rel="icon" sizes="32x32" type="image/png">
<link href="/assets/apple-touch-icon.png" rel="apple-touch-icon">
<style>
${CSS}
[data-lang]{display:none}
html[lang=en] [data-lang=en],html[lang=hi] [data-lang=hi]{display:revert}
html[lang=hi] body{font-family:var(--sg-hindi)}
.nf-go{display:flex;flex-wrap:wrap;gap:12px;margin:26px 0 0;padding:0;list-style:none}
.nf-go a{display:inline-block;padding:12px 18px;border-radius:var(--sg-rc);box-shadow:var(--sg-shadow-card);background:var(--sg-paper);color:var(--sg-ink);font-weight:700;text-decoration:none}
.nf-go li:first-child a{background:var(--sg-ink);color:var(--sg-paper)}
.nf-go a:hover{text-decoration:underline}
</style>
${c.head}</head>
<body class="rr-darksite rr-night" data-page="not-found">
${c.header}
<main class="ga" id="answer">
<h1><span data-lang="en">This page is not here.</span><span data-lang="hi">\u092f\u0939 \u092a\u0947\u091c \u092f\u0939\u093e\u0901 \u0928\u0939\u0940\u0902 \u0939\u0948\u0964</span></h1>
<p class="ga-answer"><span data-lang="en">The address may be mistyped, or the page has moved. Try one of these:</span><span data-lang="hi">\u092a\u0924\u093e \u0917\u0932\u0924 \u0932\u093f\u0916\u093e \u0939\u094b \u0938\u0915\u0924\u093e \u0939\u0948, \u092f\u093e \u092a\u0947\u091c \u0939\u091f \u0917\u092f\u093e \u0939\u0948\u0964 \u0907\u0928\u092e\u0947\u0902 \u0938\u0947 \u0915\u094b\u0908 \u0906\u091c\u093c\u092e\u093e\u090f\u0901:</span></p>
<ul class="nf-go">
${go.map(([h, en, hi]) => `<li><a href="${h}"><span data-lang="en">${en}</span><span data-lang="hi">${hi}</span></a></li>`).join('\n')}
</ul>
</main>
${c.footer}`;
}

function run(check) {
  const { files, qs, laws } = build();
  const stale = [];
  const want = new Set(Object.keys(files).filter((f) => f.startsWith('laws/')).map((f) => path.basename(f)));
  if (fs.existsSync(OUT_DIR)) {
    for (const f of fs.readdirSync(OUT_DIR)) if (!want.has(f)) stale.push('laws/' + f + ' (no longer generated)');
  }
  for (const [f, body] of Object.entries(files)) {
    const p = path.join(ROOT, f);
    const cur = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
    if (cur !== body) stale.push(f);
  }
  if (check) {
    if (stale.length) { console.error('geo-pages: out of date (run node tools/geo-pages.js): ' + stale.slice(0, 6).join(', ') + (stale.length > 6 ? ' and ' + (stale.length - 6) + ' more' : '')); process.exit(1); }
    console.log('geo-pages: up to date (' + qs.length + ' answers, ' + laws.length + ' laws)');
    return;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const f of fs.readdirSync(OUT_DIR)) if (!want.has(f)) fs.unlinkSync(path.join(OUT_DIR, f));
  for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(ROOT, f), body);
  console.log('geo-pages: wrote ' + qs.length + ' answer pages, ' + laws.length + ' law pages, sitemap.xml (' + (STATIC_PAGES.length + qs.length + laws.length) + ' URLs), llms.txt' + (stale.length ? '' : ' (no changes)'));
}

module.exports = { build, run, slugify };
if (require.main === module) run(process.argv.includes('--check'));
