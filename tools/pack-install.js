#!/usr/bin/env node
'use strict';
/**
 * Joins Pack (rapid-response.in/pack) to the website: the /pack routes, the packApi
 * function, the menu and footer links, the sitemap. Safe to run again: it changes
 * only what is missing, and stops with a clear message if a place it needs has moved.
 *   node tools/pack-install.js [website folder]
 */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const at = (f) => path.join(ROOT, f), read = (f) => fs.readFileSync(at(f), 'utf8');
const done = [];
function edit(f, has, from, to) {
  const s = read(f); if (s.includes(has)) return;
  if (!s.includes(from)) throw new Error(f + ': could not find the place to add Pack. Nothing was deployed.');
  fs.writeFileSync(at(f), s.replace(from, () => to)); done.push(f);
}
const v = JSON.parse(read('vercel.json'));
if (!v.rewrites.some((r) => r.source === '/pack/:id')) {
  v.rewrites.unshift({ source: '/pack/:id', destination: '/pack' });
  v.headers.push({ source: '/pack-admin', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }, { key: 'Cache-Control', value: 'no-store' }] });
  fs.writeFileSync(at('vercel.json'), JSON.stringify(v, null, 2) + '\n'); done.push('vercel.json');
}
edit('tools/firebase-config.js', "'packApi'", "      ...prefixes.map((p) => ({ source: p + '/**', function: { functionId: FUNCTION_ID, region: REGION } })),",
  "      { source: '/pack-api/**', function: { functionId: 'packApi', region: REGION } },   // Pack's own backend (functions-web/pack)\n      ...prefixes.map((p) => ({ source: p + '/**', function: { functionId: FUNCTION_ID, region: REGION } })),");
edit('tools/firebase-config.js', 'fakedb.js', "ignore: ['node_modules', '*.test.js', '*.md']", "ignore: ['node_modules', '*.test.js', '*.md', 'pack/fakedb.js']");
{ const s = read('functions-web/index.js'); if (!s.includes('./pack')) { fs.writeFileSync(at('functions-web/index.js'), s.replace(/\s*$/, '\n\n// Pack, the community page (rapid-response.in/pack): its own function, packApi.\nexports.packApi = require(\'./pack\').packApi;\n')); done.push('functions-web/index.js'); } }
edit('tools/deploy-firebase.sh', 'pack.test.js', 'node functions-web/proxy.test.js', 'node functions-web/proxy.test.js\nnode functions-web/pack.test.js');
edit('tools/geo-pages.js', "'/pack'", "'/shop', '/policy'", "'/pack', '/shop', '/policy'");   // sitemap.xml
// Menus and footers: every page that carries the shared ones, and the script that writes them.
const walk = (d) => fs.readdirSync(at(d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['node_modules', 'dist', 'app', 'assets', '.git', 'functions-web'].includes(e.name) ? [] : walk(path.join(d, e.name))) : /\.(html|py|js)$/.test(e.name) ? [path.join(d, e.name)] : []));
let pages = 0;
for (const f of walk('.')) {
  if (/^(pack|pack-admin)\.html$|pack-install\.js$/.test(f)) continue;
  const s = read(f);
  const n = s.replace(/<a href="\/for-vets">For vets<\/a><a href="\/shop">Shop<\/a><\/nav>/g, '<a href="/for-vets">For vets</a><a href="/pack">Pack</a><a href="/shop">Shop</a></nav>')
    .replace(/(<nav aria-label="Footer">)(?!<a href="\/pack">)(<a href="\/know-the-laws">)/g, '$1<a href="/pack">Pack</a>$2');
  if (n !== s) { fs.writeFileSync(at(f), n); pages++; }
}
// The menu sizes its lines to the screen from their number (test-menu-fit.js): count what each menu has now.
for (const [f, page] of [['index.html', 'index.html'], ['assets/rr-site-dark.css', 'faq.html']]) {
  const nav = /<nav aria-label="Main navigation">(.*?)<\/nav>/s.exec(read(page)), s = read(f);
  if (!nav || !/--menu-n:\d+/.test(s)) throw new Error(f + ': the menu has changed. Nothing was deployed.');
  const n = s.replace(/--menu-n:\d+/, '--menu-n:' + (nav[1].match(/<a /g) || []).length);
  if (n !== s) { fs.writeFileSync(at(f), n); done.push(f + ' (menu lines)'); }
}
if (pages) done.push(pages + ' pages (menu and footer)');
if (!read('index.html').includes('href="/pack"')) throw new Error('index.html: the menu has changed, so the Pack link could not be added. Nothing was deployed.');
execFileSync(process.execPath, [at('tools/firebase-config.js')], { stdio: 'inherit' });
console.log('Pack: ' + (done.length ? 'added to ' + done.join(', ') : 'already in place'));
