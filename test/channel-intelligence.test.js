import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-channel-intelligence-'));
for(const name of Object.keys(process.env))if(/^(?:AI_|ORACLE_|SUPABASE_|SNAPSHOT_|WHATSAPP_)/.test(name)||name==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[name];
delete process.env.VERCEL_OIDC_TOKEN;
Object.assign(process.env,{DATABASE_PATH:join(directory,'db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true',AI_API_URL:'https://channel.fixture.invalid/v1/chat/completions',AI_API_KEY:'synthetic-channel-key',AI_MODEL:'synthetic-model'});
const {db,get,run,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {leadSources}=await import('../src/lead-sources.js');
const {intelligenceSettings,saveIntelligenceSettings}=await import('../src/platform-intelligence.js');
const {queueChannelIntelligence,pendingChannelIntelligenceJobs,seedCompanyChannelIntelligence,prepareChannelIntelligence}=await import('../src/channel-intelligence.js');
const {processChannelIntelligence}=await import('../src/channel-intelligence-worker.js');
const originalFetch=globalThis.fetch;let sequence=0,activeReservation=null;
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(directory,{recursive:true,force:true});});
function config(company,change={}){const current=intelligenceSettings(company);return saveIntelligenceSettings(company,null,{...current,...change,channel_attribution:{...current.channel_attribution,...change.channel_attribution}});}
function fixture({enabled=true,company=null}={}){
 const n=++sequence;if(!company){company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Channel test ${n}`,`channel-test-${n}`]).lastInsertRowid);ensureCompanyPipelines(company);leadSources(company);}
 if(enabled&&!intelligenceSettings(company).channel_attribution.enabled)config(company,{channel_attribution:{enabled:true}});
 const sources=leadSources(company),source=code=>sources.find(item=>item.code===code),contact=Number(run("INSERT INTO contacts(company_id,name,phone,source,commercial_type,custom_fields) VALUES(?,?,?,'whatsapp','lead','{\"kept\":\"qualification\"}')",[company,`Contact ${n}`,`551199${String(n).padStart(7,'0')}`]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,mode,summary,next_action) VALUES(?,'human','Preserved summary','Preserved next action')",[contact]).lastInsertRowid),stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.local_position,s.id LIMIT 1",[company]).id;
 const deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,lead_source_id,lead_source_manual,status) VALUES(?,?,'Preserved opportunity',?,0,'open')",[contact,stage,source('whatsapp').id]).lastInsertRowid);
 return {company,contact,conversation,deal,source};
}
function message(f,content,{direction='inbound',sender='contact',status='received',type='text',at=null}={}){return Number(run('INSERT INTO messages(conversation_id,direction,sender_type,status,type,content,created_at) VALUES(?,?,?,?,?,?,?)',[f.conversation,direction,sender,status,type,content,at||new Date(Date.UTC(2026,10,1,0,0,++sequence)).toISOString()]).lastInsertRowid);}
const synchronized=phase=>async callback=>{assert.equal(activeReservation,null);activeReservation=phase;try{return callback();}finally{activeReservation=null;}};
const worker=f=>({read:synchronized('read'),write:synchronized('write'),companyId:f.company,conversationId:f.conversation,maxBatches:1,deadline:Date.now()+65000});
const pending=f=>pendingChannelIntelligenceJobs({companyId:f.company,conversationId:f.conversation,limit:100});
const empty=()=>({source_id:null,confidence:0,evidence:[],reason:'O lote não informa de forma explícita a origem.'});
function model(handler){globalThis.fetch=async(url,options)=>{assert.equal(activeReservation,null,'model network must be outside read/write reservations');assert.equal(url,process.env.AI_API_URL);const body=JSON.parse(options.body),data=JSON.parse(body.messages[1].content);assert.equal(data.type,'channel_attribution_evidence');const answer=await handler(data,body);return Response.json({choices:[{message:{content:JSON.stringify(answer)}}]});};}
async function drain(f,max=20){for(let i=0;i<max;i++){await processChannelIntelligence(worker(f));if(!pending(f).length)return;}assert.fail('Channel inference did not finish its bounded history batches');}

test('attribution is opt-in per organization and enabling it never enables conversational replies',async()=>{
 const f=fixture({enabled:false});message(f,'Vim pelo Instagram e quero conhecer os serviços.');let calls=0;model(()=>{calls++;return empty();});
 assert.equal(intelligenceSettings(f.company).conversation_summary.enabled,true);assert.equal(intelligenceSettings(f.company).channel_attribution.enabled,false);
 queueChannelIntelligence(f.company,f.conversation);await processChannelIntelligence(worker(f));assert.equal(calls,0);assert.equal(get('SELECT source FROM contacts WHERE id=?',[f.contact]).source,'whatsapp');
 config(f.company,{channel_attribution:{enabled:true}});assert.equal(get('SELECT mode FROM conversations WHERE id=?',[f.conversation]).mode,'human');
});

test('the whole chronological history is read through resumable batches and an own active source is applied once',async()=>{
 const f=fixture(),expected=new Map();for(let i=0;i<125;i++){const text=`Contexto comercial confirmado ${i}.`;expected.set(message(f,text),text);}const origin='Vim pelo Instagram, vi as publicações de vocês e gostaria de orçamento.';expected.set(message(f,origin),origin);
 const long='Detalhes completos 🧩 '.repeat(1400).trim();expected.set(message(f,long),long);const ignored=message(f,'Mensagem de falha não deve entrar',{direction:'outbound',sender:'human',status:'failed'}),originalConvo=get('SELECT * FROM conversations WHERE id=?',[f.conversation]),originalMessages=all('SELECT * FROM messages WHERE conversation_id=? ORDER BY id',[f.conversation]),exportsBefore=get('SELECT COUNT(*) n FROM revenue_conversion_exports').n,batches=[];
 model(data=>{batches.push(data);assert.ok(data.messages.length<=120);assert.ok(data.messages.reduce((sum,item)=>sum+Array.from(item.text).length,0)<=16000);assert.equal(data.messages.some(item=>item.id===ignored),false);const evidence=data.messages.find(item=>item.text.includes('Vim pelo Instagram'));const prior=data.previous_candidate;
  return evidence?{source_id:f.source('instagram').id,confidence:.98,evidence:[{message_id:evidence.id,quote:origin}],reason:'O contato declara que chegou pelo Instagram.'}:prior?.source_id?{source_id:prior.source_id,confidence:prior.confidence,evidence:prior.evidence,reason:prior.reason}:empty();
 });
 queueChannelIntelligence(f.company,f.conversation);for(let i=0;i<20;i++){await processChannelIntelligence(worker(f));if(batches.at(-1)?.coverage?.complete===false)assert.equal(get('SELECT source FROM contacts WHERE id=?',[f.contact]).source,'whatsapp','a partial history candidate must not change the contact before full coverage');if(!pending(f).length)break;}assert.equal(pending(f).length,0);assert.ok(batches.length>=3);const reconstructed=new Map();for(const batch of batches)for(const part of batch.messages)reconstructed.set(part.id,(reconstructed.get(part.id)||'')+part.text);assert.deepEqual(reconstructed,expected);
 assert.equal(get('SELECT source FROM contacts WHERE id=?',[f.contact]).source,'instagram');const updated=get('SELECT lead_source_id,lead_source_manual FROM deals WHERE id=?',[f.deal]);assert.equal(updated.lead_source_id,f.source('instagram').id);assert.equal(updated.lead_source_manual,0);assert.equal(JSON.parse(get('SELECT custom_fields FROM contacts WHERE id=?',[f.contact]).custom_fields).kept,'qualification');
 assert.deepEqual(get('SELECT * FROM conversations WHERE id=?',[f.conversation]),originalConvo);assert.deepEqual(all('SELECT * FROM messages WHERE conversation_id=? ORDER BY id',[f.conversation]),originalMessages);assert.equal(get('SELECT COUNT(*) n FROM revenue_conversion_exports').n,exportsBefore);
 const changes=get('SELECT total_changes() n').n,count=batches.length;queueChannelIntelligence(f.company,f.conversation);await processChannelIntelligence(worker(f));assert.equal(batches.length,count);assert.equal(get('SELECT total_changes() n').n,changes,'unchanged inference must not enqueue or write a second time');
});

test('manual and tracked acquisition evidence are preserved instead of being overwritten by inferred conversation origin',async()=>{
 for(const protection of ['manual-deal','manual-contact','tracked-link','native-referral','manual-revenue']){
  const f=fixture();message(f,'Vim pelo Instagram e gostaria de orçamento.');const google=f.source('google_ads');
  if(protection==='manual-deal')run('UPDATE deals SET lead_source_id=?,lead_source_manual=1 WHERE id=?',[google.id,f.deal]);
  if(protection==='manual-contact')run("UPDATE contacts SET custom_fields='{\"channel_source_manual\":true}' WHERE id=?",[f.contact]);
  if(['tracked-link','native-referral'].includes(protection))run("INSERT INTO contact_attribution_events(company_id,contact_id,deal_id,event_type,source,medium,metadata) VALUES(?,?,?,'first_touch','google_ads','cpc',?)",[f.company,f.contact,f.deal,JSON.stringify({evidence:protection==='tracked-link'?'tracked_link':'whatsapp_referral'})]);
  if(protection==='manual-revenue')run("INSERT INTO revenue_attributions(company_id,contact_id,source_id,source,matched_by,confidence,dedup_key) VALUES(?,?,?,'google_ads','MANUAL',1,?)",[f.company,f.contact,google.id,`protected-${++sequence}`]);
  const contact=get('SELECT * FROM contacts WHERE id=?',[f.contact]),deal=get('SELECT * FROM deals WHERE id=?',[f.deal]);model(data=>({source_id:f.source('instagram').id,confidence:.99,evidence:[{message_id:data.messages[0].id,quote:data.messages[0].text}],reason:'Declaração explícita.'}));queueChannelIntelligence(f.company,f.conversation);await drain(f);
  assert.deepEqual(get('SELECT * FROM contacts WHERE id=?',[f.contact]),contact,protection);assert.deepEqual(get('SELECT * FROM deals WHERE id=?',[f.deal]),deal,protection);
 }
});

test('a foreign or inactive source returned by a model can never be applied to the organization',async()=>{
 for(const target of ['foreign','inactive']){
  const f=fixture(),other=fixture(),id=message(f,'Gostaria de saber como funciona o serviço.'),source=target==='foreign'?other.source('instagram'):f.source('instagram');if(target==='inactive')run('UPDATE company_lead_sources SET is_active=0 WHERE id=?',[source.id]);
  model(()=>({source_id:source.id,confidence:1,evidence:[{message_id:id,quote:'Gostaria de saber como funciona o serviço.'}],reason:'Proposta indevida.'}));queueChannelIntelligence(f.company,f.conversation);await processChannelIntelligence(worker(f)).catch(()=>{});
  assert.equal(get('SELECT source FROM contacts WHERE id=?',[f.contact]).source,'whatsapp');assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[f.deal]).lead_source_id,f.source('whatsapp').id);
 }
});

test('disable, manual corrections, and same-timestamp history edits during a model call reject its stale result',async()=>{
 for(const change of ['disable','manual','evidence']){
  const f=fixture(),text='Vim pelo Instagram e preciso de uma proposta.',id=message(f,text);let enter,release;const reached=new Promise(resolve=>enter=resolve);model(async()=>{enter();await new Promise(resolve=>release=resolve);return {source_id:f.source('instagram').id,confidence:.99,evidence:[{message_id:id,quote:text}],reason:'Declaração explícita do contato.'};});queueChannelIntelligence(f.company,f.conversation);const task=processChannelIntelligence(worker(f));await reached;
  if(change==='disable')config(f.company,{channel_attribution:{enabled:false}});if(change==='manual')run('UPDATE deals SET lead_source_id=?,lead_source_manual=1 WHERE id=?',[f.source('google_ads').id,f.deal]);if(change==='evidence')run("UPDATE messages SET content='Na verdade ainda não informei minha origem.' WHERE id=?",[id]);
  release();await task.catch(()=>{});assert.equal(get('SELECT source FROM contacts WHERE id=?',[f.contact]).source,'whatsapp',change);assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[f.deal]).lead_source_id,f.source(change==='manual'?'google_ads':'whatsapp').id,change);
 }
});

test('historical backfill advances a durable bounded cursor and never queues a foreign organization',()=>{
 const f=fixture(),same=[f];for(let i=0;i<4;i++)same.push(fixture({company:f.company}));const other=fixture();for(const item of [...same,other])message(item,'Vim pelo Instagram e quero conhecer o serviço.');
 for(let i=0;i<4;i++)seedCompanyChannelIntelligence(f.company,{limit:2});const jobs=pendingChannelIntelligenceJobs({companyId:f.company,limit:100});assert.deepEqual(jobs.map(item=>Number(item.conversation_id??item.conversationId)).sort((a,b)=>a-b),same.map(item=>item.conversation).sort((a,b)=>a-b));assert.equal(jobs.some(item=>Number(item.company_id??item.companyId)!==f.company),false);assert.equal(pending(other).length,0);
 const changes=get('SELECT total_changes() n').n;seedCompanyChannelIntelligence(f.company,{limit:2});assert.equal(get('SELECT total_changes() n').n,changes,'a completed backfill cursor is a read-only no-op');
});

test('missing model configuration never guesses a channel or changes data from misleading conversational mentions',async()=>{
 const saved=Object.fromEntries(['AI_API_URL','AI_API_KEY','AI_MODEL','AI_GATEWAY_API_KEY','VERCEL_OIDC_TOKEN'].map(name=>[name,process.env[name]]));for(const name of Object.keys(saved))delete process.env[name];
 globalThis.fetch=async()=>assert.fail('An unavailable provider cannot be called');
 try{for(const text of ['Vim pelo Instagram e gostaria de um orçamento.','Não vim pelo Instagram.','Google Ads foi mencionado pelo atendente, não informei minha origem.']){
  const f=fixture();message(f,text);queueChannelIntelligence(f.company,f.conversation);await processChannelIntelligence(worker(f));assert.equal(get('SELECT source FROM contacts WHERE id=?',[f.contact]).source,'whatsapp');assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[f.deal]).lead_source_id,f.source('whatsapp').id);
  const job=JSON.parse(get('SELECT value FROM settings WHERE key=?',[`channel-intelligence-job:v1:${f.company}:${f.conversation}`]).value);assert.equal(job.status,'failed');assert.equal(job.error,'CHANNEL_MODEL_UNAVAILABLE');
 }}finally{for(const [name,value] of Object.entries(saved))if(value===undefined)delete process.env[name];else process.env[name]=value;}
});

test('disabling and re-enabling resumes queued, claimed and exhausted jobs without keeping an obsolete claim or retry limit',async()=>{
 const queued=fixture(),processing=fixture({company:queued.company}),failed=fixture({company:queued.company});for(const f of [queued,processing,failed]){message(f,'Vim pelo Instagram e gostaria de um orçamento.');queueChannelIntelligence(f.company,f.conversation);}
 const claimed=prepareChannelIntelligence(processing.company,processing.conversation);assert.ok(claimed.job.claim_token);
 model(()=>{throw Error('Transient synthetic model failure');});for(let i=0;i<3;i++)await processChannelIntelligence(worker(failed));
 const read=f=>JSON.parse(get('SELECT value FROM settings WHERE key=?',[`channel-intelligence-job:v1:${f.company}:${f.conversation}`]).value);assert.equal(read(failed).attempts,3);assert.equal(read(failed).status,'failed');
 const previousRevisions=new Map([queued,processing,failed].map(f=>[f.conversation,read(f).revision]));config(queued.company,{channel_attribution:{enabled:false}});for(const f of [queued,processing,failed]){const job=read(f);assert.equal(job.status,'disabled');assert.equal(job.claim_token,null);}assert.deepEqual(pendingChannelIntelligenceJobs({companyId:queued.company,limit:100}),[]);
 config(queued.company,{channel_attribution:{enabled:true}});seedCompanyChannelIntelligence(queued.company,{limit:100});
 for(const f of [queued,processing,failed]){const job=read(f);assert.equal(job.status,'queued');assert.equal(job.attempts,0);assert.equal(job.claim_token,null);assert.ok(job.revision>previousRevisions.get(f.conversation));}
 model(data=>{const evidence=data.messages.find(item=>item.direction==='inbound');return {source_id:data.sources.find(item=>item.code==='instagram').id,confidence:.99,evidence:[{message_id:evidence.id,quote:evidence.text}],reason:'Origem declarada pelo contato.'};});for(const f of [queued,processing,failed]){await drain(f);assert.equal(get('SELECT source FROM contacts WHERE id=?',[f.contact]).source,'instagram');}
});

test('AI channel evidence belongs to every affected open business while closed outcomes and foreign organizations stay intact',async()=>{
 const f=fixture(),foreign=fixture(),stage=get('SELECT stage_id FROM deals WHERE id=?',[f.deal]).stage_id,second=Number(run("INSERT INTO deals(contact_id,stage_id,title,lead_source_id,status) VALUES(?,?,'Second open business',?,'open')",[f.contact,stage,f.source('whatsapp').id]).lastInsertRowid),closed=Number(run("INSERT INTO deals(contact_id,stage_id,title,lead_source_id,status,closed_at) VALUES(?,?,'Closed business',?,'won','2026-11-01')",[f.contact,stage,f.source('whatsapp').id]).lastInsertRowid);
 const beforeClosed=get('SELECT * FROM deals WHERE id=?',[closed]),beforeForeign=get('SELECT * FROM deals WHERE id=?',[foreign.deal]),ledgerBefore=get('SELECT COUNT(*) n FROM revenue_attributions').n;message(f,'Vim pelo Instagram para conversar sobre o serviço.');
 model(data=>({source_id:f.source('instagram').id,confidence:.99,evidence:[{message_id:data.messages[0].id,quote:data.messages[0].text}],reason:'Declaração explícita.'}));queueChannelIntelligence(f.company,f.conversation);await drain(f);
 const events=all("SELECT deal_id,metadata FROM contact_attribution_events WHERE company_id=? AND contact_id=? AND json_extract(metadata,'$.evidence')='ai_conversation' ORDER BY deal_id",[f.company,f.contact]);assert.deepEqual(events.map(item=>item.deal_id),[f.deal,second].sort((a,b)=>a-b));assert.ok(events.every(item=>JSON.parse(item.metadata).source_id===f.source('instagram').id));assert.equal(get("SELECT COUNT(*) n FROM activities WHERE contact_id=? AND action='channel_attributed'",[f.contact]).n,1);
 assert.deepEqual(get('SELECT * FROM deals WHERE id=?',[closed]),beforeClosed);assert.deepEqual(get('SELECT * FROM deals WHERE id=?',[foreign.deal]),beforeForeign);assert.equal(get('SELECT COUNT(*) n FROM revenue_attributions').n,ledgerBefore,'inferred AI evidence must never masquerade as technically verified revenue attribution');
});

test('out-of-order ingestion presents the actual earliest source declaration first to the model',async()=>{
 const f=fixture();message(f,'Vim pelo Instagram para ver as novidades.',{at:'2026-11-02T10:00:00Z'});const earliest=message(f,'Vi um anúncio no Google e vim por ele.',{at:'2026-11-01T09:00:00Z'});
 model(data=>{assert.equal(data.messages[0].id,earliest);return {source_id:f.source('google_ads').id,confidence:.99,evidence:[{message_id:earliest,quote:data.messages[0].text}],reason:'Origem original explicitada cronologicamente.'};});queueChannelIntelligence(f.company,f.conversation);await drain(f);assert.equal(get('SELECT source FROM contacts WHERE id=?',[f.contact]).source,'google_ads');assert.deepEqual(JSON.parse(get('SELECT custom_fields FROM contacts WHERE id=?',[f.contact]).custom_fields).channel_attribution.message_ids,[earliest]);
});

test('queueing a long existing conversation reads at most one bounded message and stores no copy of its history',()=>{
 const f=fixture();for(let i=0;i<125;i++)message(f,`Historical context ${i}: `+'preserved content '.repeat(100));message(f,'Last message '+'long current context '.repeat(2500));
 const prototype=Object.getPrototypeOf(db.prepare('SELECT 1 AS bounded_queue_probe')),originalGet=prototype.get,originalAll=prototype.all,reads=[];
 const observe=(method,invoke)=>function(...parameters){const result=invoke.apply(this,parameters);if(/\bmessages\b/i.test(this.sourceSQL||''))reads.push(Array.isArray(result)?result:result?[result]:[]);return result;};prototype.get=observe('get',originalGet);prototype.all=observe('all',originalAll);
 try{queueChannelIntelligence(f.company,f.conversation);}finally{prototype.get=originalGet;prototype.all=originalAll;}
 assert.ok(reads.length>0);assert.ok(reads.every(rows=>rows.length<=1),'enqueueing must not scan the complete message history');for(const row of reads.flat())for(const value of Object.values(row))if(typeof value==='string')assert.ok(value.length<=16000,'the latest message read is bounded');
 const saved=get('SELECT value FROM settings WHERE key=?',[`channel-intelligence-job:v1:${f.company}:${f.conversation}`]).value;assert.ok(saved.length<3000);assert.doesNotMatch(saved,/Historical context|preserved content|long current context/);
});
