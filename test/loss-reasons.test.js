import test,{after} from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {DatabaseSync} from 'node:sqlite';
const directory=mkdtempSync(join(tmpdir(),'atenva-loss-reasons-'));process.env.DATABASE_PATH=join(directory,'app.sqlite');process.env.WHATSAPP_SIMULATE='true';
const {db,run,get,ensureCompanyPipelines}=await import('../src/db.js');const {routeApi}=await import('../src/api.js');const {applyLossReasonSchema,ensureCompanyLossReasons}=await import('../src/loss-reason-schema.js');
const companyA=1,companyB=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Outro cliente','other-loss-client','active')").lastInsertRowid);
ensureCompanyPipelines(companyB);
// This isolated fixture does not seed demo data. Provision an actual sales
// stage rather than accidentally testing losses in the customer-service funnel.
for(const companyId of [companyA,companyB]){
 const pipeline=get("SELECT id FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY id LIMIT 1",[companyId]);
 if(!get('SELECT id FROM pipeline_stages WHERE pipeline_id=? LIMIT 1',[pipeline.id]))run("INSERT INTO pipeline_stages(name,display_name,color,position,local_position,pipeline_id,company_id) VALUES(?,?,'#3C8D68',(SELECT COALESCE(MAX(position),0)+1 FROM pipeline_stages),1,?,?)",[`loss-sales-${companyId}`,'Entrada',pipeline.id,companyId]);
}
const manager=Number(run("INSERT INTO users(name,email,role,is_active,active_company_id) VALUES ('Gestor','gestor@loss.test','manager',1,1)").lastInsertRowid);
const agent=Number(run("INSERT INTO users(name,email,role,is_active,active_company_id) VALUES ('Atendente','atendente@loss.test','agent',1,1)").lastInsertRowid);
for(const id of [manager,agent])run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (1,?,?,1)",[id,id===manager?'manager':'agent']);
const context=(companyId=companyA,role='manager',id=manager)=>({user:{id,companyId,role}});
const call=(method,path,body={},ctx=context())=>routeApi({method,headers:{host:'loss.test'}},null,new URL(`https://loss.test${path}`),body,ctx);
let counter=0;function deal(companyId=companyA,{value=10000,currency='BRL',owner=manager,admission='approved'}={}){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,created_at) VALUES (?,'Contato',?,'2020-01-01')",[companyId,`loss:${++counter}`]).lastInsertRowid);
 const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.id LIMIT 1",[companyId]).id;
 return Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,value_cents,currency,admission_status) VALUES (?,?,?,'Negócio',?,?,?)",[contact,stage,owner,value,currency,admission]).lastInsertRowid);
}
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});

test('catalogs, names, mutations and complete ordering are isolated per company',async()=>{
 const first=await call('GET','/api/loss-reasons'),other=await call('GET','/api/loss-reasons',{},context(companyB));
 assert.ok(first.length>=6);assert.ok(first.every(reason=>!other.some(row=>row.id===reason.id)));
 const custom=await call('POST','/api/loss-reasons',{name:'Prazo de entrega',color:'#366eb2',icon:'clock'});assert.equal(custom.icon,'clock');await assert.rejects(()=>call('PATCH',`/api/loss-reasons/${custom.id}`,{icon:'<script>'}),error=>error.statusCode===400);
 const separate=await call('POST','/api/loss-reasons',{name:'Prazo de entrega'},context(companyB));assert.notEqual(custom.id,separate.id);
 await assert.rejects(()=>call('POST','/api/loss-reasons',{name:'  PRAZO de entrega  '}),error=>error.statusCode===409);
 await assert.rejects(()=>call('PATCH',`/api/loss-reasons/${custom.id}`,{name:'Invasão'},context(companyB)),error=>error.statusCode===404);
 await assert.rejects(()=>call('DELETE',`/api/loss-reasons/${custom.id}`,{},context(companyB)),error=>error.statusCode===404);
 for(const method of ['POST','PATCH','DELETE','PUT'])await assert.rejects(()=>call(method,method==='POST'?'/api/loss-reasons':method==='PUT'?'/api/loss-reasons/order':`/api/loss-reasons/${custom.id}`,{name:'Não autorizado',ids:[]},context(companyA,'agent',agent)),error=>error.statusCode===403);
 const ids=(await call('GET','/api/loss-reasons')).map(reason=>reason.id).reverse();
 assert.deepEqual((await call('PUT','/api/loss-reasons/order',{ids})).map(reason=>reason.id),ids);
 await assert.rejects(()=>call('PUT','/api/loss-reasons/order',{ids:[...ids.slice(1),separate.id]}),error=>error.statusCode===400);
 await assert.rejects(()=>call('PUT','/api/loss-reasons/order',{ids:[ids[0],ids[0]]}),error=>error.statusCode===400);
 assert.deepEqual((await call('GET','/api/loss-reasons')).map(reason=>reason.id),ids);
 assert.equal((await call('GET','/api/loss-reasons',{},context(companyB))).at(-1).id,separate.id);
});

test('stable references preserve historical attribution after rename, deletion and reload',async()=>{
 const reason=await call('POST','/api/loss-reasons',{name:'Orçamento indisponível',color:'#a24f66',icon:'clock'}),id=deal();
 await call('PATCH',`/api/deals/${id}`,{status:'lost',lost_reason_id:reason.id,recovery_strategy:'arquivar'});
 assert.equal(get('SELECT loss_reason_id FROM deals WHERE id=?',[id]).loss_reason_id,reason.id);
 await call('PATCH',`/api/loss-reasons/${reason.id}`,{name:'Investimento indisponível',color:'#5470b1',icon:'star'});
 assert.equal(get('SELECT lost_reason FROM deals WHERE id=?',[id]).lost_reason,'Investimento indisponível');
 await call('DELETE',`/api/loss-reasons/${reason.id}`);applyLossReasonSchema(db);
 assert.ok(!(await call('GET','/api/loss-reasons')).some(row=>row.id===reason.id));
 const overview=await call('GET','/api/dashboard?start=2026-01-01&end=2026-12-31');const metric=overview.loss_reasons.find(row=>row.id===reason.id);
 assert.equal(metric.icon,'star');assert.equal(metric.color,'#5470b1');assert.equal(metric.value,1);assert.equal(metric.label,'Investimento indisponível');assert.equal(metric.is_active,0);assert.equal(metric.amount_cents,10000);
 const untouched=deal();await assert.rejects(()=>call('PATCH',`/api/deals/${untouched}`,{title:'Não deve salvar',status:'lost',lost_reason_id:reason.id,recovery_strategy:'arquivar'}),error=>error.statusCode===400);assert.equal(get('SELECT title FROM deals WHERE id=?',[untouched]).title,'Negócio');
 const restored=await call('POST','/api/loss-reasons',{name:'Investimento indisponível'});assert.equal(restored.id,reason.id);assert.equal(restored.usage_count,1);
});

test('name-only loss edits preserve configured historical icons and colors',async()=>{
 const reason=await call('POST','/api/loss-reasons',{name:'Nome sem aparência',icon:'clock',color:'#123abc'}),id=deal();
 await call('PATCH',`/api/deals/${id}`,{status:'lost',lost_reason_id:reason.id,recovery_strategy:'arquivar'});
 const renamed=await call('PATCH',`/api/loss-reasons/${reason.id}`,{name:'Nome atualizado'});
 assert.equal(renamed.icon,'clock');assert.equal(renamed.color,'#123abc');
 assert.equal(get('SELECT lost_reason FROM deals WHERE id=?',[id]).lost_reason,'Nome atualizado');
 await call('DELETE',`/api/loss-reasons/${reason.id}`);
 const historical=get('SELECT icon,color,is_active FROM company_loss_reasons WHERE id=?',[reason.id]);
 assert.deepEqual({...historical},{icon:'clock',color:'#123abc',is_active:0});
});

test('loss selection rejects foreign or inactive IDs and still accepts available names from older clients',async()=>{
 const foreign=(await call('GET','/api/loss-reasons',{},context(companyB)))[0],id=deal();
 await assert.rejects(()=>call('PATCH',`/api/deals/${id}`,{status:'lost',lost_reason_id:foreign.id,recovery_strategy:'arquivar'}),error=>error.statusCode===400);
 assert.equal(get('SELECT status FROM deals WHERE id=?',[id]).status,'open');
 await call('PATCH',`/api/deals/${id}`,{status:'lost',lost_reason:'Preço',recovery_strategy:'arquivar'});
 assert.ok(get('SELECT loss_reason_id FROM deals WHERE id=?',[id]).loss_reason_id);
});

test('dashboard and Insights agree on counts, percentages, BRL values, closing period and responsible filters',async()=>{
 const reason=await call('POST','/api/loss-reasons',{name:'Condição contratual'}),second=await call('POST','/api/loss-reasons',{name:'Cancelou projeto'});
 const created=[];for(const [reasonId,value,currency,owner] of [[reason.id,10000,'BRL',manager],[reason.id,20000,'USD',manager],[second.id,30000,'BRL',manager],[reason.id,99900,'BRL',agent]]){
  const id=deal(companyA,{value,currency,owner});await call('PATCH',`/api/deals/${id}`,{status:'lost',lost_reason_id:reasonId,recovery_strategy:'arquivar'});run("UPDATE deals SET closed_at=? WHERE id=?",[owner===agent?'2026-10-02':'2026-11-10',id]);created.push(id);
 }
 const otherReason=(await call('GET','/api/loss-reasons',{},context(companyB)))[0],other=deal(companyB);await call('PATCH',`/api/deals/${other}`,{status:'lost',lost_reason_id:otherReason.id,recovery_strategy:'arquivar'},context(companyB));run("UPDATE deals SET closed_at='2026-11-10' WHERE id=?",[other]);
 const pending=deal(companyA,{admission:'pending'});run("UPDATE deals SET status='lost',loss_reason_id=?,lost_reason='Condição contratual',closed_at='2026-11-10' WHERE id=?",[reason.id,pending]);
 const dashboard=await call('GET','/api/dashboard?start=2026-11-10&end=2026-11-10');const insights=await call('GET',`/api/insights/dashboard?start=2026-11-10&end=2026-11-10&owner=${manager}`);
 assert.deepEqual(dashboard.loss_reasons,insights.overview.loss_reasons);
 const top=dashboard.loss_reasons.find(row=>row.id===reason.id);assert.equal(top.value,2);assert.equal(top.amount_cents,10000);assert.ok(Math.abs(top.percentage-200/3)<.001);
 assert.equal(dashboard.loss_reasons.reduce((sum,row)=>sum+row.value,0),3);assert.equal(dashboard.loss_reasons.reduce((sum,row)=>sum+row.amount_cents,0),40000);
 const empty=await call('GET',`/api/insights/dashboard?start=2026-11-10&end=2026-11-10&owner=${agent}`);assert.deepEqual(empty.overview.loss_reasons,[]);
});

test('legacy migration backfills history per tenant and does not resurrect removed catalog entries',()=>{
 const migrated=new DatabaseSync(':memory:');migrated.exec(`CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT);CREATE TABLE company_profiles(id INTEGER PRIMARY KEY);INSERT INTO company_profiles VALUES (1),(2);
 CREATE TABLE contacts(id INTEGER PRIMARY KEY,company_id INTEGER);INSERT INTO contacts VALUES (1,1),(2,2);
 CREATE TABLE loss_reasons(id INTEGER PRIMARY KEY,name TEXT,color TEXT,is_active INTEGER);INSERT INTO loss_reasons VALUES (1,'Preço','#B65353',1);
 CREATE TABLE deals(id INTEGER PRIMARY KEY,contact_id INTEGER,lost_reason TEXT,status TEXT DEFAULT 'open');INSERT INTO deals(id,contact_id,lost_reason) VALUES (1,1,'Preço'),(2,2,'Preço'),(3,1,'Motivo histórico');`);
 try{applyLossReasonSchema(migrated);const a=migrated.prepare('SELECT loss_reason_id FROM deals WHERE id=1').get(),b=migrated.prepare('SELECT loss_reason_id FROM deals WHERE id=2').get();assert.ok(a.loss_reason_id);assert.notEqual(a.loss_reason_id,b.loss_reason_id);assert.equal(migrated.prepare("SELECT is_active FROM company_loss_reasons WHERE company_id=1 AND name='Motivo histórico'").get().is_active,0);
 migrated.prepare('UPDATE company_loss_reasons SET is_active=0 WHERE id=?').run(a.loss_reason_id);applyLossReasonSchema(migrated);assert.equal(migrated.prepare('SELECT is_active FROM company_loss_reasons WHERE id=?').get(a.loss_reason_id).is_active,0);
 migrated.exec('INSERT INTO company_profiles VALUES (3)');ensureCompanyLossReasons(migrated,3);assert.equal(migrated.prepare('SELECT count(*) AS total FROM company_loss_reasons WHERE company_id=3 AND is_active=1').get().total,6);
 }finally{migrated.close();}
});
