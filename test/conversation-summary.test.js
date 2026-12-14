import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-summary-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {buildConversationSummary}=await import('../src/conversation-summary.js');
const context={user:{id:1,role:'admin',companyId:1}};
const api=(method,path,body={},ctx=context)=>routeApi({method,headers:{}},null,new URL('http://fixture'+path),body,ctx);
const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(1,'Contato do resumo','+5511999922110','lead')").lastInsertRowid);
const conversation=Number(run("INSERT INTO conversations(contact_id,mode,summary,next_action) VALUES(?,'human','Resumo antigo','Mensagem antiga')",[contact]).lastInsertRowid);
const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=1 AND p.company_id=1 AND p.kind='sales' ORDER BY s.id LIMIT 1").id;
const deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,value_cents) VALUES(?,?,'Proposta real',450000)",[contact,stage]).lastInsertRowid);
const addMessage=(direction,sender,status,content,type='text')=>Number(run('INSERT INTO messages(conversation_id,direction,sender_type,status,content,type) VALUES(?,?,?,?,?,?)',[conversation,direction,sender,status,content,type]).lastInsertRowid);
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('summary is factual, ignores failed/internal/reaction evidence and never reuses stale next action',async()=>{
 addMessage('inbound','contact','received','Gostaria de receber a proposta em PDF.');
 addMessage('outbound','human','sent','Vou preparar o contrato amanhã.');
 addMessage('outbound','human','failed','Contrato assinado e pagamento recebido.');
 addMessage('internal','system','sent','Cobrança realizada automaticamente.');
 addMessage('outbound','ai','queued','Reunião agendada para amanhã.');
 addMessage('inbound','contact','received','👍','reaction');
 const before=get('SELECT COUNT(*) AS n FROM messages').n,originalFetch=globalThis.fetch;
 globalThis.fetch=()=>{throw new Error('Summary must work without a model provider or WhatsApp calls');};
 try{
  const result=await api('POST',`/api/conversations/${conversation}/summary`);
  assert.equal(result.summary_method,'local');assert.match(result.summary,/Proposta real/);assert.match(result.summary,/Última resposta enviada pela equipe: “Vou preparar o contrato amanhã\.”/);
  assert.doesNotMatch(result.summary,/Contrato assinado|pagamento recebido|Cobrança realizada|Reunião agendada|👍/);
  assert.match(result.next_action,/Aguardar o retorno/);assert.doesNotMatch(result.next_action,/Mensagem antiga/);
  assert.equal(get('SELECT summary FROM conversations WHERE id=?',[conversation]).summary,result.summary);assert.equal(get('SELECT next_action FROM conversations WHERE id=?',[conversation]).next_action,'Mensagem antiga');
  assert.equal(get('SELECT COUNT(*) AS n FROM messages').n,before);
 }finally{globalThis.fetch=originalFetch;}
});

test('contact task relations unify sidebar, summary and Tasks; completed/cancelled tasks do not become the next action',async()=>{
 const siblingConversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'human')",[contact]).lastInsertRowid);
 const overdue=Number(run("INSERT INTO tasks(company_id,contact_id,deal_id,title,status,due_at,type) VALUES(1,?,?,'Enviar proposta aprovada','pending','2025-01-01T10:00:00Z','followup')",[contact,deal]).lastInsertRowid);
 const linked=Number(run("INSERT INTO tasks(company_id,conversation_id,title,status,due_at,type) VALUES(1,?,'Confirmar disponibilidade','pending','2099-01-01T10:00:00Z','call')",[siblingConversation]).lastInsertRowid);
 run("INSERT INTO tasks(company_id,contact_id,title,status,due_at,type) VALUES(1,?,'Cobrança antiga','completed','2024-01-01T10:00:00Z','followup')",[contact]);
 const result=await api('POST',`/api/conversations/${conversation}/summary`);
 assert.match(result.summary,/2 tarefa\(s\) pendente\(s\)/);assert.match(result.next_action,/Revisar tarefa vencida: Enviar proposta aprovada/);assert.doesNotMatch(result.next_action,/Cobrança antiga/);
 const detail=await api('GET',`/api/conversations/${conversation}?message_limit=1`),tasks=await api('GET',`/api/tasks?conversation_id=${conversation}&all_dates=1&internal_only=1`);
 for(const id of [overdue,linked]){assert.ok(detail.tasks.some(t=>t.id===id));assert.ok(tasks.some(t=>t.id===id));}
 await api('PATCH',`/api/tasks/${overdue}`,{status:'completed'});
 assert.match((await api('POST',`/api/conversations/${conversation}/summary`)).next_action,/Realizar tarefa: Confirmar disponibilidade/);
});

test('summary, mode and scheduling are scoped by company and current permissions',async()=>{
 const foreign=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Empresa estrangeira','summary-other','active')").lastInsertRowid);ensureCompanyPipelines(foreign);
 const foreignContext={user:{...context.user,companyId:foreign}};
 for(const [method,path,body] of [['POST',`/api/conversations/${conversation}/summary`,{}],['PATCH',`/api/conversations/${conversation}?compact=1`,{mode:'autopilot'}],['POST',`/api/conversations/${conversation}/schedules`,{items:[{kind:'followup',content:'Não enviar',send_at:'2099-01-01T10:00:00Z'}]}]])await assert.rejects(()=>api(method,path,body,foreignContext),error=>error.statusCode===404);
 const denied={user:{id:1,role:'agent',companyId:1}};
 run("INSERT INTO settings(key,value) VALUES('company-role-permissions:1',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[JSON.stringify({roles:{agent:{'conversations.edit':false,'tasks.create':false}}})]);
 for(const [method,path,body] of [['POST',`/api/conversations/${conversation}/summary`,{}],['PATCH',`/api/conversations/${conversation}?compact=1`,{mode:'autopilot'}],['POST',`/api/conversations/${conversation}/schedules`,{items:[]}],['DELETE','/api/scheduled-messages/1',{}]])await assert.rejects(()=>api(method,path,body,denied),error=>error.statusCode===403);
 const result=await api('PATCH',`/api/conversations/${conversation}?compact=1`,{mode:'autopilot'});assert.equal(result.mode,'autopilot');
 assert.equal((await api('PATCH',`/api/conversations/${conversation}?compact=1`,{mode:'human'})).mode,'human');
 assert.equal(get('SELECT mode FROM conversations WHERE id=?',[conversation]).mode,'human');
});

test('empty/media evidence and no pending tasks produce a conservative next step',()=>{
 const empty=buildConversationSummary({conversation:{name:'Sem conversa',mode:'human'},messages:[],tasks:[{id:1,status:'completed',title:'Reunião'}]});
 assert.match(empty.summary,/Ainda não há mensagem/);assert.match(empty.next_action,/Iniciar o atendimento/);assert.doesNotMatch(empty.next_action,/Reunião/);
 const media=buildConversationSummary({conversation:{name:'Contato',mode:'human'},messages:[{id:1,direction:'inbound',sender_type:'contact',status:'received',type:'audio',content:'[audio]',created_at:'2026-11-01T12:00:00Z'}]});
 assert.match(media.summary,/sem transcrição/);assert.match(media.next_action,/Responder à última mensagem/);
});

test('opening and live updates show current grounded evidence without replacing operational handoff state',async()=>{
 run("UPDATE conversations SET summary='Conclusão antiga do modelo',next_action='Handoff por falha de conexão' WHERE id=?",[conversation]);
 const message=addMessage('inbound','contact','received','Minha dúvida agora é sobre o prazo de entrega.');
 const before=get('SELECT total_changes() AS n').n;
 const detail=await api('GET',`/api/conversations/${conversation}?message_limit=1`);
 assert.match(detail.grounded_summary,/prazo de entrega/);assert.doesNotMatch(detail.grounded_summary,/Conclusão antiga/);assert.equal(detail.next_action,'Handoff por falha de conexão');
 const update=await api('GET',`/api/inbox/updates?conversation_id=${conversation}&after_id=${message}&contact_details=1`);
 assert.equal(update.conversation.grounded_summary,detail.grounded_summary);assert.ok(update.conversation.tasks.some(task=>task.title==='Confirmar disponibilidade'));
 assert.equal(get('SELECT total_changes() AS n').n,before);
 await api('POST',`/api/conversations/${conversation}/summary`);
 assert.equal(get('SELECT next_action FROM conversations WHERE id=?',[conversation]).next_action,'Handoff por falha de conexão');
});
