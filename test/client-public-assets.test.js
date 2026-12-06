import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {versionPublicClientAssets,publicClientAssets} from '../scripts/client-public-assets.mjs';
import {createStaticAssetHandler} from '../src/static-assets.js';

test('public asset URLs follow their exact bytes and HTML/CSS share each version',async()=>{
 const folder=mkdtempSync(join(tmpdir(),'atenva-client-assets-')),output=join(folder,'build');
 mkdirSync(join(folder,'assets/fonts'),{recursive:true});mkdirSync(output);
 for(const [index,source]of publicClientAssets.entries())writeFileSync(join(folder,source),Buffer.from([0,index,255,32]));
 try{
  const before=await versionPublicClientAssets(folder,output),html=before.rewrite('<script src="/assets/bootstrap.js?v=old"></script><img src="/assets/atenva-mark-green.png"><img src="/assets/atenva-mark-green-192.webp"><link href="/assets/fonts/bricolage-grotesque.woff2">'),css=before.rewrite("src:url('/assets/fonts/bricolage-grotesque.woff2')");
  for(const [name,{source,bytes}]of Object.entries(before.files)){
   assert.match(name,/^asset-[a-z0-9-]+-[a-f0-9]{12}\.(js|png|webp|woff2)$/);
   assert.equal(bytes,4);assert.deepEqual(readFileSync(join(output,name)),readFileSync(join(folder,source)));assert.ok(html.includes('/build/'+name));
   if(source.endsWith('.woff2'))assert.ok(css.includes('/build/'+name));
  }
  assert.ok(!html.includes('?v=old'));
  const oldFont=Object.keys(before.files).find(name=>name.endsWith('.woff2'));
  writeFileSync(join(folder,'assets/fonts/bricolage-grotesque.woff2'),'A new font version');
  const after=await versionPublicClientAssets(folder,output),newFont=Object.keys(after.files).find(name=>name.endsWith('.woff2'));
  assert.notEqual(oldFont,newFont);assert.ok(after.rewrite(css.replace('/build/'+oldFont,'/assets/fonts/bricolage-grotesque.woff2')).includes(newFont));
  assert.equal(Object.keys(after.files).find(name=>name.endsWith('.png')),Object.keys(before.files).find(name=>name.endsWith('.png')));
 }finally{rmSync(folder,{recursive:true,force:true});}
});

test('shipped public copies are byte-identical and only content-versioned resources get immutable caching',()=>{
 const root=new URL('../public/',import.meta.url),manifest=JSON.parse(readFileSync(new URL('build/manifest.json',root),'utf8')),html=readFileSync(new URL('build/index.html',root),'utf8'),css=readFileSync(new URL('build/'+manifest.style,root),'utf8');
 assert.deepEqual(Object.values(manifest.staticAssets).map(item=>item.source),publicClientAssets);
 const serve=createStaticAssetHandler(root.pathname,type=>({'Content-Type':type})),request=pathname=>{const res={writeHead(status,headers){this.status=status;this.headers=headers;},end(body){this.body=body;}};serve({method:'GET',headers:{}},res,pathname);return res;};
 for(const [name,{source}]of Object.entries(manifest.staticAssets)){
  const response=request('/build/'+name);assert.equal(response.status,200);assert.match(response.headers['Cache-Control'],/immutable/);assert.deepEqual(response.body,readFileSync(new URL(source.slice(1),root)));
  if(source.endsWith('.webp'))assert.equal(response.headers['Content-Type'],'image/webp');
  assert.ok(html.includes('/build/'+name));if(source.endsWith('.woff2'))assert.ok(css.includes('/build/'+name));
  assert.doesNotMatch(request(source).headers['Cache-Control'],/immutable/);
 }
 assert.equal(request('/').headers['Cache-Control'],'no-store');assert.doesNotMatch(request('/build/manifest.json').headers['Cache-Control'],/immutable/);
});

test('Vercel immutable routes exclude shells, manifests, source assets, API data and tenant uploads',()=>{
 const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8')),rules=config.routes.filter(rule=>rule.headers?.['Cache-Control']?.includes('immutable'));
 const immutable=path=>rules.some(rule=>new RegExp('^(?:'+rule.src+')$').test(path));
 for(const path of ['/build/asset-bootstrap-0123456789ab.js','/build/asset-atenva-mark-green-0123456789ab.png','/build/asset-atenva-mark-green-0123456789ab.webp','/build/asset-bricolage-grotesque-0123456789ab.woff2','/build/app-ABC12345.js'])assert.equal(immutable(path),true,path);
 for(const path of ['/','/build/index.html','/build/manifest.json','/build/asset-logo.png','/build/asset-logo.webp','/assets/bootstrap.js','/assets/fonts/bricolage-grotesque.woff2','/assets/atenva-mark-green-192.webp','/assets/uploads/company.png','/api/auth/me','/api/pipeline'])assert.equal(immutable(path),false,path);
});
