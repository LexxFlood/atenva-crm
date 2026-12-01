import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,createHash,createCipheriv,randomBytes} from 'node:crypto';
const folder=mkdtempSync(join(tmpdir(),'revenue-pipeline-'));process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,all,get,run,ensureCompanyPipelines}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();
const {revenueAnalytics,revenueCsv}=await import('../src/revenue-analytics.js');
const {recordRevenueJourney,insertRevenueAttribution,enqueueRevenueExport}=await import('../src/revenue-ledger.js');
const {sourceByCode}=await import('../src/lead-sources.js');const {saveTrackingLink}=await import('../src/lead-tracking.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
const start='2026-11-01',end='2026-11-30',time=day=>`2026-11-${String(day).padStart(2,'0')}T12:00:00Z`;
const report=(company,pipeline,extra='')=>revenueAnalytics(company,new URL(`http://fixture?start=${start}&end=${end}${pipeline===undefined?'':'&pipeline='+encodeURIComponent(pipeline)}${extra}`));
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",['Pipeline revenue',randomUUID()]).lastInsertRowid);ensureCompanyPipelines(company);
 const pipeline=name=>{const id=Number(run("INSERT INTO pipelines(company_id,name,kind) VALUES(?,?,'sales')",[company,name]).lastInsertRowid),position=get('SELECT MAX(position) AS position FROM pipeline_stages').position+1;
  const stages=[0,1].map(index=>Number(run('INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,?,?,?,?,?)',[company,id,randomUUID(),name+' etapa '+index,position+index,index,'#246044']).lastInsertRowid));return {id,name,stages};};
 return {company,a:pipeline('Funil A'),b:pipeline('Funil B')};
}
function person(f,pipeline,{source='google_ads',confidence=1,owner=1,seconds=120,conversation=true}={}){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,created_at) VALUES(?,?,?,'lead',?)",[f.company,randomUUID(),'fixture:'+randomUUID(),time(2)]).lastInsertRowid),deal=Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,created_at) VALUES(?,?,?,?,'open',?)",[contact,pipeline.stages[1],owner,'Fixture '+pipeline.name,time(2)]).lastInsertRowid);
 const cv=conversation?Number(run('INSERT INTO conversations(contact_id,assigned_to,created_at) VALUES(?,?,?)',[contact,owner,time(2)]).lastInsertRowid):null;
 const attribution=insertRevenueAttribution({companyId:f.company,contactId:contact,conversationId:cv,source,sourceId:sourceByCode(f.company,source).id,matchedBy:'TOKEN',confidence,parameters:{campaign_id:pipeline.name,adset_id:pipeline.name+' conjunto',ad_id:pipeline.name+' anúncio',utm_term:pipeline.name+' termo'},dedupKey:randomUUID()});
 if(cv){run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,created_at) VALUES(?,'inbound','contact','Olá','received',?)",[cv,time(2)]);run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,created_at) VALUES(?,'outbound','human','Bom dia','sent',?)",[cv,new Date(Date.parse(time(2))+seconds*1000).toISOString()]);}
 const event=(name,day,stage=pipeline.stages[0],extra={})=>recordRevenueJourney({companyId:f.company,contactId:contact,conversationId:cv,dealId:deal,stageId:stage,eventName:name,dedupKey:randomUUID(),occurredAt:time(day),attributionId:attribution.id,...extra});
 if(cv)event('conversation_started',2);event('qualified_lead',3);event('proposal',4,pipeline.stages[1]);
 return {contact,deal,cv,attribution,event};
}
function sale(person,value=10000,stage,metadata){return person.event('sale',5,stage,{valueCents:value,currency:'BRL',transactionId:randomUUID(),...(metadata?{metadata}:{})});}
function session(company,link,person){run('INSERT INTO attribution_sessions(token,company_id,link_token,identifiers,created_at,expires_at,contact_id,conversation_id) VALUES(?,?,?,?,?,?,?,?)',[randomUUID(),company,link.token,'{}',time(2),'2027-01-01',person?.contact||null,person?.cv||null]);}
function storeGoogleSnapshot(company){const key=createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY||process.env.SESSION_SECRET||'atenva-local-integration-key').digest(),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv),data=Buffer.concat([cipher.update(JSON.stringify({report:{start,end,currency:'BRL',totals:{cost:100}}}),'utf8'),cipher.final()]);const value=['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),data.toString('base64url')].join('.');run('INSERT INTO settings(key,value) VALUES(?,?)',['integration:google-ads:'+company,value]);}

test('revenue scopes acquisition, origins, sales, stages, team, losses and exports to the owned selected pipeline',()=>{
 const f=fixture(),a=person(f,f.a),b=person(f,f.b,{source:'meta_ads',confidence:0,owner:2,seconds:600}),saleA=sale(a,10000,f.a.stages[1]),saleB=sale(b,25000,f.b.stages[1]);
 for(const [person,reason,value] of [[a,'Preço A',700],[b,'Prazo B',900]]){const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,?,?,'lead')",[f.company,reason,'fixture:'+randomUUID()]).lastInsertRowid);run("INSERT INTO deals(contact_id,stage_id,title,status,lost_reason,value_cents,currency,created_at,closed_at) VALUES(?,?,?,'lost',?,?,'BRL',?,?)",[contact,person===a?f.a.stages[0]:f.b.stages[0],reason,reason,value,time(2),time(6)]);}
 for(const [event,status] of [[saleA,'succeeded'],[saleB,'failed']]){enqueueRevenueExport(f.company,event.id,{destination:'meta'});run('UPDATE revenue_conversion_exports SET status=?,created_at=?,completed_at=? WHERE journey_event_id=?',[status,time(5),time(6),event.id]);}
 const link=saveTrackingLink(f.company,{name:'Fixture',source_id:sourceByCode(f.company,'site').id,phone:'5511999999999'});session(f.company,link,a);session(f.company,link,b);session(f.company,link,null);
 run("INSERT INTO revenue_diagnostics(company_id,name,day,value,samples) VALUES(?,'provider_webhook_delay','2026-11-02',1000,1)",[f.company]);storeGoogleSnapshot(f.company);
 const whole=report(f.company),ra=report(f.company,f.a.id),rb=report(f.company,f.b.id);
 assert.equal(whole.overview.sales,2);assert.equal(whole.overview.conversations,2);assert.equal(whole.quality.sessions,3);assert.ok(whole.quality.diagnostics.length);assert.equal(whole.sources.find(row=>row.source==='google_ads').spend_cents,10000);
 for(const [result,pipeline,person,value,seconds] of [[ra,f.a,a,10000,120],[rb,f.b,b,25000,600]]){
  assert.equal(result.range.pipeline,pipeline.id);assert.equal(result.range.pipeline_name,pipeline.name);assert.ok(result.pipelines.some(item=>item.id===pipeline.id));
  assert.equal(result.overview.conversations,1);assert.equal(result.overview.sales,1);assert.equal(result.overview.revenue_cents,value);assert.equal(result.overview.qualified_leads,1);
  assert.equal(result.sources.length,1);assert.equal(result.sources[0].revenue_cents,value);assert.equal(result.sources[0].spend_cents,null);assert.equal(result.sources[0].cac_cents,null);assert.equal(result.sources[0].roas,null);
  assert.deepEqual(result.dimensions.campaign.map(row=>row.name),[pipeline.name]);assert.ok(result.stages.every(row=>pipeline.stages.includes(row.id)));assert.ok(result.stage_history.every(row=>pipeline.stages.includes(row.id)));assert.equal(result.stage_transitions.length,1);assert.ok(result.stage_transitions.every(row=>pipeline.stages.includes(row.id)&&pipeline.stages.includes(row.next_id)));
  assert.equal(result.team.length,1);assert.equal(result.team[0].conversations,1);assert.equal(result.team[0].first_response_seconds,seconds);assert.equal(result.team[0].revenue_cents,value);
  assert.equal(result.losses.length,1);assert.equal(result.losses[0].name,pipeline===f.a?'Preço A':'Prazo B');assert.equal(result.quality.export_health.total,1);assert.equal(result.quality.exports.reduce((n,row)=>n+row.count,0),1);
  assert.equal(result.quality.sessions,1);assert.equal(result.quality.session_match_rate,null);assert.deepEqual(result.quality.diagnostics,[]);assert.equal(result.recent_sales.length,1);assert.equal(result.recent_sales[0].contact_id,person.contact);
  assert.ok(result.notes.some(note=>note.includes('não são distribuídos entre funis')));assert.ok(result.quality.scope.unavailable.includes('ad_spend'));
 }
 assert.equal(ra.quality.untracked,0);assert.deepEqual(rb.untracked.map(row=>row.contact_id),[b.contact]);assert.ok(!ra.quality.alerts.some(row=>row.title==='Conversões com falha'));assert.ok(rb.quality.alerts.some(row=>row.title==='Conversões com falha'));assert.ok(!ra.quality.alerts.some(row=>row.title==='Mensagens chegando com atraso'));
 const csv=revenueCsv(f.company,new URL(`http://fixture?start=${start}&end=${end}&pipeline=${f.a.id}`));assert.equal(csv.rows.length,1);assert.equal(csv.rows[0][4],100);assert.equal(csv.rows[0][6],'');assert.equal(csv.rows[0][7],'');
});

test('financial facts retain their original pipeline snapshot while manual non-Lead selection excludes them until Lead is restored',()=>{
 const f=fixture(),p=person(f,f.a),event=sale(p,12345,f.a.stages[1],{pipeline_id:f.b.id});
 run('UPDATE deals SET stage_id=? WHERE id=?',[f.b.stages[1],p.deal]);run("UPDATE contacts SET commercial_type='customer' WHERE id=?",[p.contact]);assert.equal(report(f.company,f.a.id).overview.revenue_cents,0);assert.equal(report(f.company).overview.sales,0);assert.ok(get('SELECT id FROM revenue_journey_events WHERE id=?',[event.id]));run("UPDATE contacts SET commercial_type='lead' WHERE id=?",[p.contact]);
 assert.equal(report(f.company,f.a.id).overview.revenue_cents,12345);assert.equal(report(f.company,f.b.id).overview.sales,0);assert.equal(report(f.company,f.a.id).overview.conversations,1);assert.equal(report(f.company,f.a.id).overview.conversion_rate,100);assert.equal(report(f.company,f.b.id).overview.conversations,1,'Restoring Lead exposes its actual current funnel without moving the financial fact.');
 run('UPDATE revenue_journey_events SET stage_id=NULL,metadata=? WHERE id=?',[JSON.stringify({pipeline_id:f.a.id}),event.id]);assert.equal(report(f.company,f.a.id).overview.sales,1);assert.equal(report(f.company,f.b.id).overview.sales,0);
 run('UPDATE revenue_journey_events SET deal_id=NULL WHERE id=?',[event.id]);assert.equal(report(f.company,f.a.id).overview.sales,1);
 run("UPDATE revenue_journey_events SET metadata='{}' WHERE id=?",[event.id]);assert.equal(report(f.company,f.a.id).overview.sales,0);assert.equal(report(f.company,f.b.id).overview.sales,0);assert.equal(report(f.company).overview.sales,1);
 run("UPDATE revenue_journey_events SET deal_id=?,metadata='{' WHERE id=?",[p.deal,event.id]);assert.equal(report(f.company,f.b.id).overview.sales,1);assert.equal(report(f.company,f.a.id).overview.sales,0);
 run('UPDATE revenue_journey_events SET financial_eligible=0 WHERE id=?',[event.id]);assert.equal(report(f.company).overview.sales,0);assert.equal(report(f.company,f.b.id).overview.sales,0);
});

test('primary conversation bindings prevent multi-pipeline contacts from counting as acquisition in both funnels',()=>{
 const f=fixture(),p=person(f,f.a),otherDeal=Number(run("INSERT INTO deals(contact_id,stage_id,title,status,created_at) VALUES(?,?,?,'open',?)",[p.contact,f.b.stages[0],'Second eligible deal',time(2)]).lastInsertRowid);
 run('INSERT INTO workflow_conversation_deals(company_id,conversation_id,deal_id,is_primary) VALUES(?,?,?,1)',[f.company,p.cv,otherDeal]);
 const link=saveTrackingLink(f.company,{name:'Binding fixture',source_id:sourceByCode(f.company,'site').id,phone:'5511999999999'});session(f.company,link,p);
 assert.equal(report(f.company,f.a.id).overview.conversations,0);assert.equal(report(f.company,f.b.id).overview.conversations,1);assert.equal(report(f.company,f.a.id).team.reduce((n,row)=>n+row.conversations,0),0);assert.equal(report(f.company,f.b.id).team.reduce((n,row)=>n+row.conversations,0),1);
 assert.equal(report(f.company,f.a.id).quality.sessions,0);assert.equal(report(f.company,f.b.id).quality.sessions,1);
 run('DELETE FROM workflow_conversation_deals WHERE company_id=? AND conversation_id=?',[f.company,p.cv]);assert.equal(report(f.company,f.a.id).overview.conversations,1);
});

test('malformed and foreign pipeline selectors fail without exposing another company or modifying the unfiltered report',()=>{
 const f=fixture(),other=fixture(),p=person(f,f.a);sale(p,100,f.a.stages[1]);const before=report(f.company);
 for(const value of ['0','-1','1.2','01','abc','1 OR 1=1','9007199254740992'])assert.throws(()=>report(f.company,value),error=>error.statusCode===400);
 const stable=value=>({...value,stages:value.stages.map(({seconds_in_current_stage,...row})=>row),stage_history:value.stage_history.map(({average_seconds,...row})=>row)});
 assert.throws(()=>report(f.company,other.a.id),error=>error.statusCode===404);assert.ok(!before.pipelines.some(row=>row.id===other.a.id));assert.deepEqual(stable(report(f.company)),stable(before));assert.deepEqual(stable(report(f.company,'')),stable(before));
 const foreignStage=other.a.stages[0],event=get("SELECT id FROM revenue_journey_events WHERE deal_id=? AND event_name='sale'",[p.deal]);run('UPDATE revenue_journey_events SET stage_id=? WHERE id=?',[foreignStage,event.id]);assert.equal(report(f.company,f.a.id).overview.sales,0);assert.equal(report(f.company).overview.sales,0);
});
