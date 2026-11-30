import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-summary-jobs-'));
for(const name of Object.keys(process.env))if(/^(?:AI_|ORACLE_|SUPABASE_|WHATSAPP_)/.test(name))delete process.env[name];
delete process.env.VERCEL_OIDC_TOKEN;
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true',AI_API_URL:'https://summary-jobs.fixture.invalid/v1/chat/completions',AI_API_KEY:'synthetic-summary-jobs-key',AI_MODEL:'synthetic-summary-jobs-model'});
const {db,run,get,all}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {saveIntelligenceSettings,intelligenceSettings}=await import('../src/platform-intelligence.js');
const {conversationSummary}=await import('../src/conversation-summary.js');
const {queueConversationSummary,cancelConversationSummaryJobs,seedCompanyConversationSummaries,seedPendingConversationSummaries,pendingConversationSummaryJobs,processPendingConversationSummaries,conversationSummaryRuntime}=await import('../src/conversation-summary-jobs.js');
const originalFetch=globalThis.fetch;
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0,phase=null,calls=0,provider;
const read=async fn=>{assert.equal(phase,null);phase='read';try{return fn();}finally{phase=null;}};
const write=async fn=>{assert.equal(phase,null);phase='write';try{return fn();}finally{phase=null;}};
const options=companyId=>({read,write,companyId,maxBatches:2});
function company({status='active',trial_ends_at=null}={}){return Number(run('INSERT INTO company_profiles(name,slug,status,trial_ends_at) VALUES(?,?,?,?)',['Synthetic '+(++serial),'summary-jobs-'+serial,status,trial_ends_at]).lastInsertRowid);}
function fixture(companyId=company(),type='lead'){
 const contact=Number(run('INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,?,?,?)',[companyId,'Contato sintético '+(++serial),'+55119999'+String(serial).padStart(5,'0'),type]).lastInsertRowid);
 const conversation=Number(run("INSERT INTO conversations(contact_id,mode,summary,next_action) VALUES(?,'human','Resumo anterior preservado','Transferência operacional preservada')",[contact]).lastInsertRowid);return{companyId,contact,conversation};
}
function message(f,text,{direction='inbound',sender='contact',status='received',type='text'}={}){return Number(run('INSERT INTO messages(conversation_id,direction,sender_type,status,type,content) VALUES(?,?,?,?,?,?)',[f.conversation,direction,sender,status,type,text]).lastInsertRowid);}
const job=f=>JSON.parse(get('SELECT value FROM settings WHERE key=?',[`conversation-summary-job:v1:${f.companyId}:${f.conversation}`]).value);
function settings(id,change){const current=intelligenceSettings(id);return saveIntelligenceSettings(id,null,{...current,...change,conversation_summary:{...current.conversation_summary,...change.conversation_summary},channel_attribution:{...current.channel_attribution,...change.channel_attribution}});}
function installProvider(handler){calls=0;provider=handler;globalThis.fetch=async(url,init)=>{assert.equal(url,process.env.AI_API_URL,'Only the synthetic model endpoint is allowed');assert.equal(phase,null,'The provider must never run under the database writer');calls++;const body=JSON.parse(init.body),input=JSON.parse(body.messages[1].content);const result=await provider(input,body);return result instanceof Response?result:Response.json({choices:[{message:{content:JSON.stringify(result)}}]});};}
const answer=input=>({summary:'Necessidade e evolução sintetizadas com evidências.',next_action:'Confirmar a necessidade atual antes de prosseguir.',evidence_message_ids:[input.messages.at(-1).id]});

test('automatic jobs use enabled, detail and focus for inbound, human, AI and automation evidence without sending a message',async()=>{
 const f=fixture();settings(f.companyId,{conversation_summary:{detail:'brief',focus:'Priorize as restrições do projeto.'}});
 installProvider((input,body)=>{assert.match(body.messages[0].content,/Nível de detalhe: brief/);assert.match(body.messages[0].content,/Priorize as restrições do projeto/);assert.equal(input.context.conversation.id,f.conversation);assert.equal(input.context.conversation.contact_id,f.contact);return answer(input);});
 const sources=[{}, {direction:'outbound',sender:'human',status:'sent'}, {direction:'outbound',sender:'ai',status:'delivered'}, {direction:'outbound',sender:'system',status:'sent'}];
 for(const [index,source] of sources.entries()){
  message(f,'Evidência de atendimento '+index,source);queueConversationSummary(f.companyId,f.conversation);
  const before=get('SELECT COUNT(*) n FROM messages WHERE conversation_id=?',[f.conversation]).n,result=await processPendingConversationSummaries(options(f.companyId));
  assert.equal(result.completed,1);assert.equal(conversationSummary(f.companyId,f.conversation).summary_method,'model');assert.equal(get('SELECT COUNT(*) n FROM messages WHERE conversation_id=?',[f.conversation]).n,before);
  assert.equal(get('SELECT next_action FROM conversations WHERE id=?',[f.conversation]).next_action,'Transferência operacional preservada');
 }
 assert.equal(calls,4);assert.equal(job(f).status,'completed');assert.equal(conversationSummaryRuntime(f.companyId).status,'completed');
 const changes=get('SELECT total_changes() n').n;conversationSummaryRuntime(f.companyId);conversationSummary(f.companyId,f.conversation);assert.equal(get('SELECT total_changes() n').n,changes,'Reading status and summary is read-only');
});

test('duplicate queue events and delivery receipts are idempotent; a newly delivered outbound message becomes evidence',async()=>{
 const f=fixture(),id=message(f,'A mensagem ainda não foi entregue.',{direction:'outbound',sender:'human',status:'queued'});installProvider(answer);
 assert.equal(queueConversationSummary(f.companyId,f.conversation).skip_reason,'no_history');await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,0);
 run("UPDATE messages SET status='sent' WHERE id=?",[id]);queueConversationSummary(f.companyId,f.conversation);queueConversationSummary(f.companyId,f.conversation);await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,1);
 const revision=job(f).revision;for(const status of ['delivered','read']){run('UPDATE messages SET status=? WHERE id=?',[status,id]);queueConversationSummary(f.companyId,f.conversation);}
 assert.equal(job(f).revision,revision);await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,1);
 run("UPDATE messages SET content='O prazo mudou depois da resposta.' WHERE id=?",[id]);queueConversationSummary(f.companyId,f.conversation,{force:true});await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,2);
});

test('provider failures retain a good prior synthesis and truthful retry status without storing remote errors',async()=>{
 const f=fixture();message(f,'Solicitei uma proposta para análise.');installProvider(answer);queueConversationSummary(f.companyId,f.conversation);await processPendingConversationSummaries(options(f.companyId));
 const good=get('SELECT summary FROM conversations WHERE id=?',[f.conversation]).summary;message(f,'Agora preciso confirmar o prazo.');queueConversationSummary(f.companyId,f.conversation);
 installProvider(()=>{throw Error('PRIVATE_PROVIDER_BODY synthetic-summary-jobs-key');});const result=await processPendingConversationSummaries(options(f.companyId));assert.equal(result.failed,1);assert.equal(calls,1);
 assert.equal(get('SELECT summary FROM conversations WHERE id=?',[f.conversation]).summary,good);assert.equal(job(f).status,'failed');assert.equal(conversationSummary(f.companyId,f.conversation).summary_progress.complete,false);assert.equal(conversationSummary(f.companyId,f.conversation).summary_progress.status,'unavailable');assert.equal(conversationSummary(f.companyId,f.conversation).summary,good);assert.equal(conversationSummary(f.companyId,f.conversation).summary_stale,true);
 assert.equal(conversationSummaryRuntime(f.companyId).status,'failed');await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,1,'Backoff suppresses immediate retry');
 const saved=get('SELECT value FROM settings WHERE key=?',[`conversation-summary:v2:${f.companyId}:${f.conversation}`]).value;assert.equal(JSON.parse(saved).last_success.result.summary,good);assert.doesNotMatch(JSON.stringify(all('SELECT value FROM settings WHERE key LIKE ?',[`%:${f.companyId}:%`])),/PRIVATE_PROVIDER_BODY|synthetic-summary-jobs-key/);
 installProvider(answer);queueConversationSummary(f.companyId,f.conversation,{force:true});await processPendingConversationSummaries(options(f.companyId));assert.equal(job(f).status,'completed');assert.equal(conversationSummary(f.companyId,f.conversation).summary_progress.status,'completed');
});

test('large histories resume exact Unicode coverage and do not publish partial model summaries',async()=>{
 const f=fixture();for(let index=0;index<125;index++)message(f,'Contexto confirmado '+index+' 🧩 '.repeat(200));
 const expected=all('SELECT id,content FROM messages WHERE conversation_id=? ORDER BY id',[f.conversation]),actual=new Map();installProvider(input=>{for(const part of input.messages){assert.equal(Array.from(actual.get(part.id)||'').length,part.part_offset);actual.set(part.id,(actual.get(part.id)||'')+part.text);}return answer(input);});queueConversationSummary(f.companyId,f.conversation);
 for(let index=0;index<20&&job(f).status!=='completed';index++){await processPendingConversationSummaries({...options(f.companyId),maxBatches:1});if(job(f).status!=='completed'){assert.equal(get('SELECT summary FROM conversations WHERE id=?',[f.conversation]).summary,'Resumo anterior preservado');assert.equal(conversationSummary(f.companyId,f.conversation).summary_method,'local');}}
 assert.equal(job(f).status,'completed');assert.equal(actual.size,expected.length);for(const row of expected)assert.equal(actual.get(row.id)===row.content.trim(),true,`Complete Unicode coverage for message ${row.id}`);assert.ok(calls>2);assert.equal(conversationSummary(f.companyId,f.conversation).summary_progress.processed_messages,125);
});

test('disabled and suspended companies cancel work before model use, and disable during a call prevents publication',async()=>{
 const f=fixture();message(f,'Contexto da organização.');installProvider(answer);queueConversationSummary(f.companyId,f.conversation);settings(f.companyId,{conversation_summary:{enabled:false}});
 await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,0);assert.equal(job(f).status,'disabled');assert.equal(conversationSummaryRuntime(f.companyId).status,'disabled');
 settings(f.companyId,{conversation_summary:{enabled:true}});queueConversationSummary(f.companyId,f.conversation);run("UPDATE company_profiles SET status='suspended' WHERE id=?",[f.companyId]);await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,0);assert.equal(job(f).status,'disabled');
 run("UPDATE company_profiles SET status='active' WHERE id=?",[f.companyId]);queueConversationSummary(f.companyId,f.conversation);installProvider(input=>{settings(f.companyId,{conversation_summary:{enabled:false}});return answer(input);});await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,1);assert.equal(job(f).status,'disabled');assert.equal(get('SELECT summary FROM conversations WHERE id=?',[f.conversation]).summary,'Resumo anterior preservado');assert.equal(cancelConversationSummaryJobs(f.companyId),0);
});

test('a new current conversation snapshot supersedes in-flight work and foreign scope never enters the model',async()=>{
 const f=fixture(),other=fixture();message(f,'Necessidade inicial ainda em avaliação.');message(other,'Conteúdo de outra empresa que não pode aparecer.');
 assert.equal(queueConversationSummary(other.companyId,f.conversation),null);installProvider(input=>{assert.equal(JSON.stringify(input).includes('Conteúdo de outra empresa'),false);message(f,'A necessidade mudou durante a análise.');queueConversationSummary(f.companyId,f.conversation);return answer(input);});queueConversationSummary(f.companyId,f.conversation);
 await processPendingConversationSummaries(options(f.companyId));assert.equal(get('SELECT summary FROM conversations WHERE id=?',[f.conversation]).summary,'Resumo anterior preservado');assert.equal(job(f).status,'queued');
 installProvider(answer);await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,1);assert.equal(job(f).status,'completed');assert.equal(get('SELECT summary FROM conversations WHERE id=?',[other.conversation]).summary,'Resumo anterior preservado');
});

test('bounded seeding includes enabled defaults without a settings row, new conversations, all contact types and excludes expired trials',async()=>{
 const id=company(),f=fixture(id,'partner'),second=fixture(id,'customer');message(f,'Contexto do parceiro.');message(second,'Contexto do cliente.');
 const expired=fixture(company({status:'trial',trial_ends_at:'2020-01-01'}));message(expired,'Histórico de teste expirado.');assert.equal(queueConversationSummary(expired.companyId,expired.conversation),null);
 assert.equal(get('SELECT 1 FROM settings WHERE key=?',[`platform-intelligence:v1:${id}`]),undefined);const first=seedCompanyConversationSummaries(id,{limit:1});assert.equal(first.examined,1);assert.equal(first.complete,false);assert.equal(pendingConversationSummaryJobs({companyId:id}).length,1);const rest=seedCompanyConversationSummaries(id,{limit:5});assert.equal(rest.examined,1);assert.equal(rest.complete,true);
 const third=fixture(id,'staff');message(third,'Contexto do colaborador.');assert.equal(seedCompanyConversationSummaries(id,{limit:5}).examined,1);
 settings(id,{conversation_summary:{detail:'detailed',focus:'Destaque compromissos confirmados.'}});assert.equal(seedCompanyConversationSummaries(id,{limit:5}).examined,3);
 const fresh=fixture();message(fresh,'Organização sem configuração prévia.');seedPendingConversationSummaries({companyId:fresh.companyId,limit:1});assert.equal(job(fresh).status,'queued');assert.equal(seedPendingConversationSummaries({companyId:expired.companyId,limit:1}).queued,0);
});

test('missing provider stays unavailable and never persists a fake completed AI summary',async()=>{
 const f=fixture();message(f,'Necessidade registrada sem modelo.');const endpoint=process.env.AI_API_URL,token=process.env.AI_API_KEY;delete process.env.AI_API_URL;delete process.env.AI_API_KEY;installProvider(()=>{throw Error('Must not fetch');});
 try{queueConversationSummary(f.companyId,f.conversation);await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,0);assert.equal(job(f).status,'failed');assert.equal(conversationSummaryRuntime(f.companyId).status,'unavailable');assert.equal(conversationSummary(f.companyId,f.conversation).summary_progress.complete,false);assert.equal(get('SELECT summary FROM conversations WHERE id=?',[f.conversation]).summary,'Resumo anterior preservado');}finally{process.env.AI_API_URL=endpoint;process.env.AI_API_KEY=token;}
});

test('a live claim prevents duplicate model work, configuration changes invalidate its result, and deadline exhaustion leaves the job untouched',async()=>{
 const f=fixture();message(f,'Contexto para processamento concorrente.');queueConversationSummary(f.companyId,f.conversation);
 const before=job(f);installProvider(answer);await processPendingConversationSummaries({...options(f.companyId),deadline:Date.now()+500});assert.equal(calls,0);assert.deepEqual(job(f),before);
 let start,release;const started=new Promise(resolve=>{start=resolve;}),released=new Promise(resolve=>{release=resolve;});installProvider(async input=>{start();await released;return answer(input);});
 const first=processPendingConversationSummaries(options(f.companyId));await started;await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,1,'Only the claimed worker calls the provider');
 settings(f.companyId,{conversation_summary:{focus:'Priorize uma nova orientação da organização.'}});release();await first;assert.equal(job(f).status,'queued');assert.equal(get('SELECT summary FROM conversations WHERE id=?',[f.conversation]).summary,'Resumo anterior preservado');
 installProvider((input,body)=>{assert.match(body.messages[0].content,/Priorize uma nova orientação/);return answer(input);});await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,1);assert.equal(job(f).status,'completed');
});

test('automatic retries recover after more than three failures with a cooldown capped at five minutes',async()=>{
 const f=fixture();message(f,'Contexto para recuperação do provedor.');queueConversationSummary(f.companyId,f.conversation);installProvider(()=>new Response('Provider unavailable',{status:503}));
 for(let attempt=1;attempt<=4;attempt++){
  await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,attempt);assert.equal(job(f).status,'failed');const retry=Date.parse(job(f).next_attempt_at)-Date.now();assert.ok(retry>0&&retry<=300000);
  run("UPDATE settings SET value=json_set(value,'$.next_attempt_at','2000-01-01T00:00:00.000Z') WHERE key=?",[`conversation-summary-job:v1:${f.companyId}:${f.conversation}`]);
 }
 installProvider(answer);await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,1);assert.equal(job(f).status,'completed');
});

test('daily historical verification rotates a bounded cursor, reuses fresh summaries and refreshes changed task context',async()=>{
 const f=fixture();message(f,'Contexto histórico sem mensagens novas.');installProvider(answer);seedCompanyConversationSummaries(f.companyId,{limit:1});await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,1);
 const seedKey=`conversation-summary-seed:v1:${f.companyId}`;run("UPDATE settings SET value=json_set(value,'$.config_hash','previous-day') WHERE key=?",[seedKey]);
 assert.equal(seedCompanyConversationSummaries(f.companyId,{limit:1}).examined,1);await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,1,'A fresh historical summary costs no model request');
 run("INSERT INTO tasks(company_id,contact_id,title,status,type,due_at) VALUES(?,?,'Compromisso confirmado no histórico','pending','call','2020-01-01')",[f.companyId,f.contact]);run("UPDATE settings SET value=json_set(value,'$.config_hash','previous-day') WHERE key=?",[seedKey]);
 seedCompanyConversationSummaries(f.companyId,{limit:1});await processPendingConversationSummaries(options(f.companyId));assert.equal(calls,2);assert.equal(job(f).status,'completed');
});

test('daily scans leave active claims intact and the worker honors a total model batch limit',async()=>{
 const id=company(),first=fixture(id),second=fixture(id);for(const f of [first,second]){message(f,'Contexto da conversa '+f.conversation);queueConversationSummary(id,f.conversation);}installProvider(answer);
 const result=await processPendingConversationSummaries({...options(id),limit:1});assert.equal(result.processed,1);assert.equal(calls,1);assert.equal(pendingConversationSummaryJobs({companyId:id}).length,1);
 let start,release;const started=new Promise(resolve=>{start=resolve;}),released=new Promise(resolve=>{release=resolve;});installProvider(async input=>{start();await released;return answer(input);});const pending=processPendingConversationSummaries({...options(id),limit:1});await started;
 const claimBefore=job(second);assert.equal(claimBefore.status,'processing');seedCompanyConversationSummaries(id,{limit:2});assert.equal(job(second).claim_token,claimBefore.claim_token);assert.equal(job(second).revision,claimBefore.revision);release();await pending;assert.equal(job(second).status,'completed');
});

test('a newly active conversation outranks one hundred historical jobs and queue promotion preserves evidence revisions',async()=>{
 const id=company(),historical=[];for(let index=0;index<100;index++){const f=fixture(id);message(f,'Histórico confirmado '+index);historical.push(f);}seedCompanyConversationSummaries(id,{limit:100});
 assert.equal(pendingConversationSummaryJobs({companyId:id,limit:100}).length,100);assert.ok(historical.every(f=>job(f).priority===0));
 const live=fixture(id);message(live,'Mensagem recebida agora exige contexto atual.');queueConversationSummary(id,live.conversation);assert.equal(job(live).priority,1);assert.equal(pendingConversationSummaryJobs({companyId:id,limit:1})[0].conversation_id,live.conversation);
 installProvider(input=>{assert.equal(input.context.conversation.id,live.conversation);return answer(input);});await processPendingConversationSummaries({...options(id),limit:1});assert.equal(calls,1);assert.equal(job(live).status,'completed');assert.equal(pendingConversationSummaryJobs({companyId:id,limit:100}).length,100);
 const before=job(historical[0]);queueConversationSummary(id,historical[0].conversation);const promoted=job(historical[0]);assert.equal(promoted.priority,1);assert.equal(promoted.queue_key,before.queue_key);assert.equal(promoted.revision,before.revision);assert.equal(pendingConversationSummaryJobs({companyId:id,limit:1})[0].conversation_id,historical[0].conversation);
});

test('promoting an active historical claim changes only queue priority and keeps the provider result usable',async()=>{
 const f=fixture();message(f,'Contexto histórico sendo analisado.');seedCompanyConversationSummaries(f.companyId,{limit:1});
 let start,release;const started=new Promise(resolve=>{start=resolve;}),released=new Promise(resolve=>{release=resolve;});installProvider(async input=>{start();await released;return answer(input);});const pending=processPendingConversationSummaries({...options(f.companyId),limit:1});await started;
 const before=job(f);assert.equal(before.priority,0);queueConversationSummary(f.companyId,f.conversation,{force:true});const promoted=job(f);assert.equal(promoted.priority,1);assert.equal(promoted.revision,before.revision);assert.equal(promoted.claim_token,before.claim_token);assert.equal(promoted.status,'processing');release();await pending;assert.equal(job(f).status,'completed');assert.equal(calls,1);
});
