import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root=mkdtempSync(join(tmpdir(),'atenva-browser-'));
process.env.DATABASE_PATH=join(root,'fixture.sqlite');
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {run,get,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');
const {routeApi}=await import('../src/api.js');
seed();
const context={user:{id:1,role:'admin',companyRole:'owner',companyId:1,isMaster:true}};
const request=path=>routeApi({method:'GET'},null,new URL('http://fixture'+path),{},context);
test.after(()=>{closeDatabase();rmSync(root,{recursive:true,force:true});});
test('server contact pages are bounded, stable, filtered and clamp stale last-page links',async()=>{
 for(let i=0;i<107;i++)run('INSERT INTO contacts(company_id,name,phone) VALUES(1,?,?)',['Fixture paged contact '+i,'+55888000'+i]);
 const first=await request('/api/contacts/page?q=Fixture%20paged%20contact');
 const second=await request('/api/contacts/page?q=Fixture%20paged%20contact&page=2');
 const last=await request('/api/contacts/page?q=Fixture%20paged%20contact&page=999');
 assert.equal(first.items.length,50);assert.equal(first.matched,107);assert.equal(first.pages,3);
 assert.equal(second.items.length,50);assert.equal(last.page,3);assert.equal(last.items.length,7);
 assert.equal(new Set([...first.items,...second.items,...last.items].map(x=>x.id)).size,107);
 await assert.rejects(request('/api/contacts/page?page=-1'),e=>e.statusCode===400);
});
test('global search and record preview enforce tenant isolation and treat SQL wildcard input literally',async()=>{
 run("INSERT INTO company_profiles(id,name,slug,status) VALUES(42,'Isolated','isolated-browser','active')");
 const hidden=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(42,'Needle%_ outside','+5542111')").lastInsertRowid);
 const visible=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(1,'Needle%_ inside','+551111')").lastInsertRowid);
 run("INSERT INTO contacts(company_id,name,phone) VALUES(1,'NeedleXX other','+551112')");
 const result=await request('/api/search?q='+encodeURIComponent('Needle%_'));
 assert.deepEqual(result.results.filter(x=>x.type==='contact').map(x=>x.id),[visible]);
 await assert.rejects(request('/api/contacts/'+hidden),e=>e.statusCode===404);
 assert.equal((await request('/api/contacts/'+visible)).name,'Needle%_ inside');
 const page=await request('/api/contacts/page?q='+encodeURIComponent("' OR 1=1 --"));
 assert.equal(page.matched,0);
 assert.deepEqual((await request('/api/search?q=x')).results,[]);
});
test('deal and task previews cannot be read from another company',async()=>{
 const deal=get('SELECT id FROM deals ORDER BY id LIMIT 1'),task=get('SELECT id FROM tasks ORDER BY id LIMIT 1');
 for(const [kind,id] of [['deals',deal.id],['tasks',task.id]]){
   assert.equal((await request(`/api/${kind}/${id}`)).id,id);
   await assert.rejects(routeApi({method:'GET'},null,new URL(`http://fixture/api/${kind}/${id}`),{}, {user:{...context.user,companyId:42}}),e=>e.statusCode===404);
 }
});
test('history cursor pages preserve every message without overlap and retain legacy reads',async()=>{
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(1,'History fixture','+558889991')").lastInsertRowid);
 const conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact]).lastInsertRowid);
 for(let i=0;i<130;i++)run("INSERT INTO messages(conversation_id,direction,sender_type,content) VALUES(?,'inbound','contact',?)",[conversation,'Message '+i]);
 const base=`/api/conversations/${conversation}`;
 const first=await request(base+'?message_limit=50');
 const second=await request(base+`?message_limit=50&before_id=${first.message_page.oldest_id}`);
 const last=await request(base+`?message_limit=50&before_id=${second.message_page.oldest_id}`);
 assert.equal(first.messages.length,50);assert.equal(second.messages.length,50);assert.equal(last.messages.length,30);
 assert.equal(first.message_page.has_older,true);assert.equal(last.message_page.has_older,false);
 assert.equal(new Set([...first.messages,...second.messages,...last.messages].map(m=>m.id)).size,130);
 assert.equal((await request(base)).messages.length,130);
 for(const value of ['0','101','NaN'])await assert.rejects(request(base+'?message_limit='+value),e=>e.statusCode===400);
 await assert.rejects(routeApi({method:'GET'},null,new URL('http://fixture'+base+'?message_limit=50'),{}, {user:{...context.user,companyId:42}}),e=>e.statusCode===404);
});

test('contact filters and previews use the linked organization name over legacy company text',async()=>{
 const org=Number(run("INSERT INTO organizations(company_id,name) VALUES(1,'Agency specific')").lastInsertRowid);
 const id=Number(run("INSERT INTO contacts(company_id,name,phone,company,organization_id) VALUES(1,'Organization fixture','+5588001','Legacywrong',?)",[org]).lastInsertRowid);
 const page=await request('/api/contacts/page?q=Agency&scope=company');
 assert.equal(page.items.find(x=>x.id===id)?.company,'Agency specific');
 const record=await request('/api/contacts/'+id);
 assert.equal(record.company,'Agency specific');assert.equal(record.organization_id,org);
});
