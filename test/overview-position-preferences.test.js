import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-overview-position-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,run}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Overview positions',?,'active')",['overview-position-'+ ++serial]).lastInsertRowid);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}};
 const api=(method,body={},as=context)=>routeApi({method,headers:{}},null,new URL('http://fixture/api/dashboard/preferences'),body,as);
 return {company,context,api};
}
const saved=(scope,user=1)=>get('SELECT value,updated_at FROM settings WHERE key=?',[`dashboard-layout:${scope.company}:${user}`]);

test('positions round-trip through the preferences API without losing existing titles, visibility, sizes, ordering, presentations or selected cards',async()=>{
 const scope=fixture(),cards=['response_minutes','new_contacts'];
 const layout={new_contacts:{span:12,height:200,x:0,y:0,title:'Novos contatos',hidden:false,order:0},traffic:{span:37,height:380,x:23,y:480,presentation:'line',hidden:false,order:3,title:'Conversas por dia'},tasks:{span:6,height:100,x:54,y:20000,title:'Próximas tarefas',hidden:true,order:7,presentation:'cards'},response_minutes:{x:59,y:5,presentation:'table'}};
 await scope.api('PUT',{cards});assert.deepEqual(await scope.api('PUT',{layout}),{layout});
 let preferences=await scope.api('GET');assert.deepEqual(preferences.layout,layout);assert.deepEqual(preferences.cards,cards);assert.deepEqual(JSON.parse(saved(scope).value),layout);
 // The API accepts a complete layout. Canvas edits merge position into the
 // existing block entry instead of replacing its other saved preferences.
 const moved={...preferences.layout,traffic:{...preferences.layout.traffic,x:3,y:240}};
 await scope.api('PUT',{layout:moved});preferences=await scope.api('GET');assert.deepEqual(preferences.layout,moved);assert.deepEqual(preferences.cards,cards);
 const resized={...preferences.layout,traffic:{...preferences.layout.traffic,span:50,height:460}};
 await scope.api('PUT',{layout:resized});assert.deepEqual((await scope.api('GET')).layout,resized);
 await scope.api('PUT',{cards:['response_minutes']});assert.deepEqual((await scope.api('GET')).layout,resized);assert.deepEqual((await scope.api('GET')).cards,['response_minutes']);
});

test('layout positions are isolated by both authenticated company and user, including forged scope fields in the body',async()=>{
 const scope=fixture(),foreign=fixture(),otherUser={user:{...scope.context.user,id:2}},a={tasks:{span:20,height:260,x:0,y:100,title:'Minha equipe'}},b={tasks:{span:20,height:260,x:40,y:400,title:'Outra equipe'}},c={tasks:{span:20,height:260,x:20,y:200,title:'Outra pessoa'}};
 await scope.api('PUT',{layout:a});assert.deepEqual((await foreign.api('GET')).layout,{});assert.deepEqual((await scope.api('GET',{},otherUser)).layout,{});
 await foreign.api('PUT',{layout:b});await scope.api('PUT',{layout:c},otherUser);
 const changed={tasks:{...a.tasks,y:600}};await scope.api('PUT',{layout:changed,company_id:foreign.company,user_id:2});
 assert.deepEqual((await scope.api('GET')).layout,changed);assert.deepEqual((await foreign.api('GET')).layout,b);assert.deepEqual((await scope.api('GET',{},otherUser)).layout,c);
 assert.deepEqual(JSON.parse(saved(scope).value),changed);assert.deepEqual(JSON.parse(saved(scope,2).value),c);assert.deepEqual(JSON.parse(saved(foreign).value),b);
});

test('invalid or incomplete positions reject the entire write before changing any block, card preference or stored timestamp',async()=>{
 const scope=fixture(),cards=['new_contacts'],layout={new_contacts:{span:12,height:200,x:0,y:0,title:'Preservar este título'},traffic:{span:30,height:400,x:30,y:200,hidden:true,presentation:'bars'}};
 await scope.api('PUT',{cards});await scope.api('PUT',{layout});const before=saved(scope);
 const positions=[{x:0},{y:0},{x:-1,y:0},{x:0,y:-1},{x:60,y:0},{x:0,y:20001},{x:0,y:1e9},{x:1.5,y:0},{x:0,y:1.5},{x:'1',y:0},{x:0,y:'1'},{x:true,y:0},{x:0,y:null},{x:null,y:0},{x:NaN,y:0},{x:Infinity,y:0},{x:55,y:0,span:6,height:100},{x:1,y:0,span:60,height:300}];
 for(const position of positions){
  const invalid={new_contacts:{...layout.new_contacts,title:'Não salvar esta alteração',x:1,y:1},traffic:{span:6,height:100,...position}};
  await assert.rejects(()=>scope.api('PUT',{layout:invalid,cards:['pipeline_value']}),error=>error.statusCode===400,JSON.stringify(position));
  const current=await scope.api('GET');assert.deepEqual(current.layout,layout);assert.deepEqual(current.cards,cards);assert.deepEqual(saved(scope),before);
 }
 const otherUser={user:{...scope.context.user,id:2}};assert.equal(saved(scope,2),undefined);
 await assert.rejects(()=>scope.api('PUT',{layout:{tasks:{x:0}}},otherUser),error=>error.statusCode===400);assert.equal(saved(scope,2),undefined);
});

test('legacy analytical keys remain readable and writable alongside operational positions without being discarded',async()=>{
 const scope=fixture(),legacy={loss_reasons:{span:20,height:300,x:40,y:600,title:'Perdas anteriores',hidden:true,order:90,presentation:'pie'},won_deals:{x:0,y:1,hidden:true,title:'Ganhos anteriores'},active_leads:{x:1,y:2,hidden:true},mqls:{x:2,y:3,hidden:true},sqls:{x:3,y:4,hidden:true},handoffs:{x:4,y:5,hidden:true}};
 const old={...legacy,traffic:{span:40,height:350,title:'Volume antigo',presentation:'line'}};
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)',[`dashboard-layout:${scope.company}:1`,JSON.stringify(old),'2026-01-01T00:00:00Z']);
 assert.deepEqual((await scope.api('GET')).layout,old);
 const moved={...old,traffic:{...old.traffic,x:20,y:900}};await scope.api('PUT',{layout:moved});assert.deepEqual((await scope.api('GET')).layout,moved);
 await scope.api('PUT',{layout:{traffic:{span:60,height:100,x:0,y:0}}});assert.deepEqual((await scope.api('GET')).layout,{traffic:{span:60,height:100,x:0,y:0}});
 await scope.api('PUT',{layout:{}});assert.deepEqual((await scope.api('GET')).layout,{});
});
