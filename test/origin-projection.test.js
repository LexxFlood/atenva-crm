import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const directory=mkdtempSync(join(tmpdir(),'origin-projection-'));
process.env.DATABASE_PATH=join(directory,'db');process.env.WHATSAPP_SIMULATE='true';process.env.SESSION_SECRET='origin-projection-fixture';
for(const key of ['ORACLE_SNAPSHOT_URL','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(1,1,'owner',1) ON CONFLICT(company_id,user_id) DO UPDATE SET role='owner',is_active=1");
const {routeApi}=await import('../src/api.js');
const {sourceByCode}=await import('../src/lead-sources.js');
const {trackingDestination,captureLeadEvidence,saveTrackingLink}=await import('../src/lead-tracking.js');
const {recordAttribution}=await import('../src/relationships.js');
const {applyRevenueSchema}=await import('../src/revenue-schema.js');
const {dealOriginDetails}=await import('../public/assets/deal-origin.js');
const context={user:{id:1,role:'admin',isMaster:true,companyRole:'owner',companyId:1}};
const other=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Origin other','origin-other','active')").lastInsertRowid);ensureCompanyPipelines(other);
const foreign={user:{...context.user,companyId:other}};
const api=(method,path,body={},ctx=context)=>routeApi({method},null,new URL('http://fixture'+path),body,ctx);
// Acquisition evidence belongs to explicit leads in the sales pipeline. The
// earliest seeded stage may be a customer-service stage, which is ineligible.
const stage=companyId=>get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=? AND p.company_id=? AND p.kind='sales' ORDER BY s.local_position,s.id LIMIT 1",[companyId,companyId]).id;
const person=(companyId=1)=>Number(run("INSERT INTO contacts(company_id,name,phone,source,commercial_type) VALUES(?,'Contato de origem',?,'whatsapp','lead')",[companyId,'5511'+String(Math.random()).slice(2,11)]).lastInsertRowid);
const create=(contactId,ctx=context)=>api('POST','/api/deals',{title:'Negócio de origem',stage_id:stage(ctx.user.companyId),contact_id:contactId},ctx);
const track=(code,params={})=>{const link=saveTrackingLink(1,{name:'Origem '+code,phone:'5511999999999',source_id:sourceByCode(1,code).id});return new URL(trackingDestination(link.token,params).url).searchParams.get('text');};
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});

test('a tracked message writes the same origin and campaign to the business, channel and Insights',async()=>{
 await api('PUT','/api/agent/config',{autonomy_level:0});
 const message=track('site',{utm_source:'google',utm_medium:'cpc',utm_campaign:'Campanha comprovada',gclid:'never-expose-this-click'});
 const incoming=await api('POST','/api/simulate/inbound',{phone:'5511987654321',name:'Origem integrada',content:message});
 const contactId=get('SELECT contact_id FROM conversations WHERE id=?',[incoming.conversationId]).contact_id,deal=get('SELECT id FROM deals WHERE contact_id=?',[contactId]);
 const record=await api('GET',`/api/deals/${deal.id}`),board=await api('GET','/api/pipeline');
 assert.equal(record.lead_source.name,'Google Ads');assert.equal(record.lead_source_manual,0);assert.equal(record.origin_attribution.source,'google_ads');assert.equal(record.origin_attribution.campaign,'Campanha comprovada');assert.equal(record.origin_attribution.matched_by,'TOKEN');assert.ok(record.origin_attribution.captured_at);
 assert.deepEqual(board.deals.find(row=>row.id===record.id).origin_attribution,record.origin_attribution);
 await api('PATCH',`/api/deals/${deal.id}`,{title:'Nome atualizado',lead_source_id:record.lead_source_id});assert.equal(get('SELECT lead_source_manual FROM deals WHERE id=?',[deal.id]).lead_source_manual,0);
 const report=await api('GET','/api/insights/dashboard'),insight=report.tracking.deals.find(row=>row.id===record.id);
 assert.equal(insight.lead_source.id,record.lead_source_id);assert.deepEqual(insight.origin_attribution,record.origin_attribution);assert.ok(report.tracking.tracked>=1);assert.ok(report.sources.some(row=>row.source==='Google Ads'));
 assert.ok(!JSON.stringify(record).includes('never-expose-this-click'));assert.ok(!dealOriginDetails(record).includes('[ATV:'));
 await assert.rejects(()=>api('GET',`/api/deals/${record.id}`,{},foreign),error=>error.statusCode===404);assert.equal((await api('GET','/api/insights/dashboard',{},foreign)).tracking.deals.length,0);
});

test('a second business has its own first evidence while the original contact and business stay unchanged',async()=>{
 const id=person(),first=await create(id);captureLeadEvidence({companyId:1,contactId:id,dealId:first.id,content:track('google_ads',{gclid:'first-campaign'}),messageId:'first-business'});
 const second=await create(id);assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[second.id]).lead_source_id,sourceByCode(1,'google_ads').id);
 captureLeadEvidence({companyId:1,contactId:id,dealId:second.id,content:track('instagram',{utm_campaign:'Bio nova'}),messageId:'second-business'});
 const a=await api('GET',`/api/deals/${first.id}`),b=await api('GET',`/api/deals/${second.id}`);
 assert.equal(a.lead_source.code,'google_ads');assert.equal(a.origin_attribution.source,'google_ads');assert.equal(b.lead_source.code,'instagram');assert.equal(b.origin_attribution.source,'instagram');assert.equal(b.origin_attribution.campaign,'Bio nova');assert.equal(get('SELECT source FROM contacts WHERE id=?',[id]).source,'google_ads');
 captureLeadEvidence({companyId:1,contactId:id,dealId:second.id,referral:{source_type:'ad',source_id:'later-ad'},messageId:'later-touch'});
 assert.equal((await api('GET',`/api/deals/${second.id}`)).origin_attribution.evidence_id,b.origin_attribution.evidence_id);assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[second.id]).lead_source_id,b.lead_source_id);
});

test('a manual channel remains distinct from the actual captured evidence and is never overwritten',async()=>{
 const id=person(),deal=await create(id);await api('PATCH',`/api/deals/${deal.id}`,{lead_source_id:sourceByCode(1,'indicacao').id});captureLeadEvidence({companyId:1,contactId:id,dealId:deal.id,content:track('site',{gclid:'manual-preserved',utm_campaign:'Busca real'}),messageId:'manual-origin'});
 const record=await api('GET',`/api/deals/${deal.id}`);assert.equal(record.lead_source.code,'indicacao');assert.equal(record.lead_source_manual,1);assert.equal(record.origin_attribution.source,'google_ads');const html=dealOriginDetails(record);assert.ok(html.includes('Indicação'));assert.ok(html.includes('Busca real'));assert.ok(html.includes('definida manualmente'));
 assert.ok(!dealOriginDetails({...record,lead_source:{name:'<img src=x onerror=alert(1)>'}}).includes('<img'));
 const outsider=await create(person(other),foreign);assert.throws(()=>captureLeadEvidence({companyId:1,contactId:id,dealId:outsider.id,content:track('site')}),error=>error.statusCode===404);
});

test('existing automatic channels are repaired from their own evidence without changing manual channels or financial data',async()=>{
 const id=person(),auto=await create(id),manual=await create(id);await api('PATCH',`/api/deals/${manual.id}`,{lead_source_id:sourceByCode(1,'indicacao').id});
 for(const deal of [auto,manual])recordAttribution({companyId:1,contactId:id,dealId:deal.id,source:'google_ads',campaign:'Histórico de aquisição',metadata:{evidence:'tracked_link'}});
 run('UPDATE deals SET lead_source_id=? WHERE id=?',[sourceByCode(1,'whatsapp').id,auto.id]);const before=get('SELECT title,value_cents,status,updated_at FROM deals WHERE id=?',[auto.id]);
 run("DELETE FROM settings WHERE key='deal-origin-projection:v1'");applyRevenueSchema(db);assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[auto.id]).lead_source_id,sourceByCode(1,'google_ads').id);assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[manual.id]).lead_source_id,sourceByCode(1,'indicacao').id);assert.deepEqual(get('SELECT title,value_cents,status,updated_at FROM deals WHERE id=?',[auto.id]),before);
 const snapshot=all('SELECT id,lead_source_id FROM deals');applyRevenueSchema(db);assert.deepEqual(all('SELECT id,lead_source_id FROM deals'),snapshot);
});

test('a selected channel without acquisition evidence stays untracked and closed deals do not receive a new origin',async()=>{
 const id=person(),deal=await create(id),record=await api('GET',`/api/deals/${deal.id}`);assert.equal(record.origin_attribution,null);assert.ok(dealOriginDetails(record).includes('Sem rastreio confirmado'));
 run("UPDATE deals SET status='won' WHERE id=?",[deal.id]);captureLeadEvidence({companyId:1,contactId:id,referral:{source_type:'ad',source_id:'post-sale-ad'},messageId:'after-closing'});assert.equal((await api('GET',`/api/deals/${deal.id}`)).origin_attribution,null);assert.equal(get("SELECT deal_id FROM contact_attribution_events WHERE contact_id=? AND json_extract(metadata,'$.evidence')='whatsapp_referral'",[id]).deal_id,null);
});

test('tracking, source totals and the business cohort share the Sao Paulo date after UTC midnight',async()=>{
 const id=person(),deal=await create(id);captureLeadEvidence({companyId:1,contactId:id,dealId:deal.id,content:track('site',{utm_campaign:'Após meia-noite UTC'}),messageId:'sao-paulo-date'});
 run("UPDATE contacts SET created_at='2026-11-22T01:30:00Z' WHERE id=?",[id]);run("UPDATE deals SET created_at='2026-11-22T01:30:00Z' WHERE id=?",[deal.id]);
 const report=await api('GET','/api/insights/dashboard?start=2026-11-21&end=2026-11-21');assert.ok(report.tracking.deals.some(row=>row.id===deal.id));assert.ok(report.sources.some(row=>row.source==='Site'));assert.ok(report.portfolio.count>0);assert.ok(report.overview.win_rate.total>0);
 assert.equal((await api('GET','/api/insights/dashboard?start=2026-11-22&end=2026-11-22')).tracking.deals.some(row=>row.id===deal.id),false);
});

test('encrypted legacy campaign evidence is projected without exposing click identifiers',async()=>{
 const id=person(),deal=await create(id);
 recordAttribution({companyId:1,contactId:id,dealId:deal.id,source:'meta_ads',metadata:{evidence:'whatsapp_referral',campaign_id:'encrypted-campaign',adset_id:'encrypted-set',ad_id:'encrypted-ad',utm_term:'sushi',ctwa_clid:'private-click-never-return'}});
 // Simulate historical evidence without the newer normalized revenue ledger.
 run("DELETE FROM revenue_attributions WHERE company_id=1 AND contact_id=?",[id]);
 const record=await api('GET',`/api/deals/${deal.id}`),origin=record.origin_attribution;
 assert.equal(origin.campaign_id,'encrypted-campaign');assert.equal(origin.adset_id,'encrypted-set');assert.equal(origin.ad_id,'encrypted-ad');assert.equal(origin.keyword,'sushi');
 assert.ok(!JSON.stringify(origin).includes('private-click-never-return'));assert.ok(!JSON.stringify(origin).includes('secure_identifiers'));
});
