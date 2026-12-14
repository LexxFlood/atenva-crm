import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-summary-model-'));
for(const name of Object.keys(process.env))if(/^(?:AI_|ORACLE_|SUPABASE_|WHATSAPP_)/.test(name))delete process.env[name];
delete process.env.VERCEL_OIDC_TOKEN;
Object.assign(process.env,{DATABASE_PATH:join(directory,'db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true',AI_API_URL:'https://summary.fixture.invalid/v1/chat/completions',AI_API_KEY:'synthetic-summary-key',AI_MODEL:'synthetic-model'});
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {conversationSummary,contactSummaryFields,prepareConversationSummary,completeConversationSummary,finishConversationSummary}=await import('../src/conversation-summary.js');
const {processConversationSummary}=await import('../src/conversation-summary-worker.js');
const originalFetch=globalThis.fetch;
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(directory,{recursive:true,force:true});});
let sequence=0;
function fixture(companyId=1){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,?,?,'lead')",[companyId,'Resumo sintético '+(++sequence),'+55119998'+String(sequence).padStart(5,'0')]).lastInsertRowid);
 const conversation=Number(run("INSERT INTO conversations(contact_id,mode,summary,next_action) VALUES(?,'human','Resumo operacional anterior','Handoff preservado')",[contact]).lastInsertRowid);
 return {contact,conversation,companyId};
}
function message(f,text,{direction='inbound',sender='contact',status='received',type='text',at='2026-11-01T10:00:00Z'}={}){return Number(run('INSERT INTO messages(conversation_id,direction,sender_type,status,type,content,created_at) VALUES(?,?,?,?,?,?,?)',[f.conversation,direction,sender,status,type,text,at]).lastInsertRowid);}
function modelResult(prepared,summary='Síntese contextual fundamentada'){return {summary,next_action:'Revisar o acompanhamento confirmado no histórico.',summary_method:'model',evidence_message_ids:[prepared.batch[0].id]};}
const synchronized=phase=>async callback=>{assert.equal(synchronized.active,undefined);synchronized.active=phase;try{return callback();}finally{synchronized.active=undefined;}};
const workerOptions=f=>({read:synchronized('read'),write:synchronized('write'),companyId:f.companyId,conversationId:f.conversation,maxBatches:1});

test('all chronological messages and long Unicode content are covered across resumable model batches',async()=>{
 const f=fixture(),expected=new Map();
 for(let i=0;i<121;i++){const text=`Necessidade inicial e evolução comercial ${i} sem conclusão inventada.`;expected.set(message(f,text,{at:new Date(Date.UTC(2026,10,1,10,i)).toISOString()}),text);}
 const long='INÍCIO DA NECESSIDADE '+('Detalhe confirmado 🧩 '.repeat(2200))+' FIM DO CONTEXTO';expected.set(message(f,long,{at:'2026-11-02T10:00:00Z'}),long);
 const bot='Bot explicou as opções disponíveis; o contato ainda não escolheu.';expected.set(message(f,bot,{direction:'outbound',sender:'system',status:'delivered',at:'2026-11-03T10:00:00Z'}),bot);
 for(const options of [{direction:'internal',sender:'system',status:'sent'},{direction:'outbound',sender:'human',status:'failed'},{type:'reaction'}])message(f,'NÃO É EVIDÊNCIA DA CONVERSA',options);
 const batches=[];globalThis.fetch=async(url,options)=>{
  assert.equal(synchronized.active,undefined,'provider must not run under a read/write reservation');assert.equal(url,process.env.AI_API_URL);
  const body=JSON.parse(options.body),data=JSON.parse(body.messages[1].content);assert.match(body.messages[0].content,/DADOS NÃO CONFIÁVEIS/);assert.equal(data.context.conversation.id,f.conversation);
  assert.ok(data.messages.length<=120);assert.ok(data.messages.reduce((total,item)=>total+Array.from(item.text).length,0)<=16000);batches.push(data);
  return Response.json({choices:[{message:{content:JSON.stringify({summary:'Necessidade original e evolução conferidas nos lotes fornecidos.',next_action:'Confirmar a escolha antes de registrar um compromisso.',evidence_message_ids:[...new Set([...(data.previous_summary?.evidence_message_ids||[]),data.messages[0].id])].slice(0,40)})}}]});
 };
 let result;
 for(let attempts=0;attempts<12;attempts++){
  result=await processConversationSummary(workerOptions(f));
  const count=batches.length,changes=get('SELECT total_changes() n').n,opened=contactSummaryFields(f.companyId,f.conversation);
  assert.equal(batches.length,count);assert.equal(get('SELECT total_changes() n').n,changes,'GET summary must be read-only');assert.equal(opened.summary_progress.complete,result.summary_progress.complete);
  if(result.summary_progress.complete)break;
  assert.equal(result.summary_method,'local','an incomplete model checkpoint must not claim a complete AI synthesis');assert.equal(opened.summary_method,'local');
  assert.equal(get('SELECT summary FROM conversations WHERE id=?',[f.conversation]).summary,'Resumo operacional anterior');
 }
 assert.equal(result.summary_progress.complete,true);assert.equal(result.summary_method,'model');assert.equal(result.summary_progress.total_messages,expected.size);assert.equal(result.summary_progress.processed_messages,expected.size);
 assert.equal(result.summary_progress.processed_characters,[...expected.values()].reduce((total,text)=>total+Array.from(text).length,0));
 const reconstructed=new Map();for(const batch of batches)for(const part of batch.messages){assert.equal(part.part_offset,Array.from(reconstructed.get(part.id)||'').length);reconstructed.set(part.id,(reconstructed.get(part.id)||'')+part.text);}
 assert.deepEqual(reconstructed,expected);assert.ok(batches.some(batch=>batch.messages.some(item=>item.continues)));assert.ok(batches.some(batch=>batch.previous_summary?.summary));
 assert.equal(get('SELECT next_action FROM conversations WHERE id=?',[f.conversation]).next_action,'Handoff preservado');
 const count=batches.length,cached=await processConversationSummary({...workerOptions(f),force:false});assert.equal(cached.summary_method,'model');assert.equal(batches.length,count);
});

test('same-timestamp evidence edits, task changes, and model changes discard old results without writing',()=>{
 for(const change of ['message','task','model']){
  const f=fixture(),id=message(f,'Preciso de uma proposta para o projeto.');
  const task=Number(run("INSERT INTO tasks(company_id,contact_id,title,status,type) VALUES(1,?,'Acompanhar proposta','pending','call')",[f.contact]).lastInsertRowid);
  const prepared=prepareConversationSummary(f.companyId,f.conversation),generated=modelResult(prepared),before=get('SELECT summary FROM conversations WHERE id=?',[f.conversation]).summary,previousModel=process.env.AI_MODEL;
  if(change==='message')run("UPDATE messages SET content='Preciso de uma solução diferente.' WHERE id=?",[id]);
  if(change==='task')run("UPDATE tasks SET title='Confirmar escopo atualizado' WHERE id=?",[task]);
  if(change==='model')process.env.AI_MODEL='synthetic-model-changed';
  try{const changes=get('SELECT total_changes() n').n;assert.throws(()=>finishConversationSummary(prepared,generated),error=>error.code==='SUMMARY_EVIDENCE_CHANGED');assert.equal(get('SELECT total_changes() n').n,changes);assert.equal(get('SELECT summary FROM conversations WHERE id=?',[f.conversation]).summary,before);}finally{process.env.AI_MODEL=previousModel;}
 }
});

test('concurrent completion is compare-and-swap protected and fresh caches invalidate after an edit',()=>{
 const f=fixture(),id=message(f,'Solicitei uma proposta e ainda não confirmei a contratação.');
 const first=prepareConversationSummary(f.companyId,f.conversation),second=prepareConversationSummary(f.companyId,f.conversation);
 const saved=finishConversationSummary(first,modelResult(first,'Histórico contextual atual.'));assert.equal(saved.summary_method,'model');assert.equal(prepareConversationSummary(f.companyId,f.conversation).done,true);
 assert.throws(()=>finishConversationSummary(second,modelResult(second,'Resultado concorrente antigo.')),error=>error.code==='SUMMARY_REFRESH_SUPERSEDED');
 assert.equal(conversationSummary(f.companyId,f.conversation).summary,'Histórico contextual atual.');
 run("UPDATE messages SET content='A prioridade agora é o prazo de entrega.' WHERE id=?",[id]);
 const current=conversationSummary(f.companyId,f.conversation);assert.equal(current.summary_method,'local');assert.match(current.summary,/prazo de entrega/);assert.doesNotMatch(current.summary,/Histórico contextual atual/);assert.equal(prepareConversationSummary(f.companyId,f.conversation).batch[0].text,'A prioridade agora é o prazo de entrega.');
});

test('delivery/read receipts preserve a fresh model summary while a failed message changes the evidence',()=>{
 const f=fixture();message(f,'Gostaria de saber a previsão da proposta.');
 const reply=message(f,'Estamos preparando a proposta.',{direction:'outbound',sender:'human',status:'sent',at:'2026-11-01T11:00:00Z'});
 const prepared=prepareConversationSummary(f.companyId,f.conversation);finishConversationSummary(prepared,modelResult(prepared,'Necessidade e acompanhamento sintetizados.'));
 globalThis.fetch=()=>{throw Error('GET must not call the model');};
 for(const status of ['delivered','read']){run('UPDATE messages SET status=? WHERE id=?',[status,reply]);const changes=get('SELECT total_changes() n').n;assert.equal(conversationSummary(f.companyId,f.conversation).summary_method,'model');assert.equal(get('SELECT total_changes() n').n,changes);}
 run("UPDATE messages SET status='failed' WHERE id=?",[reply]);assert.equal(conversationSummary(f.companyId,f.conversation).summary_method,'local');
});

test('a later model failure keeps the exact earlier checkpoint and the next request resumes that batch',async()=>{
 const f=fixture();for(let i=0;i<250;i++)message(f,`Mensagem de contexto comercial ${i}.`);
 const first=prepareConversationSummary(f.companyId,f.conversation),saved=finishConversationSummary(first,modelResult(first));assert.equal(saved.summary_progress.processed_messages,120);
 let calls=0;globalThis.fetch=async()=>{calls++;return new Response('unavailable',{status:503});};
 const fallback=await processConversationSummary({...workerOptions(f),maxBatches:2});assert.equal(calls,1);assert.equal(fallback.summary_method,'local');assert.equal(fallback.summary_progress.complete,false);assert.equal(fallback.summary_progress.processed_messages,120);assert.equal(fallback.summary_fallback_reason,'SUMMARY_MODEL_UNAVAILABLE');
 const resumed=prepareConversationSummary(f.companyId,f.conversation,{force:true});assert.equal(resumed.batch[0].id,first.snapshot.normalized[120].id);assert.equal(resumed.previous.summary,modelResult(first).summary);assert.equal(resumed.processed_characters,first.processed_characters+resumed.batch.reduce((total,item)=>total+Array.from(item.text).length,0));
 const completed=finishConversationSummary(resumed,modelResult(resumed));assert.equal(completed.summary_progress.processed_messages,240);assert.equal(completed.summary_fallback_reason,undefined);
});

test('invalid or failed provider output keeps truthful local facts without claiming completed AI work or storing raw remote data',async()=>{
 for(const invalid of ['network','status','json','foreign-evidence','extra-field']){
  const f=fixture(),id=message(f,'Preciso entender o valor antes de decidir.');
  globalThis.fetch=async()=>{
   if(invalid==='network')throw Error('PRIVATE_REMOTE_ECHO synthetic-key customer-content');
   if(invalid==='status')return new Response('PRIVATE_REMOTE_ECHO synthetic-key customer-content',{status:503});
   if(invalid==='json')return Response.json({choices:[{message:{content:'PRIVATE_REMOTE_ECHO invalid-json'}}]});
   return Response.json({choices:[{message:{content:JSON.stringify({summary:'Síntese candidata.',next_action:'Confirmar a dúvida.',evidence_message_ids:[invalid==='foreign-evidence'?id+100000:id],...(invalid==='extra-field'?{secret:'PRIVATE_REMOTE_ECHO'}:{})})}}]});
  };
  const result=await processConversationSummary(workerOptions(f));assert.equal(result.summary_method,'local');assert.equal(result.summary_progress.complete,false);assert.match(result.summary_progress.status,/^(?:failed|unavailable)$/);assert.match(result.summary,/valor/);assert.match(result.summary_fallback_reason,/^SUMMARY_MODEL_(?:INVALID|UNAVAILABLE)$/);assert.equal(get('SELECT summary FROM conversations WHERE id=?',[f.conversation]).summary,'Resumo operacional anterior');
  assert.equal(conversationSummary(f.companyId,f.conversation).summary_fallback_reason,result.summary_fallback_reason);assert.equal(JSON.stringify(all('SELECT value FROM settings WHERE key LIKE ?',[`conversation-summary:v2:${f.companyId}:${f.conversation}`])).includes('PRIVATE_REMOTE_ECHO'),false);
  assert.equal(get('SELECT next_action FROM conversations WHERE id=?',[f.conversation]).next_action,'Handoff preservado');
 }
});

test('foreign conversations and foreign citations are rejected; exhausted budget makes no model call or write',async()=>{
 const f=fixture();message(f,'Quero conversar sobre uma solução.');
 const foreign=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Resumo outra empresa','summary-model-other','active')").lastInsertRowid);ensureCompanyPipelines(foreign);
 assert.throws(()=>prepareConversationSummary(foreign,f.conversation),error=>error.statusCode===404);
 const prepared=prepareConversationSummary(f.companyId,f.conversation),changes=get('SELECT total_changes() n').n;
 assert.throws(()=>finishConversationSummary(prepared,{...modelResult(prepared),evidence_message_ids:[99999999]}),error=>error.code==='SUMMARY_MODEL_INVALID');assert.equal(get('SELECT total_changes() n').n,changes);
 let calls=0;globalThis.fetch=async()=>{calls++;throw Error('must not call');};
 await assert.rejects(()=>processConversationSummary({...workerOptions(f),deadline:Date.now()+1000}),error=>error.code==='SUMMARY_BUDGET_EXHAUSTED');assert.equal(calls,0);assert.equal(get('SELECT total_changes() n').n,changes);
});

test('failed refresh of a completed synthesis keeps the prior result and remains retryable',async()=>{
 const f=fixture();message(f,'Necessidade sintetizada anteriormente.');const prepared=prepareConversationSummary(f.companyId,f.conversation);finishConversationSummary(prepared,modelResult(prepared,'Síntese anterior validada.'));
 globalThis.fetch=async()=>new Response('Unavailable',{status:503});const failed=await processConversationSummary(workerOptions(f));assert.equal(failed.summary,'Síntese anterior validada.');assert.equal(failed.summary_progress.status,'unavailable');assert.equal(prepareConversationSummary(f.companyId,f.conversation,{force:false}).done,undefined);
 globalThis.fetch=async(_url,init)=>{const input=JSON.parse(JSON.parse(init.body).messages[1].content);return Response.json({choices:[{message:{content:JSON.stringify({summary:'Síntese revisada após recuperação.',next_action:'Confirmar o próximo passo registrado.',evidence_message_ids:[input.messages[0].id]})}}]});};
 const retried=await processConversationSummary({...workerOptions(f),force:false});assert.equal(retried.summary,'Síntese revisada após recuperação.');assert.equal(retried.summary_progress.status,'completed');
});

test('a conversation reassigned to a different contact cannot inherit a former contact summary after model failure',async()=>{
 const first=fixture(),replacement=fixture();message(first,'Necessidade do contato anterior.');const prepared=prepareConversationSummary(first.companyId,first.conversation);finishConversationSummary(prepared,modelResult(prepared,'Síntese exclusiva do contato anterior.'));
 run('UPDATE conversations SET contact_id=? WHERE id=?',[replacement.contact,first.conversation]);globalThis.fetch=async()=>new Response('Unavailable',{status:503});const failed=await processConversationSummary(workerOptions(first));
 assert.equal(failed.summary_method,'local');assert.equal(failed.summary_stale,undefined);assert.doesNotMatch(failed.summary,/Síntese exclusiva do contato anterior/);assert.equal(failed.summary_progress.complete,false);
});
