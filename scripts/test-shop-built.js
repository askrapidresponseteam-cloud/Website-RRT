#!/usr/bin/env node
/* The shop pages as they are published (owner's fix, 29 Dec 2026): each is one file, opens on the
 * store the admin chose, and search, bag and quantities work in it. Builds twice: for each of two
 * stores, with Firebase's answer played here, then once more as normal.
 * Run: node scripts/test-shop-built.js */
'use strict';
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict');
process.chdir(path.join(__dirname, '..'));
const STEPS = process.argv[2] === 'steps';
if (!STEPS) {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'rrt-built-'));
  let bad = 0;
  try {
    for (const id of ['supertails', 'pawsandtails']) {
      fs.writeFileSync(path.join(bin, 'curl'), '#!/bin/sh\ncase "$*" in *app_config/store*) echo \'{"fields":{"active":{"mapValue":{"fields":{"id":{"stringValue":"' + id + '"}}}}}}\';; *) echo \'{"fields":{"flags.store_simple":{"booleanValue":false}}}\';; esac\n', { mode: 0o755 });
      execFileSync(process.execPath, ['tools/build-site.js'], { env: { ...process.env, PATH: bin + ':' + process.env.PATH, RRT_REQUIRE_STORE: '1' }, stdio: ['ignore', 'ignore', 'inherit'] });
      const r = spawnSync(process.execPath, [__filename, 'steps'], { stdio: 'inherit' }); if (r.status) bad++;
    }
  } finally {
    fs.rmSync(bin, { recursive: true, force: true });
    execFileSync(process.execPath, ['tools/build-site.js'], { stdio: 'ignore' });
  }
  console.log(bad ? 'FAIL shop as built' : 'ok   shop as built: both stores');
  process.exit(bad ? 1 : 0);
}
let store;
for (const file of ['shop','product','saved','cart','track']) {
 const page=fs.readFileSync('dist/'+file+'.html','utf8');
 const id=page.match(/window\.RRT_STORE_VENDORS\.defaultActive="([a-z0-9_-]+)"/);
 assert(id,'Missing store startup settings: '+file);
 store=store||id[1];assert.strictEqual(id[1],store);
 assert(!/<link rel=stylesheet|<script src=\/assets\/[^ >]+>/.test(page),'Unexpected render-blocking asset: '+file);
}
console.log('Built all five pages for',store);
let PW;for(const mod of ['playwright','/opt/npm-tools/node_modules/playwright']){try{PW=require(mod);break}catch{}}
if(!PW){console.log("No Playwright available for the optional browser check.");process.exit(0)}
(async()=>{
// Nothing here may reach the real website. The site asks the browser to fetch a link's page ahead
// of the tap (rr-site.js), and that fetch does not pass through p.route below: on a computer with
// internet the LIVE cart page answered and was shown in place of the built one (29 Dec 2026, the
// r116 run stopped here). With no address for any host, the fetch ahead fails and the built page is used.
const OFFLINE=['--host-resolver-rules=MAP * ~NOTFOUND','--no-proxy-server'];
const b=await PW.chromium.launch(process.env.RRT_TEST_CHROME?{executablePath:process.env.RRT_TEST_CHROME,args:['--no-sandbox'].concat(OFFLINE)}:{args:OFFLINE});try{
const p=await b.newPage({viewport:{width:390,height:844}});
p.setDefaultTimeout(10000);
let calls=[],docs=[],errors=[];
const real=[];p.context().on('requestfinished',r=>{if(r.resourceType()==='other'&&/^https?:/.test(r.url()))real.push(r.url())});
p.on('pageerror',e=>errors.push(e.message));
const price={amount:'250'};
let prod={id:'gid://shopify/Product/123',handle:'rrt-test',title:'Nulura',productType:'Medicine',vendor:'Supplier',tags:['Veg'],availableForSale:true,options:[],variants:{nodes:[{id:'gid://shopify/ProductVariant/987',title:'Default Title',availableForSale:true,price,selectedOptions:[]}]},priceRange:{minVariantPrice:price,maxVariantPrice:price}};
await p.route('**/*',async route=>{
const r=route.request(),u=new URL(r.url());
if(r.isNavigationRequest()){
docs.push(u.pathname);
const file={'/shop':'shop','/shop/cart':'cart'}[u.pathname];
if(!file)return route.abort();
return route.fulfill({path:'dist/'+file+'.html'});
}
if(u.pathname.endsWith('/graphql.json')){
const {query,variables}=r.postDataJSON();
if(query.includes('RrtSearch')){
calls.push(variables.q);if(variables.q!=='nulura')await new Promise(res=>setTimeout(res,350));
}
return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{data:{search:{nodes:[{...prod,title:variables.q||prod.title}],totalCount:1,pageInfo:{hasNextPage:false}},product:prod}}}).catch(()=>{});
}
if(u.pathname.endsWith('/products/rrt-test.js'))return route.fulfill({json:{id:123,handle:'rrt-test',title:'Nulura',vendor:'Supplier',type:'Medicine',tags:['Veg'],images:[],options:[],variants:[{id:987,title:'Default Title',price:25000,available:true}]}});
return route.abort();
});
await p.goto('https://rapid-response.in/shop?q=ichmune');
const v=await p.evaluate(()=>window.RRTShop.vendor.key);
const meta=fs.readFileSync('dist/shop.html','utf8').match(/window\.RRT_STORE_VENDORS\.defaultActive="([a-z0-9_-]+)"/);
assert.ok(meta);assert.equal(v,meta[1]);
if(v!=='pawsandtails'&&v!=='supertails'){console.log('Confirmed active store:',v);return}
await p.evaluate(async()=>{
 const f=document.getElementById('search'),i=f.querySelector('input');
 for(const text of ['sporlac','ichmune','sporlac','nulura']){i.value=text;i.dispatchEvent(new Event('input',{bubbles:true}));f.requestSubmit();await new Promise(r=>setTimeout(r,20))}
});
await p.waitForFunction(()=>/nulura/i.test(document.querySelector('#grid').innerText));
await p.waitForTimeout(550);
assert.match(await p.locator('#grid').innerText(),/nulura/i);
await p.locator('#grid [data-add]').first().click();
await p.waitForFunction(()=>RRTShop.cart().count===1);
await p.locator('#bag-button').click();
await p.locator('#bag-items [data-change="1"]').click();
await p.waitForFunction(()=>RRTShop.cart().count===2);
await p.locator('#checkout-go').click();
await p.waitForURL('**/shop/cart?go=1');
await p.waitForSelector('#lines .line');
assert.equal(await p.evaluate(()=>RRTShop.cart().count),2);
await p.locator('#lines [data-step="-1"]').first().click();
assert.equal(await p.evaluate(()=>RRTShop.cart().count),1);
await p.locator('#lines [data-rm]').first().click();
await p.waitForSelector('#empty');
assert.equal(await p.evaluate(()=>RRTShop.cart().count),0);
assert.deepEqual(docs,['/shop','/shop/cart']);assert.deepEqual(errors,[]);assert.deepEqual(real,[],'a request reached the real network');
console.log('Built pages passed:',v,calls,docs,'cart 1 > 2 > 1 > 0');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})

