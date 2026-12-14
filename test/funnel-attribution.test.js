import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root=mkdtempSync(join(tmpdir(),'funnel-attribution-'));
process.env.DATABASE_PATH=join(root,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
run("INSERT OR IGNORE INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(1,1,'owner',1),(1,2,'agent',1)");
const {routeApi,processWebhook}=await import('../src/api.js');
const {leadSources,sourceByCode,editLeadSources}=await import('../src/lead-sources.js');
const {inferLeadSource,trackingParameters,trackingDestination,captureLeadEvidence,saveTrackingLink,trackingLinks}=await import('../src/lead-tracking.js');
const {messageSignature,saveMessageSignature,availableAttendants,appendHumanSignature}=await import('../src/team-routing.js');
const {dealPersonName}=await import('../public/assets/deal-lead-fields.js');
const ctx={user:{id:1,role:'admin',companyRole:'owner',isMaster:true,companyId:1}};
const api=(method,path,body={},context=ctx)=>routeApi({method},null,new URL('http://fixture'+path),body,context);
const other=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Other attribution','other-attribution','active')").lastInsertRowid);ensureCompanyPipelines(other);
const foreign={user:{...ctx.user,companyId:other}};
const contact=(companyId=1,name='Pessoa WhatsApp')=>Number(run('INSERT INTO contacts(company_id,phone,name,source) VALUES(?,?,?,?)',[companyId,`manual:${companyId}:${Math.random()}`,name,'whatsapp']).lastInsertRowid);
const makeDeal=async(companyId=1)=>{const context=companyId===1?ctx:foreign,board=await api('GET','/api/pipeline',{},context);return api('POST','/api/deals',{title:'Contato · WhatsApp',contact_id:contact(companyId),stage_id:board.stages[0].id},context);};
after(()=>{db.close();rmSync(root,{recursive:true,force:true});});

test('new manual business has no attendant; lead fields validate atomically and stay tenant scoped',async()=>{
 const deal=await makeDeal(),source=sourceByCode(1,'instagram'),outsider=sourceByCode(other,'site');assert.equal(deal.owner_id,null);
 await api('PATCH',`/api/deals/${deal.id}`,{lead_source_id:source.id,lead_temperature:'hot'});
 await assert.rejects(()=>api('PATCH',`/api/deals/${deal.id}`,{lead_source_id:sourceByCode(1,'site').id,lead_temperature:'invalid'}),/intenção/);
 assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[deal.id]).lead_source_id,source.id);
 await assert.rejects(()=>api('PATCH',`/api/deals/${deal.id}`,{lead_source_id:outsider.id}),/origem/);
 await assert.rejects(()=>api('PATCH',`/api/deals/${deal.id}`,{lead_temperature:'cold'},foreign),e=>e.statusCode===404);
 const count=get('SELECT COUNT(*) AS n FROM deals').n;
 await assert.rejects(()=>api('POST','/api/deals',{title:'Invalid new deal',stage_id:deal.stage_id,contact:{name:'Should not be inserted'},lead_source_id:outsider.id}),/origem/);assert.equal(get('SELECT COUNT(*) AS n FROM deals').n,count);
 const attendants=availableAttendants(1);assert.ok(attendants.length);await api('PATCH',`/api/deals/${deal.id}`,{owner_id:attendants[0].id});await api('PATCH',`/api/deals/${deal.id}`,{owner_id:null});assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[deal.id]).owner_id,null);
 assert.equal(dealPersonName({...deal,whatsapp_profile_name:'Nome do WhatsApp'}),'Nome do WhatsApp');assert.equal(dealPersonName({contact_name:'Nome · WhatsApp'}),'Nome');assert.equal(dealPersonName({whatsapp_profile_name:'~',contact_name:'Maria'}),'Maria');
});

test('catalog supports ordering, custom symbols/colors, history and granular permissions',async()=>{
 const custom=await api('POST','/api/lead-sources',{name:'Parceiro especial',icon:'star',color:'#fa8822'});assert.equal(custom.company_id,1);
 const updated=await api('PATCH',`/api/lead-sources/${custom.id}`,{name:'Parcerias',icon:'flag',color:'#123abc'});assert.equal(updated.icon,'flag');
 const ids=leadSources(1).map(s=>s.id).reverse();await api('PUT','/api/lead-sources/order',{ids});assert.deepEqual(leadSources(1).map(s=>s.id),ids);
 await assert.rejects(()=>api('PUT','/api/lead-sources/order',{ids:ids.slice(1)}),/lista/);
 await assert.rejects(()=>api('DELETE',`/api/lead-sources/${custom.id}`,{},foreign),e=>e.statusCode===404);
 const deal=await makeDeal();await api('PATCH',`/api/deals/${deal.id}`,{lead_source_id:custom.id});await api('DELETE',`/api/lead-sources/${custom.id}`);assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[deal.id]).lead_source_id,custom.id);
 await api('PATCH',`/api/deals/${deal.id}`,{lead_source_id:custom.id,lead_temperature:'cold'});const unassigned=await makeDeal();await assert.rejects(()=>api('PATCH',`/api/deals/${unassigned.id}`,{lead_source_id:custom.id}),/origem/);
 const restored=await api('POST','/api/lead-sources',{name:'Parcerias',icon:'flag',color:'#123abc'});assert.equal(restored.id,custom.id);
 const agent={user:{id:2,role:'agent',companyRole:'agent',companyId:1}};await assert.rejects(()=>api('DELETE',`/api/lead-sources/${custom.id}`,{},agent),e=>e.statusCode===403);await assert.rejects(()=>api('GET','/api/lead-tracking/links',{},agent),e=>e.statusCode===403);
});

test('tracking keeps actual evidence, first origin, campaign and manual corrections without crossing companies',async()=>{
 assert.equal(inferLeadSource({gclid:'click'}),'google_ads');assert.equal(inferLeadSource({utm_source:'instagram',utm_medium:'paid_social'}),'meta_ads');assert.equal(inferLeadSource({utm_source:'instagram'}),'instagram');assert.equal(inferLeadSource({referrer:'https://www.google.com/search?q=private'}),'google');assert.equal(inferLeadSource({fbclid:'organic-click'}),null);
 assert.deepEqual(trackingParameters({landing:'javascript:alert(1)',email:'private',referrer:'https://google.com/search?q=private'}),{referrer:'https://google.com/search'});
 const link=saveTrackingLink(1,{name:'Website',source_id:sourceByCode(1,'site').id,phone:'5511999999999',allowed_host:'example.com',message:'Olá',campaign:'Base campaign'});
 const target=new URL(trackingDestination(link.token,{landing:'https://example.com/product',utm_source:'google',utm_medium:'cpc',utm_campaign:'Search'}).url);assert.equal(target.hostname,'wa.me');const text=target.searchParams.get('text');assert.match(text,/\[ATV:[a-f0-9]{24}\]/);
 const deal=await makeDeal(),evidence=captureLeadEvidence({companyId:1,contactId:deal.contact_id,dealId:deal.id,content:text,messageId:'msg-tracked'});assert.equal(evidence.source_id,sourceByCode(1,'google_ads').id);assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[deal.id]).lead_source_id,evidence.source_id);
 const attribution=get('SELECT metadata,campaign FROM contact_attribution_events WHERE id=?',[evidence.id]);assert.equal(attribution.campaign,'Search');assert.equal(JSON.parse(attribution.metadata).evidence,'tracked_link');assert.equal(trackingLinks(1).find(x=>x.token===link.token).contacts,1);
 assert.equal(captureLeadEvidence({companyId:1,contactId:deal.contact_id,content:text,messageId:'msg-tracked'}),null);
 assert.equal(captureLeadEvidence({companyId:other,contactId:contact(other),content:text}),null);assert.equal(captureLeadEvidence({companyId:1,contactId:contact(),content:text}),null);
 const next=captureLeadEvidence({companyId:1,contactId:deal.contact_id,referral:{source_type:'ad',source_id:'ad-123',ctwa_clid:'click-meta'},messageId:'msg-meta'});assert.equal(next.source_id,sourceByCode(1,'meta_ads').id);assert.equal(get('SELECT event_type FROM contact_attribution_events WHERE id=?',[next.id]).event_type,'touch');assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[deal.id]).lead_source_id,evidence.source_id);
 const manual=await makeDeal();await api('PATCH',`/api/deals/${manual.id}`,{lead_source_id:sourceByCode(1,'indicacao').id});captureLeadEvidence({companyId:1,contactId:manual.contact_id,referral:{source_type:'ad',source_id:'ad-456'},messageId:'msg-manual'});assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[manual.id]).lead_source_id,sourceByCode(1,'indicacao').id);
 assert.throws(()=>trackingDestination(link.token,{landing:'https://evil-example.com'}),e=>e.statusCode===403);assert.throws(()=>trackingDestination('z'.repeat(32)),e=>e.statusCode===404);
 const fallback=new URL(trackingDestination(link.token,{}, {record:false}).url);assert.equal(fallback.searchParams.get('text'),'Olá');
});

test('configured outcomes create exactly one open business at the chosen stage and preserve original result',async()=>{
 const pipeline=await api('POST','/api/pipelines',{name:'Automation source',stages:['Entrada']}),target=await api('POST','/api/pipelines',{name:'Automation destination',stages:['Etapa A','Etapa B']}),board=await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`),destination=await api('GET',`/api/pipeline?pipeline_id=${target.id}`),stageId=destination.stages[1].id;
 run("UPDATE pipelines SET kind='customers' WHERE id=?",[target.id]);const editor=await api('GET',`/api/pipelines/${pipeline.id}/editor`);assert.equal(editor.stages.filter(s=>s.pipeline_id===pipeline.id).length,1);
 const lossStage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=1 AND p.kind='sales' ORDER BY s.local_position LIMIT 1").id;await api('PUT',`/api/pipelines/${pipeline.id}/stages`,{stages:[{id:board.stages[0].id,name:'Entrada'},{id:null,name:'Proposta',trigger_phrases:['enviar proposta']}],automations:{won_stage_id:stageId,lost_stage_id:lossStage}});
 assert.equal((await api('GET',`/api/pipelines/${pipeline.id}/editor`)).stages.filter(s=>s.pipeline_id===pipeline.id).length,2);
 for(const status of ['won','lost']){const deal=await api('POST','/api/deals',{title:status,stage_id:board.stages[0].id,contact_id:contact(),lead_source_id:sourceByCode(1,'site').id,lead_temperature:'hot'}),body=status==='won'?{status}:{status,lost_reason:'Preço',recovery_strategy:'arquivar'};await api('PATCH',`/api/deals/${deal.id}`,body);await api('PATCH',`/api/deals/${deal.id}`,body);
  assert.equal(get('SELECT stage_id,status FROM deals WHERE id=?',[deal.id]).status,status);assert.equal(get('SELECT stage_id FROM deals WHERE id=?',[deal.id]).stage_id,board.stages[0].id);
  const followups=all('SELECT * FROM deals WHERE source_deal_id=?',[deal.id]);assert.equal(followups.length,1);assert.equal(followups[0].stage_id,status==='won'?stageId:lossStage);assert.equal(followups[0].status,'open');assert.equal(followups[0].lead_temperature,'hot');assert.equal(followups[0].lead_source_id,sourceByCode(1,'site').id);
 }
 await assert.rejects(()=>api('GET',`/api/pipelines/${pipeline.id}/editor`,{},foreign),e=>e.statusCode===404);
});

test('official incoming WhatsApp captures its profile, native referral and stays unassigned until attendant selection',async()=>{
 await api('PUT','/api/meta/config',{access_token:'fixture-token',phone_number_id:'777777777',business_account_id:'888888888',app_secret:'fixture',verify_token:'fixture',api_version:'v23.0'});await api('PUT','/api/agent/config',{autonomy_level:0});
 const payload={object:'whatsapp_business_account',entry:[{id:'888888888',changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:'777777777'},contacts:[{profile:{name:'Camila ✨'},wa_id:'5511981234567'}],messages:[{from:'5511981234567',id:'tracking-native-message',timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:'Olá!'},referral:{source_type:'ad',source_id:'ad-official',source_url:'https://facebook.com/ad/123'}}]}}]}]};
 await processWebhook(payload,{deferAgent:true});const person=get("SELECT * FROM contacts WHERE whatsapp_id='5511981234567' AND company_id=1"),deal=get('SELECT * FROM deals WHERE contact_id=?',[person.id]),conversation=get('SELECT * FROM conversations WHERE contact_id=?',[person.id]);assert.equal(person.whatsapp_profile_name,'Camila ✨');assert.equal(deal.owner_id,null);assert.equal(conversation.assigned_to,null);assert.equal(deal.lead_source_id,sourceByCode(1,'meta_ads').id);
 assert.deepEqual(messageSignature(1,1),{enabled:false,name:'',attendant_id:null});const attendant=availableAttendants(1)[0];saveMessageSignature(1,1,{enabled:true,attendant_id:attendant.id,conversation_id:conversation.id});assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[deal.id]).owner_id,attendant.id);assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[conversation.id]).assigned_to,attendant.id);assert.equal(messageSignature(1,1,conversation.id).name,attendant.name);assert.equal(messageSignature(1,1).attendant_id,null);const separate=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact()]).lastInsertRowid);assert.equal(messageSignature(1,1,separate).attendant_id,null);assert.equal(appendHumanSignature(1,1,'Olá',separate),'Olá');assert.equal(appendHumanSignature(1,1,'Olá',conversation.id),`*${attendant.name}:*\n\nOlá`);
 assert.throws(()=>saveMessageSignature(1,1,{enabled:true,name:'Arbitrary name'}),/atendente ativo/);await assert.rejects(()=>api('PATCH',`/api/conversations/${conversation.id}`,{assigned_to:99999}),/responsável ativo/);
 await processWebhook(payload,{deferAgent:true});assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[person.id]).n,1);
});

 test('Insights separates configurable deal channels even when both contacts use WhatsApp',async()=>{const a=await makeDeal(),b=await makeDeal();await api('PATCH',`/api/deals/${a.id}`,{lead_source_id:sourceByCode(1,'google').id});await api('PATCH',`/api/deals/${b.id}`,{lead_source_id:sourceByCode(1,'instagram').id});const end=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),insights=await api('GET',`/api/insights/dashboard?start=${end}&end=${end}`);assert.ok(insights.sources.some(s=>s.source==='Google orgânico'));assert.ok(insights.sources.some(s=>s.source==='Instagram'));});
