import test, { after } from 'node:test';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { existsSync, unlinkSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHmac } from 'node:crypto';
import {tmpdir} from 'node:os';
import {isPlatformOperator,hasActiveCompany} from '../public/assets/account-access-policy.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const testDirectory=mkdtempSync(join(tmpdir(),'atenva-core-fixture-'));
const testDatabase = join(testDirectory,'test.db');
for (const suffix of ['', '-shm', '-wal']) {
  if (existsSync(testDatabase + suffix)) unlinkSync(testDatabase + suffix);
}
process.env.DATABASE_PATH = testDatabase;
process.env.WHATSAPP_SIMULATE = 'true';
process.env.NODE_ENV='test';
process.env.ADMIN_EMAIL='';
process.env.ADMIN_PASSWORD='';
process.env.SESSION_SECRET='synthetic-core-fixture-secret-only';
for(const key of ['ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY','SUPABASE_SNAPSHOT_URL','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','ADMIN_PASSWORD_B64','PLATFORM_PRIMARY_ADMIN_EMAIL','BOOTSTRAP_MASTER_EMAILS','RESEND_API_KEY','AI_API_URL','AI_API_KEY','OPENAI_API_KEY'])process.env[key]='';

const { db, get, run, ensureCompanyPipelines } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
const { agentModelStatus, classifyIntent, searchKnowledge, processInboundMessage, completeAgentCommand } = await import('../src/agent.js');
const { runWithRequestContext } = await import('../src/request-context.js');
const { metaTestRecipient, extractWebhookEvents, sendWhatsAppAudio, sendWhatsAppText, verifyChallenge, verifySignature } = await import('../src/whatsapp.js');
const { completeGoogleAuthorization, googleAuthorizationUrl, googleCalendarEvents, googleCalendars, googleStatus } = await import('../src/google-calendar.js');
const { completeMetaAuthorization, metaAuthorizationUrl, metaConfig, metaOauthStatus, publicMetaConfig, verifyMetaLeadChallenge, verifyMetaLeadSignature } = await import('../src/integrations.js');
const { authenticate, ensureAdminCredentials, hashPassword, login, logout, requireRole } = await import('../src/auth.js');
const { beginAgentCommandMessage, finishAgentCommandMessage, processMetaLeadWebhook, processScheduledMessages, processWebhook, routeApi } = await import('../src/api.js');
const { withSynchronizedDatabase } = await import('../src/remote-snapshot.js');
const { processCadences, stopCadencesForContact } = await import('../src/relationships.js');
const { appendHumanSignature, messageSignature, saveMessageSignature, nextLeadOwner } = await import('../src/team-routing.js');

seed();
ensureAdminCredentials();
const platformStaffId=Number(run("INSERT INTO users(name,email,role,is_active,is_master,active_company_id) VALUES('Core Platform Staff','core-platform-staff@fixture.test','admin',1,1,NULL)").lastInsertRowid);

test('cria o banco e os dados essenciais', () => {
  assert.equal(get('SELECT COUNT(*) AS count FROM contacts').count, 6);
  assert.equal(get('SELECT COUNT(*) AS count FROM pipelines').count, 3);
  assert.equal(get("SELECT COUNT(*) AS count FROM pipelines WHERE lower(name)='retomada'").count, 1);
  assert.equal(get("SELECT COUNT(*) AS count FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.kind='sales'").count, 5);
  assert.equal(get("SELECT COUNT(*) AS count FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.kind='customers'").count, 3);
  assert.equal(get('SELECT COUNT(*) AS count FROM loss_reasons').count, 6);
  assert.equal(get('SELECT COUNT(*) AS count FROM knowledge_documents').count, 4);
  assert.equal(get('SELECT autonomy_level FROM agent_config WHERE id=1').autonomy_level, 2);
});

test('distribui novos leads em rodízio persistente por ordem de chegada', () => {
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Empresa Rodízio','empresa-rodizio','active')").lastInsertRowid);
  const first=Number(run("INSERT INTO users(name,email,role,status,is_active) VALUES ('Atendente Um','fila1@atenva.test','agent','online',1)").lastInsertRowid);
  const second=Number(run("INSERT INTO users(name,email,role,status,is_active) VALUES ('Atendente Dois','fila2@atenva.test','agent','online',1)").lastInsertRowid);
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[companyId,first]);
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[companyId,second]);
  assert.deepEqual([nextLeadOwner(companyId).id,nextLeadOwner(companyId).id,nextLeadOwner(companyId).id,nextLeadOwner(companyId).id],[first,second,first,second]);
});

test('Produtora Mais Tração assina mensagens humanas com o nome do atendente', () => {
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Produtora Mais Tração','produtora-mais-tracao','active')").lastInsertRowid);
  const userId=Number(run("INSERT INTO users(name,email,role,status,is_active) VALUES ('Thiago Fernandes','thiago.assinatura@atenva.test','agent','online',1)").lastInsertRowid);
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[companyId,userId]);
  assert.equal(messageSignature(companyId,userId).attendant_id,null);
  saveMessageSignature(companyId,userId,{attendant_id:userId,enabled:true});
  assert.equal(appendHumanSignature(companyId,userId,'Olá! Como posso ajudar?'),'*Thiago Fernandes:*\n\nOlá! Como posso ajudar?');
  assert.equal(appendHumanSignature(companyId,userId,'*Thiago Fernandes:*\n\nOlá!'),'*Thiago Fernandes:*\n\nOlá!');
  assert.equal(appendHumanSignature(companyId,userId,'Olá!\n\n— Thiago Fernandes'),'*Thiago Fernandes:*\n\nOlá!');
  assert.equal(appendHumanSignature(companyId,userId,'x'.repeat(5000)).length,4000);
  assert.equal(appendHumanSignature(1,userId,'Mensagem Atenva'),'Mensagem Atenva');
});

test('assinatura usa nome pessoal configurado e não reaproveita o nome genérico da conta',async()=>{
 const companyId=get("SELECT id FROM company_profiles WHERE slug='produtora-mais-tracao'").id;
 const userId=Number(run("INSERT INTO users(name,email,role,is_active) VALUES ('Parceiros Mais Tração','parceiros-signature@atenva.test','agent',1)").lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[companyId,userId]);
 assert.equal(appendHumanSignature(companyId,userId,'Olá'),'Olá');
 const ctx={user:{id:userId,role:'agent',companyId}};
 const selectedId=Number(run("INSERT INTO users(name,email,role,is_active) VALUES('Atendente Teste','selected.attendant@atenva.test','agent',1)").lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[companyId,selectedId]);
 await routeApi({method:'PUT'},null,new URL('http://local/api/preferences/message-signature'),{attendant_id:selectedId,enabled:true,user_id:1},ctx);
 assert.equal(appendHumanSignature(companyId,userId,'Olá'),'*Atendente Teste:*\n\nOlá');
 assert.equal(appendHumanSignature(companyId,userId,'*Atendente Teste:*\n\nOlá'),'*Atendente Teste:*\n\nOlá');
 assert.equal(appendHumanSignature(1,userId,'Olá'),'Olá');
 assert.equal(appendHumanSignature(companyId,1,'Olá'),'Olá');
 assert.throws(()=>saveMessageSignature(companyId,userId,{name:'Nome\nEmpresa',enabled:true}),/atendente ativo/);
 assert.throws(()=>saveMessageSignature(companyId,userId,{name:'',enabled:true}),/atendente ativo/);
 saveMessageSignature(companyId,userId,{name:'',enabled:false});assert.equal(appendHumanSignature(companyId,userId,'Olá'),'Olá');
 assert.deepEqual(messageSignature(companyId,userId),{name:'',enabled:false,attendant_id:null});
});

test('classifica preço sem confundir quantidade de pessoas com handoff', () => {
  const [intent, confidence] = classifyIntent('Quanto custa para uma equipe de 6 pessoas?');
  assert.equal(intent, 'preco');
  assert.ok(confidence >= 0.8);
});

test('reconhece pedido explícito de atendimento humano', () => {
  assert.equal(classifyIntent('Quero falar com uma pessoa da equipe')[0], 'pedido_humano');
  assert.equal(classifyIntent('Pode chamar um atendente?')[0], 'pedido_humano');
});

test('recupera conhecimento aprovado por busca textual', () => {
  const documents = searchKnowledge('Quais são os planos e preços?');
  assert.ok(documents.length > 0);
  assert.match(documents.map(document => document.title).join(' '), /preços/i);
});

test('normaliza mensagem recebida no webhook da Meta', () => {
  const events = extractWebhookEvents({
    entry: [{ changes: [{ value: {
      contacts: [{ profile: { name: 'Marina' } }],
      messages: [{ id: 'wamid.123', from: '5511999999999', timestamp: '1787400000', type: 'text', text: { body: 'Olá' } }]
    } }] }]
  });
  assert.equal(events.length, 1);
  assert.equal(events[0].contactName, 'Marina');
  assert.equal(events[0].content, 'Olá');
  assert.equal(events[0].externalId, 'wamid.123');
});

test('valida o desafio de configuração do webhook', () => {
  process.env.WHATSAPP_VERIFY_TOKEN = 'segredo';
  assert.equal(verifyChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'segredo', 'hub.challenge': '12345' }), '12345');
  assert.equal(verifyChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'errado', 'hub.challenge': '12345' }), null);
});

test('recusa webhook sem assinatura por padrão', () => {
  delete process.env.WHATSAPP_APP_SECRET;
  delete process.env.ALLOW_INSECURE_WEBHOOKS;
  assert.equal(verifySignature(Buffer.from('{}'), undefined), false);
});

test('cria, autentica e revoga uma sessão segura', () => {
  run(`INSERT INTO sessions (user_id,token_hash,csrf_token,expires_at) VALUES (2,'sessao-controle','csrf-controle',?)`, [new Date(Date.now() + 60_000).toISOString()]);
  const result = login({ email: 'ana@verdecrm.local', password: 'VerdeDemo!2026', ip: '127.0.0.1', userAgent: 'test' });
  assert.equal(result.user.role, 'manager');
  assert.ok(result.csrfToken.length >= 24);
  assert.match(result.cookie, /HttpOnly/);
  assert.match(result.cookie, /SameSite=Lax/);
  assert.doesNotMatch(result.cookie, /SameSite=Strict/);
  const secondSession = login({ email: 'ana@verdecrm.local', password: 'VerdeDemo!2026', ip: '127.0.0.2', userAgent: 'second-tab' });
  assert.ok(secondSession.cookie);
  assert.ok(get('SELECT COUNT(*) AS count FROM sessions WHERE user_id=1').count >= 2, 'um novo login deve preservar a outra aba/dispositivo');
  const token = decodeURIComponent(result.cookie.match(/verde_session=([^;]+)/)[1]);
  const auth = authenticate({ headers: { cookie: `verde_session=${encodeURIComponent(token)}` } });
  assert.equal(auth.user.id, 1);
  assert.equal(auth.user.email, 'ana@verdecrm.local');
  run('DELETE FROM sessions WHERE id=?', [auth.sessionId]);
  assert.equal(authenticate({ headers: { cookie: `verde_session=${encodeURIComponent(token)}` } }), null);
  assert.doesNotThrow(() => requireRole(auth, ['manager']));
  assert.throws(() => requireRole(auth, ['agent']), /permissão/);
  const secondToken=decodeURIComponent(secondSession.cookie.match(/verde_session=([^;]+)/)[1]);
  const secondAuth=authenticate({headers:{cookie:`verde_session=${encodeURIComponent(secondToken)}`}});
  logout(secondAuth, '127.0.0.1');
  assert.equal(authenticate({headers:{cookie:`verde_session=${encodeURIComponent(secondToken)}`}}),null);
  assert.equal(authenticate({ headers: { cookie: 'verde_session=' } }), null);
});

test('cria múltiplos pipelines e tarefas atribuídas', async () => {
  const context = { user: { id: 1, role: 'manager', companyId: 1 } };
  const pipeline = await routeApi({ method: 'POST' }, null, new URL('http://local/api/pipelines'), { name: 'Parcerias', stages: ['Entrada', 'Negociação'] }, context);
  assert.equal(pipeline.name, 'Parcerias');
  assert.equal(get('SELECT COUNT(*) AS count FROM pipeline_stages WHERE pipeline_id=?', [pipeline.id]).count, 2);
  const task = await routeApi({ method: 'POST' }, null, new URL('http://local/api/tasks'), { title: 'Revisar proposta', contact_id: 1, conversation_id: 1, assigned_to: 1, due_at: new Date().toISOString() }, context);
  assert.equal(task.assigned_name, 'Ana Martins');
});

test('cria um novo negócio manualmente na etapa escolhida', async () => {
  const context = { user: { id: 1, role: 'manager', companyId: 1 } };
  const stage = get(`SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id
    WHERE p.kind='sales' ORDER BY s.local_position LIMIT 1`);
  const deal = await routeApi({ method: 'POST' }, null, new URL('http://local/api/deals'), {
    title: 'Novo projeto de tráfego', contact_id: 1, stage_id: stage.id, value_cents: 125000, score: 72, expected_close_at: '2026-10-30'
  }, context);
  assert.equal(deal.title, 'Novo projeto de tráfego');
  assert.equal(deal.value_cents, 125000);
  assert.equal(deal.status, 'open');
  assert.equal(deal.pipeline_id > 0, true);
});

test('cria novo contato e negócio em uma única ação', async () => {
  const context = { user: { id: 1, role: 'manager', companyId: 1 } };
  const stage = get(`SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.kind='sales' ORDER BY s.local_position LIMIT 1`);
  const deal = await routeApi({ method: 'POST' }, null, new URL('http://local/api/deals'), {
    title:'Lead criado pelo Kanban',stage_id:stage.id,value_cents:50000,contact:{first_name:'Contato',last_name:'Rápido',name:'Contato Rápido',email:'rapido@example.com',social:'@contatorapido',company:'Empresa teste',company_phone:'+551133334444',company_email:'empresa@example.com',company_socials:'@empresateste',company_website:'https://empresa.test',source:'instagram',temperature:'hot',tags:'Inbound, Produtora',segment:'Eventos',client_type:'Empresa',objective:'Produzir campanha'}
  }, context);
  assert.equal(deal.contact_name,'Contato Rápido');
  const contact=get('SELECT source,segment,custom_fields FROM contacts WHERE id=?',[deal.contact_id]);
  assert.equal(contact.source,'instagram');assert.equal(contact.segment,'Eventos');assert.equal(JSON.parse(contact.custom_fields).lead_temperature,'hot');
  assert.equal(get('SELECT COUNT(*) AS count FROM contact_tags WHERE contact_id=?',[deal.contact_id]).count,3);
  assert.equal(get('SELECT lead_temperature FROM deals WHERE id=?',[deal.id]).lead_temperature,'hot');
  assert.equal(get("SELECT COUNT(*) AS count FROM contact_tags WHERE contact_id=? AND tag='Lead quente'",[deal.contact_id]).count,0);
  const organization=get('SELECT phone,email,socials,website,segment FROM organizations WHERE name=?',['Empresa teste']);assert.equal(organization.email,'empresa@example.com');assert.equal(organization.segment,'Eventos');
});

test('cria negócio somente com título e mantém os dados complementares opcionais', async () => {
  const context = { user: { id: 1, role: 'manager', companyId: 1 } };
  const stage = get(`SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=1 AND p.kind='sales' ORDER BY s.local_position LIMIT 1`);
  const deal = await routeApi({ method:'POST' }, null, new URL('http://local/api/deals'), { title:'Oportunidade sem cadastro completo', stage_id:stage.id }, context);
  assert.equal(deal.title, 'Oportunidade sem cadastro completo');
  assert.equal(deal.contact_name, 'Oportunidade sem cadastro completo');
  const contact = get('SELECT name,email,company FROM contacts WHERE id=?', [deal.contact_id]);
  assert.equal(contact.name, 'Oportunidade sem cadastro completo');
  assert.equal(contact.email, null);
  assert.equal(contact.company, null);
});

test('edita o lead e a oportunidade diretamente pelo card do pipeline', async () => {
  const context={user:{id:1,role:'manager',companyId:1}};
  const deal=get(`SELECT d.id FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ct.company_id=1 AND d.status='open' ORDER BY d.id DESC LIMIT 1`);
  const {qualificationConfig,saveQualificationConfig}=await import('../src/qualification.js'),previous=qualificationConfig(1);
  saveQualificationConfig({...previous,score_weights:{phone:25,name:25,email:25,company:25}},1);
  try{
  const updated=await routeApi({method:'PATCH'},null,new URL(`http://local/api/deals/${deal.id}`),{title:'Oportunidade atualizada',value_cents:98700,score:81,expected_close_at:'2026-11-15',contact:{name:'Lead Atualizado',email:'lead.atualizado@example.com',phone:'+5511988887777',company:'Empresa Atualizada',source:'indicacao',segment:'Serviços',notes:'SDR alinhou retorno para sexta-feira.'}},context);
  assert.equal(updated.title,'Oportunidade atualizada');assert.equal(updated.contact_name,'Lead Atualizado');assert.equal(updated.company,'Empresa Atualizada');assert.equal(updated.value_cents,98700);assert.equal(updated.score,100);assert.equal(get('SELECT score FROM deals WHERE id=?',[deal.id]).score,100);assert.equal(updated.source,'indicacao');assert.equal(updated.sdr_notes,'SDR alinhou retorno para sexta-feira.');
  const reassigned=await routeApi({method:'PATCH'},null,new URL(`http://local/api/deals/${deal.id}`),{owner_id:1},context);
  assert.equal(reassigned.owner_id,1);assert.ok(reassigned.owner_name);
  }finally{saveQualificationConfig(previous,1);}
});

test('cria tarefa pelo negócio e vincula automaticamente o contato correto', async () => {
  const context = { user: { id: 1, role: 'manager', companyId: 1 } };
  const stage = get(`SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=1 AND p.kind='sales' ORDER BY s.local_position LIMIT 1`);
  const deal = await routeApi({ method:'POST' }, null, new URL('http://local/api/deals'), { title:'Negócio com próxima ação', contact_id:1, stage_id:stage.id }, context);
  const task = await routeApi({ method:'POST' }, null, new URL('http://local/api/tasks'), { title:'Fazer follow-up', deal_id:deal.id, assigned_to:1 }, context);
  assert.equal(task.deal_id, deal.id);
  assert.equal(task.contact_id, deal.contact_id);
  const activity = get("SELECT deal_id,contact_id FROM activities WHERE action='task_created' ORDER BY id DESC LIMIT 1");
  assert.equal(activity.deal_id, deal.id);
  assert.equal(activity.contact_id, deal.contact_id);
  await assert.rejects(() => routeApi({ method:'POST' }, null, new URL('http://local/api/tasks'), { title:'Vínculo incoerente', deal_id:deal.id, contact_id:2 }, context), /não pertence/);
});

test('exclui um negócio sem excluir o contato', async () => {
  const context={user:{id:1,role:'manager',companyId:1}};const stage=get(`SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.kind='sales' ORDER BY s.local_position LIMIT 1`);
  const deal=await routeApi({method:'POST'},null,new URL('http://local/api/deals'),{title:'Negócio descartável',contact_id:1,stage_id:stage.id},context);
  await routeApi({method:'DELETE'},null,new URL(`http://local/api/deals/${deal.id}`),{},context);
  assert.equal(get('SELECT COUNT(*) AS count FROM deals WHERE id=?',[deal.id]).count,0);
  assert.equal(get('SELECT COUNT(*) AS count FROM contacts WHERE id=1').count,1);
});

test('personaliza etapas do pipeline por empresa e adiciona coluna', async () => {
  const context = { user: { id: 1, role: 'manager', companyId: 1 } };
  const pipeline = get("SELECT id FROM pipelines WHERE kind='sales' ORDER BY id LIMIT 1");
  const before = await routeApi({ method: 'GET' }, null, new URL(`http://local/api/pipeline?pipeline_id=${pipeline.id}`), {}, context);
  const stages = before.stages.map((stage,index)=>({id:stage.id,name:index===0?'Entrada personalizada':stage.name}));
  stages.push({name:'Negociação final'});
  await routeApi({ method: 'PUT' }, null, new URL(`http://local/api/pipelines/${pipeline.id}/stages`), { stages }, context);
  const after = await routeApi({ method: 'GET' }, null, new URL(`http://local/api/pipeline?pipeline_id=${pipeline.id}`), {}, context);
  assert.equal(after.stages[0].name, 'Entrada personalizada');
  assert.equal(after.stages.at(-1).name, 'Negociação final');
});

test('negócio ganho preserva a venda e o tipo Lead sem criar atendimento não configurado', async () => {
  const source=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.kind='sales' AND p.company_id=1 ORDER BY s.local_position LIMIT 1"),contact=Number(run("INSERT INTO contacts(company_id,phone,name) VALUES(1,'core-won-independent','Venda independente')").lastInsertRowid),deal={id:Number(run("INSERT INTO deals(contact_id,stage_id,title,value_cents) VALUES(?,?,'Venda preservada',12345)",[contact,source.id]).lastInsertRowid),contact_id:contact};
  await routeApi({ method: 'PATCH' }, null, new URL(`http://local/api/deals/${deal.id}`), { status: 'won' }, { user: { id: 1, role: 'manager', companyId: 1 } });
  const moved = get(`SELECT d.status, p.kind, c.lifecycle, c.commercial_type,c.qualification FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id
    JOIN pipelines p ON p.id=s.pipeline_id JOIN contacts c ON c.id=d.contact_id WHERE d.id=?`, [deal.id]);
  assert.equal(moved.status, 'won');
  assert.equal(moved.kind, 'sales');
  assert.equal(moved.lifecycle, 'lead');assert.equal(moved.commercial_type,'lead');assert.equal(moved.qualification,'customer');
  assert.equal(get('SELECT historical_commercial_won FROM deals WHERE id=?',[deal.id]).historical_commercial_won,1);const customers=db.prepare("SELECT d.* FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id WHERE d.contact_id=? AND p.kind='customers'").all(contact);assert.equal(customers.length,0);assert.ok(get('SELECT id FROM approved_deals WHERE id=?',[deal.id]));
});

test('negócio perdido usa arquivo por padrão e preserva a retomada escolhida explicitamente', async () => {
  const deal=get("SELECT id,contact_id FROM deals WHERE status='open' ORDER BY id LIMIT 1");
  const context={user:{id:1,role:'manager',companyId:1}};
  const contact=Number(run("INSERT INTO contacts(company_id,phone,name) VALUES(1,'core-loss-optional','Perda sem motivo')").lastInsertRowid),stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=1 AND p.kind='sales' ORDER BY s.id LIMIT 1"),unknown=Number(run("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Perda opcional')",[contact,stage.id]).lastInsertRowid);
  await assert.rejects(()=>routeApi({method:'PATCH'},null,new URL(`http://local/api/deals/${unknown}`),{status:'lost'},context),error=>error.statusCode===400);assert.equal(get('SELECT status FROM deals WHERE id=?',[unknown]).status,'open');await routeApi({method:'PATCH'},null,new URL(`http://local/api/deals/${unknown}`),{status:'lost',lost_reason:'Sem retorno'},context);const archived=get('SELECT lost_reason,loss_reason_id,recovery_strategy FROM deals WHERE id=?',[unknown]);assert.equal(archived.lost_reason,'Sem retorno');assert.ok(archived.loss_reason_id);assert.equal(archived.recovery_strategy,'arquivar');
  await routeApi({method:'PATCH'},null,new URL(`http://local/api/deals/${deal.id}`),{status:'lost',lost_reason:'Preço',recovery_strategy:'retomada'},context);
  assert.equal(get('SELECT recovery_strategy FROM deals WHERE id=?',[deal.id]).recovery_strategy,'retomada');
  const recovery=get("SELECT d.status,p.name FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id WHERE d.source_deal_id=?",[deal.id]);
  assert.equal(recovery.status,'open');assert.equal(recovery.name,'Retomada');
});

test('automatiza ganho e perda para etapas de outros funis', async()=>{
  const context={user:{id:1,role:'manager',companyId:1}};const source=get("SELECT id FROM pipelines WHERE kind='sales' LIMIT 1");const sourceStage=get('SELECT id FROM pipeline_stages WHERE pipeline_id=? ORDER BY local_position LIMIT 1',[source.id]);const target=get("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE lower(p.name)='retomada' ORDER BY s.local_position LIMIT 1");
  const customerTarget=get("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.kind='customers' AND p.company_id=1 ORDER BY s.local_position LIMIT 1");await routeApi({method:'PUT'},null,new URL('http://local/api/pipeline-outcome-rules'),{pipeline_id:source.id,won_stage_id:customerTarget.id,lost_stage_id:target.id},context);
  for(const outcome of ['won','lost']){const contact=Number(run('INSERT INTO contacts(company_id,phone,name) VALUES(1,?,?)',[`core-outcome:${outcome}`,`Automação ${outcome}`]).lastInsertRowid),deal=await routeApi({method:'POST'},null,new URL('http://local/api/deals'),{title:`Automação ${outcome}`,contact_id:contact,stage_id:sourceStage.id},context);const body=outcome==='won'?{status:'won'}:{status:'lost',lost_reason:'Sem prioridade',recovery_strategy:'arquivar'};await routeApi({method:'PATCH'},null,new URL(`http://local/api/deals/${deal.id}`),body,context);const followup=get("SELECT s.pipeline_id FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id WHERE d.source_deal_id=? AND d.status='open'",[deal.id]);assert.equal(followup.pipeline_id,outcome==='won'?customerTarget.pipeline_id:target.pipeline_id);}
});

test('conversa avança o card automaticamente conforme os sinais configurados na etapa',async()=>{
  const context={user:{id:1,role:'manager',companyId:1}};const pipeline=get("SELECT id FROM pipelines WHERE kind='sales' ORDER BY is_default DESC,id LIMIT 1");
  const stages=db.prepare('SELECT id FROM pipeline_stages WHERE pipeline_id=? ORDER BY local_position').all(pipeline.id);const target=stages[2];
  await routeApi({method:'PUT'},null,new URL('http://local/api/pipeline-conversation-rules'),{pipeline_id:pipeline.id,rules:[{stage_id:target.id,trigger_phrases:['quero avançar','vamos marcar a apresentação']}]},context);
  const contactId=Number(run("INSERT INTO contacts(company_id,phone,name,company) VALUES (1,'+5511999990088','Lead automação','Empresa áudio')").lastInsertRowid);
  run('UPDATE contacts SET custom_fields=? WHERE id=?',[JSON.stringify({commercial:{need:{value:'Organizar vendas'},timeframe:{value:'Este mês'},decision_role:{value:'Sou responsável'}}}),contactId]);
  const conversationId=Number(run('INSERT INTO conversations(contact_id,assigned_to) VALUES (?,1)',[contactId]).lastInsertRowid);
  const deal=await routeApi({method:'POST'},null,new URL('http://local/api/deals'),{title:'Teste de avanço pela conversa',contact_id:contactId,stage_id:stages[0].id},context);
  run("INSERT INTO tasks(company_id,contact_id,deal_id,title,type,status,google_event_id,due_at) VALUES (1,?,?,'Demonstração confirmada','meeting','pending','calendar-test',?)",[contactId,deal.id,new Date(Date.now()+3600000).toISOString()]);
  const messageId=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES (?,'inbound','contact',?,'received')",[conversationId,'Quero saber como funciona e quero avançar com vocês.']).lastInsertRowid);
  await processInboundMessage(conversationId,messageId);
  assert.equal(get('SELECT stage_id FROM deals WHERE id=?',[deal.id]).stage_id,target.id);
  const activity=get("SELECT description,metadata FROM activities WHERE deal_id=? AND action='conversation_stage_move' ORDER BY id DESC LIMIT 1",[deal.id]);assert.match(activity.description,/Conversa moveu/);assert.match(activity.metadata,/quero avançar/);
  const laterMessage=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES (?,'inbound','contact',?,'received')",[conversationId,'Como funciona esse recurso no dia a dia?']).lastInsertRowid);await processInboundMessage(conversationId,laterMessage);assert.equal(get('SELECT stage_id FROM deals WHERE id=?',[deal.id]).stage_id,target.id,'a automação nunca deve regredir o card');
  const listed=await routeApi({method:'GET'},null,new URL(`http://local/api/pipeline-conversation-rules?pipeline_id=${pipeline.id}`),{},context);assert.deepEqual(listed[0].trigger_phrases,['quero avançar','vamos marcar a apresentação']);
});

test('tarefas podem ter todos os dados editados, ser reagendadas e excluídas', async()=>{
  const context={user:{id:1,role:'manager',companyId:1}};const due=new Date(Date.now()+3600000).toISOString();
  const task=await routeApi({method:'POST'},null,new URL('http://local/api/tasks'),{title:'Teste editável',assigned_to:1,due_at:due},context);
  const nextDue=new Date(Date.now()+7200000).toISOString();
  const changed=await routeApi({method:'PATCH'},null,new URL(`http://local/api/tasks/${task.id}`),{title:'Teste reagendado',description:'Descrição atualizada',due_at:nextDue,assigned_to:2,type:'meeting',priority:'high'},context);
  assert.equal(changed.title,'Teste reagendado');assert.equal(changed.description,'Descrição atualizada');assert.equal(changed.due_at,nextDue);assert.equal(changed.assigned_to,2);assert.equal(changed.type,'meeting');assert.equal(changed.priority,'high');
  await routeApi({method:'DELETE'},null,new URL(`http://local/api/tasks/${task.id}`),{},context);assert.equal(get('SELECT COUNT(*) n FROM tasks WHERE id=?',[task.id]).n,0);
});

test('ações em lote alteram somente tarefas selecionadas da empresa ativa', async()=>{
  const context={user:{id:1,role:'manager',companyId:1}};
  const first=await routeApi({method:'POST'},null,new URL('http://local/api/tasks'),{title:'Lote um',assigned_to:1},context);
  const second=await routeApi({method:'POST'},null,new URL('http://local/api/tasks'),{title:'Lote dois',assigned_to:1},context);
  const otherCompany=Number(run("INSERT INTO company_profiles(name,slug,status,created_by) VALUES ('Cliente tarefas','cliente-tarefas','active',1)").lastInsertRowid);
  const external=Number(run("INSERT INTO tasks(company_id,assigned_to,title,type,status,created_by) VALUES (?,1,'Não alterar','followup','pending','human')",[otherCompany]).lastInsertRowid);
  const ids=[first.id,second.id,external];const dueAt=new Date(Date.now()+86400000).toISOString();
  const updated=await routeApi({method:'PATCH'},null,new URL('http://local/api/tasks/bulk'),{ids,action:'update',assigned_to:2,due_at:dueAt},context);
  assert.equal(updated.updated,2);assert.equal(get('SELECT assigned_to FROM tasks WHERE id=?',[first.id]).assigned_to,2);assert.equal(get('SELECT due_at FROM tasks WHERE id=?',[second.id]).due_at,dueAt);
  await routeApi({method:'PATCH'},null,new URL('http://local/api/tasks/bulk'),{ids:[first.id,second.id],action:'move',type:'meeting'},context);
  assert.equal(get('SELECT type FROM tasks WHERE id=?',[first.id]).type,'meeting');
  await routeApi({method:'PATCH'},null,new URL('http://local/api/tasks/bulk'),{ids:[first.id,second.id],action:'reschedule',reschedule:'next-monday'},context);
  assert.equal(get('SELECT status FROM tasks WHERE id=?',[second.id]).status,'pending');
  await routeApi({method:'PATCH'},null,new URL('http://local/api/tasks/bulk'),{ids:[first.id,second.id,external],action:'complete'},context);
  assert.equal(get('SELECT status FROM tasks WHERE id=?',[first.id]).status,'completed');assert.equal(get('SELECT status FROM tasks WHERE id=?',[external]).status,'pending');
  const removed=await routeApi({method:'DELETE'},null,new URL('http://local/api/tasks/bulk'),{ids:[first.id,second.id,external]},context);
  assert.equal(removed.deleted,2);assert.equal(get('SELECT COUNT(*) n FROM tasks WHERE id=?',[external]).n,1);
});

test('agente aprende correções aprovadas e as aplica nas próximas simulações',async()=>{
  const context={user:{id:1,role:'manager',companyId:1}};
  const first=await routeApi({method:'POST'},null,new URL('http://local/api/agent/preview'),{question:'O serviço está caro, por que vale a pena?'},context);
  assert.ok(first.response);assert.ok(first.intent);
  const rule=await routeApi({method:'POST'},null,new URL('http://local/api/agent/learning'),{instruction:'Termine respostas comerciais com uma pergunta relevante.',applies_to:'Toda a jornada comercial',example_question:'Está caro',original_response:first.response,corrected_response:'Entendo sua preocupação. Qual resultado você quer priorizar?',source_type:'preview',approve:true},context);
  assert.equal(rule.status,'approved');
  const originalFetch=globalThis.fetch;process.env.AI_API_URL='https://modelo.test/chat/completions';process.env.AI_API_KEY='teste';process.env.AI_MODEL='modelo-real-teste';
  globalThis.fetch=async(_url,options)=>{const request=JSON.parse(options.body);assert.match(request.messages[0].content,new RegExp(`ID ${rule.id}`));return new Response(JSON.stringify({model:'modelo-real-teste',choices:[{message:{content:JSON.stringify({response:'Entendo sua preocupação. Qual resultado você quer priorizar?',applied_rule_ids:[rule.id]})}}],usage:{prompt_tokens:100,completion_tokens:18}}),{status:200,headers:{'content-type':'application/json'}});};
  let second;try{second=await routeApi({method:'POST'},null,new URL('http://local/api/agent/preview'),{question:'Quero entender melhor a proposta.'},context);}finally{globalThis.fetch=originalFetch;delete process.env.AI_API_URL;delete process.env.AI_API_KEY;delete process.env.AI_MODEL;}
  assert.equal(second.generation.live,true);assert.equal(second.generation.model,'modelo-real-teste');assert.deepEqual(second.applied_rules.map(item=>item.id),[rule.id]);
  const rules=await routeApi({method:'GET'},null,new URL('http://local/api/agent/learning'),{},context);assert.ok(rules.some(item=>item.id===rule.id&&item.applies_to==='Toda a jornada comercial'));
  await routeApi({method:'DELETE'},null,new URL(`http://local/api/agent/learning/${rule.id}`),{},context);
});

test('fallback local não afirma que regras foram aplicadas',async()=>{
  const context={user:{id:1,role:'manager',companyId:1}};const rule=await routeApi({method:'POST'},null,new URL('http://local/api/agent/learning'),{instruction:'Use uma saudação especial.',applies_to:'Saudação',source_type:'manual',approve:true},context);
  const preview=await routeApi({method:'POST'},null,new URL('http://local/api/agent/preview'),{question:'Quanto custa o serviço?'},context);
  assert.equal(preview.generation.live,false);assert.deepEqual(preview.applied_rules,[]);
  await routeApi({method:'DELETE'},null,new URL(`http://local/api/agent/learning/${rule.id}`),{},context);
});

test('reconhece o OIDC entregue pela Vercel no contexto da requisição',async()=>{
  const status=await runWithRequestContext({headers:{'x-vercel-oidc-token':'token-de-teste'}},async()=>agentModelStatus());
  assert.equal(status.configured,true);assert.equal(status.provider,'Vercel AI Gateway');assert.equal(status.model,'openai/gpt-5.4-mini');
});

test('protege credenciais da Meta e expõe apenas dados mascarados', async () => {
  const context = { user: { id:platformStaffId, role: 'manager', isMaster:true, companyId:1 } };
  const saved = await routeApi({ method: 'PUT', headers: { host: 'localhost:3210' } }, null, new URL('http://local/api/meta/config'), {
    access_token: 'token-super-secreto', phone_number_id: '123456789', business_account_id: '987654321', app_secret: 'app-secret', verify_token: 'verify-secret', api_version: 'v23.0'
  }, context);
  assert.equal(saved.connected, false);
  assert.equal(saved.oauth_connected, false);
  assert.equal(saved.phone_number_id, '••••6789');
  assert.equal(Object.hasOwn(saved, 'access_token'), false);
  assert.doesNotMatch(get("SELECT value FROM settings WHERE key='integration:meta-whatsapp'").value, /token-super-secreto/);
  const originalFetch=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls+=1;return {ok:true,json:async()=>calls===1?{display_phone_number:'+55 11 99999-9999',verified_name:'Atenva Teste',quality_rating:'GREEN'}:{success:true}};};
  try{const connected=await routeApi({method:'POST'},null,new URL('http://local/api/meta/test'),{},context);assert.equal(connected.connected,true);assert.equal(connected.webhooks_subscribed,true);}finally{globalThis.fetch=originalFetch;}
});

test('Cloud API oficial isola empresas, roteia webhooks e envia pela Meta', async () => {
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Cliente Cloud','cliente-cloud','active')").lastInsertRowid);
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,1,'owner',1)",[companyId]);
  const context={user:{id:platformStaffId,role:'admin',companyRole:'owner',isMaster:true,companyId}};
  await routeApi({method:'PUT'},null,new URL('http://local/api/meta/config'),{access_token:'cloud-token-2',phone_number_id:'222222',business_account_id:'333333',app_secret:'shared-app-secret',verify_token:'shared-verify-token',api_version:'v23.0'},context);
  const originalFetch=globalThis.fetch;let phase='connect';let messageIndex=0;const requests=[];let uploadedAudio;
  globalThis.fetch=async(url,options={})=>{requests.push({url:String(url),options});if(phase==='connect')return {ok:true,json:async()=>requests.length%2?{display_phone_number:'+55 11 98888-7777',verified_name:'Cliente Cloud',quality_rating:'GREEN'}:{success:true}};if(phase==='blocked')return {ok:false,status:400,json:async()=>({error:{code:131030,message:'Recipient phone number not in allowed list'}})};if(String(url).endsWith('/media-1'))return {ok:true,json:async()=>({mime_type:uploadedAudio.type,file_size:phase==='mismatch'?0:uploadedAudio.size})};if(String(url).includes('/media')){uploadedAudio=options.body.get('file');return {ok:true,json:async()=>({id:'media-1'})};}return {ok:true,json:async()=>({messages:[{id:`wamid.cloud.${++messageIndex}`}]})};};
  try{
    const connected=await routeApi({method:'POST'},null,new URL('http://local/api/meta/test'),{},context);assert.equal(connected.connected,true);phase='send';requests.length=0;
    const serviceContact=Number(run("INSERT INTO contacts(company_id,phone,whatsapp_id,name) VALUES (?,'+551198887766','551198887700','Contato Cloud')",[companyId]).lastInsertRowid);
    const conversationId=Number(run('INSERT INTO conversations(contact_id,customer_window_until) VALUES (?,?)',[serviceContact,new Date(Date.now()+3600000).toISOString()]).lastInsertRowid);
    const sent=await sendWhatsAppText('551198887766','Mensagem oficial',companyId);assert.equal(sent.simulated,false);assert.match(requests[0].url,/222222\/messages/);assert.equal(requests[0].options.headers.Authorization,'Bearer cloud-token-2');
    requests.length=0;const manual=await routeApi({method:'POST'},null,new URL(`http://local/api/conversations/${conversationId}/messages`),{content:'Resposta manual'},context);assert.equal(manual.status,'sent');assert.equal(JSON.parse(requests[0].options.body).to,'551198887700');
    requests.length=0;const quoted=await routeApi({method:'POST'},null,new URL(`http://local/api/conversations/${conversationId}/messages`),{content:'Resposta vinculada',reply_to_id:manual.id},context);assert.equal(JSON.parse(requests[0].options.body).context.message_id,manual.provider_message_id);assert.equal(quoted.message.metadata.reply.local_id,manual.id);
    requests.length=0;await routeApi({method:'POST'},null,new URL(`http://local/api/conversations/${conversationId}/messages/${manual.id}/actions`),{action:'reaction',emoji:'👍'},context);assert.equal(JSON.parse(requests[0].options.body).reaction.message_id,manual.provider_message_id);assert.equal(JSON.parse(requests[0].options.body).type,'reaction');assert.equal(JSON.parse(requests[0].options.body).to,'551198887700');
    phase='blocked';await assert.rejects(()=>sendWhatsAppText('551198887700','Mensagem bloqueada',companyId,{conversationId}),error=>error.code==='WHATSAPP_RECIPIENT_NOT_ALLOWED'&&/destinatário.*autorizado/i.test(error.message));phase='send';requests.length=0;
    const audio=await sendWhatsAppAudio('551198887766',Buffer.from('audio-test').toString('base64'),companyId);assert.equal(audio.simulated,false);assert.ok(requests.some(item=>item.url.includes('/222222/media')));
    phase='mismatch';requests.length=0;await assert.rejects(()=>sendWhatsAppAudio('551198887766',Buffer.from('audio-test').toString('base64'),companyId),error=>error.code==='AUDIO_UPLOAD_MISMATCH');assert.equal(requests.some(item=>item.url.endsWith('/messages')),false);phase='send';
    requests.length=0;const outboundAudio=await routeApi({method:'POST'},null,new URL(`http://local/api/conversations/${conversationId}/audio`),{data_base64:readFileSync(new URL('./fixtures/voice.ogg',import.meta.url)).toString('base64'),mime_type:'audio/ogg'},context);
    assert.equal(outboundAudio.simulated,false);assert.equal(get('SELECT type FROM messages WHERE id=?',[outboundAudio.id]).type,'audio');
    assert.equal(JSON.parse(requests.at(-1).options.body).audio.voice,true);assert.equal(uploadedAudio.type,'audio/ogg');const storedVoice=JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[outboundAudio.id]).metadata);assert.equal(storedVoice.voice_note,true);assert.equal(storedVoice.provider_audio_codec,'opus');assert.equal(storedVoice.audio_data,'data:audio/ogg;base64,'+readFileSync(new URL('./fixtures/voice.ogg',import.meta.url)).toString('base64'));
    assert.ok(requests.some(item=>item.url.includes('/222222/media')));
    requests.length=0;const attachedAudio=await routeApi({method:'POST'},null,new URL(`http://local/api/conversations/${conversationId}/audio`),{data_base64:readFileSync(new URL('./fixtures/voice.ogg',import.meta.url)).toString('base64'),mime_type:'audio/ogg',voice_note:false},context);assert.equal(JSON.parse(requests.at(-1).options.body).audio.voice,undefined);assert.equal(JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[attachedAudio.id]).metadata).voice_note,false);
    requests.length=0;const attachment=await routeApi({method:'POST'},null,new URL(`http://local/api/conversations/${conversationId}/attachments`),{data_base64:Buffer.from('%PDF-1.4\n%%EOF').toString('base64'),mime_type:'application/pdf',filename:'proposta.pdf',caption:'Proposta'},context);
    assert.equal(get('SELECT type FROM messages WHERE id=?',[attachment.id]).type,'document');
    const attachmentPayload=JSON.parse(requests.at(-1).options.body);assert.equal(attachmentPayload.type,'document');assert.equal(attachmentPayload.document.filename,'proposta.pdf');assert.equal(attachmentPayload.to,'551198887700');
    requests.length=0;await assert.rejects(()=>routeApi({method:'POST'},null,new URL(`http://local/api/conversations/${conversationId}/attachments`),{data_base64:Buffer.from('%PDF-1.4').toString('base64'),mime_type:'application/pdf'},{user:{id:1,role:'admin',companyId:1}}),e=>e.statusCode===404);assert.equal(requests.length,0);
    await routeApi({method:'PUT'},null,new URL('http://local/api/agent/config'),{autonomy_level:0},context);
    const payload={object:'whatsapp_business_account',entry:[{id:'333333',changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{display_phone_number:'551198887766',phone_number_id:'222222'},contacts:[{profile:{name:'Lead Oficial'},wa_id:'551197771111'}],messages:[{from:'551197771111',id:'wamid.inbound.cloud',timestamp:'1791840000',type:'text',text:{body:'Olá pela API oficial'}}]}}]}]};
    const result=await processWebhook(payload);assert.equal(result.length,1);assert.ok(get("SELECT 1 AS found FROM contacts WHERE company_id=? AND whatsapp_id='551197771111'",[companyId]).found);
  }finally{globalThis.fetch=originalFetch;}
});

test('Embedded Signup conecta um cliente em um fluxo e valida que o número pertence à WABA', async () => {
  const previous={META_APP_ID:process.env.META_APP_ID,META_APP_SECRET:process.env.META_APP_SECRET,META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID:process.env.META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID,META_TECH_PROVIDER_APPROVED:process.env.META_TECH_PROVIDER_APPROVED};
  Object.assign(process.env,{META_APP_ID:'embedded-app',META_APP_SECRET:'embedded-secret',META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID:'embedded-config',META_TECH_PROVIDER_APPROVED:'true'});
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Cliente Embedded','cliente-embedded','active')").lastInsertRowid);
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,1,'owner',1)",[companyId]);
  const context={user:{id:1,role:'admin',companyRole:'owner',companyId}};const originalFetch=globalThis.fetch;const requests=[];
  globalThis.fetch=async(url,options={})=>{const address=String(url);requests.push({address,options});
    if(address.includes('/oauth/access_token'))return {ok:true,json:async()=>({access_token:'embedded-client-token'})};
    if(address.includes('/444444/phone_numbers'))return {ok:true,json:async()=>({data:[{id:'555555',verified_name:'Cliente Embedded',display_phone_number:'+55 11 95555-5555',quality_rating:'GREEN'},{id:'666666',verified_name:'Cliente Comercial',display_phone_number:'+55 11 96666-6666',quality_rating:'GREEN'}]})};
    if(address.includes('/444444/subscribed_apps'))return {ok:true,json:async()=>({success:true})};
    if(address.includes('/555555/register')||address.includes('/666666/register'))return {ok:true,json:async()=>({success:true})};
    if(address.includes('/444444?'))return {ok:true,json:async()=>({id:'444444',name:'WABA Cliente'})};
    return {ok:false,json:async()=>({error:{message:'requisição inesperada'}})};
  };
  try{
    await assert.rejects(()=>routeApi({method:'POST'},null,new URL('http://local/api/meta/whatsapp/embedded-signup'),{code:'one-time-code',waba_id:'444444',phone_number_id:'999999'},context),/não pertence/);
    const connected=await routeApi({method:'POST'},null,new URL('http://local/api/meta/whatsapp/embedded-signup'),{code:'one-time-code-2',waba_id:'444444',phone_number_id:'555555'},context);
    assert.equal(get('SELECT autonomy_level FROM company_agent_config WHERE company_id=?',[companyId]).autonomy_level,0);
    assert.equal(JSON.parse(get('SELECT followup_rules FROM company_agent_config WHERE company_id=?',[companyId]).followup_rules).enabled,false);
    assert.equal(connected.connected,true);assert.equal(connected.onboarding_method,'embedded_signup');assert.equal(connected.two_step_pin_configured,true);assert.equal(connected.initial_sync.synced,true);
    assert.ok(requests.some(item=>item.address.includes('/444444/subscribed_apps')&&item.options.method==='POST'));
    const registration=requests.find(item=>item.address.includes('/555555/register'));assert.match(JSON.parse(registration.options.body).pin,/^\d{6}$/);
    assert.equal(publicMetaConfig(companyId).display_phone_number,'+55 11 95555-5555');
    const second=await routeApi({method:'POST'},null,new URL('http://local/api/meta/whatsapp/embedded-signup'),{code:'one-time-code-3',waba_id:'444444',phone_number_id:'666666'},context);
    assert.equal(second.whatsapp_numbers.length,2);assert.equal(second.whatsapp_numbers.find(number=>number.phone_number_id==='666666').active,true);
    const switched=await routeApi({method:'PUT'},null,new URL('http://local/api/meta/whatsapp/numbers/active'),{phone_number_id:'555555'},context);
    assert.equal(switched.whatsapp_numbers.find(number=>number.phone_number_id==='555555').active,true);
    assert.equal(switched.display_phone_number,'+55 11 95555-5555');
  }finally{globalThis.fetch=originalFetch;for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test('Embedded Signup v4 conecta o WhatsApp Business existente e solicita sincronização', async () => {
  const keys=['META_APP_ID','META_APP_SECRET','META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID','META_TECH_PROVIDER_APPROVED','WHATSAPP_API_VERSION'];
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  Object.assign(process.env,{META_APP_ID:'coexistence-app',META_APP_SECRET:'coexistence-secret',META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID:'coexistence-config',META_TECH_PROVIDER_APPROVED:'true',WHATSAPP_API_VERSION:'v26.0'});
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Cliente Coexistence','cliente-coexistence','active')").lastInsertRowid);
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,1,'owner',1)",[companyId]);
  const context={user:{id:1,role:'admin',companyRole:'owner',companyId}};const originalFetch=globalThis.fetch;const requests=[];
  globalThis.fetch=async(url,options={})=>{const address=String(url);requests.push({address,options});
    if(address.includes('/oauth/access_token'))return {ok:true,json:async()=>({access_token:'coexistence-token',expires_in:3600})};
    if(address.includes('/777777/phone_numbers'))return {ok:true,json:async()=>({data:[{id:'888888',verified_name:'WhatsApp do Cliente',display_phone_number:'+55 61 99999-0000',quality_rating:'GREEN',is_on_biz_app:true,platform_type:'SMB'}]})};
    if(address.includes('/777777/subscribed_apps'))return {ok:true,json:async()=>({success:true})};
    if(address.includes('/888888/smb_app_data'))return {ok:true,json:async()=>({request_id:`sync-${requests.length}`})};
    if(address.includes('/777777?'))return {ok:true,json:async()=>({id:'777777',name:'WABA Coexistence'})};
    return {ok:false,json:async()=>({error:{message:'requisição inesperada'}})};
  };
  try{
    const connected=await routeApi({method:'POST'},null,new URL('http://local/api/meta/whatsapp/embedded-signup'),{code:'coexistence-code',waba_id:'777777',onboarding_type:'coexistence'},context);
    assert.equal(connected.connected,true);assert.equal(connected.coexistence,true);assert.equal(connected.onboarding_method,'embedded_signup_coexistence');assert.equal(connected.two_step_pin_configured,false);
    assert.equal(requests.some(item=>item.address.includes('/register')),false);
    const syncRequests=requests.filter(item=>item.address.includes('/888888/smb_app_data'));
    assert.equal(syncRequests.length,2);
    assert.deepEqual(syncRequests.map(item=>JSON.parse(item.options.body).sync_type),['smb_app_state_sync','history']);
    assert.equal(connected.history_sync_requested_at!==null,true);
  }finally{globalThis.fetch=originalFetch;for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
});

test('Embedded Signup bloqueia clientes antes da liberação e mantém teste disponível para Master', async () => {
  const keys=['META_APP_ID','META_APP_SECRET','META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID','META_TECH_PROVIDER_APPROVED'];
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  Object.assign(process.env,{META_APP_ID:'pending-app',META_APP_SECRET:'pending-secret',META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID:'pending-config'});delete process.env.META_TECH_PROVIDER_APPROVED;
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Cliente Meta Pendente','cliente-meta-pendente','active')").lastInsertRowid);
  const customer={user:{id:1,role:'admin',isMaster:false,companyRole:'admin',companyId}};
  const master={user:{id:platformStaffId,role:'admin',isMaster:true,companyRole:'owner',companyId}};
  let fetchCalls=0;const originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,options={})=>{fetchCalls+=1;const address=String(url);
    if(address.includes('/oauth/access_token'))return {ok:true,json:async()=>({access_token:'master-test-token'})};
    if(address.includes('/919191/phone_numbers'))return {ok:true,json:async()=>({data:[{id:'929292',verified_name:'Teste Master',display_phone_number:'+55 11 90000-0000',quality_rating:'GREEN'}]})};
    if(address.includes('/919191/subscribed_apps'))return {ok:true,json:async()=>({success:true})};
    if(address.includes('/929292/register'))return {ok:true,json:async()=>({success:true})};
    if(address.includes('/919191?'))return {ok:true,json:async()=>({id:'919191',name:'WABA Teste'})};
    return {ok:false,json:async()=>({error:{message:'sem dados de analytics no teste'}})};
  };
  try{
    await assert.rejects(()=>routeApi({method:'POST'},null,new URL('http://local/api/meta/whatsapp/embedded-signup'),{code:'customer-code',waba_id:'919191',phone_number_id:'929292'},customer),error=>error.statusCode===503&&/aguardando liberação de produção/i.test(error.message));
    assert.equal(fetchCalls,0);
    const connected=await routeApi({method:'POST'},null,new URL('http://local/api/meta/whatsapp/embedded-signup'),{code:'master-code',waba_id:'919191',phone_number_id:'929292'},master);
    assert.equal(connected.connected,true);assert.equal(connected.onboarding_method,'embedded_signup');assert.ok(fetchCalls>0);
    await assert.rejects(()=>routeApi({method:'PUT'},null,new URL('http://local/api/meta/config'),{access_token:'x'},customer),error=>error.statusCode===403&&/exclusiva do suporte Atenva/i.test(error.message));
  }finally{globalThis.fetch=originalFetch;for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
});

test('Embedded Signup mantém token, WABA e número isolados entre clientes', async () => {
  const keys=['META_APP_ID','META_APP_SECRET','META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID','META_TECH_PROVIDER_APPROVED'];
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  Object.assign(process.env,{META_APP_ID:'tenant-app',META_APP_SECRET:'tenant-secret',META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID:'tenant-config',META_TECH_PROVIDER_APPROVED:'true'});
  const companyA=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Tenant Embedded A','tenant-embedded-a','active')").lastInsertRowid);
  const companyB=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Tenant Embedded B','tenant-embedded-b','active')").lastInsertRowid);
  const contextA={user:{id:1,role:'admin',isMaster:false,companyRole:'admin',companyId:companyA}};
  const contextB={user:{id:1,role:'admin',isMaster:false,companyRole:'admin',companyId:companyB}};
  const requests=[];const originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,options={})=>{const address=String(url);requests.push({address,options});
    if(address.includes('/oauth/access_token'))return {ok:true,json:async()=>({access_token:address.includes('code=code-a')?'tenant-token-a':'tenant-token-b'})};
    if(address.includes('/111100/phone_numbers'))return {ok:true,json:async()=>({data:[{id:'111101',verified_name:'Tenant A',display_phone_number:'+55 11 91111-0101',quality_rating:'GREEN'}]})};
    if(address.includes('/222200/phone_numbers'))return {ok:true,json:async()=>({data:[{id:'222201',verified_name:'Tenant B',display_phone_number:'+55 11 92222-0201',quality_rating:'GREEN'}]})};
    if(address.includes('/111100?')||address.includes('/222200?'))return {ok:true,json:async()=>({id:address.includes('/111100?')?'111100':'222200',name:'WABA tenant'})};
    if(address.includes('/subscribed_apps')||address.includes('/register'))return {ok:true,json:async()=>({success:true})};
    if(address.includes('/messages'))return {ok:true,json:async()=>({messages:[{id:`wamid.${address.includes('/111101/')?'a':'b'}`}]})};
    return {ok:false,json:async()=>({error:{message:'sem dados de analytics no teste'}})};
  };
  try{
    await routeApi({method:'POST'},null,new URL('http://local/api/meta/whatsapp/embedded-signup'),{code:'code-a',waba_id:'111100',phone_number_id:'111101'},contextA);
    await routeApi({method:'POST'},null,new URL('http://local/api/meta/whatsapp/embedded-signup'),{code:'code-b',waba_id:'222200',phone_number_id:'222201'},contextB);
    const storedA=metaConfig(companyA);const storedB=metaConfig(companyB);
    assert.equal(storedA.accessToken,'tenant-token-a');assert.equal(storedA.businessAccountId,'111100');assert.equal(storedA.phoneNumberId,'111101');
    assert.equal(storedB.accessToken,'tenant-token-b');assert.equal(storedB.businessAccountId,'222200');assert.equal(storedB.phoneNumberId,'222201');
    assert.notEqual(storedA.accessToken,storedB.accessToken);assert.notEqual(storedA.businessAccountId,storedB.businessAccountId);assert.notEqual(storedA.phoneNumberId,storedB.phoneNumberId);
  }finally{globalThis.fetch=originalFetch;for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
});
test('qualifica Lead, MQL e SQL usando pontuação e Kanban', async () => {
  const context = { user: { id: 1, role: 'admin', companyRole: 'admin', companyId: 1 } };
  const stages = await routeApi({ method: 'GET' }, null, new URL('http://local/api/qualification/config'), {}, context);
  await routeApi({ method: 'PUT' }, null, new URL('http://local/api/qualification/config'), {
    expected_config_version: stages.config_version, mql_min_score: 50, sql_min_score: 80, mql_stage_id: stages.stages[1].id, sql_stage_id: stages.stages[2].id, required_fields: ['phone', 'company'], sql_required_fields: [], auto_move: true
  }, context);
  assert.ok(get("SELECT COUNT(*) AS count FROM contacts WHERE qualification='mql'").count > 0);
  assert.ok(get("SELECT COUNT(*) AS count FROM contacts WHERE qualification='sql'").count > 0);
});

test('salva critérios e movimentação separadamente sem sobrescrever o playbook', async () => {
  const context = { user: { id: 1, role: 'admin', companyRole: 'admin', companyId: 1 } };
  const url = new URL('http://local/api/qualification/config');
  const initial = await routeApi({ method: 'GET' }, null, url, {}, context);
  const before = initial.config;
  const toggled = await routeApi({ method: 'PUT' }, null, url, { auto_move: false, expected_config_version: initial.config_version }, context);
  for (const key of ['mql_min_score', 'sql_min_score', 'mql_stage_id', 'sql_stage_id', 'required_fields', 'sql_required_fields']) {
    assert.deepEqual(toggled[key], before[key], key);
  }
  assert.equal(toggled.auto_move, 0);
  const criteria = await routeApi({ method: 'PUT' }, null, url, {
    expected_config_version: toggled.config_version, mql_min_score: 51, sql_min_score: 85, required_fields: ['phone'], sql_required_fields: ['need', 'budget']
  }, context);
  assert.equal(criteria.auto_move, 0);
  assert.equal(criteria.mql_min_score, 51);
  assert.equal(criteria.sql_min_score, 85);
  assert.equal(criteria.mql_stage_id, before.mql_stage_id);
  assert.deepEqual(criteria.required_fields, ['phone']);
  assert.deepEqual(criteria.sql_required_fields, ['need', 'budget']);
  await routeApi({ method: 'PUT' }, null, url, { ...before, expected_config_version: criteria.config_version }, context);
});

test('importa campanha de planilha, remove duplicados e exige consentimento', async () => {
  const context = { user: { id: 1, role: 'manager', companyId: 1 } };
  const template = get("SELECT id FROM message_templates WHERE meta_name='retomar_interesse'");
  const csv = [
    'telefone;nome;consentimento;variavel_1',
    '11988887777;Carla Lima;sim;Carla',
    '11988887777;Carla duplicada;sim;Carla',
    '123;Telefone inválido;sim;Teste',
    '11977776666;Sem autorização;não;Pessoa',
    '11966665555;Consentimento ausente;;Pessoa'
  ].join('\n');
  const result = await routeApi({ method: 'POST' }, null, new URL('http://local/api/campaigns/import'), {
    name: 'Campanha segura', template_id: template.id, file_name: 'contatos.csv', data_base64: Buffer.from(csv).toString('base64')
  }, context);
  assert.equal(result.campaign.total_rows, 5);
  assert.equal(result.campaign.ready_count, 1);
  assert.equal(result.campaign.skipped_count, 4);
  assert.equal(result.recipients.filter(item => item.skip_reason === 'Duplicado na planilha').length, 1);
  await assert.rejects(() => routeApi({ method: 'POST' }, null, new URL(`http://local/api/campaigns/${result.campaign.id}/start`), { confirm_compliance: false, simulate: true }, context), /Confirme o consentimento/);
});

test('Administrador Geral convida Onboarding Manager por link único e sem armazenar o token aberto', async t => {
  const previous=process.env.PLATFORM_PRIMARY_ADMIN_EMAIL;
  process.env.PLATFORM_PRIMARY_ADMIN_EMAIL='master@atenva.test';
  t.after(()=>{if(previous===undefined)delete process.env.PLATFORM_PRIMARY_ADMIN_EMAIL;else process.env.PLATFORM_PRIMARY_ADMIN_EMAIL=previous;});
  const created = run(`INSERT INTO users (name,email,password_hash,role,avatar,status,is_active,is_master,active_company_id)
    VALUES ('Master Teste','master@atenva.test',?,'admin','MT','online',1,1,1)`, [hashPassword('MasterTeste123')]);
  const master = { user: { id: Number(created.lastInsertRowid), role: 'admin', isMaster: true, companyId: 1, companyRole: 'owner' } };
  const invitation = await routeApi({ method: 'POST', headers: { host: 'localhost:3210' } }, null, new URL('http://local/api/platform/invitations'), { name:'Novo Master',email: 'novo.master@atenva.test', role: 'master', company_id: 1 }, master);
  const token = new URL(invitation.invite_url).searchParams.get('invite');
  assert.ok(token?.length > 30);
  assert.notEqual(get('SELECT token_hash FROM user_invitations WHERE id=?', [invitation.id]).token_hash, token);
  const preview = await routeApi({ method: 'GET', headers: { host: 'localhost:3210' } }, null, new URL(`http://local/api/invitations/${token}`), {}, null);
  assert.equal(preview.role, 'master');
  await routeApi({ method: 'POST', headers: { host: 'localhost:3210' } }, null, new URL(`http://local/api/invitations/${token}/accept`), { name: 'Novo Master', password: 'SenhaMaster123' }, null);
  const accepted = get('SELECT is_master,role FROM users WHERE email=?', ['novo.master@atenva.test']);
  assert.equal(accepted.is_master, 1);
  assert.equal(accepted.role, 'admin');
  await assert.rejects(() => routeApi({ method: 'GET', headers: { host: 'localhost:3210' } }, null, new URL(`http://local/api/invitations/${token}`), {}, null), /inválido ou expirou/);
});

test('administrador da empresa convida sua equipe, mas não pode criar Masters', async () => {
  const companyAdmin = { user: { id: 1, role: 'admin', isMaster: false, companyId: 1, companyRole: 'admin' } };
  await assert.rejects(() => routeApi({ method: 'POST', headers: { host: 'localhost:3210' } }, null, new URL('http://local/api/invitations'), { name:'Master Negado',email: 'master.negado@empresa.test', role: 'master', company_id: 1 }, companyAdmin), /não pode conceder/);
  await assert.rejects(()=>routeApi({method:'POST',headers:{host:'localhost:3210'}},null,new URL('http://local/api/invitations'),{name:'Admin Outra Empresa',email:'admin.cross@empresa.test',role:'admin',company_id:999},companyAdmin),error=>error.statusCode===403);
  const invitation = await routeApi({ method: 'POST', headers: { host: 'localhost:3210' } }, null, new URL('http://local/api/invitations'), { name:'Admin Conta',email: 'admin.conta@empresa.test', role: 'admin', company_id: 1 }, companyAdmin);
  assert.equal(invitation.company_id, 1);
  assert.equal(invitation.role, 'admin');
});

test('isola contatos, tarefas, conhecimento e campanhas por empresa', async () => {
  const company = run("INSERT INTO company_profiles (name,slug,status,created_by) VALUES ('Empresa Isolada','empresa-isolada','active',1)");
  const companyId = Number(company.lastInsertRowid);
  const context = { user: { id:platformStaffId, role: 'admin', isMaster: true, companyId, companyRole: 'owner' } };
  const originalContacts = await routeApi({ method: 'GET' }, null, new URL('http://local/api/contacts'), {}, context);
  assert.equal(originalContacts.length, 0);
  await assert.rejects(()=>routeApi({method:'POST'},null,new URL('http://local/api/tasks'),{title:'Responsável de outra empresa',assigned_to:1},context),error=>error.statusCode===400);
  const assignee=Number(run("INSERT INTO users(name,email,role,is_active,active_company_id) VALUES('Equipe Privada','private-task@core.fixture.test','agent',1,?)",[companyId]).lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[companyId,assignee]);
  await routeApi({ method: 'POST' }, null, new URL('http://local/api/tasks'), { title: 'Tarefa privada', assigned_to: assignee, priority: 'high' }, context);
  await routeApi({ method: 'POST' }, null, new URL('http://local/api/knowledge'), { title: 'Playbook privado', category: 'Playbook', content: 'Objetivo: atender esta empresa' }, context);
  assert.equal((await routeApi({ method: 'GET' }, null, new URL('http://local/api/tasks'), {}, context)).length, 1);
  assert.equal((await routeApi({ method: 'GET' }, null, new URL('http://local/api/knowledge'), {}, context)).length, 1);
  const defaultContext = { user: { id:platformStaffId, role: 'admin', isMaster: true, companyId: 1, companyRole: 'owner' } };
  assert.equal((await routeApi({ method: 'GET' }, null, new URL('http://local/api/tasks'), {}, defaultContext)).some(item => item.title === 'Tarefa privada'), false);
  assert.equal((await routeApi({ method: 'GET' }, null, new URL('http://local/api/knowledge'), {}, defaultContext)).some(item => item.title === 'Playbook privado'), false);
});

test('isola pipelines, etapas e nomes iguais entre empresas', async () => {
  const masterContext = { user: { id:platformStaffId, role: 'admin', isMaster: true, companyId: 1, companyRole: 'owner' } };
  const company = await routeApi({ method: 'POST' }, null, new URL('http://local/api/companies'), { name: 'Empresa Pipeline Isolado' }, masterContext);
  const otherContext = { user: { ...masterContext.user, companyId: company.id } };
  const primaryPipelines = await routeApi({ method: 'GET' }, null, new URL('http://local/api/pipelines'), {}, masterContext);
  const otherPipelines = await routeApi({ method: 'GET' }, null, new URL('http://local/api/pipelines'), {}, otherContext);
  assert.ok(primaryPipelines.length >= 3);
  assert.equal(otherPipelines.length, primaryPipelines.length);
  assert.ok(otherPipelines.every(item => item.company_id === company.id));
  assert.equal(otherPipelines.some(item => primaryPipelines.some(primary => primary.id === item.id)), false);

  const primaryPrivate = await routeApi({ method: 'POST' }, null, new URL('http://local/api/pipelines'), { name: 'Pipeline com mesmo nome', stages: ['Entrada'] }, masterContext);
  const otherPrivate = await routeApi({ method: 'POST' }, null, new URL('http://local/api/pipelines'), { name: 'Pipeline com mesmo nome', stages: ['Entrada'] }, otherContext);
  assert.notEqual(primaryPrivate.id, otherPrivate.id);
  assert.equal(primaryPrivate.company_id, 1);
  assert.equal(otherPrivate.company_id, company.id);
  await assert.rejects(() => routeApi({ method: 'GET' }, null, new URL(`http://local/api/pipeline?pipeline_id=${primaryPrivate.id}`), {}, otherContext), /Funil não encontrado/);
  const otherStages = await routeApi({ method: 'GET' }, null, new URL('http://local/api/pipeline-stages'), {}, otherContext);
  assert.ok(otherStages.length > 0);
  assert.equal(otherStages.some(stage => stage.pipeline_id === primaryPrivate.id), false);
});

test('regressão 1/4: uma empresa não consegue ler nem editar o pipeline de outra',async()=>{
  const master={user:{id:platformStaffId,role:'admin',isMaster:true,companyId:1,companyRole:'owner'}};
  const tenant=await routeApi({method:'POST'},null,new URL('http://local/api/companies'),{name:'Tenant de regressão'},master);
  const outsider={user:{...master.user,companyId:tenant.id}};
  const primary=await routeApi({method:'GET'},null,new URL('http://local/api/pipeline'),{},master);
  const originalNames=primary.stages.map(stage=>stage.name);
  await assert.rejects(()=>routeApi({method:'PUT'},null,new URL(`http://local/api/pipelines/${primary.pipeline.id}/stages`),{stages:primary.stages.map((stage,index)=>({id:stage.id,name:`Invadida ${index}`}))},outsider),/Funil não encontrado/);
  const unchanged=await routeApi({method:'GET'},null,new URL(`http://local/api/pipeline?pipeline_id=${primary.pipeline.id}`),{},master);
  assert.deepEqual(unchanged.stages.map(stage=>stage.name),originalNames);
});

test('regressão 2/4: modelo real só informa regras pertinentes e IDs aprovados',async()=>{
  const context={user:{id:1,role:'manager',companyId:1}};
  const priceRule=await routeApi({method:'POST'},null,new URL('http://local/api/agent/learning'),{instruction:'Pergunte o orçamento disponível.',applies_to:'Preço e objeções',source_type:'manual',approve:true},context);
  const scheduleRule=await routeApi({method:'POST'},null,new URL('http://local/api/agent/learning'),{instruction:'Ofereça horários amanhã.',applies_to:'Agendamento',source_type:'manual',approve:true},context);
  const originalFetch=globalThis.fetch;process.env.AI_API_URL='https://modelo.test/chat/completions';process.env.AI_API_KEY='teste';process.env.AI_MODEL='modelo-regressao';
  globalThis.fetch=async(_url,options)=>{const request=JSON.parse(options.body);assert.match(request.messages[0].content,new RegExp(`ID ${priceRule.id}`));assert.doesNotMatch(request.messages[0].content,new RegExp(`ID ${scheduleRule.id}`));return new Response(JSON.stringify({model:'modelo-regressao',choices:[{message:{content:JSON.stringify({response:'Entendo. Qual orçamento você reservou?',applied_rule_ids:[priceRule.id,scheduleRule.id,999999]})}}]}),{status:200,headers:{'content-type':'application/json'}});};
  let preview;try{preview=await routeApi({method:'POST'},null,new URL('http://local/api/agent/preview'),{question:'Achei o preço alto.'},context);}finally{globalThis.fetch=originalFetch;delete process.env.AI_API_URL;delete process.env.AI_API_KEY;delete process.env.AI_MODEL;}
  assert.equal(preview.generation.live,true,preview.generation.error);assert.deepEqual(preview.applied_rules.map(rule=>rule.id),[priceRule.id]);
  await routeApi({method:'DELETE'},null,new URL(`http://local/api/agent/learning/${priceRule.id}`),{},context);await routeApi({method:'DELETE'},null,new URL(`http://local/api/agent/learning/${scheduleRule.id}`),{},context);
});

test('regressão 3/4: WhatsApp usa exclusivamente a integração oficial da Meta',()=>{
  const app=readFileSync(join(root,'public','app.js'),'utf8');
  const integrations=readFileSync(join(root,'public','assets','integrations-workspace.js'),'utf8'),integrationView=integrations.slice(integrations.indexOf('async function renderMeta('),integrations.indexOf('let facebookSdkPromise'));
  const server=readFileSync(join(root,'server.js'),'utf8');
  const api=readFileSync(join(root,'src','api.js'),'utf8');
  const whatsapp=readFileSync(join(root,'src','whatsapp.js'),'utf8');
  assert.match(integrationView,/official-meta-details/);assert.match(integrationView,/installOfficialWhatsAppConnect\(status\)/);assert.match(integrationView,/\/api\/meta\/businesses/);
  assert.doesNotMatch([app,integrations,server,api,whatsapp].join('\n'),/evolution/i);
});

test('regressão 4/4: OAuth Google e Meta pertence exclusivamente ao perfil que iniciou a conexão',async()=>{
  const previous={GOOGLE_CLIENT_ID:process.env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:process.env.GOOGLE_CLIENT_SECRET,GOOGLE_REDIRECT_URI:process.env.GOOGLE_REDIRECT_URI,META_APP_ID:process.env.META_APP_ID,META_APP_SECRET:process.env.META_APP_SECRET,META_REDIRECT_URI:process.env.META_REDIRECT_URI};
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'google-client-test',GOOGLE_CLIENT_SECRET:'google-secret-test',GOOGLE_REDIRECT_URI:'https://crm.test/google/callback',META_APP_ID:'meta-app-test',META_APP_SECRET:'meta-secret-test',META_REDIRECT_URI:'https://crm.test/meta/callback'});
  const companyA=Number(run("INSERT INTO company_profiles(name,slug,status,created_by) VALUES ('OAuth A','oauth-a','active',1)").lastInsertRowid);const companyB=Number(run("INSERT INTO company_profiles(name,slug,status,created_by) VALUES ('OAuth B','oauth-b','active',1)").lastInsertRowid);
  const userA={id:701,companyId:companyA,email:'a@crm.test'};const userB={id:702,companyId:companyB,email:'b@crm.test'};
  const googleUrl=new URL(googleAuthorizationUrl(userA));const metaUrl=new URL(metaAuthorizationUrl(userA));
  await assert.rejects(()=>completeGoogleAuthorization({code:'code',state:googleUrl.searchParams.get('state'),user:userB}),/outro perfil/);await assert.rejects(()=>completeMetaAuthorization({code:'code',state:metaUrl.searchParams.get('state'),user:userB}),/outro perfil/);
  const originalFetch=globalThis.fetch;globalThis.fetch=async url=>String(url).includes('googleapis.com')?new Response(JSON.stringify({access_token:'google-access-a',refresh_token:'google-refresh-a',expires_in:3600,id_token:`x.${Buffer.from(JSON.stringify({email:'a@crm.test'})).toString('base64url')}.x`}),{status:200,headers:{'content-type':'application/json'}}):new Response(JSON.stringify({access_token:'meta-access-a'}),{status:200,headers:{'content-type':'application/json'}});
  try{await completeGoogleAuthorization({code:'google-code',state:googleUrl.searchParams.get('state'),user:userA});await completeMetaAuthorization({code:'meta-code',state:metaUrl.searchParams.get('state'),user:userA});}finally{globalThis.fetch=originalFetch;for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
  assert.equal(googleStatus(companyA).connected,true);assert.equal(googleStatus(companyA).email,'a@crm.test');assert.equal(googleStatus(companyB).connected,false);assert.equal(publicMetaConfig(companyA).oauth_connected,true);assert.equal(publicMetaConfig(companyB).oauth_connected,false);
});

test('OAuth retorna ao mesmo domínio em que a conexão foi iniciada',async()=>{
  const keys=['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REDIRECT_URI','META_APP_ID','META_APP_SECRET','META_REDIRECT_URI','META_MARKETING_LOGIN_CONFIG_ID'];
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'google-domain-test',GOOGLE_CLIENT_SECRET:'google-secret',GOOGLE_REDIRECT_URI:'https://canonical.test/api/integrations/google/callback',META_APP_ID:'meta-domain-test',META_APP_SECRET:'meta-secret',META_REDIRECT_URI:'https://canonical.test/api/integrations/meta/callback',META_MARKETING_LOGIN_CONFIG_ID:''});
  const user={id:1,companyId:1,email:'admin@atenva.test'};
  const googleRedirect='https://mais-tracao-atenva.vercel.app/api/integrations/google/callback';
  const metaRedirect='https://mais-tracao-atenva.vercel.app/api/integrations/meta/callback';
  const googleUrl=new URL(googleAuthorizationUrl(user,googleRedirect));
  const metaUrl=new URL(metaAuthorizationUrl(user,metaRedirect));
  assert.equal(googleUrl.searchParams.get('redirect_uri'),googleRedirect);
  assert.equal(metaUrl.searchParams.get('redirect_uri'),metaRedirect);
  let exchangedGoogleRedirect='';let exchangedMetaRedirect='';const originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,options={})=>{
    const address=String(url);
    if(address==='https://oauth2.googleapis.com/token'){exchangedGoogleRedirect=new URLSearchParams(options.body).get('redirect_uri');return new Response(JSON.stringify({access_token:'domain-google-token',refresh_token:'domain-google-refresh',expires_in:3600}),{status:200});}
    if(address.includes('/oauth/access_token')){exchangedMetaRedirect=new URL(address).searchParams.get('redirect_uri');return new Response(JSON.stringify({access_token:'domain-meta-token'}),{status:200});}
    return new Response(JSON.stringify({error:{message:'sync indisponível no teste'}}),{status:400});
  };
  try{await completeGoogleAuthorization({code:'google-code',state:googleUrl.searchParams.get('state'),user});await completeMetaAuthorization({code:'meta-code',state:metaUrl.searchParams.get('state'),user});}
  finally{globalThis.fetch=originalFetch;for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
  assert.equal(exchangedGoogleRedirect,googleRedirect);
  assert.equal(exchangedMetaRedirect,metaRedirect);
});

test('conexões Google e Meta executam a primeira sincronização automaticamente',async()=>{
  const previous={GOOGLE_CLIENT_ID:process.env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:process.env.GOOGLE_CLIENT_SECRET,GOOGLE_REDIRECT_URI:process.env.GOOGLE_REDIRECT_URI,META_APP_ID:process.env.META_APP_ID,META_APP_SECRET:process.env.META_APP_SECRET,META_REDIRECT_URI:process.env.META_REDIRECT_URI,META_ENABLE_LEADS_RETRIEVAL:process.env.META_ENABLE_LEADS_RETRIEVAL};
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'auto-google',GOOGLE_CLIENT_SECRET:'auto-google-secret',GOOGLE_REDIRECT_URI:'https://crm.test/google/callback',META_APP_ID:'auto-meta',META_APP_SECRET:'auto-meta-secret',META_REDIRECT_URI:'https://crm.test/meta/callback',META_ENABLE_LEADS_RETRIEVAL:'false'});
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status,created_by) VALUES ('Sincronização Automática','sync-auto','active',1)").lastInsertRowid);const user={id:1,companyId,email:'admin@sync.test'};
  const googleState=new URL(googleAuthorizationUrl(user)).searchParams.get('state');const metaState=new URL(metaAuthorizationUrl(user)).searchParams.get('state');const originalFetch=globalThis.fetch;
  globalThis.fetch=async url=>{const address=String(url);
    if(address==='https://oauth2.googleapis.com/token')return new Response(JSON.stringify({access_token:'google-auto-token',refresh_token:'google-auto-refresh',expires_in:3600}),{status:200,headers:{'content-type':'application/json'}});
    if(address.includes('googleapis.com/calendar/v3'))return new Response(JSON.stringify({items:[{id:'calendar-auto-1',summary:'Reunião importada',start:{dateTime:'2026-10-20T14:00:00-03:00'},end:{dateTime:'2026-10-20T15:00:00-03:00'}}]}),{status:200,headers:{'content-type':'application/json'}});
    if(address.includes('/oauth/access_token'))return new Response(JSON.stringify({access_token:'meta-auto-token'}),{status:200,headers:{'content-type':'application/json'}});
    if(address.includes('/me/adaccounts'))return new Response(JSON.stringify({data:[{id:'act_123456',name:'Conta principal'}]}),{status:200,headers:{'content-type':'application/json'}});
    if(address.includes('/me/accounts'))return new Response(JSON.stringify({data:[{id:'page-1',name:'Página principal',category:'Empresa'}]}),{status:200,headers:{'content-type':'application/json'}});
    if(address.includes('/act_123456/insights'))return new Response(JSON.stringify({data:[{date_start:'2026-10-14',impressions:'100',reach:'80',clicks:'12',spend:'30',actions:[{action_type:'lead',value:'3'}]}]}),{status:200,headers:{'content-type':'application/json'}});
    return new Response(JSON.stringify({error:{message:'requisição inesperada'}}),{status:400,headers:{'content-type':'application/json'}});
  };
  try{const google=await completeGoogleAuthorization({code:'google-auto-code',state:googleState,user});const meta=await completeMetaAuthorization({code:'meta-auto-code',state:metaState,user});assert.equal(google.initial_sync.synced,true);assert.equal(google.initial_sync.events,1);assert.ok(get("SELECT 1 AS found FROM tasks WHERE company_id=? AND google_event_id='calendar-auto-1'",[companyId]).found);assert.equal(meta.initial_sync.synced,true);assert.equal(meta.initial_sync.accounts,1);assert.equal(meta.ad_accounts_connected,1);assert.equal(meta.pages_connected,1);assert.ok(meta.marketing_last_synced_at);}finally{globalThis.fetch=originalFetch;for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test('Google lista e sincroniza todas as agendas selecionadas sem colidir eventos',async()=>{
  const previous={GOOGLE_CLIENT_ID:process.env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:process.env.GOOGLE_CLIENT_SECRET,GOOGLE_REDIRECT_URI:process.env.GOOGLE_REDIRECT_URI};
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'multi-google',GOOGLE_CLIENT_SECRET:'multi-secret',GOOGLE_REDIRECT_URI:'https://crm.test/google/callback'});
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status,created_by) VALUES ('Agendas Múltiplas','agendas-multiplas','active',1)").lastInsertRowid);const user={id:1,companyId,email:'agenda@crm.test'};
  const state=new URL(googleAuthorizationUrl(user)).searchParams.get('state');const originalFetch=globalThis.fetch;
  globalThis.fetch=async url=>{const address=String(url);
    if(address==='https://oauth2.googleapis.com/token')return new Response(JSON.stringify({access_token:'multi-token',refresh_token:'multi-refresh',expires_in:3600,scope:'openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly'}),{status:200,headers:{'content-type':'application/json'}});
    if(address.includes('/calendar/v3/colors'))return new Response(JSON.stringify({event:{'11':{background:'#d50000',foreground:'#ffffff'}}}),{status:200,headers:{'content-type':'application/json'}});
    if(address.includes('/users/me/calendarList'))return new Response(JSON.stringify({items:[{id:'principal@crm.test',summary:'Agenda principal',backgroundColor:'#0b8043',primary:true,selected:true,accessRole:'owner'},{id:'vendas@crm.test',summary:'Equipe de vendas',backgroundColor:'#3f51b5',selected:true,accessRole:'writer'}]}),{status:200,headers:{'content-type':'application/json'}});
    if(address.includes('/calendars/principal%40crm.test/events'))return new Response(JSON.stringify({items:[{id:'evento-igual',summary:'Reunião principal',colorId:'11',start:{dateTime:'2026-10-22T10:00:00-03:00'},end:{dateTime:'2026-10-22T11:00:00-03:00'}}]}),{status:200,headers:{'content-type':'application/json'}});
    if(address.includes('/calendars/vendas%40crm.test/events'))return new Response(JSON.stringify({items:[{id:'evento-igual',summary:'Reunião de vendas',start:{dateTime:'2026-10-22T14:00:00-03:00'},end:{dateTime:'2026-10-22T15:00:00-03:00'}}]}),{status:200,headers:{'content-type':'application/json'}});
    return new Response(JSON.stringify({error:{message:'requisição inesperada'}}),{status:400,headers:{'content-type':'application/json'}});
  };
  try{const connected=await completeGoogleAuthorization({code:'multi-code',state,user});const calendars=await googleCalendars(companyId);const events=await googleCalendarEvents(companyId,'2026-10-22','2026-10-22');assert.equal(connected.initial_sync.events,2);assert.equal(connected.initial_sync.calendars,2);assert.equal(calendars.length,2);assert.equal(events.length,2);assert.equal(events[0].event_color,'#d50000');assert.equal(events[0].calendar_color,'#0b8043');assert.equal(events[1].event_color,'#3f51b5');assert.notEqual(events[0].id,events[1].id);assert.equal(get("SELECT count(*) AS total FROM tasks WHERE company_id=? AND google_event_id='evento-igual'",[companyId]).total,2);assert.equal(googleStatus(companyId).needs_reconnect,false);}finally{globalThis.fetch=originalFetch;for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test('Google marca autorização revogada e solicita reconexão sem afetar outras integrações',async()=>{
  const previous={GOOGLE_CLIENT_ID:process.env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:process.env.GOOGLE_CLIENT_SECRET,GOOGLE_REDIRECT_URI:process.env.GOOGLE_REDIRECT_URI};
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'revoked-google',GOOGLE_CLIENT_SECRET:'revoked-secret',GOOGLE_REDIRECT_URI:'https://crm.test/google/callback'});
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status,created_by) VALUES ('Google Revogado','google-revogado','active',1)").lastInsertRowid);const user={id:1,companyId,email:'revogado@crm.test'};
  const state=new URL(googleAuthorizationUrl(user)).searchParams.get('state');const originalFetch=globalThis.fetch;let tokenRequests=0;
  globalThis.fetch=async url=>{if(String(url)==='https://oauth2.googleapis.com/token'){tokenRequests+=1;if(tokenRequests===1)return new Response(JSON.stringify({access_token:'token-expirado',refresh_token:'refresh-revogado',expires_in:-1,scope:'openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly'}),{status:200,headers:{'content-type':'application/json'}});return new Response(JSON.stringify({error:'invalid_grant',error_description:'Token has been expired or revoked.'}),{status:400,headers:{'content-type':'application/json'}});}return new Response('{}',{status:500});};
  try{const result=await completeGoogleAuthorization({code:'revoked-code',state,user});assert.equal(result.initial_sync.synced,false);assert.equal(result.connected,false);assert.equal(result.needs_reconnect,true);assert.match(result.sync_error,/expirou ou foi revogada/);}finally{globalThis.fetch=originalFetch;for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test('tour assistido aponta para ações reais e usa o nome Integrações', () => {
  const app = readFileSync(join(root, 'public', 'app.js'), 'utf8');
  const html = readFileSync(join(root, 'public', 'index.html'), 'utf8');
  const css = readFileSync(join(root, 'public', 'styles.css'), 'utf8');
  assert.match(app, /systemTourSteps,productTourVersion/);
  assert.match(app, /tourPreference\('index'\)/);
  assert.match(app, /next.disabled=false/);
  assert.match(readFileSync(join(root,'public/assets/product-tour.js'),'utf8'), /view:'meta',selector:'\.official-meta-details'/);
  assert.doesNotMatch(app, /selector:'\.integration-hub'/);
  assert.doesNotMatch(app, /connectEvolutionFlow/);
  assert.match(app, /paint!==systemTourPaint/);
  assert.match(app, /addEventListener\('scroll'.*positionTour\(activeTourTarget\)/);
  assert.match(css, /\.product-tour-card\{[^}]*max-height:calc\(100dvh - 32px\)[^}]*overflow:auto/);
  assert.doesNotMatch(app, /WhatsApp & Meta/);
  assert.match(html, /id="product-tour-instruction"/);
});

test('central de notificações abre um painel com pendências e atalhos', () => {
  const app = readFileSync(join(root, 'public', 'app.js'), 'utf8');
  const html = readFileSync(join(root, 'public', 'index.html'), 'utf8');
  const css = readFileSync(join(root, 'public', 'styles.css'), 'utf8');
  assert.match(html, /id="notification-button"/);
  assert.match(html, /id="notification-panel"[^>]*hidden/);
  assert.match(app, /async function refreshNotifications/);
  assert.match(app, /data-notification-view/);
  assert.match(app, /notification-button.*addEventListener\('click'/s);
  assert.match(css, /\.notification-panel\{/);
});

test('tarefas exibem edição completa na lista e no calendário', () => {
  const app = readFileSync(join(root, 'public', 'app.js'), 'utf8')+readFileSync(join(root,'public/assets/task-table.js'),'utf8');
  const html = readFileSync(join(root, 'public', 'index.html'), 'utf8');
  const css = readFileSync(join(root, 'public', 'styles.css'), 'utf8');
  assert.match(html, /name="due_date" type="date"/);
  assert.match(html, /name="due_time" type="time"/);
  assert.match(html, /name="description"/);
  assert.match(html, /name="type"/);
  assert.match(app, /data-task-edit-button/);
  assert.match(app, /openTaskModal\(null,task\)/);
  assert.match(app, /taskId\?'PATCH':'POST'/);
  assert.match(app, /data-task-drop="tomorrow"/);
  assert.match(app, /data-task-drop="two-days"/);
  assert.match(app, /data-task-drop="next-monday"/);
  assert.match(app, /data-task-drop="next-month"/);
  assert.match(app, /data-task-drop="done"/);
  assert.match(app, /function bindTaskDragAndDrop/);
  assert.match(app, /rescheduledTaskDate/);
  assert.match(app, /data-select-task/);
  assert.match(app, /id="task-bulk-toolbar"/);
  assert.match(app, /data-task-bulk="complete"/);
  assert.match(app, /data-task-bulk="edit"/);
  assert.match(app, /data-task-bulk="reschedule"/);
  assert.match(app, /data-task-bulk="move"/);
  assert.match(app, /data-task-bulk="delete"/);
  assert.match(app, /\/api\/tasks\/bulk/);
  assert.match(app, /data-task-delete-button/);
  assert.match(app, /data-task-complete-button/);
  assert.match(app, /data-task-edit-button[\s\S]{0,160}aria-label="Editar tarefa/);
  assert.match(app, /data-task-delete-button[\s\S]{0,160}aria-label="Excluir tarefa/);
  assert.match(app, /'Reabrir':'Concluir'/);
  assert.match(css, /\.task-action-button\{/);
  assert.match(css, /\.task-action-button\.delete/);
  assert.match(css, /\.task-action-button\.complete/);
  assert.match(css, /\.task-bulk-toolbar\{/);
  assert.match(css, /\.task-drag-active \.task-drop-actions/);
});

test('contatos exibem filtros compactos alinhados ao design do sistema',()=>{
  const app=readFileSync(join(root,'public','app.js'),'utf8');
  const css=readFileSync(join(root,'public','styles.css'),'utf8');
  assert.match(app,/class="contact-filters-heading"/);
  assert.match(app,/class="contact-filter-grid"/);
  assert.match(app,/id="clear-contact-filters"/);
  assert.match(app,/Etapa comercial/);
  assert.match(css,/\.contact-filter-control select\{/);
  assert.match(css,/font-family:inherit/);
  assert.match(css,/@media\(max-width:560px\)\{\.contact-filter-grid/);
});

test('conhecimento exibe estado vazio e nunca deixa a navegação em branco', () => {
  const app=readFileSync(join(root,'public','app.js'),'utf8');
  const css=readFileSync(join(root,'public','styles.css'),'utf8');
  assert.match(app,/class="knowledge-empty"/);
  assert.match(app,/Adicionar primeiro conhecimento/);
  assert.match(app,/id="retry-knowledge"/);
  assert.match(app,/class="view-load-error"/);
  assert.match(app,/data-retry-view/);
  assert.match(css,/\.knowledge-empty,/);
  assert.match(css,/\.view-load-error/);
});

test('agente possui laboratório e correção viva dentro das conversas',()=>{
  const app=readFileSync(join(root,'public','app.js'),'utf8');const html=readFileSync(join(root,'public','index.html'),'utf8');const css=readFileSync(join(root,'public','styles.css'),'utf8');
  const agentWorkspace=readFileSync(join(root,'public/assets/agent-workspace.js'),'utf8');
  assert.match(app,/import\('\.\/assets\/agent-workspace\.js'\)/);
  assert.match(agentWorkspace,/Laboratório do agente/);assert.match(agentWorkspace,/Playbook vivo/);assert.match(app,/data-correct-ai/);assert.match(app,/Autoevolução supervisionada/);assert.match(agentWorkspace,/\/api\/agent\/preview/);assert.match(agentWorkspace,/\/api\/agent\/learning/);
  assert.match(agentWorkspace,/Modelo pronto/);assert.match(agentWorkspace,/Regras realmente aplicadas/);assert.match(agentWorkspace,/Nenhuma regra evolutiva foi aplicada nesta resposta/);
  assert.match(html,/id="knowledge-form"[\s\S]*Contexto livre/);assert.doesNotMatch(html.match(/<form id="knowledge-form">[\s\S]*?<\/form>/)?.[0]||'',/name="category"[^>]*\brequired\b/);assert.doesNotMatch(html,/id="knowledge-form"[\s\S]{0,1200}<label>Categoria<select name="category">/);
  assert.match(readFileSync(join(root,'public/assets/product-tour.js'),'utf8'),/selector:'\[data-add-knowledge\]'/);
  assert.match(css,/\.agent-learning-lab/);assert.match(css,/\.ai-correction-button/);
});

test('pipeline oferece ação principal para criar negócio sem card na coluna', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(html, /id="deal-modal"/);
  assert.match(html, /id="deal-form"/);
  assert.match(html, /id="new-deal-contact-fields"/);
  assert.match(app, /name="deal_lead_source_id"/);
  assert.match(html, /name="contact_tags"/);
  assert.match(app, /name="deal_lead_temperature"/);
  assert.match(html, /name="company_socials"/);
  assert.match(html, /name="company_website"/);
  assert.match(app, /id="new-deal"/);
  assert.doesNotMatch(app, /class="new-deal-card"/);
  assert.match(app, /api\('\/api\/deals',\s*\{\s*method:\s*'POST'/);
  assert.match(app,/headers:\{'Idempotency-Key':requestKey\}/);
  assert.match(app, /Criar um novo lead agora/);
  assert.match(app, /data-create-deal-task/);
  assert.match(app, /class="deal-task-button(?: |")/);
  assert.match(app, /openTaskModal\(null,null,deal\)/);
  assert.doesNotMatch(app, /data-win-deal/);
  assert.doesNotMatch(app, /data-lose-deal/);
  assert.match(css, /\.deal-task-button/);
  assert.doesNotMatch(app, /class="ai-deal-summary">\$\{icon\('spark'\)\}/);
  assert.doesNotMatch(app, /contact_first_name'\)\.required/);
  assert.match(html, /name="deal_id"/);
  assert.match(html, /Novo lead \(opcional\)/);
  assert.match(css, /\.new-deal-card/);
});

test('pipeline oferece editor para renomear, ordenar, adicionar e remover etapas', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(html, /id="edit-pipeline-modal"/);
  assert.match(html, /id="add-pipeline-stage"/);
  assert.match(app, /id="edit-pipeline"/);
  assert.match(app, /data-remove-stage/);
  assert.match(app, /\/stages`,\{method:'PUT'/);
  assert.doesNotMatch(html, /id="(?:won|lost)-outcome-stage"/);
  assert.match(app, /Automação entre Funis/);
  const outcomes = readFileSync(new URL('../public/assets/pipeline-outcomes.js', import.meta.url), 'utf8');
  assert.match(outcomes, /\/api\/pipeline-outcome-rules/);
  for (const outcome of ['won', 'lost', 'deleted']) assert.match(outcomes, new RegExp(`\\['${outcome}',`));
  assert.match(app, /pipelines\/\$\{pipelineId\}\/editor/);
  assert.match(app,/data-stage-triggers/);assert.match(app,/conversation_rules/);assert.match(html,/sinais da conversa/);
});

test('pipeline mostra destinos de arraste para excluir, perder e ganhar', () => {
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(app,/data-deal-drop="delete"/);assert.match(app,/data-deal-drop="lost"/);assert.match(app,/data-deal-drop="won"/);
  assert.match(app,/method:'DELETE'/);assert.match(css,/\.pipeline-drop-actions/);assert.match(css,/\.pipeline-drag-active/);
});

test('Master provisiona um cliente vendável com ambiente, plano, módulos e convite próprios', async () => {
  const master={user:{id:platformStaffId,name:'Master Atenva',role:'admin',isMaster:true,companyId:1,companyRole:'owner'}};
  const result=await routeApi({method:'POST',headers:{host:'crm.atenva.test','x-forwarded-proto':'https'}},null,new URL('https://crm.atenva.test/api/clients'),{
    name:'Cliente Modular Teste',admin_name:'Gestora Cliente',admin_email:'gestora.modular@cliente.test',plan:'starter',status:'trial',max_users:3
  },master);
  assert.equal(result.company.plan,'starter');
  assert.equal(result.company.status,'trial');
  assert.equal(result.company.max_users,3);
  assert.equal(result.company.access_url,'https://crm.atenva.test/cliente-modular-teste');
  assert.match(result.invitation.invite_url,/^https:\/\/crm\.atenva\.test\/cliente-modular-teste\?invite=/);
  assert.ok(get('SELECT COUNT(*) AS count FROM pipelines WHERE company_id=?',[result.company.id]).count>=3);
  assert.ok(get('SELECT 1 AS found FROM company_agent_config WHERE company_id=?',[result.company.id]).found);
  assert.ok(get('SELECT 1 AS found FROM company_qualification_config WHERE company_id=?',[result.company.id]).found);
  const token=new URL(result.invitation.invite_url).searchParams.get('invite');
  assert.notEqual(get('SELECT token_hash FROM user_invitations WHERE id=?',[result.invitation.id]).token_hash,token);
});

test('cliente comum não provisiona tenants e suspensão bloqueia a troca de ambiente', async () => {
  const company=get("SELECT * FROM company_profiles WHERE slug='cliente-modular-teste'");
  const customer={user:{id:1,name:'Cliente',role:'admin',isMaster:false,companyId:company.id,companyRole:'admin'}};
  await assert.rejects(()=>routeApi({method:'POST'},null,new URL('http://local/api/clients'),{name:'Tenant indevido',admin_name:'Pessoa',admin_email:'pessoa@indevido.test'},customer),error=>error.statusCode===403);
  const master={user:{id:platformStaffId,name:'Master Atenva',role:'admin',isMaster:true,companyId:1,companyRole:'owner'}};
  await routeApi({method:'PATCH'},null,new URL(`http://local/api/companies/${company.id}`),{status:'suspended'},master);
  await assert.rejects(()=>routeApi({method:'POST'},null,new URL(`http://local/api/companies/${company.id}/activate`),{},customer),/não possui acesso/);
});

test('interface aceita URLs dinâmicas para qualquer cliente e só o Master vê o provisionamento', () => {
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const administrationWorkspace=readFileSync(new URL('../public/assets/administration-workspace.js',import.meta.url),'utf8');
  const platformWorkspace=readFileSync(new URL('../public/assets/platform-administration-workspace.js',import.meta.url),'utf8');
  const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  assert.match(app,/const cleanDynamic = path\.match/);
  assert.match(app,/const legacyDynamic = path\.match/);
  assert.match(app,/import\('\.\/assets\/administration-workspace\.js'\)/);
  assert.doesNotMatch(administrationWorkspace,/\/api\/clients/);
  assert.match(platformWorkspace,/\/api\/clients/);
  assert.match(app,/new-company-button'\)\.hidden = !platform/);
  assert.ok(server.includes('api\\/public\\/companies'));
});

test('endereço acompanha a empresa ativa, inclusive na raiz e após restaurar sessão', async () => {
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const syncSource=app.slice(app.indexOf('function syncCompanyAddress('),app.indexOf('function showApp('));
  const applySource=app.slice(app.indexOf('async function applyEntryProfile()'),app.indexOf('function money('));
  const replacements=[];
  const context={state:{user:{companyId:1,companySlug:'mais-tracao',isMaster:true},companies:[{id:1,slug:'mais-tracao'},{id:2,slug:'produtora-mais-tracao'}]},
    isPlatformOperator,hasActiveCompany,location:{pathname:'/',search:'?integration=meta',hash:'#conversas'},history:{replaceState:(_a,_b,url)=>replacements.push(url)},entryProfile:()=>null};
  runInNewContext(syncSource+'syncCompanyAddress();',context);
  assert.equal(replacements[0],'/mais-tracao?integration=meta#conversas');
  context.location.pathname='/mais-tracao';context.location.search='';context.location.hash='';
  runInNewContext(syncSource+"syncCompanyAddress({companySlug:'produtora-mais-tracao'});",context);
  assert.equal(replacements.at(-1),'/produtora-mais-tracao');
  context.state.user.companyId=2;
  context.api=()=>{throw new Error('A raiz não deve consultar outro tenant para abrir o portal');};
  context.enterPlatformContext=async options=>{assert.equal(options.repaint,false);context.state.user={...context.state.user,companyId:null,companySlug:null};};
  await runInNewContext(applySource+'applyEntryProfile();',context);
  assert.equal(context.state.user.companyId,null);
  runInNewContext(syncSource+'syncCompanyAddress();',context);assert.equal(replacements.at(-1),'/');
  context.entryProfile=()=>({subdomain:true,slug:'produtora-mais-tracao'});
  const count=replacements.length;
  runInNewContext(syncSource+"syncCompanyAddress({companySlug:'produtora-mais-tracao'});",context);
  assert.equal(replacements.length,count);
});

test('links de novos clientes usam o domínio Atenva que fez o provisionamento', async () => {
  const master={user:{id:platformStaffId,name:'Onboarding Manager',role:'admin',isMaster:true,companyId:1,companyRole:'owner'}};
  const result=await routeApi({method:'POST',headers:{host:'atenva.vercel.app','x-forwarded-proto':'https'}},null,new URL('https://atenva.vercel.app/api/clients'),{
    name:'Cliente pelo Portal Atenva',admin_name:'Cliente Portal',admin_email:'cliente.portal@empresa.test',plan:'business',status:'active',max_users:10
  },master);
  assert.match(result.company.access_url,/^https:\/\/atenva\.vercel\.app\/cliente-pelo-portal-atenva$/);
  assert.match(result.invitation.invite_url,/^https:\/\/atenva\.vercel\.app\/cliente-pelo-portal-atenva\?invite=/);
});

test('login pela URL da empresa seleciona o tenant correto e bloqueia acesso cruzado', () => {
  const companyA=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Empresa Login A','empresa-login-a','active')").lastInsertRowid);
  const companyB=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Empresa Login B','empresa-login-b','active')").lastInsertRowid);
  const userId=Number(run(`INSERT INTO users(name,email,password_hash,role,is_active,active_company_id)
    VALUES ('Admin Tenant','admin.tenant@login.test',?,'admin',1,?)`,[hashPassword('SenhaTenant2026'),companyB]).lastInsertRowid);
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'admin',1)",[companyA,userId]);
  const selected=login({email:'admin.tenant@login.test',password:'SenhaTenant2026',companySlug:'empresa-login-a',ip:'127.0.0.1',userAgent:'test'});
  assert.equal(selected.user.companyId,companyA);
  const denied=login({email:'admin.tenant@login.test',password:'SenhaTenant2026',companySlug:'empresa-login-b',ip:'127.0.0.1',userAgent:'test'});
  assert.equal(denied.tenantDenied,true);
});

test('slug reservado recebe sufixo de cliente e não conflita com rotas do sistema', async () => {
  const master={user:{id:platformStaffId,name:'Onboarding Manager',role:'admin',isMaster:true,companyId:1,companyRole:'owner'}};
  const result=await routeApi({method:'POST',headers:{host:'atenva-crm.vercel.app','x-forwarded-proto':'https'}},null,new URL('https://atenva-crm.vercel.app/api/clients'),{
    name:'Admin',admin_name:'Admin Cliente',admin_email:'admin.slug@empresa.test',status:'active'
  },master);
  assert.equal(result.company.slug,'admin-cliente');
  assert.equal(result.company.access_url,'https://atenva-crm.vercel.app/admin-cliente');
});

test('tarefas deixam a seleção em lote explícita e acessível', () => {
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8')+readFileSync(new URL('../public/assets/task-table.js',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(app,/id="select-visible-tasks"/);
  assert.match(app,/Selecionar todas as tarefas exibidas/);
  assert.match(css,/\.task-selection-guide\{/);
});

test('administração usa um único menu expansível e oferece ajuste de texto', () => {
  const app=readFileSync(new URL('../public/assets/administration-workspace.js',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(app,/class="admin-menu"/);
  assert.match(app,/class="admin-section/);
  assert.match(app,/id="admin-text-size"/);
  assert.match(app,/addEventListener\('click',openTextSizeSettings\)/);
  assert.match(css,/\.admin-section>summary\{/);
});

test('dashboard expõe listas resumidas e tooltips amplos', () => {
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const api=readFileSync(new URL('../src/api.js',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(api,/metricDetails/);
  assert.match(app,/class="metric-detail-list"/);
  assert.match(app,/data-chart-tip=/);
  assert.match(css,/\.chart-hover-target::after/);
});

test('disparos usa um fluxo compacto sem ícone substituto gigante', () => {
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(app,/class="campaign-steps"/);
  assert.match(app,/class="compact-feature-icon"/);
  assert.match(css,/\.campaign-steps\{/);
  assert.doesNotMatch(app,/: icon\('send'\)<\/div>\$\{selectedExisting/);
});

test('laboratório do agente usa sessões e aplica comandos auditáveis ao WhatsApp', async () => {
  const company=get('SELECT id FROM company_profiles ORDER BY id LIMIT 1');
  const admin={user:{id:1,name:'Administrador',role:'admin',isMaster:false,companyId:company.id,companyRole:'admin'}};
  const session=await routeApi({method:'POST'},null,new URL('http://local/api/agent/command/sessions'),{},admin);
  assert.equal(session.company_id,company.id);
  const response=await routeApi({method:'POST'},null,new URL(`http://local/api/agent/command/sessions/${session.id}/messages`),{content:'Sempre termine as respostas comerciais com uma pergunta.'},admin);
  assert.equal(response.actions[0].action_type,'add_learning_rule');
  assert.equal(response.actions[0].status,'applied');
  await assert.rejects(()=>routeApi({method:'POST'},null,new URL(`http://local/api/agent/command/actions/${response.actions[0].id}/apply`),{},admin),{statusCode:409});
  assert.ok(get("SELECT 1 AS found FROM agent_learning_rules WHERE company_id=? AND instruction LIKE '%pergunta%' AND status='approved'",[company.id]).found);
  const detail=await routeApi({method:'GET'},null,new URL(`http://local/api/agent/command/sessions/${session.id}`),null,admin);
  assert.equal(detail.messages.length,2);
  assert.equal(detail.actions[0].status,'applied');
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const agentWorkspace=readFileSync(new URL('../public/assets/agent-workspace.js',import.meta.url),'utf8');
  assert.doesNotMatch(agentWorkspace,/id="new-agent-session"/);
  assert.match(agentWorkspace,/class="[^"\n]*\bagent-command-shell\b[^"\n]*"/);
  assert.match(agentWorkspace,/data-agent-action-apply/);
});

test('Agente Atenva consulta o CRM, sugere perguntas e cria tarefa vinculada com confirmação', async () => {
  const company=get('SELECT id FROM company_profiles ORDER BY id LIMIT 1');
  const admin={user:{id:1,name:'Administrador',role:'admin',isMaster:false,companyId:company.id,companyRole:'admin'}};
  const keys=['AI_GATEWAY_API_KEY','VERCEL_OIDC_TOKEN','AI_API_KEY','AI_API_URL','AI_MODEL','AI_GATEWAY_MODEL'];
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));keys.forEach(key=>delete process.env[key]);
  try{
    const session=await routeApi({method:'POST'},null,new URL('http://local/api/agent/command/sessions'),{title:'Copiloto comercial'},admin);
    const summary=await routeApi({method:'POST'},null,new URL(`http://local/api/agent/command/sessions/${session.id}/messages`),{content:'Quantos contatos, negócios e tarefas temos no CRM?'},admin);
    assert.match(summary.message.content,/No CRM da organização há/);
    assert.ok(summary.message.metadata.questions.length>=1);
    const contact=get('SELECT id,name FROM contacts WHERE company_id=? ORDER BY id LIMIT 1',[company.id]);
    const proposed=await routeApi({method:'POST'},null,new URL(`http://local/api/agent/command/sessions/${session.id}/messages`),{content:`Crie uma tarefa para retornar para ${contact.name} amanhã às 10h`},admin);
    assert.equal(proposed.actions[0].action_type,'create_task');
    assert.equal(proposed.actions[0].arguments.contact_id,contact.id);
    await routeApi({method:'POST'},null,new URL(`http://local/api/agent/command/actions/${proposed.actions[0].id}/apply`),{},admin);
    const task=get("SELECT * FROM tasks WHERE company_id=? AND contact_id=? AND created_by='ai' ORDER BY id DESC LIMIT 1",[company.id,contact.id]);
    assert.ok(task);
    assert.equal(task.assigned_to,admin.user.id);
    const agentWorkspace=readFileSync(new URL('../public/assets/agent-workspace.js',import.meta.url),'utf8');
    assert.match(agentWorkspace,/agent-followup-questions/);
    assert.match(agentWorkspace,/metadata\?\.questions/);
  } finally { for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];} }
});

test('quando a Groq falha, o agente ainda consulta métricas e prepara tarefas sem executar ações', async () => {
  const company=get('SELECT id FROM company_profiles ORDER BY id LIMIT 1');
  const context={user:{id:1,name:'Administrador',role:'admin',isMaster:false,companyId:company.id,companyRole:'admin'}};
  const keys=['AI_GATEWAY_API_KEY','VERCEL_OIDC_TOKEN','AI_API_KEY','AI_API_URL','AI_MODEL','AI_GATEWAY_MODEL'];
  const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  const originalFetch=globalThis.fetch;
  keys.forEach(key=>delete process.env[key]);
  Object.assign(process.env,{AI_API_URL:'https://api.groq.test/openai/v1/chat/completions',AI_API_KEY:'fixture-key',AI_MODEL:'fixture-model'});
  globalThis.fetch=async()=>{throw new Error('Provedor indisponível');};
  try {
    const session=await routeApi({method:'POST'},null,new URL('http://local/api/agent/command/sessions'),{},context);
    const metrics=await routeApi({method:'POST'},null,new URL(`http://local/api/agent/command/sessions/${session.id}/messages`),{content:'Quantos contatos e tarefas temos no CRM?'},context);
    assert.match(metrics.message.content,/No CRM da organização há/);
    assert.match(metrics.message.content,/modo local foi usado/);
    assert.match(metrics.message.metadata.model.error,/modelo de IA não respondeu/);assert.equal(metrics.message.metadata.model.error_code,'AGENT_MODEL_UNAVAILABLE');
    const contact=get('SELECT id,name FROM contacts WHERE company_id=? LIMIT 1',[company.id]);
    const task=await routeApi({method:'POST'},null,new URL(`http://local/api/agent/command/sessions/${session.id}/messages`),{content:`Crie uma tarefa para retornar para ${contact.name} amanhã às 10h`},context);
    assert.equal(task.actions[0].action_type,'create_task');
    assert.equal(task.actions[0].status,'pending');
    assert.equal(task.actions[0].arguments.contact_id,contact.id);
  } finally {
    globalThis.fetch=originalFetch;
    for(const key of keys){if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];}
  }
});

test('geração externa do agente libera o acesso ao banco e revalida o tenant na conclusão', async () => {
  const company=get('SELECT id FROM company_profiles ORDER BY id LIMIT 1');
  const context={user:{id:1,name:'Administrador',role:'admin',isMaster:false,companyId:company.id,companyRole:'admin'}};
  const keys=['AI_GATEWAY_API_KEY','VERCEL_OIDC_TOKEN','AI_API_KEY','AI_API_URL','AI_MODEL','AI_GATEWAY_MODEL'];
  const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  const originalFetch=globalThis.fetch;
  keys.forEach(key=>delete process.env[key]);
  Object.assign(process.env,{AI_API_URL:'https://api.groq.test/openai/v1/chat/completions',AI_API_KEY:'fixture-key',AI_MODEL:'fixture-model'});
  let releaseModel;
  const modelGate=new Promise(resolve=>{releaseModel=resolve;});
  globalThis.fetch=async()=>{await modelGate;return Response.json({model:'fixture-model',choices:[{message:{content:JSON.stringify({reply:'Resposta confirmada',actions:[],questions:[]})}}]});};
  try {
    const session=await routeApi({method:'POST'},null,new URL('http://local/api/agent/command/sessions'),{},context);
    const task=await withSynchronizedDatabase({reload:async()=>{}},()=>beginAgentCommandMessage({sessionId:session.id,content:'Oi, preciso de ajuda.',context}));
    const generating=completeAgentCommand(task.prepared);
    const independentRead=withSynchronizedDatabase({reload:async()=>{}},()=>get('SELECT COUNT(*) AS count FROM contacts WHERE company_id=?',[company.id]).count);
    const readResult=await Promise.race([independentRead,new Promise((_,reject)=>setTimeout(()=>reject(new Error('A leitura ficou bloqueada pela Groq')),300))]);
    assert.ok(readResult>0);
    releaseModel();
    const plan=await generating;
    const wrongTenant={user:{...context.user,companyId:company.id+999}};
    assert.throws(()=>finishAgentCommandMessage({task,plan,context:wrongTenant}),{statusCode:403});
    const completed=await withSynchronizedDatabase({reload:async()=>{}},()=>finishAgentCommandMessage({task,plan,context}));
    assert.equal(completed.message.content,'Resposta confirmada');
    assert.equal(completed.message.metadata.model.live,true);
  } finally {
    releaseModel();
    globalThis.fetch=originalFetch;
    for(const key of keys){if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];}
  }
});

test('chat do agente envia o histórico da sessão ao modelo real', async () => {
  const company=get('SELECT id FROM company_profiles ORDER BY id LIMIT 1');
  const admin={user:{id:1,name:'Administrador',role:'admin',isMaster:false,companyId:company.id,companyRole:'admin'}};
  const previous={AI_API_URL:process.env.AI_API_URL,AI_API_KEY:process.env.AI_API_KEY,AI_MODEL:process.env.AI_MODEL};
  const originalFetch=globalThis.fetch;const requests=[];
  process.env.AI_API_URL='https://model.test/v1/chat/completions';process.env.AI_API_KEY='test-key';process.env.AI_MODEL='test-model';
  globalThis.fetch=async (_url,options)=>{requests.push(JSON.parse(options.body));return {ok:true,json:async()=>({model:'test-model',choices:[{message:{content:JSON.stringify({reply:'Resposta contextual',actions:[],questions:['Quer aprofundar?']})}}]})};};
  try{
    const session=await routeApi({method:'POST'},null,new URL('http://local/api/agent/command/sessions'),{title:'Memória'},admin);
    await routeApi({method:'POST'},null,new URL(`http://local/api/agent/command/sessions/${session.id}/messages`),{content:'O lead se chama Marina.'},admin);
    await routeApi({method:'POST'},null,new URL(`http://local/api/agent/command/sessions/${session.id}/messages`),{content:'Qual era o nome que eu disse?'},admin);
    const messages=requests.at(-1).messages;
    assert.ok(messages.some(item=>item.role==='user'&&item.content==='O lead se chama Marina.'));
    assert.ok(messages.some(item=>item.role==='assistant'&&item.content==='Resposta contextual'));
    assert.equal(messages.at(-1).content,'Qual era o nome que eu disse?');
  } finally {globalThis.fetch=originalFetch;for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test('sessão permanece salva e a inicialização não pisca a tela de login', () => {
  const auth=readFileSync(new URL('../src/auth.js',import.meta.url),'utf8');
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(auth,/24 \* 30/);
  assert.match(auth,/Expires=\$\{expires\}/);
  assert.match(html,/id="app-boot"/);
  assert.match(html,/id="login-screen" hidden/);
  assert.match(app,/recoverSession\(/);
  assert.match(app,/const bootstrap=singleFlight\(runBootstrap\)/);
  assert.match(app,/addEventListener\('online',resumeStartup\)/);
});

test('resumo do pipeline exibe o valor individual e possui layouts responsivos', () => {
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(app,/class="metric-detail-money"/);
  assert.match(app,/money\(item\.value_cents\)/);
  assert.match(css,/@media \(min-width:1121px\) and \(max-width:1366px\)/);
  assert.match(css,/@media \(max-width:1024px\)/);
  assert.match(css,/@media \(max-width:820px\)/);
  assert.match(css,/\.sidebar-scrim/);
  assert.match(css,/env\(safe-area-inset-bottom\)/);
  assert.match(app,/--text-scale/);
  assert.match(css,/font-size: calc\(100% \* var\(--text-scale\)\)/);
  assert.match(css,/html\[data-text-size="extra"\] \.metric-grid/);
  assert.match(css,/\.metric-row \{[^}]*flex-wrap:wrap/);
});

test('pipeline permite editar lead, menu recolhe e pizza identifica cada segmento',()=>{
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(app,/data-edit-deal/);assert.match(app,/function openDealEditor/);assert.match(html,/id="sidebar-collapse"/);assert.match(app,/sidebarExpanded: false/);assert.match(app,/addEventListener\('pointerleave'/);assert.match(css,/\.app-shell\.sidebar-collapsed/);assert.match(app,/data-pie-tip="Recebidas/);assert.match(app,/data-pie-tip="Enviadas/);assert.match(css,/\.pie-sector\.received/);
});

test('funis, contatos e tarefas expõem os novos controles operacionais',()=>{
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(html,/<span>Funis<\/span>/);assert.match(app,/id="funnel-switcher-menu"/);assert.match(app,/data-deal-owner=/);assert.match(css,/\.deal-owner-control/);
  assert.match(app,/id="contact-search-scope"/);assert.match(app,/acquisition_channel/);assert.match(app,/pipeline_name/);assert.match(app,/Canal de aquisição/);
  const taskFilters=readFileSync(new URL('../public/assets/task-filters.js',import.meta.url),'utf8');
  assert.match(taskFilters,/id="task-start"/);assert.match(taskFilters,/id="task-end"/);assert.match(taskFilters,/Status/);assert.match(taskFilters,/Período/);assert.match(app,/taskRange/);
});

test('card do funil abre edição direta com conversa no topo e anotação do SDR',()=>{
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(app,/if\(deal&&deal.status!=='deleted'\)openDealEditor\(deal\)/);assert.match(app,/deal-conversation-top/);assert.match(app,/name="sdr_notes"/);assert.match(app,/notes:values\.sdr_notes/);
  assert.match(css,/\.deal-edit-top/);assert.match(css,/\.sdr-notes-field/);assert.match(css,/grid-auto-columns:minmax\(270px,86vw\)/);assert.match(css,/\.main-content \{ min-width: 0; max-width:100vw; overflow-x:hidden;/);
});

test('lateral da conversa permite editar e adicionar dados do contato sem sair do chat',async()=>{
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/assets/contact-record-fields.css',import.meta.url),'utf8');
  const fields=await import('../public/assets/contact-record-fields.js');
  assert.match(app,/id="edit-contact-side"/);assert.match(app,/openCanonicalContactEditor\(state\.selectedConversation\.contact_id\)/);assert.match(app,/data-contact-editor-form/);assert.match(app,/Pessoa e empresa atualizadas em todos os negócios e conversas vinculados/);assert.match(css,/\.canonical-contact-editor/);
  const personMarkup=fields.personFieldsMarkup({}, {includePhoto:true,includeNotes:true}),companyMarkup=fields.companyFieldsMarkup();
  for(const name of ['name','email','phone','address','job_title','social','notes'])assert.match(personMarkup,new RegExp(`name="${name}"`));
  for(const name of ['company_name','company_legal_name','company_email','company_address','company_segment'])assert.match(companyMarkup,new RegExp(`name="${name}"`));
  const context={user:{id:1,role:'manager',companyId:1}};
  const contactId=Number(run("INSERT INTO contacts(company_id,phone,name) VALUES (1,'+5561991111064','Contato da lateral')").lastInsertRowid);
  const contact=get('SELECT * FROM contacts WHERE id=?',[contactId]);
  const updated=await routeApi({method:'PATCH'},null,new URL(`http://local/api/contacts/${contact.id}`),{name:contact.name,phone:contact.phone,email:'lateral@atenva.test',address:'Brasília, DF',job_title:'Gestora',social:'https://example.test/pessoa',notes:'Dado incluído na conversa.',company_record:{name:'Empresa da lateral',legal_name:'Empresa da Lateral Ltda.',email:'empresa.lateral@atenva.test',address:'Sede em Brasília',segment:'Serviços'}},context);
  assert.equal(updated.email,'lateral@atenva.test');assert.equal(updated.company,'Empresa da lateral');assert.equal(updated.address,'Brasília, DF');assert.equal(updated.job_title,'Gestora');assert.ok(updated.organization_id);
  const canonical=await routeApi({method:'GET'},null,new URL(`http://local/api/contacts/${contact.id}`),{},context);
  assert.equal(canonical.address,updated.address);assert.equal(canonical.job_title,updated.job_title);assert.equal(canonical.social,'https://example.test/pessoa');assert.equal(canonical.company_record.id,updated.organization_id);assert.equal(canonical.company_record.company_id,1);assert.equal(canonical.company_record.legal_name,'Empresa da Lateral Ltda.');assert.equal(canonical.company_record.email,'empresa.lateral@atenva.test');assert.equal(get('SELECT organization_id FROM contacts WHERE id=?',[contact.id]).organization_id,canonical.company_record.id);
});

test('laterais da conversa permanecem fixas e cada coluna controla a própria rolagem',()=>{
  const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(css,/height: max\(320px, calc\(100dvh - var\(--topbar-height\)\)\)/);
  assert.match(css,/\.inbox-layout \{[^}]*height: 100%;[^}]*min-height:0;[^}]*overflow:hidden/);
  assert.match(css,/\.conversation-column \{[^}]*height:100%;[^}]*min-height:0;[^}]*overflow: hidden/);
  assert.match(css,/\.chat-column \{[^}]*height:100%;[^}]*min-height:0;[^}]*overflow:hidden/);
  assert.match(css,/\.conversation-list \{[^}]*min-height:0;[^}]*overflow: auto;[^}]*overscroll-behavior:contain/);
  assert.match(css,/\.messages \{[^}]*min-height:0;[^}]*overflow: auto;[^}]*overscroll-behavior:contain/);
  assert.match(css,/\.detail-column \{[^}]*height:100%;[^}]*min-height:0;[^}]*overflow: auto;[^}]*overscroll-behavior:contain/);
});

test('Insights usa etapas editáveis do funil e mostra conversão acumulada entre elas',async()=>{
  const master={user:{id:platformStaffId,role:'admin',isMaster:true,companyId:1,companyRole:'owner'}};
  const company=await routeApi({method:'POST'},null,new URL('http://local/api/companies'),{name:'Empresa Funil Percentual'},master);
  const context={user:{...master.user,companyId:company.id}};
  const pipeline=get("SELECT id FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY is_default DESC,id LIMIT 1",[company.id]);
  const stages=db.prepare('SELECT id,COALESCE(display_name,name) AS name FROM pipeline_stages WHERE pipeline_id=? ORDER BY local_position').all(pipeline.id);
  const empty=await routeApi({method:'GET'},null,new URL('http://local/api/insights'),{},context);
  assert.deepEqual(empty.win_rate,{won:0,total:0,percentage:0});
  const first=run("INSERT INTO contacts(phone,name,company_id) VALUES ('+5561990001001','Lead Entrada',?)",[company.id]);
  const second=run("INSERT INTO contacts(phone,name,company_id) VALUES ('+5561990001002','Lead Avançado',?)",[company.id]);
  run("INSERT INTO deals(contact_id,stage_id,title,status) VALUES (?,?,?,'open')",[Number(first.lastInsertRowid),stages[0].id,'Lead Entrada']);
  run("INSERT INTO deals(contact_id,stage_id,title,status) VALUES (?,?,?,'open')",[Number(second.lastInsertRowid),stages[1].id,'Lead Avançado']);
  const insights=await routeApi({method:'GET'},null,new URL('http://local/api/insights'),{},context);
  assert.deepEqual(insights.win_rate,{won:0,total:2,percentage:0});
  run("UPDATE deals SET status='won' WHERE contact_id=?",[Number(second.lastInsertRowid)]);
  run("INSERT INTO deals(contact_id,stage_id,title,status) VALUES (?,?,'Outro ganho','won')",[Number(second.lastInsertRowid),stages[1].id]);
  const wonInsights=await routeApi({method:'GET'},null,new URL('http://local/api/insights'),{},context);
  assert.deepEqual(wonInsights.win_rate,{won:1,total:2,percentage:50});
  assert.equal(insights.stages[0].value,2);assert.equal(insights.stages[1].value,1);assert.equal(insights.stages[0].label,stages[0].name);
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  const {reportFunnelMarkup}=await import('../public/assets/report-funnel.js');const visual=reportFunnelMarkup(insights.stages.map(stage=>({...stage,value:stage.current_value})),'vertical',false,()=>'',String);
  assert.doesNotMatch(app,/\[\['Impressões',totals\.lead/);assert.doesNotMatch(app,/id="edit-insights-funnel"/);assert.match(app,/reportFunnelMarkup/);assert.match(visual,/funnel-share/);assert.match(visual,/data-funnel-total="2"/);assert.match(visual,/<em>50%<\/em>/);assert.doesNotMatch(visual,/Conversão de|funnel-conversion/);assert.match(css,/\.funnel-conversion/);
});

test('troca de empresa limpa dados de funis e OAuth mantém sessão no retorno',()=>{
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const auth=readFileSync(new URL('../src/auth.js',import.meta.url),'utf8');
  const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  assert.match(app,/function resetCompanyScopedState\(\)/);
  assert.match(app,/state\.pipelines = \[\]/);
  assert.match(app,/state\.selectedPipelineId = null/);
  assert.match(app,/resetCompanyScopedState\(\);\s*showApp\(session\.user,\{switchingCompany:true\}\)/);
  assert.match(auth,/SameSite=Lax/);
  assert.doesNotMatch(auth,/SameSite=Strict/);
  assert.match(auth,/export function refreshCookie/);
  assert.match(server,/renewedCookie = refreshCookie\(request\)/);
});

test('navegação e integrações continuam utilizáveis durante falhas parciais',()=>{
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(app,/function refreshSession\(\)/);
  assert.match(app,/credentials:'same-origin'/);
  const integrations=readFileSync(new URL('../public/assets/integrations-workspace.js',import.meta.url),'utf8');assert.match(integrations,/readIntegrationSummary\(readSummary/);
  const providerStatus=readFileSync(new URL('../public/assets/provider-status.js',import.meta.url),'utf8');assert.match(providerStatus,/api\('\/api\/integrations\/status'/);
  const summary=readFileSync(new URL('../src/integration-summary.js',import.meta.url),'utf8');assert.match(summary,/catch\(error\)/);
  assert.match(integrations,/id="retry-integrations"/);
  assert.match(app,/if \(token !== navigationToken\) return;/);
  assert.match(css,/\.integration-load-warning/);
});

test('menu lateral possui rolagem própria, usuário visível e saída direta',()=>{
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(html,/id="sidebar-logout-button"/);
  assert.match(app,/sidebar-logout-button.*addEventListener\('click',endSession\)/);
  assert.match(css,/\.main-nav \{[^}]*overflow-y:auto/);
  assert.match(css,/\.sidebar \{[^}]*overflow:hidden/);
  assert.match(css,/\.sidebar-bottom \{[^}]*flex:0 0 auto/);
  assert.match(app,/controller\.abort\(\)/);
  assert.match(app,/A conexão demorou demais/);
});

test('OAuth Meta não solicita leads_retrieval antes da aprovação do aplicativo',()=>{
  const keys=['META_APP_ID','META_APP_SECRET','META_OAUTH_SCOPES','META_ENABLE_LEADS_RETRIEVAL'];
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  Object.assign(process.env,{META_APP_ID:'scope-test',META_APP_SECRET:'scope-secret',META_OAUTH_SCOPES:'ads_read,pages_show_list,leads_retrieval'});
  delete process.env.META_ENABLE_LEADS_RETRIEVAL;
  try{const url=new URL(metaAuthorizationUrl({id:1,companyId:1}));assert.match(url.searchParams.get('scope'),/ads_read/);assert.doesNotMatch(url.searchParams.get('scope'),/leads_retrieval/);}
  finally{for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
});

test('Marketing e WhatsApp usam configurações Meta separadas',()=>{
  const keys=['META_APP_ID','META_APP_SECRET','META_BUSINESS_LOGIN_CONFIG_ID','META_MARKETING_LOGIN_CONFIG_ID','META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID','META_TECH_PROVIDER_APPROVED'];
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  Object.assign(process.env,{
    META_APP_ID:'split-config-app',
    META_APP_SECRET:'split-config-secret',
    META_BUSINESS_LOGIN_CONFIG_ID:'legacy-marketing-config',
    META_MARKETING_LOGIN_CONFIG_ID:'marketing-config',
    META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID:'whatsapp-config',
    META_TECH_PROVIDER_APPROVED:'true'
  });
  try{
    const marketingUrl=new URL(metaAuthorizationUrl({id:1,companyId:1}));
    const status=metaOauthStatus();
    assert.equal(marketingUrl.searchParams.get('config_id'),'marketing-config');
    assert.equal(marketingUrl.searchParams.has('scope'),false);
    assert.equal(status.marketing_login_config_id,'marketing-config');
    assert.equal(status.whatsapp_embedded_signup_config_id,'whatsapp-config');
    assert.equal(status.business_login_config_id,'whatsapp-config');
    assert.equal(status.embedded_signup_configured,true);
    assert.equal(status.embedded_signup_production_ready,true);
    assert.equal(status.embedded_signup_version,'4');
    assert.equal(status.coexistence_supported,true);
  }finally{for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
});

test('interface oferece coexistência oficial do WhatsApp Business',()=>{
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const integrationsWorkspace=readFileSync(new URL('../public/assets/integrations-workspace.js',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/whatsapp-onboarding.css',import.meta.url),'utf8');
  assert.match(app,/import\('\.\/assets\/integrations-workspace\.js'\)/);
  assert.match(integrationsWorkspace,/FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING/);
  assert.match(integrationsWorkspace,/featureType:'whatsapp_business_app_onboarding'/);
  assert.match(integrationsWorkspace,/Aplicativo WhatsApp Business/);
  assert.match(integrationsWorkspace,/onboarding_type/);
  assert.match(css,/\.whatsapp-onboarding-overlay/);
  assert.match(css,/@media \(max-width: 620px\)/);
});

test('interface reserva o formulário interno de suporte ao Master',()=>{
  const integrationsWorkspace=readFileSync(new URL('../public/assets/integrations-workspace.js',import.meta.url),'utf8');
  assert.match(integrationsWorkspace,/const isMaster=Boolean\(state\.user\?\.isMaster\)/);
  assert.match(integrationsWorkspace,/if\(form&&isMaster\)/);
  assert.match(integrationsWorkspace,/Configuração manual · suporte Atenva/);
  assert.match(integrationsWorkspace,/else form\?\.remove\(\)/);
});

test('servidor permite o SDK e o popup oficiais da Meta sem relaxar o restante da CSP',()=>{
  const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  assert.match(server,/script-src 'self' https:\/\/connect\.facebook\.net/);
  assert.match(server,/Cross-Origin-Opener-Policy': 'same-origin-allow-popups'/);
  assert.match(server,/frame-src 'self' https:\/\/www\.facebook\.com https:\/\/web\.facebook\.com/);
  assert.match(server,/frame-ancestors 'none'/);
});

test('Lead Ads cria contato, negócio e tarefa no tenant correto sem duplicar',async()=>{
  const keys=['META_APP_ID','META_APP_SECRET','META_OAUTH_SCOPES','META_ENABLE_LEADS_RETRIEVAL','META_LEADS_VERIFY_TOKEN'];
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  Object.assign(process.env,{META_APP_ID:'lead-app',META_APP_SECRET:'lead-secret',META_OAUTH_SCOPES:'ads_read,pages_show_list,leads_retrieval,pages_manage_metadata',META_ENABLE_LEADS_RETRIEVAL:'true',META_LEADS_VERIFY_TOKEN:'lead-verify'});
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Tenant Lead Ads','tenant-lead-ads','active')").lastInsertRowid);
  const user={id:1,companyId};const authorization=new URL(metaAuthorizationUrl(user));
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async url=>{
    const value=String(url);
    if(value.includes('/oauth/access_token'))return new Response(JSON.stringify({access_token:'marketing-token'}),{status:200});
    if(value.includes('/me/accounts'))return new Response(JSON.stringify({data:[{id:'page-123',name:'Página Teste',category:'Serviços',access_token:'page-token'}]}),{status:200});
    if(value.includes('/subscribed_apps'))return new Response(JSON.stringify({success:true}),{status:200});
    if(value.includes('/lead-987'))return new Response(JSON.stringify({id:'lead-987',form_id:'form-1',campaign_id:'campaign-1',campaign_name:'Campanha Outubro',ad_name:'Criativo A',field_data:[{name:'full_name',values:['Lead Teste']},{name:'email',values:['lead@teste.com']},{name:'phone_number',values:['+55 11 98888-7777']}]}),{status:200});
    return new Response(JSON.stringify({error:{message:'URL inesperada'}}),{status:400});
  };
  try{
    await completeMetaAuthorization({code:'lead-code',state:authorization.searchParams.get('state'),user});
    const payload={object:'page',entry:[{id:'page-123',changes:[{field:'leadgen',value:{leadgen_id:'lead-987',form_id:'form-1'}}]}]};
    const first=await processMetaLeadWebhook(payload);const second=await processMetaLeadWebhook(payload);
    assert.equal(first[0].companyId,companyId);assert.equal(second[0].duplicate,true);
    const contact=get("SELECT * FROM contacts WHERE company_id=? AND email='lead@teste.com'",[companyId]);assert.equal(contact.source,'meta_ads');
    assert.equal(get('SELECT COUNT(*) count FROM deals WHERE contact_id=?',[contact.id]).count,1);
    assert.equal(get('SELECT COUNT(*) count FROM tasks WHERE company_id=? AND contact_id=?',[companyId,contact.id]).count,1);
  }finally{globalThis.fetch=originalFetch;for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
});

test('webhook de Lead Ads valida desafio e assinatura da Meta',()=>{
  const previous={secret:process.env.META_APP_SECRET,token:process.env.META_LEADS_VERIFY_TOKEN};process.env.META_APP_SECRET='signature-secret';process.env.META_LEADS_VERIFY_TOKEN='challenge-secret';
  try{const raw=Buffer.from('{"object":"page"}');const signature=`sha256=${createHmac('sha256','signature-secret').update(raw).digest('hex')}`;assert.equal(verifyMetaLeadChallenge({'hub.mode':'subscribe','hub.verify_token':'challenge-secret','hub.challenge':'123'}),'123');assert.equal(verifyMetaLeadChallenge({'hub.mode':'subscribe','hub.verify_token':'wrong','hub.challenge':'123'}),null);assert.equal(verifyMetaLeadSignature(raw,signature),true);assert.equal(verifyMetaLeadSignature(Buffer.from('{}'),signature),false);}
  finally{if(previous.secret===undefined)delete process.env.META_APP_SECRET;else process.env.META_APP_SECRET=previous.secret;if(previous.token===undefined)delete process.env.META_LEADS_VERIFY_TOKEN;else process.env.META_LEADS_VERIFY_TOKEN=previous.token;}
});

test('conversa permite sequência de follow-up, lembrete e compromisso de agenda',async()=>{
  const context={user:{id:1,role:'manager',companyId:1}};
  const conversation=get(`SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=1 ORDER BY c.id LIMIT 1`);
  const first=new Date(Date.now()+3_600_000).toISOString();
  const second=new Date(Date.now()+7_200_000).toISOString();
  const result=await routeApi({method:'POST'},null,new URL(`http://local/api/conversations/${conversation.id}/schedules`),{items:[
    {kind:'followup',send_at:first,content:'Posso ajudar com mais alguma informação?'},
    {kind:'reminder',send_at:second,content:'Revisar a proposta com o SDR'}
  ]},context);
  assert.equal(result.created.length,2);
  assert.equal(result.created[0].kind,'followup');
  assert.equal(result.created[1].kind,'reminder');
  const detail=await routeApi({method:'GET'},null,new URL(`http://local/api/conversations/${conversation.id}`),{},context);
  assert.ok(detail.schedules.some(item=>item.payload.content==='Posso ajudar com mais alguma informação?'));
  assert.ok(detail.tasks.some(item=>item.description==='Revisar a proposta com o SDR'));
  await routeApi({method:'DELETE'},null,new URL(`http://local/api/scheduled-messages/${result.created[0].id}`),{},context);
  assert.equal(get('SELECT status FROM scheduled_messages WHERE id=?',[result.created[0].id]).status,'cancelled');
});

test('executor envia follow-up vencido uma única vez e registra no histórico',async()=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async()=>({ok:true,json:async()=>({messages:[{id:'scheduled-test-message'}]})});
  const conversation=get(`SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=1 ORDER BY c.id LIMIT 1`);
  const scheduleId=Number(run(`INSERT INTO scheduled_messages(conversation_id,send_at,payload,status) VALUES (?,?,?,'scheduled')`,[conversation.id,new Date(Date.now()-60_000).toISOString(),JSON.stringify({kind:'followup',content:'Mensagem automática de teste',created_by:1})]).lastInsertRowid);
  try{
    const executed=await processScheduledMessages(1);
    assert.ok(executed.sent>=1);
    assert.equal(get('SELECT status FROM scheduled_messages WHERE id=?',[scheduleId]).status,'sent');
    assert.equal(get(`SELECT COUNT(*) count FROM messages WHERE json_extract(metadata,'$.scheduled_message_id')=?`,[scheduleId]).count,1);
    await processScheduledMessages(1);
    assert.equal(get(`SELECT COUNT(*) count FROM messages WHERE json_extract(metadata,'$.scheduled_message_id')=?`,[scheduleId]).count,1);
  }finally{
    globalThis.fetch=originalFetch;
  }
});

test('interface oferece agendamento em sequência e lista lembretes da conversa',()=>{
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const scheduler=readFileSync(new URL('../public/assets/conversation-scheduler.js',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  assert.match(app,/id="schedule-conversation"/);
  assert.match(app,/openConversationScheduleDialog/);
  assert.match(scheduler,/Mensagem no WhatsApp/);
  assert.match(scheduler,/Lembrete interno/);
  assert.match(scheduler,/Compromisso/);
  assert.match(scheduler,/sincronizado se o Google Agenda estiver conectado/);
  assert.match(scheduler,/Adicionar outra mensagem/);
  assert.match(scheduler,/Adicionar outra etapa/);
  assert.match(app,/data-cancel-schedule/);
  assert.doesNotMatch(app,/api\/scheduled-messages\/process/);
  assert.match(css,/\.conversation-schedule-row/);
  assert.match(css,/\.conversation-reminder-list/);
  assert.match(server,/\/api\/cron\/scheduled-messages/);
  assert.match(server,/skipped: 'database_busy'/);
  const snapshot=readFileSync(new URL('../src/remote-snapshot.js',import.meta.url),'utf8');
  assert.match(snapshot,/lastError\.code = 'SNAPSHOT_BUSY'/);
  const vercel=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
  // Agendamentos precisam de execução frequente; GitHub permanece como redundância.
  assert.ok(vercel.crons.some(item=>item.path==='/api/cron/scheduled-messages'&&item.schedule==='* * * * *'));
  assert.ok(vercel.crons.some(item=>item.path==='/api/cron/google-ads'&&item.schedule==='15 12 * * *'));
  const workflow=readFileSync(new URL('../.github/workflows/automations.yml',import.meta.url),'utf8');
  assert.match(workflow,/cron: '2-59\/5 \* \* \* \*'/);
  assert.doesNotMatch(workflow,/CRM_AUTOMATIONS_ENABLED/);assert.match(workflow,/id-token: write/);
});

test('relacionamento rastreia origem, destino e jornada comercial por empresa',async()=>{
  const context={user:{id:1,role:'manager',companyId:1}};
  const customer=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(1,'Cliente de relacionamento','manual:core-customer-relationship','customer')").lastInsertRowid);
  const overview=await routeApi({method:'GET'},null,new URL('http://local/api/relationships'),{},context);
  assert.equal(overview.summary.total,get("SELECT COUNT(*) n FROM contacts WHERE company_id=1 AND commercial_type='customer'").n);
  assert.ok(overview.contacts.some(item=>item.id===customer));
  assert.ok(overview.contacts.every(item=>item.source_label&&item.destination&&item.relationship_segment));
  const contact=overview.contacts[0];
  const journey=await routeApi({method:'GET'},null,new URL(`http://local/api/contacts/${contact.id}/journey`),{},context);
  assert.equal(journey.contact.id,contact.id);
  assert.ok(journey.attribution.some(item=>item.event_type==='first_touch'));
});

test('cadência cria tarefa, avança etapas e para quando o contato responde',async()=>{
  const context={user:{id:1,role:'manager',companyId:1}};
  const customer=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(1,'Cliente da cadência','manual:core-customer-cadence','customer')").lastInsertRowid);
  const cadence=await routeApi({method:'POST'},null,new URL('http://local/api/cadences'),{name:'Cadência de teste',status:'active',stop_on_reply:true,steps:[{delay_hours:0,action_type:'task',task_title:'Retomar {{nome}}'},{delay_hours:24,action_type:'task',task_title:'Segundo contato {{nome}}'}]},context);
  const enrolled=await routeApi({method:'POST'},null,new URL(`http://local/api/cadences/${cadence.id}/enroll`),{contact_ids:[customer]},context);
  assert.equal(enrolled.enrolled,1);
  const result=await processCadences(1);
  assert.ok(result.created>=1);
  const enrollment=get('SELECT * FROM relationship_cadence_enrollments WHERE cadence_id=? AND contact_id=?',[cadence.id,customer]);
  assert.equal(enrollment.current_step,2);
  assert.match(get("SELECT title FROM tasks WHERE contact_id=? AND created_by='system' ORDER BY id DESC LIMIT 1",[customer]).title,/Retomar/);
  assert.equal(stopCadencesForContact(1,customer,'reply_received',true),1);
  assert.equal(get('SELECT status FROM relationship_cadence_enrollments WHERE id=?',[enrollment.id]).status,'stopped');
});

test('interface reúne relacionamento, jornada, cadências e disparos em Automações',()=>{
  const app=readFileSync(new URL('../public/relationships.js',import.meta.url),'utf8');
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
  assert.match(html,/data-view="automations"/);
  assert.doesNotMatch(html,/data-view="relationships"/);
  assert.doesNotMatch(html,/data-view="campaigns"/);
  assert.match(app,/Origem → destino atual/);
  assert.match(app,/Parar quando o contato responder/);
  assert.match(app,/Nova cadência/);
  assert.match(css,/\.relationship-layout/);
});

test('cadastro público cria empresa isolada, proprietário e acesso próprio',async()=>{
  const request={method:'POST',headers:{host:'atenva.com.br','x-forwarded-proto':'https'}};
  const result=await routeApi(request,null,new URL('https://atenva.com.br/api/public/register'),{company_name:'Empresa Cadastro Público',name:'Pessoa Proprietária',email:'novo-cadastro@atenva.test',password:'SenhaForte123'},null);
  assert.equal(result.created,true);assert.equal(result.company.status,'trial');assert.match(result.company.access_url,/atenva\.com\.br\/empresa-cadastro-publico$/);
  const user=get("SELECT * FROM users WHERE email='novo-cadastro@atenva.test'");assert.equal(user.active_company_id,result.company.id);
  assert.equal(get('SELECT role FROM user_company_memberships WHERE company_id=? AND user_id=?',[result.company.id,user.id]).role,'owner');
  assert.ok(get("SELECT 1 AS found FROM pipelines WHERE company_id=? AND kind='sales'",[result.company.id]).found);
});

test('administrador personaliza nome, logo, cores e tema da própria conta',async()=>{
  const user=get("SELECT * FROM users WHERE email='novo-cadastro@atenva.test'");const context={user:{id:user.id,role:'admin',companyId:user.active_company_id,companyRole:'owner'}};
  const updated=await routeApi({method:'PATCH'},null,new URL('https://atenva.com.br/api/company/profile'),{name:'Empresa Personalizada',logo_url:'https://atenva.com.br/logo.png',primary_color:'#112233',accent_color:'#aabbcc',theme_mode:'dark'},context);
  assert.equal(updated.name,'Empresa Personalizada');assert.equal(updated.logo_url,'https://atenva.com.br/logo.png');assert.equal(updated.theme_mode,'dark');
});

test('caixa de e-mail usa OAuth Google, leitura sincronizada e envio pelo Gmail',()=>{
  const previous={GOOGLE_CLIENT_ID:process.env.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:process.env.GOOGLE_CLIENT_SECRET};Object.assign(process.env,{GOOGLE_CLIENT_ID:'gmail-test',GOOGLE_CLIENT_SECRET:'gmail-secret'});
  try{const url=new URL(googleAuthorizationUrl({id:1,companyId:1,email:'admin@atenva.test'}));assert.match(url.searchParams.get('scope'),/gmail\.modify/);}finally{for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
  const app=readFileSync(join(root,'public','app.js'),'utf8')+readFileSync(join(root,'public','email.js'),'utf8')+readFileSync(join(root,'public','assets','gmail-page.js'),'utf8');const html=readFileSync(join(root,'public','index.html'),'utf8');assert.match(html,/data-view="email"/);assert.match(app,/\/api\/email\/inbox/);assert.match(app,/action:\s*'read'/);assert.match(app,/\/api\/email\/send/);
});

test('Insights preserva o formato afunilado mesmo quando etapas não têm negócios',()=>{
  const app=readFileSync(join(root,'public','app.js'),'utf8');assert.match(app,/funnelStageShape\(index,funnel.length\)/);assert.match(app,/setProperty\('--funnel-shape-width'/);assert.match(app,/setProperty\('--funnel-mobile-width'/);
});

after(() => {
  db.close();
  for (const suffix of ['', '-shm', '-wal']) {
    if (existsSync(testDatabase + suffix)) unlinkSync(testDatabase + suffix);
  }
  rmSync(testDirectory,{recursive:true,force:true});
});


test('agent workspace preserves config, learning and session data within the active company', async () => {
  const context = { user: { id: 1, role: 'manager', companyId: 1 } };
  const read = path => routeApi({ method: 'GET' }, null, new URL(path, 'http://local'), {}, context);
  const own = await routeApi({ method: 'POST' }, null, new URL('http://local/api/agent/command/sessions'), { title: 'Workspace próprio' }, context);
  const otherCompany = Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Workspace externo','workspace-externo','active')").lastInsertRowid);
  const otherSession = Number(run('INSERT INTO agent_command_sessions(company_id,title,created_by) VALUES (?,?,1)', [otherCompany, 'Sessão privada externa']).lastInsertRowid);
  const workspace = await read(`/api/agent/workspace?session_id=${own.id}`);
  assert.deepEqual(workspace.config, await read('/api/agent/config'));
  assert.deepEqual(workspace.learning, await read('/api/agent/learning'));
  assert.deepEqual(workspace.session, await read(`/api/agent/command/sessions/${own.id}`));
  assert.ok(workspace.sessions.every(session => session.company_id === 1));
  const inaccessible = await read(`/api/agent/workspace?session_id=${otherSession}`);
  assert.notEqual(inaccessible.session?.id, otherSession);
  const emptyCompany = Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Workspace vazio','workspace-vazio','active')").lastInsertRowid);
  await assert.rejects(()=>routeApi({ method: 'GET' }, null, new URL('http://local/api/agent/workspace'), {}, { user: { id: 1, role: 'manager', companyId: emptyCompany } }),{statusCode:403});
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'manager',1)",[emptyCompany]);
  const empty = await routeApi({ method: 'GET' }, null, new URL('http://local/api/agent/workspace'), {}, { user: { id: 1, role: 'manager', companyId: emptyCompany } });
  assert.equal(empty.session, null);
  assert.deepEqual(empty.sessions, []);
});

test('cada acesso mantém o perfil do endereço mesmo quando outra aba troca a empresa', async () => {
  const companyA = Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Acesso A','acesso-escopo-a','active')").lastInsertRowid);
  const companyB = Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Acesso B','acesso-escopo-b','active')").lastInsertRowid);
  const userId = Number(run(`INSERT INTO users(name,email,password_hash,role,is_active,active_company_id)
    VALUES ('Acessos','escopo@atenva.test',?,'admin',1,?)`, [hashPassword('SenhaEscopo2026'), companyA]).lastInsertRowid);
  for (const companyId of [companyA, companyB]) run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'admin',1)", [companyId, userId]);
  const session = login({ email: 'escopo@atenva.test', password: 'SenhaEscopo2026', ip: 'local', userAgent: 'test' });
  const cookie = session.cookie.split(';')[0];
  const request = slug => ({ headers: { cookie, 'x-atenva-company': slug } });
  const first = authenticate(request('acesso-escopo-a'));
  assert.equal(first.user.companyId, companyA);
  await routeApi({ method: 'POST' }, null, new URL(`http://local/api/companies/${companyB}/activate`), {}, first);
  assert.equal(authenticate({ headers: { cookie } }).user.companyId, companyB);
  assert.equal(authenticate(request('acesso-escopo-a')).user.companyId, companyA);
  assert.equal(authenticate(request('acesso-escopo-b')).user.companyId, companyB);
  assert.equal(authenticate(request('acesso-escopo-a')).user.companySlug, 'acesso-escopo-a');
  run('DELETE FROM user_company_memberships WHERE company_id=? AND user_id=?', [companyA, userId]);
  assert.throws(() => authenticate(request('acesso-escopo-a')), /não possui acesso/);
  assert.throws(() => authenticate(request('empresa-inexistente')), /não foi encontrado/);
  assert.equal(authenticate({ headers: { 'x-atenva-company': 'acesso-escopo-b' } }), null);
});

test('novas empresas recebem slug normalizado e único sem configuração manual', async () => {
  const context={user:{id:platformStaffId,role:'admin',isMaster:true,companyId:1}};
  const url=new URL('https://atenva.com.br/api/companies');
  const request={method:'POST',headers:{host:'atenva.com.br','x-forwarded-proto':'https'}};
  const first=await routeApi(request,null,url,{name:'Ação & Café Slug Automático',creation_request_id:'slug-distinct-attempt-001'},context);
  const second=await routeApi(request,null,url,{name:'Ação & Café Slug Automático',creation_request_id:'slug-distinct-attempt-002'},context);
  assert.equal(first.slug,'acao-cafe-slug-automatico');
  assert.equal(second.slug,'acao-cafe-slug-automatico-2');
  assert.equal(first.access_url,`https://atenva.com.br/${first.slug}`);
});

test('fotos recebidas pertencem ao remetente correto e aceitam somente HTTPS', () => {
  const events=extractWebhookEvents({entry:[{changes:[{value:{contacts:[
    {wa_id:'5511999991111',profile:{name:'Primeiro',picture:'https://images.example.test/first.jpg'}},
    {wa_id:'5511999992222',profile:{name:'Segundo',picture:'javascript:alert(1)'}}],
    messages:[{id:'photo2',from:'5511999992222',type:'text',text:{body:'Dois'}},
      {id:'photo1',from:'5511999991111',type:'text',text:{body:'Um'}}]}}]}]});
  assert.equal(events[0].contactName,'Segundo');assert.equal(events[0].profilePictureUrl,null);
  assert.equal(events[1].contactName,'Primeiro');assert.equal(events[1].profilePictureUrl,'https://images.example.test/first.jpg');
});

test('sincroniza contatos e fotos disponíveis sem acionar IA, duplicar ou misturar empresas', async () => {
  const {saveMetaConfig}=await import('../src/integrations.js');
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Fotos WhatsApp','fotos-whatsapp-sync','active')").lastInsertRowid);
  saveMetaConfig({phone_number_id:'9090909001',business_account_id:'9090909002',access_token:'sync-test-token',app_secret:'sync-secret',verify_token:'sync-verify'},companyId);
  const phone='5511999993333';
  run("INSERT INTO contacts(company_id,phone,name,profile_picture_url) VALUES (1,?,'Outra empresa','https://images.example.test/other.jpg')",[`+${phone}`]);
  const payload=contact=>({entry:[{id:'9090909002',changes:[{field:'smb_app_state_sync',value:{metadata:{phone_number_id:'9090909001'},state_sync:[{type:'contact',action:'add',contact}]}}]}]});
  const count=get('SELECT COUNT(*) AS n FROM conversations').n;
  const jobs=get('SELECT COUNT(*) AS n FROM inbound_agent_jobs').n;
  const first=await processWebhook(payload({phone_number:phone,full_name:'Nome do app',profile_picture_url:'https://images.example.test/contact.jpg'}));
  assert.equal(first[0].kind,'contact');
  const contact=get('SELECT * FROM contacts WHERE company_id=? AND phone=?',[companyId,`+${phone}`]);
  assert.equal(contact.name,'Nome do app');assert.equal(contact.profile_picture_url,'https://images.example.test/contact.jpg');
  await processWebhook(payload({phone_number:phone,full_name:'Nome do app'}));
  assert.equal(get('SELECT COUNT(*) AS n FROM contacts WHERE company_id=?',[companyId]).n,1);
  assert.equal(get('SELECT profile_picture_url FROM contacts WHERE id=?',[contact.id]).profile_picture_url,'https://images.example.test/contact.jpg');
  assert.equal(get('SELECT profile_picture_url FROM contacts WHERE company_id=1 AND phone=?',[`+${phone}`]).profile_picture_url,'https://images.example.test/other.jpg');
  assert.equal(get('SELECT COUNT(*) AS n FROM conversations').n,count);
  assert.equal(get('SELECT COUNT(*) AS n FROM inbound_agent_jobs').n,jobs);
});


test('usuário simples de teste fica restrito ao ambiente de testes com permissão de administrador', async () => {
  const master={user:{id:platformStaffId,role:'admin',isMaster:true,companyId:1}};
  const testCompany=await routeApi({method:'POST'},null,new URL('http://local/api/companies'),{name:'Atenva Testes'},master);
  const input={name:'Teste',email:'teste',password:'Abc12345',role:'admin',company_id:testCompany.id};
  const created=await routeApi({method:'POST'},null,new URL('http://local/api/users'),input,master);
  assert.equal(created.email,'teste');
  const session=login({email:'teste',password:input.password,companySlug:testCompany.slug,ip:'local',userAgent:'test'});
  assert.equal(session.user.companyId,testCompany.id);
  assert.equal(session.user.isMaster,false);
  assert.equal(session.user.role,'admin');
  assert.equal(session.user.companySlug,'atenva-testes');
  const otherSlug=get('SELECT slug FROM company_profiles WHERE id=1').slug;
  assert.equal(login({email:'teste',password:input.password,companySlug:otherSlug,ip:'local',userAgent:'test'}).tenantDenied,true);
  await assert.rejects(()=>routeApi({method:'POST'},null,new URL('http://local/api/users'),{...input,company_id:1},master),/e-mail válido/);
  await assert.rejects(()=>routeApi({method:'POST'},null,new URL('http://local/api/users'),{...input,role:'master'},master),/Administrador Geral/);
  await assert.rejects(()=>routeApi({method:'POST'},null,new URL('http://local/api/users'),{...input,email:'regular@empresa.test',company_id:1},master),/10 caracteres/);
});

test('WhatsApp captura oportunidade com SDR desligada e separa números da mesma WABA',async()=>{
  const {saveMetaConfig,companyForMetaIdentifiers}=await import('../src/integrations.js');
  const createCompany=name=>Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[name,name.toLowerCase().replaceAll(' ','-')]).lastInsertRowid);
  const companyA=createCompany('WhatsApp Entrada A');const companyB=createCompany('WhatsApp Entrada B');
  for(const [companyId,phoneNumber] of [[companyA,'606060601'],[companyB,'606060602']])saveMetaConfig({phone_number_id:phoneNumber,business_account_id:'606060600',access_token:'intake-test',app_secret:'intake-secret',verify_token:'intake-verify'},companyId);
  assert.equal(companyForMetaIdentifiers({phoneNumberId:'606060602',businessAccountId:'606060600'}),companyB);
  assert.equal(companyForMetaIdentifiers({phoneNumberId:'unknown',businessAccountId:'606060600'}),null);
  assert.equal(companyForMetaIdentifiers({businessAccountId:'606060600'}),null);
  const phone='5511987654321';
  const payload=(number,id)=>({entry:[{id:'606060600',changes:[{field:'messages',value:{metadata:{phone_number_id:number},contacts:[{wa_id:phone,profile:{name:'Lead WhatsApp'}}],messages:[{id,from:phone,type:'text',text:{body:'Quero um orçamento'},timestamp:String(Math.floor(Date.now()/1000))}]}}]}]});
  const oldFetch=globalThis.fetch;let requests=0;globalThis.fetch=async()=>{requests++;throw new Error('Não deve haver resposta automática.');};
  try {
    await processWebhook(payload('606060602','wamid.manual-intake-b'));
    await processWebhook(payload('606060602','wamid.manual-intake-b'));
    await processWebhook(payload('606060602','wamid.manual-intake-b-2'));
    await processWebhook(payload('606060601','wamid.manual-intake-a'));
    const a=get('SELECT * FROM contacts WHERE company_id=? AND whatsapp_id=?',[companyA,phone]);
    const b=get('SELECT * FROM contacts WHERE company_id=? AND whatsapp_id=?',[companyB,phone]);
    assert.ok(a&&b);assert.notEqual(a.id,b.id);
    for(const contact of [a,b]){
      const conversation=get('SELECT * FROM conversations WHERE contact_id=?',[contact.id]);
      assert.equal(conversation.mode,'human');
      assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[contact.id]).n,1);
      assert.equal(get("SELECT COUNT(*) AS n FROM messages WHERE conversation_id=? AND direction='outbound'",[conversation.id]).n,0);
      const deal=get('SELECT p.company_id FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id WHERE d.contact_id=?',[contact.id]);
      assert.equal(deal.company_id,contact.company_id);
      assert.ok(get("SELECT id FROM contact_attribution_events WHERE company_id=? AND contact_id=? AND source='whatsapp'",[contact.company_id,contact.id]));
    }
    assert.equal(get("SELECT COUNT(*) AS n FROM messages WHERE whatsapp_message_id='wamid.manual-intake-b'").n,1);
    assert.equal(requests,0);
  } finally {globalThis.fetch=oldFetch;}
});


test('Gmail usa o callback registrado no Google em todos os domínios de entrada',async()=>{
  const keys=['NODE_ENV','PUBLIC_URL','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REDIRECT_URI'];
  const before=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  Object.assign(process.env,{NODE_ENV:'production',PUBLIC_URL:'https://atenva.com.br',GOOGLE_CLIENT_ID:'client-test',GOOGLE_CLIENT_SECRET:'secret-test',GOOGLE_REDIRECT_URI:'https://registered.test/api/integrations/google/callback\r\n'});
  try{
    for(const host of ['atenva.com.br','mais-tracao-atenva.vercel.app','cliente.atenva.com.br']){
      const result=await routeApi({method:'GET',headers:{host,'x-forwarded-proto':'https'}},null,new URL(`https://${host}/api/integrations/google/start`),{},{user:{id:1,role:'admin',companyId:1,email:'teste'}});
      const url=new URL(result.url);
      assert.equal(url.searchParams.get('redirect_uri'),'https://registered.test/api/integrations/google/callback');
      assert.equal(url.searchParams.get('prompt'),'select_account consent');
      assert.equal(url.searchParams.has('login_hint'),false);
    }
  }finally{for(const k of keys){if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k];}}
});




test('sandbox normaliza celular brasileiro sem alterar produção ou outros países', () => {
 const cfg={verifiedName:'Test Number',displayPhoneNumber:'+1 (555) 151-6755'};
 assert.equal(metaTestRecipient('556196267091',cfg),'5561996267091');
 assert.equal(metaTestRecipient('5561996267091',cfg),'5561996267091');
 assert.equal(metaTestRecipient('556132627091',cfg),'556132627091');
 assert.equal(metaTestRecipient('14155552671',cfg),'14155552671');
 assert.equal(metaTestRecipient('556196267091',{...cfg,verifiedName:'Cliente'}),'556196267091');
 assert.equal(metaTestRecipient('556196267091',{...cfg,displayPhoneNumber:'+5511999990000'}),'556196267091');
});


test('renomeia funil com isolamento, validação e rollback das etapas', async () => {
  const context={user:{id:1,role:'manager',companyId:1}};
  const api=(method,path,body={},ctx=context)=>routeApi({method},null,new URL(`http://local${path}`),body,ctx);
  const pipeline=await api('POST','/api/pipelines',{name:'Renomear teste',stages:['Entrada']});
  const board=await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`);
  const stages=board.stages.map(({id,name})=>({id,name}));
  const path=`/api/pipelines/${pipeline.id}/stages`;
  await api('PUT',path,{name:'  Comercial personalizado  ',stages});
  assert.equal((await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`)).pipeline.name,'Comercial personalizado');
  assert.equal((await api('GET','/api/pipelines')).find(item=>item.id===pipeline.id).name,'Comercial personalizado');
  assert.equal((await api('GET','/api/pipeline-stages')).find(item=>item.id===stages[0].id).pipeline_name,'Comercial personalizado');
  for(const name of ['', ' '.repeat(3), 'a'.repeat(81)]) await assert.rejects(()=>api('PUT',path,{name,stages}),/Informe um nome/);
  await api('POST','/api/pipelines',{name:'Nome ocupado',stages:['Entrada']});
  await assert.rejects(()=>api('PUT',path,{name:'nome ocupado',stages}),/Já existe um funil/);
  await assert.rejects(()=>api('PUT',path,{name:'Inválido',stages:[{id:stages[0].id,name:''}]}),/Todas as etapas/);
  assert.equal(get('SELECT name FROM pipelines WHERE id=?',[pipeline.id]).name,'Comercial personalizado');
  await assert.rejects(()=>api('PUT',path,{name:'Outro cliente',stages},{user:{id:1,role:'manager',companyId:999999}}),/Funil não encontrado/);
  await api('PUT',path,{stages});
  assert.equal(get('SELECT name FROM pipelines WHERE id=?',[pipeline.id]).name,'Comercial personalizado');
});

test('renomear Retomada preserva o destino automático de oportunidades perdidas', async () => {
  const context={user:{id:1,role:'manager',companyId:1}};
  const api=(method,path,body={})=>routeApi({method},null,new URL(`http://local${path}`),body,context);
  const pipeline=get("SELECT id,name FROM pipelines WHERE company_id=1 AND lower(name)='retomada'");
  const board=await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`);
  const stages=board.stages.map(({id,name})=>({id,name}));
  try {
    await api('PUT',`/api/pipelines/${pipeline.id}/stages`,{name:'Reativação comercial',stages});
    const source=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=1 AND p.kind='sales' ORDER BY s.local_position LIMIT 1");
    const contact=Number(run("INSERT INTO contacts(company_id,phone,name) VALUES(1,'core-recovery-independent','Retomada independente')").lastInsertRowid),deal=await api('POST','/api/deals',{title:'Teste retomada renomeada',contact_id:contact,stage_id:source.id});
    await api('PATCH',`/api/deals/${deal.id}`,{status:'lost',lost_reason:'Preço',recovery_strategy:'retomada'});
    assert.equal(get('SELECT s.pipeline_id FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id WHERE d.source_deal_id=?',[deal.id]).pipeline_id,pipeline.id);
  } finally {await api('PUT',`/api/pipelines/${pipeline.id}/stages`,{name:pipeline.name,stages});}
});

test('editor salva nome, etapas novas, gatilhos e resultados em uma única transação', async () => {
  const context={user:{id:1,role:'manager',companyId:1}};
  const api=(method,path,body={})=>routeApi({method},null,new URL(`http://local${path}`),body,context);
  const pipeline=await api('POST','/api/pipelines',{name:'Editor atômico',stages:['Entrada']});
  const board=await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`);
  const first=board.stages[0],target=ensureCompanyPipelines(1).find(p=>p.kind==='customers'),targetStage=get('SELECT id FROM pipeline_stages WHERE pipeline_id=? LIMIT 1',[target.id]),lossStage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=1 AND p.kind='sales' LIMIT 1");
  const saved=await api('PUT',`/api/pipelines/${pipeline.id}/stages`,{name:'Editor completo',stages:[{id:first.id,name:'Contato',trigger_phrases:['Olá','Olá']},{id:null,name:'Proposta',trigger_phrases:['quero proposta']}],automations:{won_stage_id:targetStage.id,lost_stage_id:lossStage.id}});
  assert.equal(saved.stages.length,2);
  const rules=await api('GET',`/api/pipeline-conversation-rules?pipeline_id=${pipeline.id}`);
  assert.equal(rules.length,2);assert.deepEqual(rules.find(rule=>rule.stage_id===saved.stages[1].id).trigger_phrases,['quero proposta']);
  const outcomes=await api('GET',`/api/pipeline-outcome-rules?pipeline_id=${pipeline.id}`);assert.equal(outcomes.length,2);
  await assert.rejects(()=>api('PUT',`/api/pipelines/${pipeline.id}/stages`,{name:'Não pode salvar',stages:[{id:first.id,name:'Outra etapa',trigger_phrases:[]}],automations:{won_stage_id:first.id,lost_stage_id:999999}}),/Etapa de destino inválida/);
  assert.equal(get('SELECT name FROM pipelines WHERE id=?',[pipeline.id]).name,'Editor completo');
  assert.equal((await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`)).stages.length,2);
  assert.equal((await api('GET',`/api/pipeline-conversation-rules?pipeline_id=${pipeline.id}`)).length,2);
  await api('PUT',`/api/pipelines/${pipeline.id}/stages`,{name:'Editor completo',stages:saved.stages.map(stage=>({...stage,trigger_phrases:[]})),automations:{won_stage_id:null,lost_stage_id:null}});
  assert.equal((await api('GET',`/api/pipeline-conversation-rules?pipeline_id=${pipeline.id}`)).length,0);
  assert.equal((await api('GET',`/api/pipeline-outcome-rules?pipeline_id=${pipeline.id}`)).length,0);
});
