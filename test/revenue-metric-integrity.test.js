import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const folder=mkdtempSync(join(tmpdir(),'revenue-metrics-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {revenueAnalytics}=await import('../src/revenue-analytics.js');
const {recordRevenueJourney,insertRevenueAttribution}=await import('../src/revenue-ledger.js');
const {responseTrend}=await import('../src/dashboard-customization.js');
const {sourceByCode}=await import('../src/lead-sources.js');
const {saveTrackingLink}=await import('../src/lead-tracking.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
const time=day=>`2026-11-${String(day).padStart(2,'0')}T12:00:00Z`;
const report=company=>revenueAnalytics(company,new URL('http://fixture?start=2026-11-01&end=2026-11-30'));
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",['Metric integrity',randomUUID()]).lastInsertRowid);
 ensureCompanyPipelines(company);
 const pipeline=Number(run("INSERT INTO pipelines(company_id,name,kind) VALUES(?,?,'sales')",[company,randomUUID()]).lastInsertRowid);
 const position=get('SELECT MAX(position) AS value FROM pipeline_stages').value+1;
 const stages=[0,1].map(index=>Number(run('INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,?,?,?,?,?)',[company,pipeline,randomUUID(),'Stage '+index,position+index,index,'#246044']).lastInsertRowid));
 return {company,pipeline,stages};
}
function person(f,{owner=null,contactId=null,conversationId=null,conversation=false}={}){
 const contact=Number(run("INSERT INTO contacts(id,company_id,name,phone,commercial_type,created_at) VALUES(?,?,?,?,'lead',?)",[contactId,f.company,randomUUID(),'fixture:'+randomUUID(),time(2)]).lastInsertRowid);
 const deal=Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,created_at) VALUES(?,?,?,?,'open',?)",[contact,f.stages[1],owner,randomUUID(),time(2)]).lastInsertRowid);
 const cv=conversation?Number(run('INSERT INTO conversations(id,contact_id,assigned_to,created_at) VALUES(?,?,?,?)',[conversationId,contact,owner,time(2)]).lastInsertRowid):null;
 const event=(name,day,stage=f.stages[1],extra={})=>recordRevenueJourney({companyId:f.company,contactId:contact,conversationId:cv,dealId:deal,stageId:stage,eventName:name,dedupKey:randomUUID(),occurredAt:time(day),...extra});
 return {contact,deal,cv,event};
}

test('journey counts do not merge a conversation with an unrelated contact sharing its numeric id',()=>{
 const f=fixture(),sharedId=Math.max(get('SELECT MAX(id) AS value FROM contacts').value,get('SELECT MAX(id) AS value FROM conversations').value)+100;
 const a=person(f,{conversation:true,conversationId:sharedId}),b=person(f,{contactId:sharedId});
 a.event('qualified_lead',3);b.event('qualified_lead',3);a.event('proposal',4);b.event('proposal',4);
 const result=report(f.company);
 assert.equal(result.overview.qualified_leads,2);
 assert.equal(result.overview.proposals,2);
 assert.equal(result.sources.reduce((sum,row)=>sum+row.qualified_leads,0),2);
 // Duplicate evidence for an existing journey still represents one conversion.
 a.event('qualified_lead',5);b.event('proposal',5);
 assert.equal(report(f.company).overview.qualified_leads,2);assert.equal(report(f.company).overview.proposals,2);
});

test('time in the current stage starts at the last actual entry, not a later same-stage qualification',()=>{
 const f=fixture(),p=person(f);
 p.event('stage_changed',3,f.stages[0]);p.event('stage_changed',4);p.event('proposal',8);
 const duration=day=>(get("SELECT (julianday('now')-julianday(?))*86400 AS seconds",[time(day)]).seconds);
 assert.ok(Math.abs(report(f.company).stages.find(stage=>stage.id===f.stages[1]).seconds_in_current_stage-duration(4))<2);
 p.event('stage_changed',9,f.stages[0]);p.event('stage_changed',10);p.event('qualified_lead',12);
 const result=report(f.company);
 assert.ok(Math.abs(result.stages.find(stage=>stage.id===f.stages[1]).seconds_in_current_stage-duration(10))<2);
 assert.equal(result.stage_history.find(stage=>stage.id===f.stages[1]).visits,2);
});

test('team aggregates preserve totals without disclosing users from another organization',()=>{
 const f=fixture(),other=fixture();
 const foreign=Number(run('INSERT INTO users(name,email) VALUES(?,?)',['Foreign private name',randomUUID()+'@fixture.invalid']).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[other.company,foreign]);
 const p=person(f,{owner:foreign,conversation:true});
 p.event('sale',5,f.stages[1],{valueCents:12345,currency:'BRL',transactionId:randomUUID()});
 const result=report(f.company);
 assert.equal(result.overview.revenue_cents,12345);
 assert.equal(result.team.reduce((sum,row)=>sum+(row.revenue_cents||0),0),12345);
 assert.equal(result.team.reduce((sum,row)=>sum+row.conversations,0),1);
 assert.ok(result.team.every(row=>row.name!=='Foreign private name'));
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[f.company,foreign]);
 assert.equal(report(f.company).team.find(row=>row.assigned_to===foreign).name,'Foreign private name');
});

test('a genuine sale retains its original acquisition conversation after customer conversion without importing service conversations',()=>{
 const f=fixture(),p=person(f,{conversation:true}),other=person(f,{conversation:true});
 p.event('qualified_lead',3,f.stages[0]);p.event('proposal',4);
 const event=p.event('sale',5,f.stages[1],{valueCents:12345,currency:'BRL',transactionId:randomUUID()});
 const selected=pipeline=>revenueAnalytics(f.company,new URL(`http://fixture?start=2026-11-01&end=2026-11-30&pipeline=${pipeline}`));
 const before=selected(f.pipeline);
 assert.equal(before.overview.conversations,2);assert.equal(before.overview.conversion_rate,50);
 const financialBefore=get('SELECT * FROM revenue_journey_events WHERE id=?',[event.id]);
 run("UPDATE contacts SET commercial_type='customer' WHERE id=?",[p.contact]);
 const customerStage=get("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines pipeline ON pipeline.id=s.pipeline_id WHERE s.company_id=? AND pipeline.company_id=? AND pipeline.kind='customers' ORDER BY s.id LIMIT 1",[f.company,f.company]);
 const serviceDeal=Number(run("INSERT INTO deals(contact_id,stage_id,title,status,created_at) VALUES(?,?,'Customer service','open',?)",[p.contact,customerStage.id,time(6)]).lastInsertRowid);
 const serviceConversation=Number(run('INSERT INTO conversations(contact_id,created_at) VALUES(?,?)',[p.contact,time(6)]).lastInsertRowid);
 for(const conversation of [p.cv,serviceConversation])run('INSERT INTO workflow_conversation_deals(company_id,conversation_id,deal_id,is_primary) VALUES(?,?,?,1)',[f.company,conversation,serviceDeal]);
 const link=saveTrackingLink(f.company,{name:'Cohort evidence',source_id:sourceByCode(f.company,'site').id,phone:'5511999999999'});
 for(const [contact,conversation] of [[p.contact,p.cv],[other.contact,other.cv],[p.contact,serviceConversation]])run('INSERT INTO attribution_sessions(token,company_id,link_token,identifiers,created_at,expires_at,contact_id,conversation_id) VALUES(?,?,?,?,?,?,?,?)',[randomUUID(),f.company,link.token,'{}',time(2),'2027-01-01',contact,conversation]);
 const result=selected(f.pipeline);
 assert.equal(result.overview.conversations,2);assert.equal(result.overview.conversion_rate,50);
 assert.equal(result.overview.qualified_leads,1);assert.equal(result.overview.proposals,1);
 assert.equal(result.sources.reduce((sum,row)=>sum+row.qualified_leads,0),1);
 assert.deepEqual(result.stage_history.map(stage=>stage.id).sort((a,b)=>a-b),[...f.stages].sort((a,b)=>a-b));
 assert.equal(result.sources.reduce((sum,row)=>sum+(row.conversations||0),0),2);
 assert.equal(result.dimensions.campaign.reduce((sum,row)=>sum+(row.conversations||0),0),2);
 assert.equal(result.team.reduce((sum,row)=>sum+row.conversations,0),2);
 assert.equal(result.quality.sessions,2);assert.equal(report(f.company).quality.sessions,2);
 assert.deepEqual(result.untracked.map(row=>row.id).sort((a,b)=>a-b),[p.cv,other.cv].sort((a,b)=>a-b));
 assert.equal(report(f.company).overview.conversations,2);
 assert.equal(selected(customerStage.pipeline_id).overview.conversations,0);
 // A sale occurring after the selected cohort day must not rewrite that
 // denominator or count as a conversion before the report's end.
 const acquisitionDay=revenueAnalytics(f.company,new URL('http://fixture?start=2026-11-02&end=2026-11-02'));
 assert.equal(acquisitionDay.overview.conversations,2);assert.equal(acquisitionDay.overview.conversion_rate,0);
 assert.deepEqual(get('SELECT * FROM revenue_journey_events WHERE id=?',[event.id]),financialBefore);
});

test('message edits and other protocol events cannot start or complete a response wait',()=>{
 const f=fixture(),p=person(f,{conversation:true});
 const message=(direction,created,type='text',sender=direction==='inbound'?'contact':'human')=>run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,created_at) VALUES(?,?,?,?,?,'sent',?)",[p.cv,direction,sender,type,'Response fixture',created]);
 for(const type of ['reaction','status','system','edit','revoke']){
  message('inbound','2026-11-02T11:00:00Z',type);message('outbound','2026-11-02T11:01:00Z',type);
  message('outbound','2026-11-02T12:01:00Z',type);
 }
 message('inbound','2026-11-02T12:00:00Z');message('outbound','2026-11-02T12:10:00Z');
 const response=responseTrend(f.company,{start:'2026-11-02',end:'2026-11-02'});
 assert.equal(response.responses,1);assert.equal(response.minutes,10);
 assert.equal(report(f.company).team[0].first_response_seconds,600);
 run("UPDATE conversations SET created_at='2026-11-02' WHERE id=?",[p.cv]);
 const civilDay=revenueAnalytics(f.company,new URL('http://fixture?start=2026-11-02&end=2026-11-02'));
 assert.equal(civilDay.overview.conversations,1);assert.equal(civilDay.team[0].conversations,1);assert.equal(civilDay.team[0].first_response_seconds,600);
});

test('source qualification totals use the same journey unit as the headline and keep one recorded origin per journey',()=>{
 const f=fixture(),p=person(f,{conversation:true});
 const second=Number(run('INSERT INTO conversations(contact_id,created_at) VALUES(?,?)',[p.contact,time(2)]).lastInsertRowid);
 p.event('qualified_lead',3);
 recordRevenueJourney({companyId:f.company,contactId:p.contact,conversationId:second,dealId:p.deal,stageId:f.stages[1],eventName:'qualified_lead',dedupKey:randomUUID(),occurredAt:time(4)});
 let result=report(f.company);
 assert.equal(result.overview.qualified_leads,2);assert.equal(result.sources.reduce((sum,row)=>sum+row.qualified_leads,0),2);
 const changed=insertRevenueAttribution({companyId:f.company,contactId:p.contact,conversationId:p.cv,source:'google_ads',matchedBy:'TOKEN',confidence:1,dedupKey:randomUUID(),occurredAt:time(5)});
 p.event('qualified_lead',5,f.stages[1],{attributionId:changed.id});
 result=report(f.company);
 assert.equal(result.overview.qualified_leads,2);assert.equal(result.sources.reduce((sum,row)=>sum+row.qualified_leads,0),2);
 assert.equal(result.sources.find(row=>row.source==='UNTRACKED').qualified_leads,2);
});

test('campaign breakdown conserves all conversations when more than one hundred campaigns are present',()=>{
 const f=fixture();
 for(let index=0;index<101;index++){
  const p=person(f,{conversation:true});
  insertRevenueAttribution({companyId:f.company,contactId:p.contact,conversationId:p.cv,source:'google_ads',matchedBy:'TOKEN',confidence:1,parameters:{campaign_id:'Campaign '+index},dedupKey:randomUUID(),occurredAt:time(2)});
 }
 const result=report(f.company);
 assert.equal(result.overview.conversations,101);assert.equal(result.dimensions.campaign.length,101);
 assert.equal(result.dimensions.campaign.reduce((sum,row)=>sum+(row.conversations||0),0),result.overview.conversations);
});
