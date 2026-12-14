import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const folder=mkdtempSync(join(tmpdir(),'received-order-live-api-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

const at=day=>`2026-11-${String(day).padStart(2,'0')}T12:00:00Z`;
let archivedDealId=900000;
const read=(query,context)=>routeApi({method:'GET'},null,new URL('http://fixture/api/pipeline?'+new URLSearchParams(query)),{},context);
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",['Live order '+randomUUID(),randomUUID()]).lastInsertRowid);ensureCompanyPipelines(company);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}};
 const pipeline=name=>{
  const id=Number(run("INSERT INTO pipelines(company_id,name,kind) VALUES(?,?,'sales')",[company,name]).lastInsertRowid),position=get('SELECT MAX(position) AS position FROM pipeline_stages').position+1;
  const stages=[0,1].map(index=>Number(run('INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,?,?,?,?,?)',[company,id,randomUUID(),name+' etapa '+index,position+index,index,'#246044']).lastInsertRowid));
  return {id,stages};
 };
 return {company,context,a:pipeline('Funil A'),b:pipeline('Funil B')};
}
function contact(f){return Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,created_at) VALUES(?,?,?,'lead',?)",[f.company,'Contato '+randomUUID(),'fixture:'+randomUUID(),at(1)]).lastInsertRowid);}
function thread(contactId){return Number(run('INSERT INTO conversations(contact_id,created_at,last_message_at) VALUES(?,?,?)',[contactId,at(1),at(1)]).lastInsertRowid);}
function message(conversationId,day,{direction='inbound',sender='contact',type='text',status='received'}={}){
 return Number(run('INSERT INTO messages(conversation_id,direction,sender_type,type,status,content,created_at) VALUES(?,?,?,?,?,?,?)',[conversationId,direction,sender,type,status,'Mensagem '+randomUUID(),at(day)]).lastInsertRowid);
}
function deal(contactId,pipeline,{status='open',stage=0,created=1,admitted=created,closed=6}={}){
 return Number(run('INSERT INTO deals(contact_id,stage_id,title,status,created_at,admitted_at,closed_at) VALUES(?,?,?,?,?,?,?)',[contactId,pipeline.stages[stage],'Negócio '+randomUUID(),status,at(created),at(admitted),status==='open'?null:at(closed)]).lastInsertRowid);
}
function archive(f,contactId,pipeline,{deleted=6,created=2}={}){
 const id=++archivedDealId;run('INSERT INTO deleted_deals(company_id,pipeline_id,deleted_at,payload) VALUES(?,?,?,?)',[f.company,pipeline.id,at(deleted),JSON.stringify({id,contact_id:contactId,stage_id:pipeline.stages[0],title:'Negócio arquivado',created_at:at(created)})]);return id;
}
const ids=rows=>rows.map(row=>row.id);
const projection=row=>({id:row.id,contact_id:row.contact_id,stage_id:row.stage_id,status:row.status,workflow_uuid:row.workflow_uuid??null,...(row.record_version?{record_version:row.record_version}:{}),last_inbound_at:row.last_inbound_at,last_inbound_id:row.last_inbound_id,inbound_sort_ms:row.inbound_sort_ms,...(row.deleted_archive_id?{deleted_archive_id:row.deleted_archive_id}:{})});
test('live metadata versions detect contact field changes at the same timestamp without returning contact details',async()=>{
 const f=fixture(),person=contact(f),id=deal(person,f.a),query={pipeline_id:f.a.id,status:'open'};
 const before=await read({...query,order_only:'1'},f.context),stamp=get('SELECT updated_at FROM contacts WHERE id=?',[person]).updated_at;
 run('UPDATE contacts SET email=?,phone=?,updated_at=? WHERE id=?',['updated@example.test','+5511999992222',stamp,person]);
 const after=await read({...query,order_only:'1',order_version:before.order_version},f.context);
 assert.notEqual(after.order_version,before.order_version);assert.notEqual(after.order[0].record_version,before.order[0].record_version);assert.match(after.order[0].record_version,/^[A-Za-z0-9_-]{43}$/);
 assert.deepEqual(ids(after.order),[id]);assert.doesNotMatch(JSON.stringify(after.order),/updated@example|5511999992222/);
 const full=await read(query,f.context);assert.equal(full.deals[0].record_version,after.order[0].record_version);
 const unchanged=await read({...query,order_only:'1',order_version:after.order_version},f.context);assert.equal(unchanged.order,null);
});
async function parity(f,query,expected){
 const normal=await read(query,f.context),live=await read({...query,order_only:'1'},f.context);
 assert.deepEqual(Object.keys(live).sort(),['order','order_version']);assert.equal(typeof live.order_version,'string');assert.ok(live.order_version.length>0);
 assert.deepEqual(live.order,normal.deals.map(projection));
 if(expected)assert.deepEqual([...ids(live.order)].sort((a,b)=>a-b),[...expected].sort((a,b)=>a-b));
 const unchanged=await read({...query,order_only:'1',order_version:live.order_version},f.context);assert.equal(unchanged.order,null);assert.equal(unchanged.order_version,live.order_version);
 return live;
}

test('the lean order endpoint matches normal funnel reads for pipeline, status and lifecycle date filters',async()=>{
 const f=fixture(),one=contact(f),two=contact(f),fallback=contact(f),outside=contact(f),oneThread=thread(one),twoThread=thread(two);
 const receivedOne=message(oneThread,8),receivedTwo=message(twoThread,10);
 const oneOpen=deal(one,f.a,{admitted:2}),oneSecond=deal(one,f.a,{stage:1,admitted:3}),oneWon=deal(one,f.a,{status:'won',created:1,closed:6});
 const twoOpen=deal(two,f.a,{created:4}),twoLost=deal(two,f.a,{status:'lost',created:1,closed:9});
 const fallbackOpen=deal(fallback,f.a,{created:12,admitted:13}),outsideOpen=deal(outside,f.a,{created:1,admitted:15});
 const otherPipeline=deal(one,f.b,{created:5}),archivedOne=archive(f,one,f.a,{deleted:6}),archivedTwo=archive(f,two,f.a,{deleted:18});
 const open=[oneOpen,oneSecond,twoOpen,fallbackOpen,outsideOpen],all=[...open,oneWon,twoLost];
 for(const [status,expected] of [['open',open],['won',[oneWon]],['lost',[twoLost]],['all',all],['deleted',[archivedOne,archivedTwo]]])await parity(f,{pipeline_id:f.a.id,status},expected);
 for(const [status,expected] of [['open',[oneOpen,oneSecond,twoOpen]],['won',[oneWon]],['lost',[]],['all',[oneOpen,oneSecond,twoOpen,oneWon]],['deleted',[archivedOne]]])await parity(f,{pipeline_id:f.a.id,status,start:'2026-11-01',end:'2026-11-07'},expected);
 for(const [status,expected] of [['open',[otherPipeline]],['won',[]],['lost',[]],['all',[otherPipeline]],['deleted',[]]])await parity(f,{pipeline_id:f.b.id,status},expected);
 const actual=await read({pipeline_id:f.a.id,status:'open',order_only:'1'},f.context);
 assert.equal(actual.order[0].id,fallbackOpen,'A deal without a received message falls back to its own creation date');
 assert.deepEqual(actual.order.filter(row=>row.contact_id===one).map(row=>row.last_inbound_id),[receivedOne,receivedOne]);
 assert.equal(actual.order.find(row=>row.contact_id===two).last_inbound_id,receivedTwo);
 const empty=actual.order.find(row=>row.id===fallbackOpen);assert.equal(empty.last_inbound_at,null);assert.equal(empty.last_inbound_id,null);assert.equal(empty.inbound_sort_ms,Date.parse(at(12)));
});

test('an inbound in another thread promotes every contact deal while metadata changes refresh cards without reordering',async()=>{
 const f=fixture(),one=contact(f),two=contact(f),firstThread=thread(one),secondThread=thread(one),otherThread=thread(two);
 message(firstThread,5);message(otherThread,10);
 const oneOpen=deal(one,f.a),oneSecond=deal(one,f.a,{stage:1}),oneWon=deal(one,f.a,{status:'won'}),twoOpen=deal(two,f.a);
 const oneOtherPipeline=deal(one,f.b),twoOtherPipeline=deal(two,f.b),archivedOne=archive(f,one,f.a);
 const query={pipeline_id:f.a.id,status:'open'},before=await read({...query,order_only:'1'},f.context),beforeOther=await read({pipeline_id:f.b.id,status:'open',order_only:'1'},f.context),beforeDeleted=await read({pipeline_id:f.a.id,status:'deleted',order_only:'1'},f.context);
 assert.equal(before.order[0].id,twoOpen);assert.equal(beforeOther.order[0].id,twoOtherPipeline);
 const newest=message(secondThread,21),promoted=await read({...query,order_only:'1',order_version:before.order_version},f.context);
 assert.notEqual(promoted.order_version,before.order_version);assert.deepEqual(ids(promoted.order).slice(0,2),[oneSecond,oneOpen]);
 for(const row of promoted.order.filter(row=>row.contact_id===one)){assert.equal(row.last_inbound_id,newest);assert.equal(row.last_inbound_at,at(21));assert.equal(row.inbound_sort_ms,Date.parse(at(21)));}
 const everyStatus=await parity(f,{pipeline_id:f.a.id,status:'all'},[oneOpen,oneSecond,oneWon,twoOpen]);assert.ok(everyStatus.order.filter(row=>row.contact_id===one).every(row=>row.last_inbound_id===newest));
 const other=await read({pipeline_id:f.b.id,status:'open',order_only:'1',order_version:beforeOther.order_version},f.context);assert.notEqual(other.order_version,beforeOther.order_version);assert.equal(other.order[0].id,oneOtherPipeline);assert.equal(other.order[0].last_inbound_id,newest);
 const deleted=await read({pipeline_id:f.a.id,status:'deleted',order_only:'1',order_version:beforeDeleted.order_version},f.context);assert.notEqual(deleted.order_version,beforeDeleted.order_version);assert.equal(deleted.order[0].id,archivedOne);assert.equal(deleted.order[0].last_inbound_id,newest);
 message(firstThread,22,{direction:'outbound',sender:'human',status:'sent'});message(firstThread,22,{type:'edit'});
 run('UPDATE conversations SET last_message_at=?,updated_at=? WHERE id=?',[at(22),at(22),firstThread]);
 run('UPDATE contacts SET name=?,updated_at=? WHERE id=?',['Contato renomeado',at(22),one]);
 run('UPDATE deals SET title=?,updated_at=? WHERE id=?',['Título editado depois da mensagem',at(22),twoOpen]);
 run('UPDATE messages SET content=? WHERE id=?',['Conteúdo corrigido sem mudar a data de recebimento',newest]);
 const updated=await read({...query,order_only:'1',order_version:promoted.order_version},f.context);assert.notEqual(updated.order_version,promoted.order_version);assert.deepEqual(updated.order.map(({record_version,...row})=>row),promoted.order.map(({record_version,...row})=>row),'Metadata changes refresh cards without changing received-message order');
 const normal=await read(query,f.context);assert.deepEqual(normal.deals.map(projection),updated.order);assert.equal(normal.deals.find(row=>row.id===twoOpen).title,'Título editado depois da mensagem');
});

test('order versions stay isolated by company and filter, and a foreign pipeline remains inaccessible',async()=>{
 const first=fixture(),second=fixture(),firstContact=contact(first),secondContact=contact(second),firstThread=thread(firstContact),secondThread=thread(secondContact);
 const firstDeal=deal(firstContact,first.a),secondDeal=deal(secondContact,second.a);message(firstThread,8);message(secondThread,10);
 const a=await read({pipeline_id:first.a.id,status:'open',order_only:'1'},first.context),b=await read({pipeline_id:second.a.id,status:'open',order_only:'1',order_version:a.order_version},second.context);
 assert.notEqual(a.order_version,b.order_version);assert.deepEqual(ids(b.order),[secondDeal]);assert.ok(b.order.every(row=>row.contact_id===secondContact));assert.ok(!b.order.some(row=>row.id===firstDeal));
 const ownCached=await read({pipeline_id:second.a.id,status:'open',order_only:'1',order_version:b.order_version},second.context);assert.equal(ownCached.order,null);
 message(firstThread,22);const stillOwn=await read({pipeline_id:second.a.id,status:'open',order_only:'1',order_version:b.order_version},second.context);assert.equal(stillOwn.order,null);assert.equal(stillOwn.order_version,b.order_version);
 for(const orderOnly of [false,true])await assert.rejects(()=>read({pipeline_id:first.a.id,...(orderOnly?{order_only:'1',order_version:a.order_version}:{})},second.context),error=>error.statusCode===404);
 const differentFilter=await read({pipeline_id:second.a.id,status:'won',order_only:'1',order_version:b.order_version},second.context);assert.notEqual(differentFilter.order_version,b.order_version);assert.deepEqual(differentFilter.order,[]);
 const otherPipeline=await read({pipeline_id:second.b.id,status:'open',order_only:'1',order_version:b.order_version},second.context);assert.notEqual(otherPipeline.order_version,b.order_version);assert.deepEqual(otherPipeline.order,[]);
});

test('archived receipt metadata cannot follow a foreign or missing contact and falls back to the archived creation date',async()=>{
 const own=fixture(),foreign=fixture(),ownContact=contact(own),foreignContact=contact(foreign),ownThread=thread(ownContact),foreignThread=thread(foreignContact);
 const ownInbound=message(ownThread,20),foreignInbound=message(foreignThread,22);run('UPDATE messages SET created_at=? WHERE id=?',['2099-01-01T12:00:00Z',foreignInbound]);
 const validArchive=archive(own,ownContact,own.a,{created:1}),foreignArchive=archive(own,foreignContact,own.a,{created:2}),legacyArchive=archive(own,undefined,own.a,{created:4});
 const query={pipeline_id:own.a.id,status:'deleted'},live=await parity(own,query,[validArchive,foreignArchive,legacyArchive]),normal=await read(query,own.context);
 assert.deepEqual(ids(live.order),[validArchive,legacyArchive,foreignArchive]);
 const ownRow=live.order.find(row=>row.id===validArchive);assert.equal(ownRow.last_inbound_id,ownInbound);assert.equal(ownRow.last_inbound_at,at(20));
 for(const [id,day] of [[foreignArchive,2],[legacyArchive,4]])for(const row of [live.order.find(row=>row.id===id),normal.deals.find(row=>row.id===id)]){
  assert.equal(row.last_inbound_id,null);assert.equal(row.last_inbound_at,null);assert.equal(row.inbound_sort_ms,Date.parse(at(day)));
 }
 assert.ok(!JSON.stringify({normal:normal.deals,live:live.order}).includes('2099-01-01'),'Neither API response may expose the foreign contact receipt time');
});

test('recreating the same deal ID and contact changes its live order identity even when all ordering fields stay equal',async()=>{
 const f=fixture(),person=contact(f),conversation=thread(person);message(conversation,12);const id=deal(person,f.a),query={pipeline_id:f.a.id,status:'open'};
 const before=await parity(f,query,[id]),original=get('SELECT * FROM deals WHERE id=?',[id]);assert.ok(original.workflow_uuid);assert.equal(before.order[0].workflow_uuid,original.workflow_uuid);
 run('DELETE FROM deals WHERE id=?',[id]);
 run('INSERT INTO deals(id,contact_id,stage_id,title,status,created_at,admitted_at,closed_at) VALUES(?,?,?,?,?,?,?,?)',[id,original.contact_id,original.stage_id,'Novo negócio com ID reutilizado',original.status,original.created_at,original.admitted_at,original.closed_at]);
 const replacement=get('SELECT * FROM deals WHERE id=?',[id]);assert.ok(replacement.workflow_uuid);assert.notEqual(replacement.workflow_uuid,original.workflow_uuid);
 const changed=await read({...query,order_only:'1',order_version:before.order_version},f.context);
 assert.notEqual(changed.order_version,before.order_version);assert.deepEqual(ids(changed.order),[id]);assert.equal(changed.order[0].workflow_uuid,replacement.workflow_uuid);
 assert.deepEqual({...changed.order[0],workflow_uuid:original.workflow_uuid,record_version:before.order[0].record_version},before.order[0],'Only the durable identity changed; numeric ID, contact and received ordering stayed equal');
 const normal=await read(query,f.context);assert.equal(normal.deals[0].workflow_uuid,replacement.workflow_uuid);assert.deepEqual(changed.order,normal.deals.map(projection));await parity(f,query,[id]);
});
