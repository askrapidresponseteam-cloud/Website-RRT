// Pack shows one thing at a time (owner, 29 Dec 2026: "looks overly cluttered now").
// The real page and the real Pack server code, with a made-up database, in a real browser.
// SHOTS=folder also saves pictures.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
let PW = null; for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { PW = require(p); break; } catch (e) { /* next */ } }
if (!PW) { console.log('pack look: skipped (no browser here)'); process.exit(0); }
const ROOT = path.join(__dirname, '..'), fakeDb = require('../functions-web/pack/fakedb'), create = require('../functions-web/pack/core');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };
let clock = Date.now(), h;
function fresh() {
  const store = new Map();
  h = create({ db: fakeDb(), photos: { put: async (i, b) => store.set(i, b), get: async (i) => store.get(i), del: async (i) => store.delete(i) }, now: () => clock, log: { warn() {}, error(m) { console.error(m); } },
    verifyToken: async (t) => ({ uid: 'u_' + t, email: t + '@x.in', email_verified: true, name: t, firebase: { sign_in_provider: 'google.com' } }) });
}
const call = async (method, p, who, data) => { clock += 20000; const r = await h({ method, path: '/pack-api/' + p, headers: { authorization: 'Bearer ' + who }, query: {}, body: data }); assert.strictEqual(r.status, 200, JSON.stringify(r.body)); return r.body; };
const server = http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname.startsWith('/pack-api/')) {
    let b = ''; q.on('data', (d) => { b += d; }); q.on('end', async () => { clock += 7000; const r = await h({ method: q.method, path: u.pathname, headers: q.headers, query: Object.fromEntries(u.searchParams), body: b ? JSON.parse(b) : undefined }); s.writeHead(r.status, { 'content-type': 'application/json' }); s.end(Buffer.isBuffer(r.body) ? r.body : JSON.stringify(r.body)); }); return;
  }
  const f = path.join(ROOT, u.pathname === '/pack' ? 'pack.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f));
});
(async () => {
  await new Promise((ok) => server.listen(0, ok)); const base = 'http://localhost:' + server.address().port;
  // Only this computer answers: the page's fonts and sign-in scripts are not fetched, so the result is the same with or without internet.
  const opt = { headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', '--no-proxy-server'] }; if (fs.existsSync('/usr/bin/google-chrome') && !process.env.PW_OWN) opt.executablePath = '/usr/bin/google-chrome';
  const b = await PW.chromium.launch(opt), errs = [];
  const SIZES = [[1710, 1017], [1300, 800], [1100, 800], [768, 1024], [430, 932], [390, 844], [360, 740], [320, 640], [280, 653]];
  const page = async (w, ht, who) => {
    const c = await b.newContext({ viewport: { width: w, height: ht }, deviceScaleFactor: 1, hasTouch: w < 861 });
    if (who) await c.addInitScript((t) => { window.PACK_TEST_TOKEN = t; localStorage.setItem('pack-in', '1'); }, who);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(w + ': ' + e.message)); await p.goto(base + '/pack'); await p.waitForFunction(() => document.querySelector('#feed').getAttribute('aria-busy') === 'false'); await p.evaluate(() => document.fonts.ready); return p;
  };
  const vis = (p, q) => p.evaluate((x) => [...document.querySelectorAll(x)].filter((e) => e.getClientRects().length && e.checkVisibility({ visibilityProperty: true })).length, q);
  const shot = async (p, n) => { if (process.env.SHOTS) { await p.waitForTimeout(3200); await p.screenshot({ path: path.join(process.env.SHOTS, n + '.png'), fullPage: true }); } };
  const fits = async (p, n) => {
    const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, cut: [...document.querySelectorAll('.pk *')].filter((e) => { const c = getComputedStyle(e); return e.getClientRects().length && e.checkVisibility({ visibilityProperty: true }) && !e.closest('.sr') && !/^(img|svg|input|textarea|path)$/i.test(e.tagName) && e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && c.display !== 'inline'; }).map((e) => e.className + ' ' + e.textContent.slice(0, 30)) }));
    assert.ok(r.over <= 0, n + ' is wider than the screen by ' + r.over); assert.deepStrictEqual(r.cut, [], n + ' has cut text');
  };
  const wide = (w) => w > 860;

  fresh();
  for (const [w, ht] of SIZES) {
    const p = await page(w, ht), n = w + '';
    // 1. Someone new: what Pack is, and nothing else.
    assert.strictEqual(await vis(p, '#intro'), 1, n); assert.strictEqual(await vis(p, '.pk-side,.pk-main,.pk-right,.pk-dock'), 0, n + ': the posts wait behind the opening');
    assert.strictEqual(await vis(p, '#introRows tr'), 0, n + ': the comparison waits behind its +');
    assert.ok(/hurt right now/.test(await p.innerText('.pk-app')), 'the app is still named for an emergency');
    await fits(p, n + ' opening'); await shot(p, 'opening-' + w);
    await p.click('.pk-dif summary'); assert.ok(await vis(p, '#introRows tr') >= 4); await fits(p, n + ' comparison');
    // 2. The posts. None yet: write, or start from an idea. Nothing to sort, so no topics and no filters.
    await p.click('[data-seeposts]'); assert.strictEqual(await vis(p, '#intro'), 0, n); assert.strictEqual(await vis(p, '.pk-open'), 1, n);
    assert.strictEqual(await vis(p, '#topics,#bar,#trendPanel,.pk-note'), 0, n + ': nothing to sort yet'); assert.strictEqual(await vis(p, '.pk-ideas button'), 3, n);
    assert.strictEqual(await vis(p, 'input[type=search]'), wide(w) && w > 1260 ? 1 : 0, n); assert.strictEqual(await vis(p, '.pk-own'), 0, n + ': Mentions and Saved wait for a member');
    await fits(p, n + ' empty'); await shot(p, 'empty-' + w);
    await p.reload(); await p.waitForFunction(() => document.querySelector('#feed').getAttribute('aria-busy') === 'false'); assert.strictEqual(await vis(p, '#intro'), 0, n + ': the opening shows once');
    await p.evaluate(() => document.querySelector('.pk-side [data-what]').click()); assert.strictEqual(await vis(p, '#intro'), 1, n + ': and again when asked');
    await p.context().close();
  }
  // 3. With posts: topics and filters come back, each once.
  for (const [w, name] of [['asha', 'Asha Rao'], ['ravi', 'Ravi Shetty'], ['meera', 'Meera Pai']]) await call('POST', 'join', w, { name, handle: w, agree: true, adult: true });
  const one = (await call('POST', 'post', 'asha', { body: 'Our society says stop feeding the dogs downstairs. What did you do? #Community', city: 'Udupi, Karnataka' })).post;
  await call('POST', 'post', 'ravi', { body: 'Fed 45 community dogs today. Two more to vaccinate this week. #Community', city: 'Pune, Maharashtra' });
  await call('POST', 'post', 'meera', { body: 'Need a carrier for a small cat this evening. #Rescue', city: 'Udupi, Karnataka', urgent: true });
  await call('POST', 'reply', 'ravi', { id: one.id, body: 'We asked them to put it in writing.' }); await call('POST', 'act', 'meera', { id: one.id, kind: 'like', on: true });
  for (const [w, ht] of SIZES) for (const who of ['', 'asha']) {
    const p = await page(w, ht, who), n = w + (who ? ' member' : ' visitor');
    if (!who) await p.click('[data-seeposts]'); assert.strictEqual(await vis(p, '#intro'), 0, n);
    assert.strictEqual(await vis(p, '.pk-post'), 3, n); assert.strictEqual(await vis(p, '#topics'), 1, n); assert.strictEqual(await vis(p, '#bar'), 1, n); assert.strictEqual(await vis(p, '.pk-ideas'), 0, n);
    const tag = await p.getAttribute('#topics button', 'data-tag'); assert.strictEqual(await vis(p, '[data-tag="' + tag + '"]:not(.pk-text *):not(.pk-tr)'), 1, n + ': each topic is there once');
    assert.strictEqual(await vis(p, '#filter'), 1, n); if (who) assert.ok(await vis(p, '.pk-own') >= 1, n);
    await fits(p, n); await shot(p, 'posts-' + (who || 'visitor') + '-' + w);
    await p.click('#filter'); await p.click('#sort'); await p.waitForFunction(() => document.querySelector('#filter').classList.contains('on') && document.querySelector('#feed').getAttribute('aria-busy') === 'false'); assert.strictEqual(await vis(p, '.pk-post'), 3, n + ': top posts');
    await p.click('#topics button'); await p.waitForFunction(() => document.querySelector('#topics [aria-pressed=true]') && document.querySelector('#feed').getAttribute('aria-busy') === 'false'); assert.strictEqual(await vis(p, '#topics'), 1, n); await fits(p, n + ' topic');
    await p.context().close();
  }
  // 4. If the server cannot be reached, the page still says so and offers another try.
  { const c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(); await p.route('**/pack-api/**', (r) => r.fulfill({ status: 500, body: '{}' })); await p.goto(base + '/pack'); await p.waitForSelector('#again', { state: 'visible' }); await c.close(); }
  assert.deepStrictEqual(errs, []); await b.close(); server.close(); console.log('pack look: one thing at a time, on ' + SIZES.length + ' screen sizes: all passed');
})().catch((e) => { console.error('pack look: FAILED\n' + e.stack); process.exit(1); });
