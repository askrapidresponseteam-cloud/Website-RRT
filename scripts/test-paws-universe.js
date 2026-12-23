#!/usr/bin/env node
/* rapid-response.in/paws-universe: the owner's page, kept as given apart from
 * what the owner asked for since (22 Dec 2026):
 *  - the website's own fonts (Marcellus and Arial) and RRT's own logo
 *  - pure white instead of cream
 *  - no Scroll cue and no Pause video button
 *  - "not an advertisement, no payment" notice first on the page
 *  - every word readable: no text below 4.5:1 contrast (3:1 when large)
 *    against what is really behind it, at every scroll position
 *  - linked from the site's footer
 * Run: node scripts/test-paws-universe.js   (the browser part skips without a browser) */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
const s = fs.readFileSync(path.join(WEB, 'paws-universe.html'), 'utf8');
ok(!/data:font\//.test(s) && /font-family:Marcellus;src:url\('\/assets\/fonts\/home-marcellus\.[0-9a-f]+\.woff2'\)/.test(s) && /--mono:Arial,Helvetica,sans-serif;--serif:Marcellus,Georgia,serif;/.test(s), "the website's fonts: Marcellus and Arial, nothing embedded");
ok((s.match(/class="rr-mark"/g) || []).length === 2 && /rr-mark\.[0-9a-f]+\.svg/.test(s), "RRT's own logo, top and foot");
ok(!/f5f4ed/i.test(s) && /--chalk:#ffffff/.test(s), 'pure white, no cream');
ok(!/class="scroll-cue/.test(s) && !/id="motion"/.test(s) && !/Pause video<\/button>/.test(s), 'no Scroll cue, no Pause video button');
const body = s.slice(s.indexOf('<body>') + 6).trimStart();
ok(/^<p class="disclose" role="note"><b>Not an advertisement\.<\/b>[^<]*no payment, referral fee or commission[^<]*<\/p>\s*<script>/.test(body), 'the no-payment notice is the first thing on the page');
ok(!new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']').test(s), 'no long dashes');
for (const f of ['index.html', 'policy.html', 'talk-to-a-vet.html', 'for-vets.html']) {
  ok(/<nav aria-label="Footer">[^]*?<a href="\/paws-universe">Paws Universe, Ahmedabad<\/a>/.test(fs.readFileSync(path.join(WEB, f), 'utf8')), f + ': the footer links the hospital');
}
const chrome = fs.readFileSync(path.join(WEB, 'scripts/site-chrome/chrome.py'), 'utf8');
ok(/<a href="\/paws-universe">Paws Universe, Ahmedabad<\/a>/.test(chrome), 'the footer template links it too (pages made later get it)');

function playwright() { for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } } return null; }
const PW = playwright();
const AUDIT = ()=>{
   const parse=c=>{const m=c.match(/rgba?\(([^)]+)\)/);if(!m)return null;const v=m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);return {r:v[0],g:v[1],b:v[2],a:v.length>3?v[3]:1}};
   const lum=c=>{const f=x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4)};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b)};
   const blend=(top,bot)=>({r:top.r*top.a+bot.r*(1-top.a),g:top.g*top.a+bot.g*(1-top.a),b:top.b*top.a+bot.b*(1-top.a),a:1});
   const out=[];let n=0;
   for(const el of document.querySelectorAll('body *')){
     if(!['P','A','SPAN','H1','H2','H3','SUMMARY','B','BUTTON','ADDRESS','LI','DIV','SMALL','EM'].includes(el.tagName))continue;
     const own=[...el.childNodes].some(t=>t.nodeType===3&&t.textContent.trim());if(!own)continue;
     const r=el.getBoundingClientRect(); if(r.width<1||r.height<1||r.bottom<0||r.top>innerHeight)continue;
     const cs=getComputedStyle(el); if(cs.visibility==='hidden'||+cs.opacity===0)continue;
     let op=1,e=el;while(e){op*=+getComputedStyle(e).opacity;e=e.parentElement} if(op<.5)continue;
     // what is drawn at the text's centre: stack of layers from top down
     const x=Math.min(innerWidth-1,Math.max(0,r.left+r.width/2)), y=Math.min(innerHeight-1,Math.max(0,r.top+r.height/2));
     const dk=document.querySelector('.dock'); if(dk&&!dk.contains(el)){const d=dk.getBoundingClientRect(); if(x>=d.left&&x<=d.right&&y>=d.top&&y<=d.bottom)continue;}
     const stack=[el,...document.elementsFromPoint(x,y)]; let bg={r:0,g:0,b:0,a:0}; let overMedia=false; const layers=[];
     for(const s of stack){ if(s!==el&&el.contains(s))continue; const c=getComputedStyle(s);
       if(s.tagName==='IMG'||s.tagName==='VIDEO'||(c.backgroundImage!=='none'&&!/gradient/.test(c.backgroundImage)&&!/texture|webp;base64/.test(c.backgroundImage)&&s!==document.body)){overMedia=true;break}
       const cc=parse(c.backgroundColor); if(cc&&cc.a>0) layers.push(cc); if(cc&&cc.a>=.99)break; }
     // own and ancestors' backgrounds count too
     let acc=null; for(let i=layers.length-1;i>=0;i--){acc=acc?blend(layers[i],acc):(layers[i].a>=.99?layers[i]:blend(layers[i],{r:22,g:22,b:5,a:1}))}
     if(overMedia&&!acc) continue; if(!acc) acc={r:22,g:22,b:5,a:1};
     const fg=parse(cs.color); const f=blend(fg,acc);
     const L1=lum(f),L2=lum(acc); const ratio=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
     const big=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.66&&+cs.fontWeight>=700);
     n++; if(ratio<(big?3:4.5)) out.push(el.textContent.trim().slice(0,40)+' | '+ratio.toFixed(2)+(overMedia?' (over a photo)':''));
   } return {out,n};};
(async () => {
  if (!PW) { console.log('paws universe: browser part skipped (no Playwright)'); return; }
  const PORT = 23500 + Math.floor(Math.random() * 400), BASE = 'http://127.0.0.1:' + PORT;
  const server = spawn(process.execPath, [path.join(WEB, 'scripts/dev-serve.js'), WEB, String(PORT)], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  let b;
  try { b = await PW.chromium.launch(); } catch (e) { console.log('paws universe: browser part skipped (no browser)'); server.kill(); return; }
  try {
    for (const [n, w, h] of [['computer', 1440, 900], ['laptop', 1280, 720], ['phone', 390, 844], ['small phone', 360, 640]]) {
      const p = await b.newPage({ viewport: { width: w, height: h } });
      const errors = []; p.on('pageerror', (e) => errors.push(e.message));
      await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
      await p.goto(BASE + '/paws-universe.html', { waitUntil: 'load' });
      await p.waitForTimeout(600);
      const total = await p.evaluate(() => document.documentElement.scrollHeight);
      const bad = new Map(); let checked = 0;
      for (let y = 0; y < total; y += Math.round(h * 0.5)) {
        await p.evaluate((yy) => window.scrollTo(0, yy), y);
        await p.waitForTimeout(220);
        const res = await p.evaluate(AUDIT);
        checked += res.n; res.out.forEach((o) => bad.set(o.split(' | ')[0], o));
      }
      ok(checked > 100 && !bad.size, n + ': every word readable at every scroll position (' + checked + ' checked' + (bad.size ? '; low: ' + [...bad.values()].join('; ') : '') + ')');
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.waitForTimeout(300);
      const top = await p.evaluate(() => { const d = document.querySelector('.disclose').getBoundingClientRect(); return d.top >= 0 && d.bottom <= innerHeight && d.height > 20; });
      ok(top, n + ': the notice is on screen when the page opens');
      const hidden = await p.evaluate(() => { const dk = document.querySelector('.dock'); if (getComputedStyle(dk).visibility === 'hidden') return []; const d = dk.getBoundingClientRect(); const out = [];
        for (const el of document.querySelectorAll('.hero p, .hero-title span, .hero .story-text, .hero a, .header a')) {
          const r = el.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
          if (r.left < d.right && r.right > d.left && r.top < d.bottom && r.bottom > d.top) out.push(el.textContent.trim().slice(0, 30)); }
        return out; });
      ok(!hidden.length, n + ': when the page opens, no words sit behind the call bar' + (hidden.length ? ' (' + hidden.join('; ') + ')' : ''));
      // and the bar is there once the opening screen is scrolled past
      await p.evaluate(() => window.scrollTo(0, document.querySelector('#about').offsetTop + innerHeight));
      await p.waitForTimeout(500);
      ok(await p.evaluate(() => getComputedStyle(document.querySelector('.dock')).visibility === 'visible'), n + ': the call bar is back after the opening screen');
      ok(!errors.length, n + ': no script errors (' + errors.join('; ') + ')');
      await p.close();
    }
    // Phones: the opening screen reads top to bottom with nothing on top of
    // anything (owner, 23 Dec 2026: "fix alignment issue. the content has to
    // look seamless on mobile screens", then "this also looks fucked.. up on
    // mobile.."): "care for" on one line and "life." under it, then the film,
    // then the line, all on one left edge with no stray gaps, clear of each
    // other and of the logo bar, inside the card, never scrolling sideways.
    const PHONES = [[320, 568], [360, 640], [375, 667], [390, 844], [414, 896], [430, 932]];
    const lay = [];
    for (const [w, h] of PHONES) {
      const p = await b.newPage({ viewport: { width: w, height: h } });
      await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
      await p.goto(BASE + '/paws-universe.html', { waitUntil: 'load' });
      await p.waitForTimeout(600);
      const r = await p.evaluate(() => {
        const names = { '.title-1': 'care', '.title-2': 'for', '.title-3': 'life.', '.story': 'the film', '.hero-copy': 'the line' };
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const keys = Object.keys(names); const R = keys.map(box); const hero = box('.hero'); const bar = box('.header .wordmark'); const out = [];
        for (let i = 0; i < keys.length; i++) {
          const a = R[i];
          if (a.left < hero.left - 1 || a.right > hero.right + 1) out.push(names[keys[i]] + ' runs out of the card');
          if (a.left < bar.right && a.right > bar.left && a.top < bar.bottom && a.bottom > bar.top) out.push(names[keys[i]] + ' sits under the logo');
          for (let j = i + 1; j < keys.length; j++) { const c = R[j]; if (a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom) out.push(names[keys[i]] + ' overlaps ' + names[keys[j]]); }
        }
        const [care, fr, life, film, line] = R;
        // "care for" on one line, "life." under it, then the film, then the line.
        if (Math.abs(care.top - fr.top) > 4 || fr.left < care.right) out.push('"care for" is not one line');
        if (life.top < care.bottom - 2) out.push('life. is not under "care for"');
        if (!(film.top >= life.bottom - 1 && line.top >= film.bottom - 1)) out.push('the film or the line is out of order');
        // One left edge, and no stray gaps (owner: "this also looks fucked.. up on mobile..").
        if ([life, film, line].some((r) => Math.abs(r.left - care.left) > 8)) out.push('the pieces do not share one left edge');
        const fs = parseFloat(getComputedStyle(document.querySelector('.title-1')).fontSize);
        if (life.top - care.bottom > fs * 0.25) out.push('a gap between "care for" and life.');
        if (film.top - life.bottom > 48 || line.top - film.bottom > 40) out.push('a large gap between the pieces');
        if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways');
        return out;
      });
      r.forEach((x) => lay.push(w + 'x' + h + ': ' + x));
      await p.close();
    }
    ok(!lay.length, 'phones: "care for" / "life.", the film and its line in one tight column with nothing overlapping, at ' + PHONES.length + ' sizes' + (lay.length ? '\n     ' + lay.slice(0, 12).join('\n     ') : ''));
    // Computers and laptops: the film never covers a letter of "care", "for",
    // "life." or the line under it (owner, 23 Dec 2026: "even in this view,
    // text is getting clipped"). Letters are measured by their ink, not their box.
    const SCREENS = [[900, 600], [1024, 768], [1100, 900], [1190, 770], [1280, 720], [1280, 800], [1366, 768], [1440, 900], [1536, 864], [1920, 1080], [2560, 1440]];
    const cover = [];
    for (const [w, h] of SCREENS) {
      const p = await b.newPage({ viewport: { width: w, height: h } });
      await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
      await p.goto(BASE + '/paws-universe.html', { waitUntil: 'load' });
      await p.waitForTimeout(700);
      const r = await p.evaluate(() => {
        const cv = document.createElement('canvas').getContext('2d');
        const st = document.querySelector('.story').getBoundingClientRect(); const out = [];
        const names = { '.title-1': 'care', '.title-2': 'for', '.title-3': 'life.', '.hero-copy': 'the line' };
        for (const sel of Object.keys(names)) {
          const el = document.querySelector(sel); const g = el.getBoundingClientRect(); let R = g;
          if (sel !== '.hero-copy') {
            const cs = getComputedStyle(el); const fs = parseFloat(cs.fontSize); cv.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
            const m = cv.measureText(el.textContent); const lh = parseFloat(cs.lineHeight) || fs;
            const base = g.top + (lh - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
            R = { left: g.left, right: g.right, top: base - m.actualBoundingBoxAscent, bottom: base + m.actualBoundingBoxDescent };
          }
          if (R.left < st.right && R.right > st.left && R.top < st.bottom && R.bottom > st.top) out.push('the film covers ' + names[sel] + ' by ' + Math.round(Math.min(R.bottom, st.bottom) - Math.max(R.top, st.top)) + ' px');
        }
        return out;
      });
      r.forEach((x) => cover.push(w + 'x' + h + ': ' + x));
      await p.close();
    }
    ok(!cover.length, 'computers: the film covers no letter of the hero words, at ' + SCREENS.length + ' sizes' + (cover.length ? '\n     ' + cover.slice(0, 12).join('\n     ') : ''));
  } finally { await b.close(); server.kill(); }
})().then(() => { console.log(failed ? 'paws universe: ' + failed + ' failed' : 'paws universe: all passed'); process.exit(failed ? 1 : 0); });
