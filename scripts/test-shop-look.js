#!/usr/bin/env node
/**
 * The shop pages wear the homepage's look (chrome.home_header / home_footer,
 * assets/rr-home.css).
 *
 * Without a browser: each shop page has the homepage's top bar (How it works, The
 * network, Talk to a vet, Shop, Get the app), the bag, the homepage's footer, and
 * no tab bar. In a real browser, at 22 widths from 280 to 1920 px: nothing past the
 * edge, nothing cut, the top bar's items never touch; on a phone the menu opens with
 * every option; Get the app goes to the phone's own store.
 *
 * Run: node scripts/test-shop-look.js   (the browser part skips without Playwright)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const WEB = path.join(__dirname, '..');
let failed = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { failed++; console.log('FAIL ' + m); } };
for (const f of ['shop.html', 'product.html', 'cart.html', 'saved.html', 'track.html']) {
  const s = fs.readFileSync(path.join(WEB, f), 'utf8');
  const hdr = (/<!-- rr:header -->([\s\S]*?)<!-- \/rr:header -->/.exec(s) || [])[1] || '';
  const items = (hdr.match(/<nav class="rr-nav"[^>]*>([\s\S]*?)<\/nav>/) || [])[1] || '';
  const names = (items.match(/>[^<]+<\/a>/g) || []).map((x) => x.slice(1, -4));
  ok(names.join('|') === 'How it works|The network|Talk to a vet|Shop|Get the app' && /id="bagCount"/.test(hdr) && /rr-home/.test(hdr)
    && !/class="rr-tabs"/.test(s) && /rr-hfoot/.test(s) && /\/assets\/rr-home\.css/.test(s) && /class="rr-homelook"/.test(s),
    f + ': the homepage\u2019s top bar (' + names.join(', ') + '), the bag and footer, no tab bar');
}
function playwright() {
  for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { return require(p); } catch (e) { /* next */ } }
  return null;
}
const PW = playwright();
if (!PW) { console.log('shop look: browser part skipped (no Playwright)'); process.exit(failed ? 1 : 0); }
const chromium = PW.chromium;
const PORT=18100+Math.floor(Math.random()*800);const OUT=null;const BASE='http://127.0.0.1:'+PORT;
const server=spawn(process.execPath,[path.join(WEB,'scripts/dev-serve.js'),WEB,String(PORT)],{stdio:'ignore'});process.on('exit',()=>{try{server.kill()}catch(e){}});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function node(id){return{id:'gid://shopify/Product/'+id,handle:'p'+id,title:'Drools Chicken and Egg Adult Dog Dry Food '+id,vendor:'Drools',productType:'Dog Food',availableForSale:true,publishedAt:'2026-01-01T00:00:00Z',featuredImage:null,tags:['Dog'],priceRange:{minVariantPrice:{amount:'250.00'}},maxVariantPrice:{amount:'250.00'},compareAtPriceRange:{maxVariantPrice:{amount:'300.00'}},variants:{nodes:[{id:'gid://shopify/ProductVariant/'+(id+90000),title:'1kg',availableForSale:true,price:{amount:'250.00'},compareAtPrice:{amount:'300.00'},selectedOptions:[{name:'Size',value:'1kg'}],image:null,quantityRule:{minimum:1,maximum:null,increment:1}}]},images:{nodes:[]},options:[{name:'Size',values:['1kg']}],descriptionHtml:'<p>Good food.</p>'};}
const MEASURE=()=>{const W=document.documentElement.clientWidth;const bad=[];document.querySelectorAll('.rr-chrome *, .shopbar *, .rr-shopband *').forEach(el=>{const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden')return;const r=el.getBoundingClientRect();if(!r.width||!r.height)return;if(r.right>W+0.5||r.left<-0.5)bad.push('edge:'+el.tagName+'.'+el.className);if(!el.children.length&&el.textContent.trim()&&el.scrollWidth>el.clientWidth+1&&cs.overflow!=='visible')bad.push('cut:'+el.className);});
 const kids=[...document.querySelector('.rr-home .rr-hdr-in').children].filter(k=>getComputedStyle(k).display!=='none'&&getComputedStyle(k).position!=='absolute');let ov=false;for(let i=1;i<kids.length;i++)if(kids[i].getBoundingClientRect().left<kids[i-1].getBoundingClientRect().right+6)ov=true;
 const nav=document.querySelector('#rrNav');const navOv=getComputedStyle(nav).position!=='absolute'&&[...nav.children].some((a,i,arr)=>getComputedStyle(a).display!=='none'&&a.getBoundingClientRect().height>52);
 return {side:document.documentElement.scrollWidth>W,bad:[...new Set(bad)].slice(0,5),ov,navOv};};
(async()=>{for(let i=0;i<50;i++){try{await fetch(BASE+'/shop');break}catch(e){await sleep(100)}}
let b;try{b=await chromium.launch();}catch(e){console.log('shop look: browser part skipped (no browser for Playwright)');process.exit(failed?1:0);}
async function open(w,h,url,ua){const ctx=await b.newContext({viewport:{width:w,height:h},userAgent:ua});const p=await ctx.newPage();p.on('pageerror',e=>{failed++;console.log('FAIL page error at '+w+' px: '+e.message);});
 await p.addInitScript(()=>{try{localStorage.setItem('rrt_store_vendor','supertails');localStorage.setItem('rrt_store_cart_v2',JSON.stringify([{variant_id:90101,product_id:101,handle:'p101',title:'Drools Chicken and Egg Adult Dog Dry Food 101',variant_title:'1kg',price:25000,compare_at:30000,image:null,qty:2,available:true,max_qty:null}]));}catch(e){}});
 await p.route('**/*',async route=>{const u=route.request().url();if(u.includes('graphql.json')){const body=JSON.parse(route.request().postData()||'{}');const q=String(body.query||'');const v=body.variables||{};const pg=v.after?Number(String(v.after).slice(1)):1;
   if(/product\(handle/.test(q))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:{product:node(101)}})});
   const products={pageInfo:{hasNextPage:pg<3,endCursor:'c'+(pg+1)},nodes:Array.from({length:24},(_,i)=>node(pg*100+i))};return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:{products,collection:{id:'x',handle:'all',title:'All',products}}})});}
  if(u.startsWith(BASE+'/st-api/'))return route.fulfill({status:503,body:''});if(u.startsWith(BASE))return route.continue();return route.abort();});
 await p.goto(BASE+url,{waitUntil:'load'});await sleep(1200);return {p,ctx};}
const report=[];
for(const w of [280,320,360,375,390,412,430,480,600,700,701,768,820,860,861,912,1000,1001,1024,1280,1440,1920]){
 const {p,ctx}=await open(w,820,'/shop');const r=await p.evaluate(MEASURE);let o=null;
 if(await p.evaluate(()=>getComputedStyle(document.getElementById('rrBurger')).display!=='none')){await p.click('#rrBurger');await sleep(150);o=await p.evaluate(MEASURE);o.items=await p.evaluate(()=>[...document.querySelectorAll('#rrNav a')].filter(a=>a.getBoundingClientRect().width>0).map(a=>a.textContent).join('|'));}
 report.push(w+' '+(r.side?'SIDE ':'')+(r.ov?'OVERLAP ':'')+(r.navOv?'NAVWRAP ':'')+r.bad.join(',')+(o?' | menu: '+(o.side?'SIDE ':'')+o.bad.join(',')+' '+o.items:''));
 await ctx.close();}
const bad=report.filter(l=>/SIDE|OVERLAP|NAVWRAP|edge:|cut:/.test(l)||(/menu:/.test(l)&&!/menu: .*How it works\|The network\|Talk to a vet\|Shop\|Get the app/.test(l)));
ok(!bad.length,'the shop at 22 widths from 280 to 1920 px: nothing past the edge, nothing cut, the top bar never crowded; on a phone the menu holds every option'+(bad.length?'\n     '+bad.join('\n     '):''));
const and=await open(390,800,'/shop','Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36');
ok(await and.p.evaluate(()=>document.querySelector('a.rr-get').href)==='https://play.google.com/store/apps/details?id=com.rrt.sos','on an Android phone: Get the app goes to Google Play');await and.ctx.close();
const ip=await open(390,800,'/shop','Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
ok(await ip.p.evaluate(()=>document.querySelector('a.rr-get').href)==='https://apps.apple.com/in/app/rapid-response/id6758672498','on an iPhone: Get the app goes to the App Store');await ip.ctx.close();
const pc=await open(1280,800,'/shop/cart');
ok(await pc.p.evaluate(()=>document.querySelector('a.rr-get').getAttribute('href'))==='/#get-app','on a computer: Get the app goes to the homepage\u2019s store section');await pc.ctx.close();
await b.close();process.exit(failed?1:0);})();