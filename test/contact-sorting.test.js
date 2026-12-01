import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {contactSortOptions,contactSortValue,sortContactRecords} from '../public/assets/contact-sort.js';

const folder=mkdtempSync(join(tmpdir(),'atenva-contact-sort-'));process.env.DATABASE_PATH=join(folder,'db.sqlite');
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|ATENVA_SNAPSHOT_PROVIDER|SNAPSHOT_)/.test(key))delete process.env[key];
const {run,get,closeDatabase}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {contactBrowser}=await import('../src/record-browser.js');
after(()=>{closeDatabase();rmSync(folder,{recursive:true,force:true});});
const tenant=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Sorting','sorting-fixture')").lastInsertRowid),foreign=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Other sorting','sorting-foreign')").lastInsertRowid),records=[];
const names=['Álvaro','alvaro','ÁLVÀRO','Bruno','bruno','Érica','ana','Ângela','Zélia','çarlos'];
const dates=['2026-11-30 12:00:00','2026-11-30T09:00:00-03:00','2026-11-30T11:30:00Z','2026-11-30 10:59:59.750','2026-11-29T23:00:00+03:00'];
for(let index=0;index<131;index++){const name=names[index%names.length],created_at=dates[index%dates.length],qualification=index%2?'mql':'lead',id=Number(run('INSERT INTO contacts(company_id,name,phone,created_at,updated_at,qualification,source) VALUES(?,?,?,?,?,?,?)',[tenant,name,`+550033${index}`,created_at,`2030-01-${String(index%9+1).padStart(2,'0')} 00:00:00`,qualification,index%3?'manual':'whatsapp']).lastInsertRowid);records.push({id,name,created_at,qualification});}
const foreignId=Number(run("INSERT INTO contacts(company_id,name,phone,created_at) VALUES(?,'AAAA Foreign','+550033foreign','2040-01-01 00:00:00')",[foreign]).lastInsertRowid);
const page=(sort,extra={})=>contactBrowser(tenant,new URL('http://fixture/?'+new URLSearchParams({...extra,...(sort===undefined?{}:{sort})})));
const pages=(sort,extra={})=>[1,2,3].flatMap(number=>page(sort,{...extra,page:number}).items);
const createdTime=value=>Date.parse(value.includes('T')?value:value.replace(' ','T')+'Z');

test('Portuguese name sorting orders the complete tenant result before pagination with stable accent/case ties',()=>{
 const collator=new Intl.Collator('pt-BR',{sensitivity:'base'});
 for(const sort of ['name_asc','name_desc']){const expected=[...records].sort((a,b)=>(sort==='name_desc'?-1:1)*collator.compare(a.name,b.name)||a.id-b.id),actual=pages(sort);assert.equal(actual.length,131);assert.deepEqual(actual.map(row=>row.id),expected.map(row=>row.id));assert.equal(new Set(actual.map(row=>row.id)).size,131);assert.equal(actual.some(row=>row.id===foreignId),false);assert.deepEqual(page(sort).items.map(row=>row.id),page(sort).items.map(row=>row.id));}
 const filtered=records.filter(row=>row.qualification==='mql').sort((a,b)=>collator.compare(a.name,b.name)||a.id-b.id),first=page('name_asc',{qualification:'mql'}),second=page('name_asc',{qualification:'mql',page:2});assert.equal(first.matched,65);assert.deepEqual([...first.items,...second.items].map(row=>row.id),filtered.map(row=>row.id));assert.equal(first.items.length,50);assert.equal(second.items.length,15);
});

test('date-added ordering handles equivalent SQL UTC, ISO Z and offset timestamps and ignores later edits',()=>{
 for(const sort of ['created_desc','created_asc']){const direction=sort==='created_desc'?-1:1,expected=[...records].sort((a,b)=>direction*(createdTime(a.created_at)-createdTime(b.created_at)||a.id-b.id));assert.deepEqual(pages(sort).map(row=>row.id),expected.map(row=>row.id));}
 const before=pages('created_desc').map(row=>row.id);run("UPDATE contacts SET updated_at='2045-12-30 12:00:00',name='Nome alterado sem mudar data de adição' WHERE id=?",[records.at(-1).id]);assert.deepEqual(pages('created_desc').map(row=>row.id),before);run('UPDATE contacts SET name=? WHERE id=?',[records.at(-1).name,records.at(-1).id]);
 const filtered=page('created_asc',{q:'Bruno',scope:'name'});assert.equal(filtered.matched,26);assert.ok(filtered.items.every(row=>row.name.toLowerCase()==='bruno'));assert.equal(filtered.items.some(row=>row.company_id!==tenant),false);
});

test('legacy callers retain updated ordering while invalid or injected sort values are rejected before SQL',()=>{
 const legacy=page();assert.equal(legacy.items[0].id,records.at(-1).id);for(const value of ['',"name;DROP TABLE contacts",'updated_desc','created_desc DESC','toString'])assert.throws(()=>page(value),error=>error.statusCode===400);assert.equal(get('SELECT COUNT(*) AS n FROM contacts WHERE company_id=?',[tenant]).n,131);
});

test('company cards share deterministic Portuguese and date ordering without mutating their source records',()=>{
 const source=[{id:8,name:'Érica',created_at:'2026-11-30 12:00:00'},{id:2,name:'érica',created_at:'2026-11-30T09:00:00-03:00'},{id:6,name:'ana',created_at:'2026-11-30T11:45:00Z'}],copy=JSON.stringify(source);assert.deepEqual(sortContactRecords(source,'name_asc').map(row=>row.id),[6,2,8]);assert.deepEqual(sortContactRecords(source,'name_desc').map(row=>row.id),[2,8,6]);assert.deepEqual(sortContactRecords(source,'created_asc').map(row=>row.id),[6,2,8]);assert.deepEqual(sortContactRecords(source,'created_desc').map(row=>row.id),[8,2,6]);assert.equal(JSON.stringify(source),copy);
});

test('the real initial contact request restores each user/company sort alongside search, filters and page',()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),reader=source.slice(source.indexOf('function contactReadQuery('),source.indexOf('function contactViewSelectorHtml('));let current='one:company-a';const values=new Map([['contact-browser:one:company-a',JSON.stringify({sort:'name_desc',q:'Ana',scope:'name',page:2,companySort:'name_asc'})],['contact-filters:one:company-a',JSON.stringify({qualification:'mql'})],['contact-browser:two:company-b',JSON.stringify({sort:'created_asc',q:'Bruno',scope:'company',page:3})]]);const context={URLSearchParams,contactSortValue,scopedPreference:key=>key+':'+current,localStorage:{getItem:key=>values.get(key)}};runInNewContext(reader+';this.read=contactReadQuery;',context);let result=context.read();assert.equal(result.initialQuery.get('sort'),'name_desc');assert.equal(result.initialQuery.get('q'),'Ana');assert.equal(result.initialQuery.get('qualification'),'mql');assert.equal(result.initialQuery.get('page'),'2');assert.equal(result.browserPrefs.companySort,'name_asc');current='two:company-b';result=context.read();assert.equal(result.initialQuery.get('sort'),'created_asc');assert.equal(result.initialQuery.get('q'),'Bruno');assert.equal(result.initialQuery.get('qualification'),null);current='new:company-c';result=context.read();assert.equal(result.initialQuery.get('sort'),'created_desc');assert.equal(result.initialQuery.get('page'),'1');
 const selector=source.split('\n').find(line=>line.startsWith('function contactSortSelectorHtml(')),markup=runInNewContext(selector+';contactSortSelectorHtml("name_desc")',{contactSortOptions,contactSortValue,escapeHtml:runInNewContext(source.slice(source.indexOf('function escapeHtml('),source.indexOf('function parseJson('))+';escapeHtml')});assert.equal((markup.match(/<option /g)||[]).length,4);assert.match(markup,/<option value="name_desc" selected>Nome Z–A<\/option>/);assert.match(markup,/Data de adição: mais recentes/);assert.match(markup,/Data de adição: mais antigos/);
});
