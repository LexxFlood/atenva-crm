import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'overview-customization-'));process.env.DATABASE_PATH=join(folder,'test.db');const {db,run}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {routeApi}=await import('../src/api.js');const {resizeOverviewBlock}=await import('../public/assets/overview-layout-model.js');const {responseTrendHtml}=await import('../public/assets/response-trend.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Overview','overview-custom','active')").lastInsertRowid),foreign=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Foreign','overview-foreign','active')").lastInsertRowid),ctx={user:{id:1,companyId:company,role:'admin'}};
const api=(method,path,body={},context=ctx)=>routeApi({method},null,new URL('http://local'+path),body,context);
test('overview sizes persist per user and tenant, reject invalid writes and preserve card preferences',async()=>{
 const layout={response_minutes:{span:18,height:220},traffic:{span:42,height:460}};
 await api('PUT','/api/dashboard/preferences',{cards:['response_minutes','new_contacts']});await api('PUT','/api/dashboard/preferences',{layout});
 assert.deepEqual((await api('GET','/api/dashboard/preferences')).layout,layout);assert.deepEqual((await api('GET','/api/dashboard/preferences')).cards,['response_minutes','new_contacts']);
 for(const user of [{...ctx.user,companyId:foreign},{...ctx.user,id:2}])assert.deepEqual((await api('GET','/api/dashboard/preferences',{}, {user})).layout,{});
 for(const bad of [{traffic:{span:61,height:300}},{traffic:{span:12,height:Infinity}},{unknown:{span:12,height:300}},[]])await assert.rejects(()=>api('PUT','/api/dashboard/preferences',{layout:bad}),e=>e.statusCode===400);
 assert.deepEqual((await api('GET','/api/dashboard/preferences')).layout,layout);
 await api('PUT','/api/dashboard/preferences',{cards:['response_minutes']});assert.deepEqual((await api('GET','/api/dashboard/preferences')).layout,layout);
 await api('PUT','/api/dashboard/preferences',{layout:{}});assert.deepEqual((await api('GET','/api/dashboard/preferences')).layout,{});
});
test('all eight sides/corners resize with direction-aware deltas and bounds',()=>{
 for(const direction of ['n','ne','e','se','s','sw','w','nw']){const result=resizeOverviewBlock({span:20,height:300},direction,40,40,10);assert.equal(result.span,direction.includes('w')?16:direction.includes('e')?24:20);assert.equal(result.height,direction.includes('n')?260:direction.includes('s')?340:300);}
 assert.deepEqual(resizeOverviewBlock({span:20,height:300},'se',99999,99999,10),{span:60,height:1000});assert.deepEqual(resizeOverviewBlock({span:20,height:300},'nw',99999,99999,10),{span:6,height:100});
});
test('overview display, visibility, naming and ordering persist without losing legacy sizes or leaking across accounts',async()=>{
 const layout={traffic:{span:37,height:380,presentation:'line',hidden:false,order:3,title:'Conversas por dia'},tasks:{hidden:true,order:7,presentation:'cards'},response_minutes:{presentation:'table'}};
 await api('PUT','/api/dashboard/preferences',{layout});assert.deepEqual((await api('GET','/api/dashboard/preferences')).layout,layout);
 assert.deepEqual((await api('GET','/api/dashboard/preferences',{}, {user:{...ctx.user,companyId:foreign}})).layout,{});assert.deepEqual((await api('GET','/api/dashboard/preferences',{}, {user:{...ctx.user,id:2}})).layout,{});
 for(const invalid of [{funnel:{presentation:'line'}},{response_minutes:{presentation:'line'}},{tasks:{hidden:'yes'}},{traffic:{order:-1}}])await assert.rejects(()=>api('PUT','/api/dashboard/preferences',{layout:invalid}),error=>error.statusCode===400);
 assert.deepEqual((await api('GET','/api/dashboard/preferences')).layout,layout);
});
function conversation(tenant,phone){const contact=Number(run('INSERT INTO contacts(company_id,name,phone) VALUES(?,?,?)',[tenant,'Response fixture',phone]).lastInsertRowid);return Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact]).lastInsertRowid);}
const message=(id,direction,time,status='sent',type='text')=>run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,created_at) VALUES(?,?,?,?,'Fixture',?,?)",[id,direction,direction==='inbound'?'contact':'human',type,status,time]);
test('daily response graph uses actual first replies, null gaps, sample weighting and tenant isolation',async()=>{
 const a=conversation(company,'+55000011111'),b=conversation(company,'+55000011112'),c=conversation(foreign,'+55000011113');
 message(a,'inbound','2026-11-10 12:00:00');message(a,'outbound','2026-11-10 12:01:00','failed');message(a,'outbound','2026-11-10 12:02:00','sent','reaction');message(a,'outbound','2026-11-10T12:05:00Z');message(a,'outbound','2026-11-10 12:30:00');
 message(b,'inbound','2026-11-12 14:00:00');message(b,'inbound','2026-11-12 14:05:00');message(b,'outbound','2026-11-12 14:15:00');message(b,'inbound','2026-11-12 15:00:00');
 message(c,'inbound','2026-11-10 12:00:00');message(c,'outbound','2026-11-10 15:00:00');
 const result=await api('GET','/api/dashboard/response-trend?start=2026-11-10&end=2026-11-12');assert.equal(result.days.length,3);assert.equal(result.responses,2);assert.ok(Math.abs(result.days[0].minutes-5)<.001);assert.equal(result.days[1].minutes,null);assert.equal(result.days[1].responses,0);assert.ok(Math.abs(result.days[2].minutes-15)<.001);assert.ok(Math.abs(result.minutes-10)<.001);
 assert.ok(Math.abs((await api('GET','/api/dashboard?start=2026-11-10&end=2026-11-12')).metrics.response_minutes-result.minutes)<.001);
 assert.match(responseTrendHtml(result),/polyline/);assert.match(responseTrendHtml(result),/Ver dados por dia/);
 for(const query of ['start=2026-02-30&end=2026-03-01','start=2026-11-12&end=2026-11-10','start=2020-01-01&end=2026-11-10'])await assert.rejects(()=>api('GET','/api/dashboard/response-trend?'+query),e=>e.statusCode===400);
 const empty=await api('GET','/api/dashboard/response-trend?start=2020-11-10&end=2020-11-12');assert.equal(empty.minutes,null);assert.match(responseTrendHtml(empty),/Ainda não há respostas/);
});
