import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
const root=new URL('../public/build/',import.meta.url),html=readFileSync(new URL('index.html',root),'utf8'),manifest=JSON.parse(readFileSync(new URL('manifest.json',root),'utf8'));
test('client usa um stylesheet e módulos empacotados sem a cascata de imports originais',()=>{assert.equal((html.match(/rel="stylesheet"/g)||[]).length,1);assert.equal((html.match(/rel="modulepreload"/g)||[]).length,manifest.preloads.length);assert.match(html,/\/build\/app-[A-Z0-9]+\.js/);assert.match(html,/\/build\/styles-[a-f0-9]+\.css/);assert.ok(html.includes('data-nav-group="intelligence"'));assert.ok(manifest.styleBytes<manifest.sourceStyleBytes);});
test('e-mail, automações e busca continuam em chunks carregados quando necessários',()=>{for(const entry of ['public/email.js','public/relationships.js','public/assets/record-search.js','public/assets/conversation-scheduler.js'])assert.ok(Object.values(manifest.outputs).some(output=>output.entryPoint===entry),entry);for(const name of Object.keys(manifest.outputs))assert.ok(readFileSync(new URL(name,root)).length);});

test('bootstrap preloads exactly its static dependency graph and keeps feature modules on demand',()=>{const expected=new Set();const visit=name=>{for(const dependency of manifest.outputs[name].staticImports||[]){if(dependency===manifest.script||expected.has(dependency))continue;expected.add(dependency);visit(dependency);}};visit(manifest.script);assert.deepEqual(new Set(manifest.preloads),expected);for(const name of manifest.preloads){assert.ok(html.includes(`rel="modulepreload" href="/build/${name}"`));assert.ok(!['public/email.js','public/relationships.js','public/assets/forms.js','public/assets/record-search.js','public/assets/conversation-scheduler.js'].includes(manifest.outputs[name].entryPoint));}});

test('initial JavaScript and CSS stay within their compressed transfer budgets',t=>{
 const gzipBytes=name=>gzipSync(readFileSync(new URL(name,root))).length;
 const js=[manifest.script,...manifest.preloads].reduce((total,name)=>total+gzipBytes(name),0);
 const css=gzipBytes(manifest.style);
 t.diagnostic(JSON.stringify({javascriptGzipBytes:js,cssGzipBytes:css}));
 assert.ok(js<=225*1024,`Initial JavaScript is ${js} bytes gzip (budget: 225 KiB).`);
 assert.ok(css<=115*1024,`Initial CSS is ${css} bytes gzip (budget: 115 KiB).`);
});
