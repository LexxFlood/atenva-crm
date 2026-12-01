import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const folder=mkdtempSync(join(tmpdir(),'deal-default-title-'));
process.env.DATABASE_PATH=join(folder,'db');
process.env.WHATSAPP_SIMULATE='true';
process.env.NODE_ENV='test';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','AI_API_URL','AI_API_KEY','AI_MODEL','AI_GATEWAY_API_KEY','VERCEL_OIDC_TOKEN'])delete process.env[key];
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi,processWebhook}=await import('../src/api.js');
const {classifyContact}=await import('../src/contact-classification.js');
const {processInboundMessage}=await import('../src/agent.js');
const originalFetch=globalThis.fetch;
globalThis.fetch=async()=>{throw new Error('Unexpected network request in a business-name fixture');};
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(folder,{recursive:true,force:true});});
run('UPDATE company_agent_config SET enabled=0,autonomy_level=0 WHERE company_id=1');
const context={user:{id:1,role:'admin',companyId:1}};
const api=(method,path,body={})=>routeApi({method,headers:{}},null,new URL('http://fixture'+path),body,context);
let serial=0;
function contact({companyId=1,name='Nome no CRM',profile='Perfil anterior',preferred,type='lead',phone}={}){
 const number=phone||`+55619870${String(++serial).padStart(5,'0')}`;
 const id=Number(run("INSERT INTO contacts(company_id,phone,name,whatsapp_profile_name,custom_fields,commercial_type,consent_status) VALUES(?,?,?,?,?,?,'granted')",[companyId,number,name,profile,JSON.stringify(preferred===undefined?{}:{preferred_deal_title:preferred}),type]).lastInsertRowid);
 return {...get('SELECT * FROM contacts WHERE id=?',[id])};
}
function salesStage(companyId=1){ensureCompanyPipelines(companyId);return get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' AND s.is_closed=0 ORDER BY p.is_default DESC,s.local_position,s.id LIMIT 1",[companyId]).id;}
function business(person,title){return Number(run('INSERT INTO deals(contact_id,stage_id,title,is_manual) VALUES(?,?,?,1)',[person.id,salesStage(person.company_id),title]).lastInsertRowid);}
function businesses(person){return all('SELECT * FROM deals WHERE contact_id=? ORDER BY id',[person.id]);}
async function receive(person,profile='Perfil recebido no WhatsApp',messageId=`default-title:${++serial}`){
 const digits=person.phone.replace(/\D/g,'');
 const payload={object:'whatsapp_business_account',entry:[{id:'fixture-business',changes:[{field:'messages',value:{metadata:{phone_number_id:'fixture-number'},contacts:[{profile:{name:profile},wa_id:digits}],messages:[{from:digits,id:messageId,timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:'Olá, gostaria de informações.'}}]}}]}]};
 await processWebhook(payload,{deferAgent:true,resolveCompany:()=>person.company_id});
 return payload;
}

test('the first WhatsApp business uses the freshly received profile instead of the stale CRM contact',async()=>{
 const person=contact({name:'Nome antigo do CRM',profile:'Perfil antigo'});
 await receive(person,'Marina do WhatsApp ✨');
 assert.equal(get('SELECT name,whatsapp_profile_name FROM contacts WHERE id=?',[person.id]).name,'Nome antigo do CRM');
 assert.equal(get('SELECT whatsapp_profile_name FROM contacts WHERE id=?',[person.id]).whatsapp_profile_name,'Marina do WhatsApp ✨');
 assert.equal(businesses(person)[0].title,'Marina do WhatsApp ✨');
 assert.equal(businesses(person)[0].owner_id,null);
});

test('saved names initialize a real future business while repeated messages never overwrite its custom title',async()=>{
 const person=contact({preferred:'Projeto comercial escolhido'});
 const payload=await receive(person,'Nome de perfil atualizado');
 const initial=businesses(person)[0];assert.equal(initial.title,'Projeto comercial escolhido');
 await api('PATCH',`/api/deals/${initial.id}`,{title:'Negócio editado de forma independente'});
 run("UPDATE contacts SET custom_fields=json_set(custom_fields,'$.preferred_deal_title',?) WHERE id=?",['Outra preferência futura',person.id]);
 await receive(person,'Outro nome do WhatsApp');
 await processWebhook(payload,{deferAgent:true,resolveCompany:()=>1});
 assert.equal(businesses(person).length,1);
 assert.equal(businesses(person)[0].title,'Negócio editado de forma independente');
});

test('a name preference on Outros creates no fake business and survives until a later eligible incoming lead',async()=>{
 const person=contact({type:'other',preferred:'Projeto para quando virar lead'});
 await receive(person,'Pessoa no WhatsApp');await receive(person,'Pessoa no WhatsApp');
 assert.equal(businesses(person).length,0);
 assert.ok(get('SELECT id FROM conversations WHERE contact_id=?',[person.id]));
 assert.equal(JSON.parse(get('SELECT custom_fields FROM contacts WHERE id=?',[person.id]).custom_fields).preferred_deal_title,'Projeto para quando virar lead');
 classifyContact(1,1,person.id,'lead');assert.equal(businesses(person).length,0);
 await receive(person,'Novo perfil recebido');
 assert.equal(businesses(person).length,1);assert.equal(businesses(person)[0].title,'Projeto para quando virar lead');
});

test('an explicit manual business name and independent existing businesses ignore a contact name preference',async()=>{
 const person=contact({preferred:'Preferência de outro contexto'}),existing=business(person,'Contrato independente existente');
 const created=await api('POST','/api/deals',{contact_id:person.id,stage_id:salesStage(),title:'Projeto manual explícito'});
 await receive(person,'Perfil diferente');
 assert.equal(get('SELECT title FROM deals WHERE id=?',[existing]).title,'Contrato independente existente');
 assert.equal(get('SELECT title FROM deals WHERE id=?',[created.id]).title,'Projeto manual explícito');
 assert.equal(businesses(person).length,2);
});

test('customer classification preserves saved future names and exact historical sources without creating a portfolio',()=>{
 const unselected=contact({preferred:'Carteira com nome escolhido'}),past=business(unselected,'Histórico sem seleção');
 const first=classifyContact(1,1,unselected.id,'customer');
 assert.equal(first.lifecycle.customer_deal_id,null);assert.equal(businesses(unselected).length,1);assert.equal(JSON.parse(get('SELECT custom_fields FROM contacts WHERE id=?',[unselected.id]).custom_fields).preferred_deal_title,'Carteira com nome escolhido');
 assert.equal(get('SELECT title,commercial_excluded FROM deals WHERE id=?',[past]).title,'Histórico sem seleção');assert.equal(get('SELECT commercial_excluded FROM deals WHERE id=?',[past]).commercial_excluded,1);
 const selected=contact({preferred:'Não substituir o negócio escolhido'}),source=business(selected,'Venda exata selecionada'),latest=business(selected,'Outro negócio mais recente');
 const before=all('SELECT id,title,value_cents,owner_id,source_deal_id FROM deals WHERE contact_id=? ORDER BY id',[selected.id]),result=classifyContact(1,1,selected.id,'customer',{sourceDealId:source});
 assert.equal(result.lifecycle.customer_deal_id,null);assert.deepEqual(all('SELECT id,title,value_cents,owner_id,source_deal_id FROM deals WHERE contact_id=? ORDER BY id',[selected.id]),before);assert.equal(get('SELECT COUNT(*) n FROM approved_deals WHERE contact_id=?',[selected.id]).n,0);assert.equal(get('SELECT COUNT(*) n FROM contact_customer_portfolio WHERE contact_id=?',[selected.id]).n,0);
 assert.equal(get('SELECT title FROM deals WHERE id=?',[latest]).title,'Outro negócio mais recente');
 assert.equal(get('SELECT title FROM deals WHERE id=?',[source]).title,'Venda exata selecionada');
 classifyContact(1,1,selected.id,'customer',{sourceDealId:source});assert.equal(businesses(selected).length,2);assert.equal(JSON.parse(get('SELECT custom_fields FROM contacts WHERE id=?',[selected.id]).custom_fields).preferred_deal_title,'Não substituir o negócio escolhido');
});

test('customers without a name preference retain history and create a WhatsApp-named business only after later Lead selection',async()=>{
 const prior=contact(),old=business(prior,'Título histórico preservado');
 const result=classifyContact(1,1,prior.id,'customer');
 assert.equal(result.lifecycle.customer_deal_id,null);assert.equal(businesses(prior).length,1);assert.equal(get('SELECT commercial_excluded FROM deals WHERE id=?',[old]).commercial_excluded,1);
 assert.equal(get('SELECT title FROM deals WHERE id=?',[old]).title,'Título histórico preservado');
 const fresh=contact({name:'CRM secundário',profile:'Pessoa no WhatsApp'}),created=classifyContact(1,1,fresh.id,'customer');
 assert.equal(created.lifecycle.customer_deal_id,null);assert.equal(businesses(fresh).length,0);await receive(fresh,'Perfil atualizado do cliente');assert.equal(businesses(fresh).length,0);assert.equal(get('SELECT whatsapp_profile_name FROM contacts WHERE id=?',[fresh.id]).whatsapp_profile_name,'Perfil atualizado do cliente');
 classifyContact(1,1,fresh.id,'lead');assert.equal(businesses(fresh).length,0);await receive(fresh,'Pessoa no WhatsApp');assert.equal(businesses(fresh).length,1);assert.equal(businesses(fresh)[0].title,'Pessoa no WhatsApp');await receive(fresh,'Outro perfil depois da criação');assert.equal(businesses(fresh).length,1);assert.equal(businesses(fresh)[0].title,'Pessoa no WhatsApp');
});

test('automatic names remain tenant scoped even when companies share a phone number',async()=>{
 const companyId=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Business naming tenant','business-naming-tenant')").lastInsertRowid);
 const local=contact({phone:'+5561987099999',preferred:'Empresa local'}),foreign=contact({companyId,phone:local.phone,preferred:'Empresa independente'});
 await receive(foreign,'Perfil compartilhado');
 assert.equal(businesses(local).length,0);assert.equal(businesses(foreign)[0].title,'Empresa independente');
 await receive(local,'Outro perfil local');
 assert.equal(businesses(local)[0].title,'Empresa local');assert.equal(businesses(foreign)[0].title,'Empresa independente');
});

test('agent-only creation uses the same default and leaves existing custom business names unchanged',async()=>{
 run("UPDATE company_agent_config SET enabled=1,autonomy_level=2,confidence_threshold=.5,followup_rules=? WHERE company_id=1",[JSON.stringify({enabled:false})]);
 try{
  for(const preferred of [undefined,'Nome salvo para criação pelo agente']){
   const person=contact({name:'Nome secundário do CRM',profile:'Nome do WhatsApp para o agente',preferred});
   const conversationId=Number(run("INSERT INTO conversations(contact_id,mode,customer_window_until) VALUES(?,'autopilot',?)",[person.id,new Date(Date.now()+3600000).toISOString()]).lastInsertRowid);
   const inbound=()=>Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES(?,'inbound','contact','Como funciona o produto?','received')",[conversationId]).lastInsertRowid);
   const result=await processInboundMessage(conversationId,inbound());assert.equal(result.status,'completed');
   assert.equal(businesses(person).length,1);const deal=businesses(person)[0];assert.equal(deal.title,preferred||'Nome do WhatsApp para o agente');
   run('UPDATE deals SET title=? WHERE id=?',['Título próprio depois da criação',deal.id]);
   await processInboundMessage(conversationId,inbound());assert.equal(businesses(person).length,1);assert.equal(businesses(person)[0].title,'Título próprio depois da criação');
  }
 }finally{run('UPDATE company_agent_config SET enabled=0,autonomy_level=0 WHERE company_id=1');}
});
