import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';

const folder = mkdtempSync(join(tmpdir(), 'workflow-context-background-'));
Object.assign(process.env, {
  DATABASE_PATH: join(folder, 'db'), VERCEL: '1', NODE_ENV: 'test',
  ADMIN_EMAIL: 'context-background@example.test', ADMIN_PASSWORD: 'BackgroundContext!2026',
  PLATFORM_PRIMARY_ADMIN_EMAIL: 'context-background@example.test',
  SESSION_SECRET: 'context-background-only-session-secret', WHATSAPP_SIMULATE: 'true',
  AI_API_URL: 'https://context-model.invalid/v1/chat/completions',
  AI_API_KEY: 'synthetic-background-context-key', AI_MODEL: 'synthetic-context-model'
});
for (const key of ['ORACLE_SNAPSHOT_URL', 'ORACLE_SNAPSHOT_KEY', 'SUPABASE_SNAPSHOT_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) delete process.env[key];
const originalFetch = globalThis.fetch, symbol = Symbol.for('@vercel/request-context'), originalContext = globalThis[symbol];
globalThis.fetch = async () => {throw Error('No external request is allowed while initializing the background fixture');};
const {db, get, all, run, closeDatabase} = await import('../src/db.js');
const {seed} = await import('../src/seed.js'); seed();
const {ensureAdminCredentials} = await import('../src/auth.js'); ensureAdminCredentials();
const {routeApi} = await import('../src/api.js');
const {ensureCompanyAgentConfig} = await import('../src/agent.js');
const {workflowPipeline, saveWorkflowPolicy} = await import('../src/pipeline-workflow-policy.js');
const {workflowDeal, bindWorkflowDeal, flushWorkflowEvents} = await import('../src/pipeline-workflow.js');
const {intelligenceSettings,saveIntelligenceSettings}=await import('../src/platform-intelligence.js');
// Import the actual server listener without opening a port or scheduling test
// fixture messages. The listener reads NODE_ENV when a real job is enqueued.
const {default: server} = await import('../server.js');
after(() => {
  process.env.NODE_ENV = 'test';
  globalThis.fetch = originalFetch;
  if (originalContext === undefined) delete globalThis[symbol];
  else globalThis[symbol] = originalContext;
  closeDatabase(); rmSync(folder, {recursive: true, force: true});
});

function request(method, url, body, headers = {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, {method, url, headers: {host: 'context-background.test', 'content-type': 'application/json', ...headers}, socket: {remoteAddress: 'context-background-test'}});
  const result = {headersSent: false, statusCode: 200, headers: {}};
  let finish; const ended = new Promise(resolve => {finish = resolve;});
  const res = {
    req,
    get headersSent() {return result.headersSent;},
    get statusCode() {return result.statusCode;},
    setHeader(name, value) {result.headers[name.toLowerCase()] = value;},
    getHeader(name) {return result.headers[name.toLowerCase()];},
    writeHead(status, values = {}) {
      result.statusCode = status; result.headersSent = true;
      for (const [name, value] of Object.entries(values)) result.headers[name.toLowerCase()] = value;
    },
    end(body) {result.body = JSON.parse(Buffer.from(body).toString()); finish(result);}
  };
  const completion = server(req, res);
  return {ended, completion, result};
}
async function bounded(promise, label) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {timer = setTimeout(() => reject(Error(`Timed out waiting for ${label}`)), 5000);})]);
  } finally {clearTimeout(timer);}
}

test('the real server responds and serves another authenticated read while its waitUntil context model is unresolved', {timeout: 12000}, async () => {
  const companyId = 1, actor = {user: {id: 1, companyId, role: 'admin', companyRole: 'owner', isMaster: true}};
  const api = (method, path, body = {}) => routeApi({method, headers: {}}, null, new URL('http://fixture' + path), body, actor);
  ensureCompanyAgentConfig(companyId);
  // This fixture isolates the workflow model's waitUntil lifecycle. Summary
  // has its own background worker and is exercised by its separate harness.
  const intelligence=intelligenceSettings(companyId);
  saveIntelligenceSettings(companyId,1,{...intelligence,conversation_summary:{...intelligence.conversation_summary,enabled:false}});
  run('UPDATE company_agent_config SET enabled=0,autonomy_level=0 WHERE company_id=?', [companyId]);
  const pipeline = await api('POST', '/api/pipelines', {name: 'Context background pipeline', stages: ['Entrada', 'Próximos passos', 'Negociação']});
  const stages = (await api('GET', `/api/pipeline?pipeline_id=${pipeline.id}`)).stages;
  const phone = '+5511997776611', content = 'Recebi a proposta e quero conhecer os próximos passos.';
  const contactId = Number(run("INSERT INTO contacts(company_id,name,phone,whatsapp_id,commercial_type,consent_status) VALUES(?,'Pessoa do background',?,?,'lead','granted')", [companyId, phone, phone.slice(1)]).lastInsertRowid);
  const conversationId = Number(run("INSERT INTO conversations(contact_id,status,mode) VALUES(?,'open','human')", [contactId]).lastInsertRowid);
  const deal = await api('POST', '/api/deals', {contact_id: contactId, stage_id: stages[0].id, title: 'Negócio único do background'});
  bindWorkflowDeal(companyId, conversationId, deal.id, 1);
  const prior = workflowPipeline(companyId, pipeline.id);
  const policy = saveWorkflowPolicy(companyId, pipeline.id, 1, {
    revision: prior.revision, enabled: true, config: {manual_policy: 'none', context_analysis_enabled: true},
    stages: {[stages[1].id]: {on_enter: [{action: 'CREATE_TASK', title: 'Preparar próximos passos do background', type: 'followup', due_in_minutes: 10}]}},
    rules: [{from_stage_id: stages[0].id, to_stage_id: stages[1].id, event_type: 'CONTEXT_MATCHED', mode: 'automatic', natural_context: 'O cliente recebeu a proposta e pediu os próximos passos da negociação.', context_managed: true, conditions: [], required_evidence: []}]
  });
  const rule = policy.rules[0], original = workflowDeal(companyId, deal.id);
  const companySlug = get('SELECT slug FROM company_profiles WHERE id=?', [companyId]).slug;
  const login = request('POST', '/api/auth/login', {email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD, company_slug: companySlug});
  const session = await bounded(login.ended, 'authenticated login'); await login.completion;
  assert.equal(session.statusCode, 200);
  assert.equal(session.body.user.companyId, companyId); assert.equal(session.body.user.companySlug, companySlug);
  const headers = {cookie: String(session.headers['set-cookie']).split(';')[0], 'x-csrf-token': session.body.csrfToken, 'x-atenva-company': companySlug};
  const pending = [], modelStarted = Promise.withResolvers(), gate = Promise.withResolvers();
  let modelSettled = false, backgroundSettled = false, calls = 0, facts;
  globalThis[symbol] = {get: () => ({waitUntil(promise) {pending.push(promise); promise.then(() => {backgroundSettled = true;}, () => {backgroundSettled = true;});}})};
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), process.env.AI_API_URL, 'no WhatsApp, snapshot or other provider request is allowed');
    calls++;
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer synthetic-background-context-key');
    const body = JSON.parse(options.body);
    assert.deepEqual(body.messages.map(message => message.role), ['system', 'user']);
    facts = JSON.parse(body.messages[1].content);
    assert.equal(facts.business.id, deal.id); assert.equal(facts.company_id, companyId);
    assert.equal(facts.rules[0].id, rule.id);
    modelStarted.resolve();
    await gate.promise; modelSettled = true;
    const message = facts.messages.find(row => row.content === content && row.speaker === 'contact');
    assert.ok(message, 'the native message must reach the model with its actual contact role');
    return {ok: true, json: async () => ({choices: [{message: {content: JSON.stringify({rule_id: rule.id, confidence: .99, reason: 'O cliente confirmou o contexto configurado.', evidence: [{message_id: message.id, quote: content, speaker: 'contact'}], event_id: null})}}]})};
  };
  process.env.NODE_ENV = 'development';
  try {
    const inbound = request('POST', '/api/simulate/inbound', {phone, name: 'Pessoa do background', content}, headers);
    const response = await bounded(inbound.ended, 'inbound HTTP response');
    await bounded(inbound.completion, 'completed inbound request handler');
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.conversationId, conversationId);
    assert.ok(response.body.messageId > 0);
    assert.equal(pending.length, 1, 'the native event must register one durable Vercel background callback');
    assert.equal(backgroundSettled, false);
    await bounded(modelStarted.promise, 'model gate');
    assert.equal(modelSettled, false);
    assert.equal(get('SELECT status FROM workflow_context_jobs WHERE company_id=? AND trigger_message_id=?', [companyId, response.body.messageId]).status, 'processing');
    assert.equal(workflowDeal(companyId, deal.id).stage_id, stages[0].id);
    const reading = request('GET', `/api/deals/${deal.id}`, undefined, headers);
    const read = await bounded(reading.ended, 'independent authenticated GET while the model is pending');
    await bounded(reading.completion, 'completed independent GET handler');
    assert.equal(read.statusCode, 200);
    assert.equal(read.body.id, deal.id); assert.equal(read.body.workflow_uuid, original.workflow_uuid);
    assert.equal(read.body.stage_id, stages[0].id);
    assert.equal(modelSettled, false); assert.equal(backgroundSettled, false);
    assert.equal(calls, 1);
    gate.resolve(); await bounded(Promise.all(pending), 'registered waitUntil completion');
    assert.equal(modelSettled, true); assert.equal(backgroundSettled, true);
    const moved = workflowDeal(companyId, deal.id);
    assert.equal(moved.id, deal.id); assert.equal(moved.workflow_uuid, original.workflow_uuid);
    assert.equal(moved.stage_id, stages[1].id); assert.equal(moved.workflow_version, original.workflow_version + 1);
    const count = sql => get(sql, [companyId, deal.id]).n;
    assert.equal(count('SELECT COUNT(*) AS n FROM tasks WHERE company_id=? AND deal_id=?'), 1);
    assert.equal(count('SELECT COUNT(*) AS n FROM workflow_stage_history WHERE company_id=? AND original_deal_id=? AND from_stage_id IS NOT NULL'), 1);
    assert.equal(get('SELECT status FROM workflow_context_jobs WHERE company_id=? AND trigger_message_id=?', [companyId, response.body.messageId]).status, 'completed');
    assert.equal(get("SELECT COUNT(*) AS n FROM messages WHERE conversation_id=? AND direction='outbound'", [conversationId]).n, 0);
    assert.deepEqual({...get('SELECT enabled,autonomy_level FROM company_agent_config WHERE company_id=?', [companyId])}, {enabled: 0, autonomy_level: 0});
    assert.equal(get('SELECT mode FROM conversations WHERE id=?', [conversationId]).mode, 'human');
    flushWorkflowEvents({companyId});
    const after = request('GET', `/api/deals/${deal.id}`, undefined, headers);
    assert.equal((await bounded(after.ended, 'fresh read after completion')).body.stage_id, stages[1].id);
    await after.completion;
    assert.equal(calls, 1); assert.equal(pending.length, 1);
    assert.equal(count('SELECT COUNT(*) AS n FROM tasks WHERE company_id=? AND deal_id=?'), 1);
    assert.equal(all('SELECT id FROM deals WHERE contact_id=?', [contactId]).length, 1);
  } finally {
    gate.resolve();
    await Promise.allSettled(pending);
    process.env.NODE_ENV = 'test';
  }
});
