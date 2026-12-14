import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes} from 'node:crypto';

const folder=mkdtempSync(join(tmpdir(),'whatsapp-number-routing-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),INTEGRATION_ENCRYPTION_KEY:'routing-fixture-only-key',NODE_ENV:'test'});
for(const name of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[name];
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {metaConfig,publicMetaConfig}=await import('../src/integrations.js');
const {whatsappNumberRouting,saveWhatsAppNumberRoute,saveWhatsAppNumberName,inboundWhatsAppStage}=await import('../src/whatsapp-number-routing.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function credentials(company,{legacy=false}={}){
 const a=String(700000+company*2),b=String(700001+company*2),ready={accessToken:'routing-fixture-secret-token',appSecret:'routing-fixture-secret-app',verifyToken:'routing-fixture-secret-verify',businessAccountId:'600001',connectedAt:'2026-11-01 12:00:00',webhooksSubscribed:true,apiVersion:'v26.0'},numbers=[{...ready,phoneNumberId:a,displayPhoneNumber:'+55 11 90000-0001',verifiedName:'Comercial'},{...ready,phoneNumberId:b,displayPhoneNumber:'+55 11 90000-0002',verifiedName:'Atendimento'}],payload={...ready,...numbers[legacy?0:1],...(legacy?{}:{activePhoneNumberId:b,numbers})};
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify(payload)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`integration:meta-whatsapp:${company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);return {a,b};
}
function tenant(options){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Routing company',?,'active')",[`routing-company-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);
 const phones=credentials(company,options),sales=get("SELECT id FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY is_default DESC,id LIMIT 1",[company]),fallback=get(`SELECT s.id,s.pipeline_id,COALESCE(s.display_name,s.name) AS name FROM pipeline_stages s WHERE s.company_id=? AND s.pipeline_id=? AND s.is_closed=0 ORDER BY local_position,id LIMIT 1`,[company,sales.id]);
 return {company,...phones,sales:sales.id,fallback:{...fallback}};
}
function pipeline(scope,name='Inbound custom',kind='custom'){
 const id=Number(run('INSERT INTO pipelines(company_id,name,kind) VALUES(?,?,?)',[scope.company,`${name} ${++serial}`,kind]).lastInsertRowid),stages=[];
 for(const [index,label] of ['Entrada própria','Contato próprio','Ganho'].entries()){
  const position=get('SELECT COALESCE(MAX(position),0)+1 AS n FROM pipeline_stages').n;
  stages.push(Number(run('INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,?,?,?,?,?)',[scope.company,id,`routing-stage-${++serial}`,label,position,index+1,'#246044']).lastInsertRowid));
 }
 return {id,stages};
}
const saved=scope=>get('SELECT value FROM settings WHERE key=?',[`whatsapp-number-routing:${scope.company}`])?.value;

test('the catalog contains only owned numbers and usable commercial stages, without exposing credentials',()=>{
 const scope=tenant(),foreign=tenant(),custom=pipeline(scope),hidden=custom.stages[1];
 run('INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES(?,?,?,1,0)',[scope.company,hidden,'Etapa privada']);
 const catalog=whatsappNumberRouting(scope.company);
 assert.deepEqual(catalog.numbers.map(number=>number.phone_number_id),[scope.a,scope.b]);assert.ok(catalog.numbers.every(number=>number.connected&&number.route_state==='default'&&number.route===null));assert.equal(catalog.numbers[1].active,true);assert.equal(catalog.numbers[0].active,false);
 assert.deepEqual(catalog.pipelines.find(item=>item.id===custom.id).stages,[{id:custom.stages[0],name:'Entrada própria'}]);assert.ok(!catalog.pipelines.some(item=>get('SELECT kind FROM pipelines WHERE id=?',[item.id]).kind==='customers'));
 const publicJson=JSON.stringify(catalog);for(const secret of ['routing-fixture-secret','accessToken','appSecret','verifyToken',foreign.a,foreign.b])assert.ok(!publicJson.includes(secret));assert.equal(saved(scope),undefined);
});

test('each configured number resolves its own current destination and saving never changes credentials or the active number',()=>{
 const scope=tenant(),custom=pipeline(scope),vault=get('SELECT value FROM settings WHERE key=?',[`integration:meta-whatsapp:${scope.company}`]).value;
 saveWhatsAppNumberRoute(scope.company,scope.a,{pipeline_id:custom.id,stage_id:custom.stages[1]});
 const catalog=saveWhatsAppNumberRoute(scope.company,scope.b,{pipeline_id:scope.sales,stage_id:scope.fallback.id});
 assert.deepEqual(inboundWhatsAppStage(scope.company,scope.a),{id:custom.stages[1],pipeline_id:custom.id,name:'Contato próprio'});assert.deepEqual(inboundWhatsAppStage(scope.company,scope.b),scope.fallback);
 assert.equal(catalog.numbers[0].route_state,'configured');assert.equal(catalog.numbers[0].route.stage_id,custom.stages[1]);assert.equal(catalog.numbers[0].route.pipeline_name,get('SELECT name FROM pipelines WHERE id=?',[custom.id]).name);
 assert.equal(metaConfig(scope.company).activePhoneNumberId,scope.b);assert.equal(get('SELECT value FROM settings WHERE key=?',[`integration:meta-whatsapp:${scope.company}`]).value,vault);
 assert.deepEqual(JSON.parse(saved(scope)),{version:1,routes:{[scope.a]:{pipeline_id:custom.id,stage_id:custom.stages[1]},[scope.b]:{pipeline_id:scope.sales,stage_id:scope.fallback.id}}});assert.ok(!saved(scope).includes('secret'));
 run("UPDATE pipelines SET name='Funil renomeado' WHERE id=?",[custom.id]);run("INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position) VALUES(?,?,'Etapa renomeada',0)",[scope.company,custom.stages[1]]);
 const renamed=whatsappNumberRouting(scope.company);assert.equal(renamed.numbers[0].route.pipeline_name,'Funil renomeado');assert.equal(renamed.numbers[0].route.stage_name,'Etapa renomeada');assert.equal(renamed.pipelines.find(item=>item.id===custom.id).stages[0].id,custom.stages[1]);assert.equal(inboundWhatsAppStage(scope.company,scope.a).name,'Etapa renomeada');
});

test('invalid numbers, foreign/mismatched pipelines, hidden/terminal/customer stages and malformed IDs reject atomically',()=>{
 const scope=tenant(),foreign=tenant(),custom=pipeline(scope),customers=pipeline(scope,'Operational customers','customers'),other=pipeline(foreign);
 saveWhatsAppNumberRoute(scope.company,scope.a,{pipeline_id:custom.id,stage_id:custom.stages[0]});const before=saved(scope);
 const bad=[{},null,[],{pipeline_id:true,stage_id:custom.stages[1]},{pipeline_id:custom.id,stage_id:1.5},{pipeline_id:custom.id,stage_id:'1e2'},{pipeline_id:scope.sales,stage_id:custom.stages[0]},{pipeline_id:other.id,stage_id:other.stages[0]},{pipeline_id:customers.id,stage_id:customers.stages[0]},{pipeline_id:custom.id,stage_id:custom.stages[2]}];
 for(const body of bad){assert.throws(()=>saveWhatsAppNumberRoute(scope.company,scope.a,body),error=>error.statusCode===400);assert.equal(saved(scope),before);}
 assert.throws(()=>saveWhatsAppNumberRoute(scope.company,foreign.a,{pipeline_id:custom.id,stage_id:custom.stages[0]}),error=>error.statusCode===404);
 for(const value of [true,[],{},'abc',Number.MAX_SAFE_INTEGER+1])assert.throws(()=>saveWhatsAppNumberRoute(scope.company,value,{pipeline_id:custom.id,stage_id:custom.stages[0]}));
 run('INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES(?,?,?,2,0)',[scope.company,custom.stages[1],'Oculta']);assert.throws(()=>saveWhatsAppNumberRoute(scope.company,scope.a,{pipeline_id:custom.id,stage_id:custom.stages[1]}));assert.equal(saved(scope),before);
 run("INSERT INTO workflow_stage_policies(company_id,stage_id,config) VALUES(?,?,?)",[scope.company,custom.stages[0],JSON.stringify({stage_type:'ARCHIVED'})]);assert.throws(()=>saveWhatsAppNumberRoute(scope.company,scope.a,{pipeline_id:custom.id,stage_id:custom.stages[0]}));assert.equal(saved(scope),before);
});

test('an invalidated destination remains visibly invalid while inbound safely falls back without rewriting its saved preference',()=>{
 const scope=tenant(),custom=pipeline(scope);saveWhatsAppNumberRoute(scope.company,scope.a,{pipeline_id:custom.id,stage_id:custom.stages[1]});const before=saved(scope);
 run('INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES(?,?,?,2,0)',[scope.company,custom.stages[1],'Destino ocultado']);
 const number=whatsappNumberRouting(scope.company).numbers[0];assert.equal(number.route_state,'invalid');assert.equal(number.route,null);assert.deepEqual(inboundWhatsAppStage(scope.company,scope.a),scope.fallback);assert.equal(saved(scope),before);
 run('DELETE FROM pipeline_stages WHERE id=?',[custom.stages[1]]);assert.equal(whatsappNumberRouting(scope.company).numbers[0].route_state,'invalid');assert.deepEqual(inboundWhatsAppStage(scope.company,scope.a),scope.fallback);assert.equal(saved(scope),before);
});

test('reset clears only the selected preference, and unknown numbers never consume an injected route',()=>{
 const scope=tenant(),custom=pipeline(scope);for(const phone of [scope.a,scope.b])saveWhatsAppNumberRoute(scope.company,phone,{pipeline_id:custom.id,stage_id:custom.stages[0]});
 const reset=saveWhatsAppNumberRoute(scope.company,scope.a,{pipeline_id:null,stage_id:null});assert.equal(reset.numbers[0].route_state,'default');assert.equal(reset.numbers[1].route_state,'configured');assert.deepEqual(inboundWhatsAppStage(scope.company,scope.a),scope.fallback);assert.equal(inboundWhatsAppStage(scope.company,scope.b).id,custom.stages[0]);
 const document=JSON.parse(saved(scope));document.routes['99999999']={pipeline_id:custom.id,stage_id:custom.stages[0]};run('UPDATE settings SET value=? WHERE key=?',[JSON.stringify(document),`whatsapp-number-routing:${scope.company}`]);assert.deepEqual(inboundWhatsAppStage(scope.company,'99999999'),scope.fallback);assert.deepEqual(inboundWhatsAppStage(scope.company,''),scope.fallback);
});

test('legacy single-number credentials and malformed preferences retain service without leaking or silently repairing data',()=>{
 const scope=tenant({legacy:true}),custom=pipeline(scope);assert.equal(whatsappNumberRouting(scope.company).numbers.length,1);assert.equal(whatsappNumberRouting(scope.company).numbers[0].phone_number_id,scope.a);
 saveWhatsAppNumberRoute(scope.company,scope.a,{pipeline_id:custom.id,stage_id:custom.stages[0]});assert.equal(inboundWhatsAppStage(scope.company,scope.a).id,custom.stages[0]);
 for(const value of ['{broken','null',JSON.stringify({version:999,routes:{}})]){
  run('UPDATE settings SET value=? WHERE key=?',[value,`whatsapp-number-routing:${scope.company}`]);assert.equal(whatsappNumberRouting(scope.company).numbers[0].route_state,'invalid');assert.deepEqual(inboundWhatsAppStage(scope.company,scope.a),scope.fallback);assert.equal(saved(scope),value);
 }
});

test('a configured custom route works without an eligible default; absent routes never use closed or customer stages',()=>{
 const scope=tenant(),custom=pipeline(scope);saveWhatsAppNumberRoute(scope.company,scope.a,{pipeline_id:custom.id,stage_id:custom.stages[0]});
 run("UPDATE pipeline_stages SET is_closed=1 WHERE company_id=? AND pipeline_id IN(SELECT id FROM pipelines WHERE company_id=? AND kind='sales')",[scope.company,scope.company]);
 assert.equal(inboundWhatsAppStage(scope.company,scope.a).id,custom.stages[0]);assert.equal(inboundWhatsAppStage(scope.company,scope.b),null);assert.equal(inboundWhatsAppStage(scope.company,''),null);
});


test('friendly names are local metadata across owned catalogs and never change routing, credentials or sending identity',async()=>{
 const scope=tenant(),foreign=tenant(),custom=pipeline(scope);saveWhatsAppNumberRoute(scope.company,scope.a,{pipeline_id:custom.id,stage_id:custom.stages[1]});
 const vault=get('SELECT value FROM settings WHERE key=?',[`integration:meta-whatsapp:${scope.company}`]).value,route=saved(scope),fallback=inboundWhatsAppStage(scope.company,scope.a);
 const catalog=saveWhatsAppNumberName(scope.company,scope.a,{friendly_name:'  Comercial   da Produtora  '});
 assert.equal(catalog.numbers.find(number=>number.phone_number_id===scope.a).friendly_name,'Comercial da Produtora');assert.equal(catalog.numbers.find(number=>number.phone_number_id===scope.b).friendly_name,null);
 const {agentChannelCatalog}=await import('../src/agent-channel-scope.js');assert.equal(agentChannelCatalog(scope.company,scope.a).channels.find(number=>number.phone_number_id===scope.a).friendly_name,'Comercial da Produtora');
 assert.equal(publicMetaConfig(scope.company).whatsapp_numbers.find(number=>number.phone_number_id===scope.a).friendly_name,'Comercial da Produtora');assert.equal(publicMetaConfig(scope.company).friendly_name,null);
 assert.equal(whatsappNumberRouting(foreign.company).numbers[0].friendly_name,null);assert.equal(get('SELECT value FROM settings WHERE key=?',[`integration:meta-whatsapp:${scope.company}`]).value,vault);assert.equal(saved(scope),route);assert.deepEqual(inboundWhatsAppStage(scope.company,scope.a),fallback);assert.equal(metaConfig(scope.company).activePhoneNumberId,scope.b);
 const cleared=saveWhatsAppNumberName(scope.company,scope.a,{friendly_name:'  '});assert.equal(cleared.numbers.find(number=>number.phone_number_id===scope.a).friendly_name,null);assert.equal(cleared.numbers.find(number=>number.phone_number_id===scope.a).display_phone_number,'+55 11 90000-0001');
});

test('friendly names reject foreign or removed numbers and invalid text atomically, while one-number legacy accounts work',()=>{
 const scope=tenant(),foreign=tenant();saveWhatsAppNumberName(scope.company,scope.a,{friendly_name:'Equipe A'});const row=()=>get('SELECT value FROM settings WHERE key=?',[`whatsapp-number-names:${scope.company}`]).value,before=row();
 for(const body of [null,[],{},true,{friendly_name:5},{friendly_name:'x'.repeat(81)},{friendly_name:'Nome\nindevido'},{friendly_name:'A\u0000B'}]){assert.throws(()=>saveWhatsAppNumberName(scope.company,scope.a,body),error=>error.statusCode===400);assert.equal(row(),before);}
 assert.throws(()=>saveWhatsAppNumberName(scope.company,foreign.a,{friendly_name:'Invasão'}),error=>error.statusCode===404);assert.equal(row(),before);
 run('DELETE FROM settings WHERE key=?',[`integration:meta-whatsapp:${scope.company}`]);assert.throws(()=>saveWhatsAppNumberName(scope.company,scope.a,{friendly_name:'Removido'}),error=>error.statusCode===404);assert.equal(row(),before);
 const legacy=tenant({legacy:true});const named=saveWhatsAppNumberName(legacy.company,legacy.a,{friendly_name:'Atendimento único'});assert.equal(named.numbers.length,1);assert.equal(named.numbers[0].friendly_name,'Atendimento único');assert.equal(publicMetaConfig(legacy.company).friendly_name,'Atendimento único');
});
