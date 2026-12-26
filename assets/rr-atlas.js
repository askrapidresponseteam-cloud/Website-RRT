/* Public aggregate totals only. No user identities or precise locations. */
(function(){'use strict';
const root=document.querySelector('.rr-atlas');if(!root)return;
const $=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)],out=(key,value)=>{$('[data-ra="'+key+'"]').textContent=value;};
const API='https://asia-south1-rrt-new-backend.cloudfunctions.net/api/public/network';
const colors={early:'#e8bd79',growing:'#83a4ff',strong:'#79e4bf',unknown:'#62718a'},tone={early:'var(--ra-amber)',growing:'var(--ra-blue)',strong:'var(--ra-mint)',unknown:'var(--ra-grey)'};
let rank=new Map(),data=null,geo=null,places=[],mode='leaders',band='all',query='',page=0,selected='',inflight=false,hasLive=false;
const pageSize=4,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const svg=$('.ra-map'),ns='http://www.w3.org/2000/svg';
// The map moves by itself; only a device set to less motion keeps it still.
svg.classList.toggle('paused',reduced);
// Numbers are written plainly (11900, not 11,900), as everywhere on the site.
const num=(n,approx)=>String(n)+(approx?'+':'');
function el(tag,attrs,parent){const n=document.createElementNS(ns,tag);Object.entries(attrs||{}).forEach(([k,v])=>n.setAttribute(k,v));if(parent)parent.append(n);return n;}
function html(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
const project=([x,y])=>[74+(x-68)*23.3,70+(37-y)*24.7];
function polygons(f){return f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;}
function path(f){return polygons(f).map(p=>p.map(r=>r.map((v,i)=>{const xy=project(v);return(i?'L':'M')+xy.map(n=>n.toFixed(1)).join(',');}).join('')+'Z').join('')).join('');}
function centroid(f){const r=polygons(f).sort((a,b)=>b[0].length-a[0].length)[0][0];let x=0,y=0; r.forEach(p=>{x+=p[0];y+=p[1];});return project([x/r.length,y/r.length]);}
function contains(pt,ring){let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>pt[1])!==(b[1]>pt[1])&&pt[0]<(b[0]-a[0])*(pt[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}
function seeded(key){let n=2166136261;for(const c of key)n=Math.imul(n^c.charCodeAt(0),16777619);return()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}
function category(p){return !data?'unknown':p.people>=100?'strong':p.people>0?'growing':'early';}
function normalized(d){if(!d||d.ok!==true||!Number.isSafeInteger(d.people)||d.people<0||!Array.isArray(d.list)||!Number.isFinite(d.updated_at))throw Error('Invalid totals');return {...d,list:d.list.filter(r=>r&&typeof r.key==='string'&&typeof r.name==='string'&&typeof r.state==='string'&&Number.isSafeInteger(r.people)&&r.people>0).map(r=>({...r,m:typeof r.m==='string'?r.m:r.key}))};}
function rebuild(){if(!geo){places=data?data.list.map(r=>({...r,id:r.state+'|'+r.key,rows:[r]})):[];renderList();if(selected)select(selected,false);return;}places=geo.districts.features.map((f,i)=>{const p=f.properties;const rows=data?data.list.filter(r=>r.m===p.k&&(!r.state||r.state===p.s)):[];const own=rows.find(r=>r.key===p.k);return {id:p.s+'|'+p.k, key:p.k,name:own?.name||p.n,state:p.s,people:own?.people||0,approx:own?.approx||false,mapPeople:rows.reduce((a,r)=>a+r.people,0),mapApprox:rows.some(r=>r.approx),listEligible:!!own||!rows.length,rows,f,i};});
// Add newer districts separately in the list; their parent polygon still aggregates them.
if(data)data.list.forEach(r=>{if(!places.some(p=>p.key===r.key&&p.state===r.state))places.push({id:r.state+'|'+r.key,key:r.key,name:r.name,state:r.state,people:r.people,approx:r.approx,rows:[r],f:places.find(p=>p.key===r.m&&p.state===r.state)?.f});});
rank=new Map(places.filter(p=>p.listEligible!==false&&p.people>0).sort((a,b)=>b.people-a.people||a.name.localeCompare(b.name)).map((p,i)=>[p.id,i+1]));
renderMap();renderList();if(selected)select(selected,false);
}
function renderMap(){const g=$('.ra-geography'),stars=$('.ra-stars'),beacons=$('.ra-beacons'),labels=$('.ra-labels');g.replaceChildren();stars.replaceChildren();beacons.replaceChildren();labels.replaceChildren();
places.filter(p=>p.i!==undefined).forEach(p=>{const display={...p,people:p.mapPeople,approx:p.mapApprox};const cat=category(display),c=colors[cat];const node=el('path',{d:path(p.f),fill:c,'fill-opacity':cat==='strong'?'.30':cat==='growing'?'.13':'.055',class:'ra-district','data-id':p.id,'data-band':cat,style:'--c:'+tone[cat]},g);el('title',{},node).textContent=p.name+', '+p.state+(data?': '+(display.people?num(display.people,display.approx)+' published members across this boundary':'no members listed'):'; totals loading');
node.addEventListener('click',()=>select(p.people||!p.rows.length?p.id:p.rows[0].state+'|'+p.rows[0].key,true));node.addEventListener('pointermove',e=>tooltip(display,e));node.addEventListener('pointerleave',()=>{$('.ra-tooltip').hidden=true;});
const n=data?(display.people?Math.min(100,Math.max(2,Math.ceil(display.people/4))):1):1;
const rnd=seeded(p.id),poly=polygons(p.f).sort((a,b)=>b[0].length-a[0].length)[0],ring=poly[0],xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
for(let k=0,attempt=0;k<n&&attempt<n*45;attempt++){const pt=[minX+rnd()*(maxX-minX),minY+rnd()*(maxY-minY)];if(!contains(pt,ring)||poly.slice(1).some(h=>contains(pt,h)))continue;const [cx,cy]=project(pt);const dot=el('circle',{cx,cy,r:cat==='strong'?1.15:cat==='early'?1.25:.85,fill:c,class:'ra-star','data-band':cat,style:'--c:'+tone[cat]+';animation-delay:-'+(rnd()*5).toFixed(2)+'s'},stars);k++;}
});
// The brightest districts get a beacon and a name: picked from the live totals, spread so
// no two sit on top of each other, each label placed where it touches no other.
const lit=places.filter(p=>p.f&&p.i!==undefined&&p.mapPeople>0).sort((a,b)=>b.mapPeople-a.mapPeople),featured=[],boxes=[];
for(const p of lit){const c=centroid(p.f);if(featured.every(q=>Math.hypot(q.c[0]-c[0],q.c[1]-c[1])>90))featured.push({p,c});if(featured.length>=6)break;}
const bright=lit.filter(p=>p.mapPeople>=100).map(p=>centroid(p.f));
featured.forEach(({p,c:[x,y]})=>{const shown={people:p.mapPeople,approx:p.mapApprox},cat=category(shown),c=colors[cat],v='--c:'+tone[cat],count=num(shown.people,shown.approx)+' people',w=Math.max(p.name.length*7,count.length*6)+6;
const tries=(x<420?[[-1,-1],[-1,1],[1,-1],[1,1]]:[[1,-1],[1,1],[-1,-1],[-1,1]]).map(([sx,sy])=>{const tx=x+sx*50,ly=y+sy*14;return{sx,sy,tx,ly,box:[sx>0?tx:tx-w,ly-15,sx>0?tx+w:tx,ly+14]};});
const hit=b=>boxes.some(o=>b[0]<o[2]&&b[2]>o[0]&&b[1]<o[3]&&b[3]>o[1])||bright.some(c=>c[0]>b[0]-6&&c[0]<b[2]+6&&c[1]>b[1]-6&&c[1]<b[3]+6);
const t=tries.find(t=>!hit(t.box))||tries[0];boxes.push(t.box);
el('circle',{cx:x,cy:y,r:5,fill:c,opacity:'.4',filter:'url(#ra-glow)',class:'ra-bg',style:v},beacons);el('circle',{cx:x,cy:y,r:5,fill:'none',stroke:c,'stroke-width':'.8',class:'ra-beacon',style:v},beacons);el('circle',{cx:x,cy:y,r:2.6,fill:c,class:'ra-bd',style:v},beacons);
el('path',{d:`M${x+t.sx*6},${y}l${t.sx*20},${t.sy*14}h${t.sx*22}`,fill:'none',stroke:c,'stroke-opacity':'.6','stroke-width':'.6',class:'ra-bl',style:v},labels);
const anchor=t.sx>0?'start':'end';el('text',{x:t.tx,y:t.ly-3,'text-anchor':anchor},labels).textContent=p.name;el('text',{x:t.tx,y:t.ly+11,class:'ra-city-count','text-anchor':anchor},labels).textContent=count;});
applyBand();highlight();}
function applyBand(){all('.ra-district,.ra-star').forEach(n=>n.classList.toggle('muted',band!=='all'&&n.dataset.band!==band));all('.ra-star').forEach(n=>{n.style.display=band==='all'||n.dataset.band===band?'':'none';});}
function tooltip(p,e){const t=$('.ra-tooltip');t.replaceChildren(html('b','',p.name),html('small','',p.state+' · '+(data?(p.people?num(p.people,p.approx)+' people':'No members listed yet'):'Totals unavailable')));const box=$('.ra-universe').getBoundingClientRect();t.hidden=false;t.style.left=Math.max(0,Math.min(e.clientX-box.left+15,box.width-t.offsetWidth))+'px';t.style.top=Math.max(35,Math.min(e.clientY-box.top-70,box.height-65))+'px';}
function listed(){let result=places.filter(p=>p.listEligible!==false&&data&&(mode==='early'?p.people===0:p.people>0));if(query)result=places.filter(p=>p.listEligible!==false&&(p.name+' '+p.state).toLowerCase().includes(query));if(band!=='all')result=result.filter(p=>category(p)===band);return result.sort((a,b)=>mode==='leaders'?b.people-a.people||a.name.localeCompare(b.name):a.name.localeCompare(b.name));}
function renderList(){const list=$('.ra-list');list.replaceChildren();const rows=listed(),max=Math.max(0,Math.ceil(rows.length/pageSize)-1);page=Math.min(page,max);out('list-title',query?'District search':mode==='early'?'Every community starts with someone.':'A little appreciation. A lot of heart.');out('list-count',data?rows.length+(mode==='early'&&!query?' waiting':' districts'):'');
rows.slice(page*pageSize,(page+1)*pageSize).forEach((p,i)=>{const button=html('button','ra-row');button.type='button';button.dataset.id=p.id;button.setAttribute('aria-pressed',String(selected===p.id));const r=rank.get(p.id);button.append(html('span','ra-rank'+(r&&r<=3?' ra-medal m'+r:''),p.people&&r?String(r).padStart(2,'0'):'✦'));const name=html('span','ra-name');name.append(html('b','',p.name),html('small','',p.state));button.append(name,html('span','ra-number'+(p.people?'':' early'),p.people?num(p.people,p.approx):data?'Join early':'Explore'));button.addEventListener('click',()=>select(p.id,true));list.append(button);});
if(!rows.length)list.append(html('p','ra-empty',!data?'District totals are loading. The map and join link remain available.':'No matching districts. Try another name or choose All districts.'));
out('page',rows.length?(page*pageSize+1)+'-'+Math.min(rows.length,(page+1)*pageSize)+' / '+rows.length:'');$('[data-page="-1"]').disabled=page===0;$('[data-page="1"]').disabled=page>=max;
}
function highlight(){all('.ra-district,.ra-row').forEach(n=>{const target=places.find(p=>p.id===selected);const mapped=target&&target.rows?.[0]?.m;const isSelected=n.dataset.id===selected||(n.classList.contains('ra-district')&&mapped&&n.dataset.id===target.state+'|'+mapped);n.classList.toggle('selected',!!isSelected);if(n.classList.contains('ra-row'))n.setAttribute('aria-pressed',String(n.dataset.id===selected));});}
function select(id,fromUser){const p=places.find(p=>p.id===id);if(!p)return;selected=id;highlight();const cat=category(p);out('selected-kicker',cat==='strong'?'A DISTRICT TO CELEBRATE':cat==='growing'?'GROW SOMETHING GOOD':data?'BE THE BEGINNING':'MAKE A DIFFERENCE');out('selected-title',cat==='strong'?'Thank you, '+p.name+'.':cat==='growing'?p.name+' is coming together.':p.name+' starts with you.');out('selected-copy',!data?'Offer one kind of help in your district, whenever you can.':p.people?num(p.people,p.approx)+' people have joined in '+p.name+'. '+(cat==='strong'?'What a community. Add your kindness to it.':'Help this community grow. One more person can make a difference.'):'No members are listed here in the published figures. Join and invite someone nearby to help animals together.');out('join-label',p.people?'Join '+p.name:'Be an early member');$('.ra-share').disabled=false;$('.ra-selected').style.setProperty('--c',tone[cat]);$('.ra-share-status').textContent='';
if(fromUser){const url=new URL(location.href);url.searchParams.set('district',id);history.replaceState(null,'',url);}
}
function applyData(d,live){data=normalized(d);out('people',num(data.people,data.approx));out('districts',num(data.list.length));out('states',num(Number(data.states)||0));const date=new Date(data.updated_at),stamp=date.toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'});out('status',(live?'Published totals · ':'Saved totals · ')+stamp+' IST');$('[data-ra="status"]').dataset.state=live?'live':'saved';hasLive=live;rebuild();}
async function load(){if(inflight)return;inflight=true;$('.ra-refresh').disabled=true;const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000);try{const res=await fetch(API,{credentials:'omit',signal:ctl.signal});if(!res.ok)throw Error('HTTP');applyData(await res.json(),true);}catch(e){out('status',data?'Saved totals · unable to refresh':'Totals unavailable · tap refresh to retry');$('[data-ra="status"]').dataset.state='saved';if(!data)renderList();}finally{inflight=false;clearTimeout(timer);$('.ra-refresh').disabled=false;}}
$('.ra-refresh').addEventListener('click',load);$('.ra-search input').addEventListener('input',e=>{query=e.target.value.trim().toLowerCase();page=0;renderList();});all('[data-mode]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.mode;page=0;all('[data-mode]').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));renderList();}));all('[data-band]').filter(n=>n.tagName==='BUTTON').forEach(b=>b.addEventListener('click',()=>{band=b.dataset.band;page=0;all('.ra-legend button').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));applyBand();renderList();}));all('[data-page]').forEach(b=>b.addEventListener('click',()=>{page+=Number(b.dataset.page);renderList();}));
$('.ra-share').addEventListener('click',async()=>{const p=places.find(p=>p.id===selected);if(!p)return;const url=new URL('/','https://rapid-response.in');url.searchParams.set('district',p.id);url.hash='districts';const text='Join me in '+p.name+' on Rapid Response. Offer a ride, foster space or one kind of help for animals.';try{if(navigator.share)await navigator.share({title:'RRT · '+p.name,text,url:url.href});else{await navigator.clipboard.writeText(text+' '+url.href);$('.ra-share-status').textContent='District invitation copied';}}catch(e){if(e.name!=='AbortError')$('.ra-share-status').textContent='Copy this page link to invite someone.';}});
// The map (330 KB of district outlines) and the totals load only when the section comes near,
// so the homepage stays fast for everyone who never scrolls this far.
let started=false;
function start(){if(started)return;started=true;
(async()=>{try{geo=await fetch('/assets/network/india-districts.json').then(r=>{if(!r.ok)throw Error();return r.json();});if(!geo.districts?.features?.length)throw Error();selected=new URL(location.href).searchParams.get('district')||'';rebuild();}catch(e){$('.ra-map-error').hidden=false;renderList();}load();})();
// Public feed is cached by the backend; polling never implies real-time rescue availability.
setInterval(()=>{if(!document.hidden)load();},300000);}
if(new URL(location.href).searchParams.get('district')||!('IntersectionObserver' in window))start();
else{const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){io.disconnect();start();}},{rootMargin:'900px 0px'});io.observe(root);}
})();
