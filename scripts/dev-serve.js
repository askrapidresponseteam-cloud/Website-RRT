// Minimal Vercel emulator: cleanUrls + rewrites + redirects + headers from vercel.json. /pl-api is left to the test harness.
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.resolve(process.argv[2]||'.'), PORT=+process.argv[3]||8080;
// vercel.json sits next to the pages, or one level up when serving the built
// dist/ folder (node scripts/dev-serve.js dist 8080).
const CFG=[path.join(ROOT,'vercel.json'),path.join(ROOT,'..','vercel.json')].find(f=>fs.existsSync(f));
const cfg=JSON.parse(fs.readFileSync(CFG,'utf8'));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.xml':'application/xml','.txt':'text/plain','.webmanifest':'application/manifest+json','.mp4':'video/mp4','.webm':'video/webm','.woff2':'font/woff2'};
function match(pattern,p){ // supports :param and :param*
  const re='^'+pattern.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\/:(\w+)\*/g,'(?:/(.*))?').replace(/:(\w+)/g,'([^/]+)')+'$';
  return new RegExp(re).exec(p);
}
function file(p){
  p=decodeURIComponent(p);
  const cands=p.endsWith('/')?[p+'index.html']:[p,p+'.html',p+'/index.html'];
  for(const c of cands){const f=path.join(ROOT,c);if(f.startsWith(ROOT)&&fs.existsSync(f)&&fs.statSync(f).isFile())return f;}
  return null;
}
http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x');let p=u.pathname;
  // A rule with "has" applies only when every condition holds (host is the one
  // Vercel rule here: www.rapid-response.in -> rapid-response.in).
  const host=(req.headers.host||'').split(':')[0];
  const hasOk=(r)=>(r.has||[]).every(c=>c.type!=='host'||c.value===host);
  for(const r of cfg.redirects||[]){if(hasOk(r)&&match(r.source,p)){res.writeHead(r.permanent?308:307,{Location:r.destination});return res.end();}}
  if(p.endsWith('.html')){res.writeHead(308,{Location:p.slice(0,-5)||'/'});return res.end();}
  let f=file(p);
  if(!f){for(const r of cfg.rewrites||[]){if(r.destination.startsWith('http'))continue;if(match(r.source,p)){f=file(r.destination);break;}}}
  if(!f){res.writeHead(404,{'Content-Type':'text/plain'});return res.end('404 '+p);}
  const hdrs={'Content-Type':types[path.extname(f)]||'application/octet-stream'};
  for(const h of cfg.headers||[]){if(match(h.source,p))for(const kv of h.headers)hdrs[kv.key]=kv.value;}
  // Byte ranges, as Firebase Hosting answers them: a video can only be jumped through
  // (the homepage film's chapters) when the server sends the part asked for.
  const size=fs.statSync(f).size;hdrs['Accept-Ranges']='bytes';
  const rg=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');
  if(rg&&(rg[1]||rg[2])){
    let st=rg[1]?+rg[1]:Math.max(0,size-+rg[2]),en=rg[1]&&rg[2]?Math.min(+rg[2],size-1):size-1;
    if(st>=size||st>en){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end();}
    hdrs['Content-Range']='bytes '+st+'-'+en+'/'+size;hdrs['Content-Length']=en-st+1;
    res.writeHead(206,hdrs);return fs.createReadStream(f,{start:st,end:en}).pipe(res);
  }
  hdrs['Content-Length']=size;
  res.writeHead(200,hdrs);
  fs.createReadStream(f).pipe(res);
}).listen(PORT,()=>console.log('serving',ROOT,PORT));
