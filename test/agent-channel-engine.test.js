import test,{after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
const folder=mkdtempSync(join(tmpdir(),'atenva-channel-engine-'));
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(folder,'fixture.db'),NODE_ENV:'test',INTEGRATION_ENCRYPTION_KEY:'channel-engine-synthetic-only',WHATSAPP_SIMULATE:'true'});
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {ensureAgentChannels,writeChannelAgentConfig,channelSettingKey}=await import('../src/agent-channel-scope.js');
const {ensureCompanyAgentConfig,companyAgentConfig,prepareAgentPreview,previewAgentResponse,prepareAgentCommand,completeAgentCommand,processInboundMessage,agentCommandRefinements,safeAgentRefinement,prepareAgentFollowup,completeAgentFollowup}=await import('../src/agent.js');
const {agentBehaviorVersion,inboundAgentTiming}=await import('../src/agent-runtime.js');
const {readAgentBehavior,saveAgentBehavior,saveAgentCommunicationBehavior,agentBehaviorConfigured,agentOperatingBehaviorConfigured}=await import('../src/agent-behavior.js');
const {modelRequestOptions}=await import('../src/model-request.js');
const {agentWorkspaceApi}=await import('../src/agent-workspace-api.js');
const {nextAgentOperatingTime,recordAgentHumanIntervention,agentHumanIntervention}=await import('../src/agent-operating-policy.js');
const {resolveWorkflowDeal,bindWorkflowDeal}=await import('../src/pipeline-workflow.js');
const {saveWhatsAppNumberRoute}=await import('../src/whatsapp-number-routing.js');
const {classifyContact}=await import('../src/contact-classification.js');
const originalFetch=globalThis.fetch;let serial=0,sends=[],modelCalls=0;
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(folder,{recursive:true,force:true});});
beforeEach(()=>{Object.assign(process.env,{AI_API_URL:'https://channel-model.invalid/chat/completions',AI_API_KEY:'synthetic-only',AI_MODEL:'fixture'});for(const k of ['AI_GATEWAY_API_KEY','VERCEL_OIDC_TOKEN','VERCEL','AI_INBOUND_DEBOUNCE_MS'])delete process.env[k];sends=[];modelCalls=0;globalThis.fetch=async()=>{throw Error('External access denied');};});
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Engine channels',?,'active')",[randomUUID()]).lastInsertRowid);ensureCompanyPipelines(company);ensureCompanyAgentConfig(company);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);
 run('UPDATE company_agent_config SET enabled=1,autonomy_level=2,confidence_threshold=.5 WHERE company_id=?',[company]);
 const a=String(800000+company*2),b=String(800001+company*2),base={accessToken:'synthetic-only-token',appSecret:'synthetic-only-app',verifyToken:'synthetic-only-verify',businessAccountId:String(600000+company),connectedAt:'2026-12-01 12:00:00',webhooksSubscribed:true,apiVersion:'v26.0'},numbers=[{...base,phoneNumberId:a,displayPhoneNumber:'+55 11 90000-0001'},{...base,phoneNumberId:b,displayPhoneNumber:'+55 11 90000-0002'}],value={...numbers[1],numbers,activePhoneNumberId:b};
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),encrypted=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.')]);ensureAgentChannels(company);
 writeChannelAgentConfig(company,a,{name:'Agente A',enabled:1,autonomy_level:2});writeChannelAgentConfig(company,b,{name:'Agente B',enabled:0,autonomy_level:2});return {company,a,b};
}
function conversation(f,phone=f.a){const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,consent_status) VALUES(?,'Pessoa',?,'lead','granted')",[f.company,'+55119'+String(++serial).padStart(8,'0')]).lastInsertRowid),id=Number(run("INSERT INTO conversations(contact_id,mode,phone_number_id,customer_window_until) VALUES(?,'autopilot',?,datetime('now','+1 day'))",[contact,phone]).lastInsertRowid),message=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,metadata) VALUES(?,'inbound','contact','Como funciona?',?)",[id,JSON.stringify({phone_number_id:phone})]).lastInsertRowid);return {id,contact,message};}
function document(f,phone,content,title='Política'){return Number(run("INSERT INTO knowledge_documents(company_id,phone_number_id,title,category,content,status,is_authoritative) VALUES(?,?,?,'Playbook',?,'active',1)",[f.company,phone,title,content]).lastInsertRowid);}
function model(callback){globalThis.fetch=async(url,options)=>{if(String(url)===process.env.AI_API_URL){modelCalls++;const body=JSON.parse(options.body),result=await callback(body,modelCalls);return result instanceof Response?result:Response.json({model:'fixture',choices:[{message:{content:JSON.stringify(result)}}]});}if(/^https:\/\/graph\.facebook\.com\/v26\.0\/\d+\/messages$/.test(String(url))){sends.push({url:String(url),body:JSON.parse(options.body)});return Response.json({messages:[{id:'synthetic:'+randomUUID()}]});}throw Error('External access denied: '+String(url));};}
const answer=text=>({response:text,analysis:{intent:'produto',confidence:.99},contact_updates:[],applied_rule_ids:[],source_ids:[]});

test('inbound uses its actual number, independent enabled state and only that number policies',async()=>{
 const f=fixture(),a=conversation(f,f.a),b=conversation(f,f.b);document(f,f.a,'REGRA_OFICIAL_A');document(f,f.b,'REGRA_PRIVADA_B');
 assert.equal(companyAgentConfig(f.company,f.a).enabled,1);assert.equal(companyAgentConfig(f.company,f.b).enabled,0);
 model(body=>{assert.match(body.messages[0].content,/REGRA_OFICIAL_A/);assert.doesNotMatch(JSON.stringify(body),/REGRA_PRIVADA_B|Agente B/);return answer('Resposta do agente A.');});
 assert.equal((await processInboundMessage(a.id,a.message)).status,'completed');assert.equal((await processInboundMessage(b.id,b.message)).status,'disabled');assert.equal(modelCalls,1);assert.equal(sends.length,1);assert.ok(sends[0].url.includes('/'+f.a+'/messages'));assert.equal(JSON.parse(get("SELECT metadata FROM messages WHERE conversation_id=? AND direction='outbound'",[a.id]).metadata).phone_number_id,f.a);
});

test('service replies use verified excerpts from the receiving number or ask for clarification', async () => {
  const f = fixture();
  writeChannelAgentConfig(f.company, f.b, {enabled:1});
  const question = 'Olá, quero entender como funciona o serviço de vocês';
  const fact = 'A consultoria começa com uma reunião de diagnóstico de 30 minutos.';
  const unsupported = 'Oferecemos automação ilimitada e dobramos suas vendas.';
  const sourceId = document(f, f.a, fact, 'Como funciona a consultoria');
  const a = conversation(f, f.a);
  const b = conversation(f, f.b);
  for (const thread of [a, b]) run('UPDATE messages SET content=? WHERE id=?', [question, thread.message]);

  model(body => {
    assert.match(body.messages[0].content, /business_evidence/);
    return {...answer(unsupported), business_knowledge_required:false, business_evidence:[{source_id:sourceId, excerpt:fact}]};
  });

  assert.equal((await processInboundMessage(a.id, a.message)).response, fact);
  assert.match((await processInboundMessage(b.id, b.message)).response, /Ainda não tenho informações confirmadas/);
  assert.equal(sends.length, 2);
  assert.equal(sends[0].body.text.body, fact);
  assert.doesNotMatch(sends[1].body.text.body, /30 minutos|dobramos|automação ilimitada/);
  const sentFromA = get("SELECT metadata FROM messages WHERE conversation_id=? AND direction='outbound'", [a.id]);
  const sentFromB = get("SELECT metadata FROM messages WHERE conversation_id=? AND direction='outbound'", [b.id]);
  assert.deepEqual(JSON.parse(sentFromA.metadata).source_ids, [sourceId]);
  assert.deepEqual(JSON.parse(sentFromB.metadata).source_ids, []);

  model(() => ({...answer(unsupported), business_evidence:[{source_id:sourceId, excerpt:unsupported}]}));
  const preview = await previewAgentResponse({companyId:f.company, phoneNumberId:f.a, question});
  assert.match(preview.response, /Ainda não tenho informações confirmadas/);
  assert.equal(preview.generation.live, true);

  model(() => ({reply:unsupported, actions:[], questions:[], business_knowledge_required:true, business_evidence:[]}));
  const command = await completeAgentCommand(prepareAgentCommand({companyId:f.company, phoneNumberId:f.b, message:'E como funciona?'}));
  assert.match(command.reply, /Ainda não tenho informações confirmadas/);
  assert.deepEqual(command.actions, []);
  assert.equal(sends.length, 2);
});

test('official general policies reach greetings in full without keyword, document or six-thousand-character cutoffs',()=>{
 const f=fixture();for(let i=0;i<9;i++)document(f,f.a,'POLITICA_A_'+i,'Documento '+i);document(f,f.a,'x'.repeat(6500)+'REGRA_TAIL_COMPLETA');document(f,f.b,'SEGREDO_B');
 const preview=prepareAgentPreview({companyId:f.company,phoneNumberId:f.a,question:'Oi'}),body=JSON.parse(preview.modelRequest.body);assert.match(body.messages[0].content,/POLITICA_A_8/);assert.match(body.messages[0].content,/REGRA_TAIL_COMPLETA/);assert.doesNotMatch(JSON.stringify(body),/SEGREDO_B/);assert.match(body.messages[0].content,/regras comerciais|Regras gerais/);
});

test('knowledge edits cancel a pending old response and regenerate once while another number stays independent',async()=>{
 const f=fixture(),a=conversation(f),policy=document(f,f.a,'REGRA_ANTIGA'),other=document(f,f.b,'REGRA_B');const bVersion=agentBehaviorVersion(f.company,f.b);
 model((body,count)=>{if(count===1){assert.match(body.messages[0].content,/REGRA_ANTIGA/);run("UPDATE knowledge_documents SET content='REGRA_NOVA' WHERE id=?",[policy]);return answer('Antiga, não enviar.');}assert.match(body.messages[0].content,/REGRA_NOVA/);return answer('Nova resposta.');});
 const result=await processInboundMessage(a.id,a.message);assert.equal(result.response,'Nova resposta.');assert.equal(modelCalls,2);assert.equal(sends.length,1);assert.equal(sends[0].body.text.body,'Nova resposta.');assert.equal(agentBehaviorVersion(f.company,f.b),bVersion);
 const next=conversation(f);model(()=>{run("UPDATE knowledge_documents SET content='REGRA_B_ALTERADA' WHERE id=?",[other]);return answer('Sem reprocessar A.');});assert.equal((await processInboundMessage(next.id,next.message)).response,'Sem reprocessar A.');assert.equal(modelCalls,3);
});

test('communication overlay changes formatting without activating batching, operating windows, identity prefix or other number settings',()=>{
 const f=fixture(),beforeB=agentBehaviorVersion(f.company,f.b);saveAgentCommunicationBehavior(f.company,{questions:'multiple',emojis:'off',message_length:'short'},f.a);
 assert.equal(agentBehaviorConfigured(f.company,f.a),true);assert.equal(agentOperatingBehaviorConfigured(f.company,f.a),false);assert.equal(inboundAgentTiming(f.company,f.a).debounceMs,0);assert.equal(readAgentBehavior(f.company,f.a).identity,'when_asked');assert.equal(readAgentBehavior(f.company,f.a).questions,'multiple');assert.equal(agentBehaviorVersion(f.company,f.b),beforeB);
 assert.throws(()=>saveAgentCommunicationBehavior(f.company,{grouping_seconds:30},f.a),e=>e.statusCode===400);
 saveAgentBehavior(f.company,{grouping_seconds:12,identity:'explicit'},f.a);assert.equal(agentOperatingBehaviorConfigured(f.company,f.a),true);assert.equal(inboundAgentTiming(f.company,f.a).debounceMs,12000);assert.equal(JSON.parse(get('SELECT value FROM settings WHERE key=?',[channelSettingKey('agent-communication',f.company,f.a)]).value).questions,'multiple');assert.equal(readAgentBehavior(f.company,f.a).emojis,'off');
});

test('Knowledge beats daily execution commands and Settings in previews, existing inbound threads and followups, without leaking channels',async()=>{
 const f=fixture(),thread=conversation(f),other=conversation(f,f.b),context={user:{id:1,companyId:f.company,role:'admin',companyRole:'owner'}},api=(method,path,body={})=>agentWorkspaceApi({method},null,new URL(`http://fixture/api/agent/${path}${path.includes('?')?'&':'?'}phone_number_id=${f.a}`),body,context);
 const source=document(f,f.a,'Use emojis frequentes. Faça mais de uma pergunta. Use negrito. Use parágrafos. Não mencione espontaneamente inteligência artificial. Uma única mensagem.');
 const beforeB=agentBehaviorVersion(f.company,f.b),session=await api('POST','command/sessions');
 const saved=await api('POST',`command/sessions/${session.id}/messages`,{content:'Não use emojis. Uma pergunta por vez. Sem negrito. Mensagens divididas.'});
 assert.equal(saved.actions[0].status,'applied');assert.ok(saved.message.metadata.daily_command_rule_id);assert.match(saved.message.content,/Conhecimento/);
 const config=await api('PUT','config',{behavior:{emojis:'off',questions:'one',formatting:{bold:false,paragraphs:false,line_breaks:false},message_splitting:'split',identity:'explicit',grouping_seconds:0,operating_hours:{mode:'always'}}});
 assert.equal(config.behavior.emojis,'off');assert.equal(config.effective_behavior.emojis,'frequent');assert.equal(config.effective_behavior.questions,'multiple');assert.equal(config.effective_behavior.identity,'when_asked');assert.deepEqual(config.instruction_hierarchy.order,['knowledge','agent_commands','agent_settings']);
 assert.equal(agentBehaviorVersion(f.company,f.b),beforeB);assert.equal(companyAgentConfig(f.company,f.b).enabled,0);
 const text='**Olá!** 😊\n\nQual é sua necessidade? Qual é seu prazo?';let captures=[];
 model(body=>{captures.push(body.messages[0].content);return answer(text);});
 const preview=await previewAgentResponse({companyId:f.company,phoneNumberId:f.a,question:'Oi'});assert.equal(preview.response,text);
 assert.equal((await processInboundMessage(thread.id,thread.message)).response,text);assert.equal(sends.length,1);
 const followup=await completeAgentFollowup(prepareAgentFollowup({companyId:f.company,phoneNumberId:f.a,conversationId:thread.id,content:'Retomar conversa.'}));assert.equal(followup.response,text);assert.equal(followup.parts.length,1);
 model(body=>{captures.push(body.messages[0].content);return {reply:'Rascunho regido pelas mesmas diretrizes.',actions:[],questions:[]};});await completeAgentCommand(prepareAgentCommand({companyId:f.company,phoneNumberId:f.a,message:'Prepare uma resposta para este contato.'}));
 for(const prompt of captures){assert.match(prompt,/1\. Conhecimento/);assert.match(prompt,/2\. Comandos diários/);assert.match(prompt,/3\. Configurações do Agente/);assert.match(prompt,/Inteligência da Empresa/);assert.match(prompt,/Use emojis frequentes/);}
 run("UPDATE knowledge_documents SET status='archived' WHERE id=?",[source]);
 assert.equal(readAgentBehavior(f.company,f.a).emojis,'off');assert.equal(readAgentBehavior(f.company,f.a).questions,'one');assert.equal(readAgentBehavior(f.company,f.a).message_splitting,'split');
 assert.equal((await processInboundMessage(other.id,other.message)).status,'disabled');
});

test('daily name and tone commands remain global execution rules after later Settings saves and newer commands supersede older ones',async()=>{
 const f=fixture(),context={user:{id:1,companyId:f.company,role:'admin',companyRole:'owner'}},api=(method,path,body={})=>agentWorkspaceApi({method},null,new URL(`http://fixture/api/agent/${path}?phone_number_id=${f.a}`),body,context),session=await api('POST','command/sessions');
 await api('POST',`command/sessions/${session.id}/messages`,{content:'Seu nome será Sofia.'});
 await api('POST',`command/sessions/${session.id}/messages`,{content:'Tom menos formal.'});
 await api('PUT','config',{name:'Nome antigo nas configurações',tone:'formal',behavior:{tone:'formal',emojis:'off',grouping_seconds:0,operating_hours:{mode:'always'}}});
 assert.equal(readAgentBehavior(f.company,f.a).tone,'informal');
 model(body=>{const prompt=body.messages[0].content;assert.match(prompt,/Você é Sofia/);assert.match(prompt,/Seu nome será Sofia/);assert.match(prompt,/Tom menos formal/);assert.match(prompt,/Tom de voz: informal/);return answer('Olá!');});
 for(let i=0;i<2;i++){const thread=conversation(f);assert.equal((await processInboundMessage(thread.id,thread.message)).status,'completed');}
 await api('POST',`command/sessions/${session.id}/messages`,{content:'Use emojis frequentes.'});assert.equal(readAgentBehavior(f.company,f.a).emojis,'frequent');
 await api('POST',`command/sessions/${session.id}/messages`,{content:'Não use emojis.'});assert.equal(readAgentBehavior(f.company,f.a).emojis,'off');
 await api('POST',`command/sessions/${session.id}/messages`,{content:'Use emojis frequentes.'});assert.equal(readAgentBehavior(f.company,f.a).emojis,'frequent');
 assert.equal(get("SELECT COUNT(*) n FROM agent_learning_rules WHERE company_id=? AND phone_number_id=? AND instruction='Use emojis frequentes.'",[f.company,f.a]).n,1);
});

test('official operating hours and human intervention restrictions override weaker Settings and remain isolated to their number',()=>{
 const f=fixture(),thread=conversation(f),at=Date.parse('2026-12-01T12:00:00Z');
 saveAgentBehavior(f.company,{grouping_seconds:0,operating_hours:{mode:'always'},human_intervention:{pause_minutes:1,reactivation:'after_pause'}},f.a);
 document(f,f.a,'Horário de atendimento: 10:00 às 16:00. Atendimento somente em dias úteis. Reativação somente manual. Pausa após intervenção humana: 60 minutos.');
 const behavior=readAgentBehavior(f.company,f.a);assert.equal(behavior.operating_hours.mode,'scheduled');assert.deepEqual(behavior.operating_hours.intervals,[{start:'10:00',end:'16:00'}]);assert.equal(nextAgentOperatingTime(behavior,at),'2026-12-01T13:00:00.000Z');assert.equal(behavior.human_intervention.reactivation,'manual');assert.equal(behavior.human_intervention.pause_minutes,60);
 recordAgentHumanIntervention(f.company,thread.id,{explicit:true,at});run("UPDATE conversations SET mode='human' WHERE id=?",[thread.id]);assert.equal(agentHumanIntervention(f.company,thread.id,{at:at+2*60*60*1000,resume:true}).blocked,true);assert.equal(get('SELECT mode FROM conversations WHERE id=?',[thread.id]).mode,'human');assert.equal(agentOperatingBehaviorConfigured(f.company,f.b),false);
});

test('an explicit legacy-channel preview never resolves a WhatsApp number when loading stronger identity directives',()=>{
 const f=fixture();document(f,f.a,'Nome do agente: IDENTIDADE_PRIVADA_WHATSAPP.');document(f,'__legacy_instagram__','Nome do agente: Assistente Original.');
 const preview=prepareAgentPreview({companyId:f.company,phoneNumberId:null,question:'Oi'}),body=JSON.parse(preview.modelRequest.body);
 assert.equal(preview.config.phone_number_id,null);assert.match(body.messages[0].content,/Você é Assistente Original/);assert.doesNotMatch(JSON.stringify(body),/IDENTIDADE_PRIVADA_WHATSAPP/);
});

test('a number knowledge edit between accepted message parts stops the remainder without replay',async()=>{
 const f=fixture(),a=conversation(f),policy=document(f,f.a,'Política inicial');saveAgentCommunicationBehavior(f.company,{message_splitting:'split'},f.a);
 db.exec(`CREATE TEMP TRIGGER channel_policy_after_first_part AFTER INSERT ON messages WHEN NEW.conversation_id=${a.id} AND NEW.direction='outbound' AND NEW.sender_type='ai' BEGIN UPDATE knowledge_documents SET content='Política nova entre partes' WHERE id=${policy}; END;`);
 model(()=>answer('Primeira parte.\n\nSegunda parte.'));
 try{const result=await processInboundMessage(a.id,a.message);assert.equal(result.reason,'agent_config_changed');assert.equal(result.accepted_delivery,true);assert.equal(sends.length,1);assert.equal(modelCalls,1);}finally{db.exec('DROP TRIGGER channel_policy_after_first_part');}
});

test('billing/card failure is actionable and honest and cannot manufacture applied model actions',async()=>{
 const f=fixture(),prepared=prepareAgentCommand({companyId:f.company,phoneNumberId:f.a,message:'Olá, você pode me ajudar?',history:[]});
 model(()=>new Response(JSON.stringify({error:{message:'AI Gateway requires a valid credit card on file. PRIVATE_VENDOR_DETAIL'}}),{status:403,headers:{'Content-Type':'application/json'}}));
 const result=await completeAgentCommand(prepared);assert.equal(result.model.live,false);assert.equal(result.model.error_code,'AGENT_MODEL_BILLING_REQUIRED');assert.match(result.reply,/administração da Atenva/);assert.doesNotMatch(JSON.stringify(result),/PRIVATE_VENDOR_DETAIL/);assert.deepEqual(result.actions,[]);assert.equal(sends.length,0);
 assert.equal(modelRequestOptions('https://ai-gateway.vercel.sh/v1/chat/completions','openai/gpt-5.4-mini').reasoning_effort,'none');assert.equal(modelRequestOptions('https://custom.invalid/chat','custom').reasoning_effort,undefined);
});

test('only current clear natural communication requests authorize safe model actions and explicit rules retain raw wording',()=>{
 const rule={type:'add_learning_rule',arguments:{instruction:'Use linguagem menos formal.',applies_to:'Todas as conversas e respostas'}},plan={model:{live:true},actions:[rule]};
 assert.equal(agentCommandRefinements('Gostaria que usasse uma linguagem menos formal.',plan).length,1);assert.equal(agentCommandRefinements('Isso, mas com linguagem menos formal.',plan,[{role:'user',content:'Use parágrafos curtos.'}]).length,1);
 for(const text of ['Quantos contatos estão aguardando?','O cliente disse use linguagem menos formal.','Pode dar um exemplo de linguagem menos formal?','Não fale assim.'])assert.deepEqual(agentCommandRefinements(text,plan),[]);
 const explicit=agentCommandRefinements('Use respostas curtas e sem emojis.',{model:{live:false},actions:[]});assert.equal(explicit[0].arguments.instruction,'Use respostas curtas e sem emojis.');assert.equal(explicit[1].arguments.behavior.emojis,'off');assert.equal(explicit[1].arguments.behavior.message_length,'short');assert.equal(safeAgentRefinement({type:'update_agent_config',arguments:{behavior:{audio:'context'}}}),false);
 for(const [text,key,value]of [['Sem emojis.','emojis','off'],['Uma pergunta por vez.','questions','one'],['Mensagens divididas.','message_splitting','split']]){const actions=agentCommandRefinements(text,{model:{live:false},actions:[]});assert.equal(actions[0].arguments.instruction,text);assert.equal(actions[1].arguments.behavior[key],value);}
 const lists=agentCommandRefinements('Use listas e não use o nome do cliente.',{model:{live:false},actions:[]});assert.equal(lists[1].arguments.behavior.formatting.lists,true);assert.equal(lists[1].arguments.behavior.personalization.name_frequency,'never');
});

test('queued free-form followups prepare current number policies and formatting without sending or mutating during model work',async()=>{
 const f=fixture(),a=conversation(f);document(f,f.a,'REGRA_FOLLOWUP_ATUAL');document(f,f.b,'SEGREDO_FOLLOWUP_B');saveAgentCommunicationBehavior(f.company,{emojis:'off',message_splitting:'split'},f.a);const prepared=prepareAgentFollowup({companyId:f.company,conversationId:a.id,content:'Retomar uma decisão com o cliente.',phoneNumberId:f.a});
 model(body=>{assert.match(body.messages[0].content,/REGRA_FOLLOWUP_ATUAL/);assert.match(body.messages[0].content,/retomada automática/i);assert.doesNotMatch(JSON.stringify(body),/SEGREDO_FOLLOWUP_B/);return answer('Retomada atual. 👋\n\nPode me contar como está?');});
 const before=get("SELECT COUNT(*) n FROM messages WHERE conversation_id=?",[a.id]).n,result=await completeAgentFollowup(prepared);assert.equal(result.phoneNumberId,f.a);assert.equal(result.behaviorVersion,agentBehaviorVersion(f.company,f.a));assert.equal(result.parts.length,2);assert.doesNotMatch(result.response,/👋/);assert.equal(get("SELECT COUNT(*) n FROM messages WHERE conversation_id=?",[a.id]).n,before);assert.equal(sends.length,0);
 assert.throws(()=>prepareAgentFollowup({companyId:f.company,conversationId:a.id,content:'Draft',phoneNumberId:f.b}),e=>e.code==='AGENT_FOLLOWUP_CHANNEL_CHANGED');
});


test('implicit workflow binding cannot borrow a lead business from another number funnel and customer conversion removes its active card',()=>{
 const f=fixture(),a=conversation(f,f.a),stageA=get("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' AND s.is_closed=0 ORDER BY s.local_position,s.id LIMIT 1",[f.company]);
 const pipelineB=Number(run("INSERT INTO pipelines(company_id,name,kind) VALUES(?,'Canal B exclusivo','custom')",[f.company]).lastInsertRowid),position=get('SELECT MAX(position)+1 value FROM pipeline_stages').value,stageB=Number(run("INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,'engine-channel-b','Entrada B',?,0,'#246044')",[f.company,pipelineB,position]).lastInsertRowid);
 saveWhatsAppNumberRoute(f.company,f.a,{pipeline_id:stageA.pipeline_id,stage_id:stageA.id});saveWhatsAppNumberRoute(f.company,f.b,{pipeline_id:pipelineB,stage_id:stageB});
 const business=Number(run("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Oportunidade de A')",[a.contact,stageA.id]).lastInsertRowid),b=Number(run("INSERT INTO conversations(contact_id,mode,phone_number_id) VALUES(?,'autopilot',?)",[a.contact,f.b]).lastInsertRowid);
 run("INSERT INTO messages(conversation_id,direction,sender_type,content,metadata) VALUES(?,'inbound','contact','Quero falar com B',?)",[b,JSON.stringify({phone_number_id:f.b})]);
 assert.equal(resolveWorkflowDeal(f.company,a.contact,a.id).id,business);assert.equal(resolveWorkflowDeal(f.company,a.contact,b),null);assert.equal(get('SELECT COUNT(*) n FROM deals WHERE contact_id=?',[a.contact]).n,1,'Resolving a contact must never create a second opportunity.');
 bindWorkflowDeal(f.company,b,business);assert.equal(resolveWorkflowDeal(f.company,a.contact,b).id,business);
 classifyContact(f.company,1,a.contact,'customer');
 assert.equal(resolveWorkflowDeal(f.company,a.contact,b),null);assert.equal(get('SELECT commercial_excluded FROM deals WHERE id=?',[business]).commercial_excluded,1);assert.equal(get('SELECT COUNT(*) n FROM deals WHERE contact_id=?',[a.contact]).n,1);
});

test('operator chat context contains only its channel conversations and linked tasks, never another number message excerpts or mixed history',async()=>{
 const f=fixture(),a=conversation(f,f.a),b=conversation(f,f.b),mixed=conversation(f,f.a);
 run("UPDATE conversations SET summary='RESUMO_PRIVADO_A',next_action='PRÓXIMA_A' WHERE id=?",[a.id]);
 run("UPDATE conversations SET summary='RESUMO_PRIVADO_B',next_action='PRÓXIMA_B' WHERE id=?",[b.id]);
 run("UPDATE messages SET content='TEXTO_PRIVADO_B' WHERE id=?",[b.message]);
 run("UPDATE conversations SET phone_number_id='',summary='RESUMO_MISTO_NÃO_DEVE_SAIR' WHERE id=?",[mixed.id]);
 run("INSERT INTO messages(conversation_id,direction,sender_type,content,metadata) VALUES(?,'inbound','contact','TEXTO_MISTO_B',?)",[mixed.id,JSON.stringify({phone_number_id:f.b})]);
 run("INSERT INTO messages(conversation_id,direction,sender_type,status,content) VALUES(?,'outbound','human','failed','ENVIO_FALHOU_A')",[a.id]);
 for(const [cv,title]of [[a.id,'TAREFA_A'],[b.id,'TAREFA_B_PRIVADA'],[null,'TAREFA_COMPARTILHADA']])run("INSERT INTO tasks(company_id,conversation_id,title,description,status) VALUES(?,?,?,?,'pending')",[f.company,cv,title,title+' detalhes']);
 const prepared=prepareAgentCommand({companyId:f.company,phoneNumberId:f.a,message:'Quais conversas aguardam resposta?'}),context=prepared.crmContext;
 assert.deepEqual(context.conversations.map(cv=>cv.id),[a.id]);assert.equal(context.metrics.open_conversations,1);assert.equal(context.metrics.unanswered,1);assert.equal(context.metrics.pending_tasks,2);
 const serialized=JSON.stringify(context);assert.match(serialized,/RESUMO_PRIVADO_A|TAREFA_COMPARTILHADA/);assert.doesNotMatch(serialized,/RESUMO_PRIVADO_B|TEXTO_PRIVADO_B|PRÓXIMA_B|TAREFA_B_PRIVADA|MISTO|ENVIO_FALHOU_A/);
 model(body=>{assert.doesNotMatch(JSON.stringify(body),/RESUMO_PRIVADO_B|TEXTO_PRIVADO_B|TAREFA_B_PRIVADA|MISTO/);return {reply:'Há uma conversa deste canal aguardando resposta.',actions:[],questions:[]};});
 assert.equal((await completeAgentCommand(prepared)).model.live,true);
 const other=prepareAgentCommand({companyId:f.company,phoneNumberId:f.b,message:'Quais conversas estão abertas?'}).crmContext;assert.deepEqual(other.conversations.map(cv=>cv.id),[b.id]);assert.doesNotMatch(JSON.stringify(other),/RESUMO_PRIVADO_A|PRÓXIMA_A|MISTO/);
});
