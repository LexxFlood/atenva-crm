import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {contactName,hasManualContactName} from '../public/assets/contact-name.js';

const folder=mkdtempSync(join(tmpdir(),'atenva-contact-details-sync-'));
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|AI_|WHATSAPP_)/.test(key))delete process.env[key];
delete process.env.VERCEL_OIDC_TOKEN;
Object.assign(process.env,{DATABASE_PATH:join(folder,'fixture.sqlite'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi,processWebhook}=await import('../src/api.js');
const {defaultDealTitle}=await import('../src/deal-title.js');
run('UPDATE company_agent_config SET enabled=0,autonomy_level=0');
const context={user:{id:1,role:'admin',companyId:1}},api=(method,path,body={},ctx=context)=>routeApi({method,headers:{}},null,new URL('http://fixture'+path),body,ctx);
const originalFetch=globalThis.fetch;globalThis.fetch=()=>{throw Error('No external provider may be called by identity sync fixtures');};
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function fixture(company=1,{phone,name='Nome anterior do CRM',profile='Perfil real do WhatsApp'}={}){
 ensureCompanyPipelines(company);const number=++serial,fields={commercial:{need:{value:'Necessidade validada'}},tracking_context:{gclid:'synthetic-click-'+number},social:'site anterior'};
 const id=Number(run("INSERT INTO contacts(company_id,name,whatsapp_profile_name,phone,email,custom_fields,commercial_type,consent_status) VALUES(?,?,?,?,?,?,'lead','granted')",[company,name,profile,phone||`+5511987${String(number).padStart(6,'0')}`,'anterior@example.test',JSON.stringify(fields)]).lastInsertRowid);
 const stage=get("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' AND s.is_closed=0 ORDER BY p.is_default DESC,s.local_position,s.id LIMIT 1",[company]);
 const deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,status) VALUES(?,?,'Projeto comercial independente','open')",[id,stage.id]).lastInsertRowid),second=Number(run("INSERT INTO deals(contact_id,stage_id,title,status) VALUES(?,?,'Outro contrato distinto','open')",[id,stage.id]).lastInsertRowid);
 const conversations=[1,2].map(()=>Number(run("INSERT INTO conversations(contact_id,mode,status) VALUES(?,'human','open')",[id]).lastInsertRowid));
 return {id,deal,second,conversations,stage,fields,company};
}

test('editing the person through a business immediately projects the same shared details across company views',async()=>{
 const f=fixture(),name='Marina Identidade Compartilhada',contact={name,email:'MARINA@EXAMPLE.TEST',phone:'+55 (11) 98766-5544',company:'Organização da Marina',segment:'Serviços',location:'São Paulo',notes:'Preferência registrada pela equipe.',custom_fields:{social:'https://marina.example.test',objective:'Avaliar a proposta completa'}};
 const saved=await api('PATCH',`/api/deals/${f.deal}`,{title:'Venda do projeto Aurora',contact});
 assert.equal(saved.contact_name,name);assert.equal(saved.contact_display_name,name);assert.equal(saved.whatsapp_profile_name,'Perfil real do WhatsApp');assert.equal(saved.title,'Venda do projeto Aurora');
 const raw=get('SELECT * FROM contacts WHERE id=?',[f.id]),custom=JSON.parse(raw.custom_fields);assert.equal(raw.name,name);assert.equal(raw.email,'marina@example.test');assert.equal(raw.phone,'+5511987665544');assert.equal(raw.company,contact.company);assert.equal(raw.location,contact.location);assert.equal(raw.notes,contact.notes);assert.equal(custom.contact_name_manual,true);assert.deepEqual(custom.commercial,f.fields.commercial);assert.deepEqual(custom.tracking_context,f.fields.tracking_context);assert.equal(custom.objective,contact.custom_fields.objective);
 assert.equal(get('SELECT title FROM deals WHERE id=?',[f.second]).title,'Outro contrato distinto');
 const record=await api('GET',`/api/contacts/${f.id}`),page=await api('GET',`/api/contacts/page?q=${encodeURIComponent(name)}`),legacy=(await api('GET','/api/contacts')).find(row=>row.id===f.id);
 for(const row of [record,page.items.find(row=>row.id===f.id),legacy]){assert.ok(row);assert.equal(row.display_name,name);assert.equal(row.email,raw.email);assert.equal(row.phone,raw.phone);assert.equal(row.company,contact.company);assert.equal(row.organization_id,raw.organization_id);assert.equal(contactName(row),name);}
 const conversations=await api('GET','/api/conversations');for(const id of f.conversations){const row=conversations.find(item=>item.id===id);assert.equal(row.display_name,name);assert.equal(row.email,raw.email);assert.equal(row.phone,raw.phone);assert.equal(row.company,contact.company);assert.equal(contactName(row),name);assert.equal((await api('GET',`/api/conversations/${id}?message_limit=1`)).display_name,name);}
 const updates=await api('GET',`/api/inbox/updates?conversation_id=${f.conversations[0]}&after_id=0`);assert.equal(updates.conversation.display_name,name);
 const pipeline=await api('GET',`/api/pipeline?pipeline_id=${f.stage.pipeline_id}`);for(const id of [f.deal,f.second]){const row=pipeline.deals.find(item=>item.id===id);assert.equal(row.contact_display_name,name);assert.equal(row.email,raw.email);assert.equal((await api('GET',`/api/deals/${id}`)).contact_display_name,name);}
 const search=(await api('GET',`/api/search?q=${encodeURIComponent(name)}`)).results;assert.equal(search.find(row=>row.type==='contact'&&row.id===f.id).display_name,name);for(const id of [f.deal,f.second])assert.equal(search.find(row=>row.type==='deal'&&row.id===id).contact_display_name,name);
 const reports=await api('GET','/api/insights/dashboard');for(const id of [f.deal,f.second])assert.equal(reports.tracking.deals.find(row=>row.id===id).contact_display_name,name);
});

test('WhatsApp profile refreshes stay truthful without undoing an explicitly edited CRM identity',async()=>{
 const f=fixture();await api('PATCH',`/api/contacts/${f.id}`,{name:'Nome manual persistente'});const phone=get('SELECT phone FROM contacts WHERE id=?',[f.id]).phone,digits=phone.replace(/\D/g,'');
 await processWebhook({object:'whatsapp_business_account',entry:[{id:'synthetic-business',changes:[{field:'messages',value:{metadata:{phone_number_id:'synthetic-number'},contacts:[{profile:{name:'Novo perfil real do provedor'},wa_id:digits}],messages:[{from:digits,id:'identity-sync-provider-1',type:'text',timestamp:String(Math.floor(Date.now()/1000)),text:{body:'Olá, retomei o contato.'}}]}}]}]},{deferAgent:true,resolveCompany:()=>1});
 const raw=get('SELECT * FROM contacts WHERE id=?',[f.id]);assert.equal(raw.name,'Nome manual persistente');assert.equal(raw.whatsapp_profile_name,'Novo perfil real do provedor');assert.equal(hasManualContactName(raw),true);assert.equal(defaultDealTitle(raw),'Nome manual persistente');
 const conversation=await api('GET',`/api/conversations/${f.conversations[0]}?message_limit=1`);assert.equal(conversation.display_name,'Nome manual persistente');assert.equal(conversation.whatsapp_profile_name,'Novo perfil real do provedor');assert.equal(contactName(conversation),'Nome manual persistente');
 assert.equal(get('SELECT title FROM deals WHERE id=?',[f.deal]).title,'Projeto comercial independente');
});

test('unchanged name fields do not turn an unrelated form save into a manual identity override',async()=>{
 const f=fixture();await api('PATCH',`/api/deals/${f.deal}`,{contact:{name:'Nome anterior do CRM',email:'novo@example.test'}});
 const raw=get('SELECT * FROM contacts WHERE id=?',[f.id]);assert.equal(hasManualContactName(raw),false);assert.equal((await api('GET',`/api/deals/${f.deal}`)).contact_display_name,'Perfil real do WhatsApp');
 await api('PATCH',`/api/contacts/${f.id}`,{name:'Nome escolhido pela pessoa'});await api('PATCH',`/api/deals/${f.deal}`,{contact:{custom_fields:{contact_name_manual:false,tracking_context:{gclid:'forged'},social:'https://novo.example.test'}}});
 const custom=JSON.parse(get('SELECT custom_fields FROM contacts WHERE id=?',[f.id]).custom_fields);assert.equal(custom.contact_name_manual,true);assert.deepEqual(custom.tracking_context,f.fields.tracking_context);assert.equal(custom.social,'https://novo.example.test');
});

test('identity edits are atomic, validated, and isolated even when companies share the same phone',async()=>{
 const f=fixture(),foreignCompany=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Identidade externa','identity-sync-other','active')").lastInsertRowid),raw=get('SELECT * FROM contacts WHERE id=?',[f.id]),foreign=fixture(foreignCompany,{phone:raw.phone,name:'Identidade externa preservada'}),foreignBefore=get('SELECT * FROM contacts WHERE id=?',[foreign.id]);
 const otherContext={user:{...context.user,companyId:foreignCompany}};
 await assert.rejects(()=>api('PATCH',`/api/deals/${f.deal}`,{contact:{name:'Não deve alterar'}},otherContext),error=>error.statusCode===404);await assert.rejects(()=>api('PATCH',`/api/contacts/${f.id}`,{name:'Não deve alterar'},otherContext),error=>error.statusCode===404);
 await api('PATCH',`/api/deals/${f.deal}`,{contact:{name:'Somente a identidade local'}});assert.deepEqual(get('SELECT * FROM contacts WHERE id=?',[foreign.id]),foreignBefore);
 const current=get('SELECT * FROM contacts WHERE id=?',[f.id]),deal=get('SELECT * FROM deals WHERE id=?',[f.deal]);
 for(const contact of [{email:'invalid email',company:'Não criar organização'},{phone:'123',name:'Não gravar nome'},{custom_fields:[]},{company:'Não criar organização',email:'invalid'}]){
  await assert.rejects(()=>api('PATCH',`/api/deals/${f.deal}`,{title:'Não gravar título',contact}),error=>error.statusCode===400);assert.deepEqual(get('SELECT * FROM contacts WHERE id=?',[f.id]),current);assert.deepEqual(get('SELECT * FROM deals WHERE id=?',[f.deal]),deal);assert.equal(get("SELECT id FROM organizations WHERE name='Não criar organização'"),undefined);
 }
 await assert.rejects(()=>api('PATCH',`/api/contacts/${f.id}`,{organization_id:foreignBefore.organization_id||999999}),error=>error.statusCode===404);
 const duplicate=fixture();await assert.rejects(()=>api('PATCH',`/api/contacts/${f.id}`,{phone:get('SELECT phone FROM contacts WHERE id=?',[duplicate.id]).phone}),error=>error.statusCode===409);
 assert.deepEqual(get('SELECT * FROM contacts WHERE id=?',[f.id]),current);
});

test('shared name resolution handles malformed legacy fields and preserves Instagram identity',()=>{
 assert.equal(contactName({name:'Nome CRM',whatsapp_profile_name:'Perfil WA'}),'Perfil WA');assert.equal(contactName({name:'Nome CRM',whatsapp_profile_name:'Perfil WA',custom_fields:'not-json'}),'Perfil WA');
 assert.equal(contactName({contact_name:'Nome manual',whatsapp_profile_name:'Perfil WA',custom_fields:JSON.stringify({contact_name_manual:true})}),'Nome manual');assert.equal(contactName({name:'Instagram',whatsapp_profile_name:'Perfil WA',channel:'instagram'}),'Instagram');assert.equal(contactName({name:'~',phone:'+5511999990000'}),'+5511999990000');
});
