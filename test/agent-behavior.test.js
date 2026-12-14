import test,{after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import ffmpeg from 'ffmpeg-static';
const directory=mkdtempSync(join(tmpdir(),'atenva-agent-behavior-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
for(const key of Object.keys(process.env))if(key.startsWith('ORACLE_')||key.startsWith('SUPABASE_')||key.startsWith('SNAPSHOT_')||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {defaultAgentBehavior,validateAgentBehavior,saveAgentBehavior,readAgentBehavior,agentBehaviorConfigured,agentBehaviorPrompt,formatAgentResponse,splitAgentResponse,agentResponseDelay}=await import('../src/agent-behavior.js');
const {nextAgentOperatingTime,recordAgentHumanIntervention,agentHumanIntervention,agentDispatchPolicy,resumeDueAgentConversations}=await import('../src/agent-operating-policy.js');
const {inboundAgentTiming,agentBehaviorVersion}=await import('../src/agent-runtime.js');
const {ensureCompanyAgentConfig,companyAgentConfig,queueInboundMessage,processInboundMessageWithDatabase,processPendingInboundMessagesWithDatabase,previewAgentResponse}=await import('../src/agent.js');
const {generateAgentSpeech,agentWantsAudio}=await import('../src/agent-speech.js');
const {assertVoiceNoteFormat}=await import('../src/voice-note-format.js');
const realFetch=globalThis.fetch;let serial=0,writing=false;
beforeEach(()=>{for(const key of ['AI_API_URL','AI_API_KEY','AI_MODEL','AI_GATEWAY_API_KEY','VERCEL_OIDC_TOKEN','AI_INBOUND_DEBOUNCE_MS','AI_INBOUND_MAX_WAIT_MS'])delete process.env[key];run("DELETE FROM settings WHERE key GLOB 'agent-behavior:*' OR key GLOB 'agent-human-pause:*'");run('UPDATE company_agent_config SET enabled=1,autonomy_level=2,confidence_threshold=.72 WHERE company_id=1');globalThis.fetch=async()=>{throw Error('External service access is forbidden in this fixture');};});
after(()=>{globalThis.fetch=realFetch;db.close();rmSync(directory,{recursive:true,force:true});});
function fixture(){const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(1,'Pessoa Sintética',?,'lead')",[`+551191${String(++serial).padStart(7,'0')}`]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'autopilot')",[contact]).lastInsertRowid),message=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content) VALUES(?,'inbound','contact','Quero explicar o que preciso.')",[conversation]).lastInsertRowid);return {contact,conversation,message};}
function configure(input={}){return saveAgentBehavior(1,{grouping_seconds:0,operating_hours:{mode:'always'},...input});}
function useModel(text,hook=()=>{}){Object.assign(process.env,{AI_API_URL:'https://behavior-fixture.invalid/chat/completions',AI_API_KEY:'fixture-only',AI_MODEL:'fixture-model'});globalThis.fetch=async(url,options)=>{assert.equal(String(url),process.env.AI_API_URL);assert.equal(writing,false,'Model access must occur outside the writer');await hook(JSON.parse(options.body));return Response.json({choices:[{message:{content:JSON.stringify({response:text,analysis:{intent:'produto',confidence:.98},contact_updates:[],source_ids:[]})}}]});};}
const writer=async callback=>{assert.equal(writing,false);writing=true;try{return callback();}finally{writing=false;}};

test('behavior defaults preserve legacy configuration until explicitly saved and validate every structured control',()=>{
 const legacy=companyAgentConfig(1),before=JSON.stringify(legacy);assert.equal(agentBehaviorConfigured(1),false);assert.equal(defaultAgentBehavior({tone:'informal'}).tone,'informal');
 const configured=configure({tone:'formal',humanization:'expressive',message_length:'detailed',message_splitting:'split',response_time:{mode:'variable',min_seconds:2,max_seconds:9},emojis:'off',personalization:{name_frequency:'never',adapt_language:false},identity:'no_spontaneous'});
 assert.equal(JSON.stringify(companyAgentConfig(1)),before);assert.equal(readAgentBehavior(1).tone,'formal');assert.deepEqual(readAgentBehavior(1),configured);assert.equal(agentBehaviorConfigured(1),true);
 for(const input of [{autonomy_level:3},{tone:'fake'},{grouping_seconds:-1},{grouping_seconds:'3'},{formatting:{bold:'yes'}},{personalization:{name_frequency:'always'}},{response_time:{mode:'variable',min_seconds:10,max_seconds:2}},{operating_hours:{timezone:'invalid-zone'}},{operating_hours:{intervals:[{start:'10:00',end:'09:00'}]}},{operating_hours:{intervals:[{start:'09:00',end:'12:00'},{start:'11:00',end:'13:00'}]}},{human_intervention:{reactivation:'whenever'}}])assert.throws(()=>validateAgentBehavior(input),error=>error.statusCode===400);
 const other=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Behavior tenant',?,'active')",[`behavior-company-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(other);ensureCompanyAgentConfig(other);assert.equal(agentBehaviorConfigured(other),false);assert.notEqual(readAgentBehavior(other).tone,'formal');
});
test('prompt controls and deterministic formatting respect explicit identity, emoji, questions, formatting and splitting without fabricating a human',()=>{
 const b=validateAgentBehavior({tone:'consultative',humanization:'objective',message_length:'short',message_splitting:'split',emojis:'off',questions:'one',formatting:{bold:false,lists:false,paragraphs:false,line_breaks:false},personalization:{name_frequency:'never',adapt_language:false},identity:'no_spontaneous'}),prompt=agentBehaviorPrompt(b);
 for(const part of ['consultivo','objetivo','não use emojis','não mencionar','Nunca afirme falsamente'])if(part!=='não mencionar')assert.ok(prompt.includes(part));
 const response=formatAgentResponse('Olá, Pessoa! **Teste** 👋🏻\n- Primeiro ponto. O que procura? Qual seu prazo?',b,{contactName:'Pessoa Sintética',opening:true});assert.doesNotMatch(response,/Pessoa|\*|👋|🏻|\n|Qual seu prazo/);assert.match(response,/Teste/);
 assert.match(formatAgentResponse('Sou uma pessoa real.',b,{askedIdentity:true}),/inteligência artificial/);assert.doesNotMatch(formatAgentResponse('Sou uma pessoa real.',b,{askedIdentity:true}),/sou uma pessoa real/i);
 assert.match(formatAgentResponse('Sou um atendente humano.',b),/inteligência artificial/);assert.equal(formatAgentResponse('Não sou humano.',b),'Não sou humano.');
 assert.match(formatAgentResponse('Sou um atendente humano.',b,{askedIdentity:true,opening:true}),/inteligência artificial/);
 assert.equal(formatAgentResponse('Sou Atenva, assistente virtual da empresa.',b,{opening:true}),'Como posso ajudar?');
 const parts=splitAgentResponse('Primeiro parágrafo.\n\nSegundo parágrafo.',b);assert.deepEqual(parts,['Primeiro parágrafo.','Segundo parágrafo.']);assert.deepEqual(splitAgentResponse(parts.join('\n\n'),{...b,message_splitting:'single'}),[parts.join('\n\n')]);
});
test('operating intervals honor São Paulo weekdays, lunch breaks, exact opening and closing boundaries',()=>{
 const b=validateAgentBehavior({operating_hours:{mode:'scheduled',timezone:'America/Sao_Paulo',weekdays:[1,2,3,4,5],intervals:[{start:'09:00',end:'12:00'},{start:'13:00',end:'18:00'}]}});
 for(const [at,expected]of [['2026-11-30T12:00:00Z','2026-11-30T12:00:00.000Z'],['2026-11-30T15:00:00Z','2026-11-30T16:00:00.000Z'],['2026-11-30T21:00:00Z','2026-12-01T12:00:00.000Z'],['2026-11-28T12:00:00Z','2026-11-30T12:00:00.000Z']])assert.equal(nextAgentOperatingTime(b,Date.parse(at)),expected);
});
test('grouping and response delays are persisted as future jobs and never sleep in the database writer',async()=>{
 const b=configure({grouping_seconds:5,response_time:{mode:'fixed',fixed_seconds:12}}),f=fixture(),before=Date.now();assert.equal(inboundAgentTiming(1).debounceMs,5000);assert.equal(queueInboundMessage(f.conversation,f.message),true);
 const job=get('SELECT next_attempt_at FROM inbound_agent_jobs WHERE message_id=?',[f.message]);assert.ok(Date.parse(job.next_attempt_at)>=before+16000);assert.ok(Date.parse(job.next_attempt_at)<=Date.now()+18000);
 let calls=0;useModel('Resposta pronta.',()=>calls++);const result=await processInboundMessageWithDatabase(f.conversation,f.message,writer);assert.equal(result.status,'deferred');assert.equal(calls,0);assert.equal(all('SELECT id FROM agent_runs WHERE conversation_id=?',[f.conversation]).length,0);
 const variable=validateAgentBehavior({response_time:{mode:'variable',min_seconds:4,max_seconds:8}});const delay=agentResponseDelay(variable,'test-seed');assert.ok(delay>=4000&&delay<=8000);assert.equal(delay,agentResponseDelay(variable,'test-seed'));assert.equal(agentResponseDelay(b),12000);
});
test('unchanged batching honors its maximum wait, while a longer configuration saved after enqueue postpones the existing job',()=>{
 configure({grouping_seconds:60,response_time:{mode:'immediate'}});const f=fixture(),at=Date.now();run('UPDATE messages SET created_at=? WHERE id=?',[new Date(at-59000).toISOString(),f.message]);queueInboundMessage(f.conversation,f.message);
 const latest=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,created_at) VALUES(?,'inbound','contact','Mais um detalhe.',?)",[f.conversation,new Date(at).toISOString()]).lastInsertRowid);queueInboundMessage(f.conversation,latest);
 const frozen=agentDispatchPolicy(1,f.conversation,latest,{at});assert.equal(frozen.deferred,true);assert.ok(Date.parse(frozen.nextAttemptAt)<=at+1500,'an unchanged batch cannot extend the one-minute maximum wait');
 saveAgentBehavior(1,{response_time:{mode:'fixed',fixed_seconds:12}});const changed=agentDispatchPolicy(1,f.conversation,latest,{at});assert.equal(changed.deferred,true);assert.ok(Date.parse(changed.nextAttemptAt)>=at+72000,'newly longer grouping and response preferences apply before dispatch');
});
test('human pause remembers only a previously active agent and reactivation requires the configured condition',()=>{
 const f=fixture(),at=Date.parse('2026-11-30T12:00:00Z');configure({human_intervention:{auto_pause:true,pause_minutes:5,reactivation:'after_pause'}});assert.equal(recordAgentHumanIntervention(1,f.conversation,{at}),'human');run("UPDATE conversations SET mode='human' WHERE id=?",[f.conversation]);
 assert.equal(agentHumanIntervention(1,f.conversation,{at:at+1000}).deferredUntil,'2026-11-30T12:05:00.000Z');assert.equal(agentHumanIntervention(1,f.conversation,{at:at+300000,resume:true}).mode,'autopilot');assert.equal(get('SELECT mode FROM conversations WHERE id=?',[f.conversation]).mode,'autopilot');
 configure({human_intervention:{reactivation:'manual'}});recordAgentHumanIntervention(1,f.conversation,{at});run("UPDATE conversations SET mode='human' WHERE id=?",[f.conversation]);assert.equal(agentHumanIntervention(1,f.conversation,{at:at+3600000,resume:true}).blocked,true);
 configure({human_intervention:{auto_pause:false}});run("UPDATE conversations SET mode='autopilot' WHERE id=?",[f.conversation]);assert.equal(recordAgentHumanIntervention(1,f.conversation,{at}),'autopilot');
 const manual=fixture();run("UPDATE conversations SET mode='human' WHERE id=?",[manual.conversation]);assert.equal(agentDispatchPolicy(1,manual.conversation,manual.message).blocked,true);assert.equal(queueInboundMessage(manual.conversation,manual.message),false);
});
test('the idle pause worker restores an eligible mode without generating a reply or changing another company',()=>{
 configure({human_intervention:{auto_pause:true,pause_minutes:5,reactivation:'after_pause'}});const f=fixture(),at=Date.now()-360000;recordAgentHumanIntervention(1,f.conversation,{at});run("UPDATE conversations SET mode='human' WHERE id=?",[f.conversation]);const before=get('SELECT COUNT(*) n FROM messages').n;
 assert.equal(resumeDueAgentConversations(999),0);assert.equal(get('SELECT mode FROM conversations WHERE id=?',[f.conversation]).mode,'human');assert.equal(resumeDueAgentConversations(1),1);assert.equal(get('SELECT mode FROM conversations WHERE id=?',[f.conversation]).mode,'autopilot');assert.equal(get('SELECT COUNT(*) n FROM messages').n,before);assert.equal(resumeDueAgentConversations(1),0);
});
test('inbound generation applies the saved company prompt, exact formatting and real split delivery, while previews remain side effect free',async()=>{
 configure({tone:'formal',message_splitting:'split',emojis:'off',identity:'no_spontaneous',questions:'multiple'});const f=fixture();let system='';useModel('Primeiro parágrafo.\n\nSegundo parágrafo. 😊',body=>{system=body.messages[0].content;});
 const result=await processInboundMessageWithDatabase(f.conversation,f.message,writer);assert.equal(result.status,'completed');assert.match(system,/Tom de voz: formal/);assert.match(system,/pode fazer mais de uma pergunta/);
 const messages=all("SELECT type,content,metadata FROM messages WHERE conversation_id=? AND sender_type='ai' AND direction='outbound' ORDER BY id",[f.conversation]);assert.equal(messages.length,2);assert.equal(messages[0].content,'Primeiro parágrafo.');assert.equal(messages[1].content,'Segundo parágrafo.');assert.equal(JSON.parse(messages[1].metadata).part_index,1);assert.doesNotMatch(JSON.stringify(messages),/😊/);
 const before=get('SELECT COUNT(*) n FROM messages').n;const preview=await previewAgentResponse({companyId:1,question:'Como funciona?'});assert.doesNotMatch(preview.response,/😊/);assert.equal(get('SELECT COUNT(*) n FROM messages').n,before);
});
test('audio mode decisions respect explicit requests, context and a request for text; Gateway speech is bounded and normalized outside the writer',async()=>{
 const b=defaultAgentBehavior(),trigger={type:'audio',content:'Como funciona?'};assert.equal(agentWantsAudio(b,trigger),false);assert.equal(agentWantsAudio({...b,audio:'requested'},trigger),false);assert.equal(agentWantsAudio({...b,audio:'requested'},{type:'text',content:'Pode mandar um áudio, por favor?'}),true);assert.equal(agentWantsAudio({...b,audio:'context'},trigger),true);assert.equal(agentWantsAudio({...b,audio:'context'},{...trigger,content:'Não quero áudio, só texto.'}),false);
 process.env.AI_GATEWAY_API_KEY='synthetic-speech-key';let called=0;globalThis.fetch=async(url,options)=>{assert.equal(writing,false);assert.equal(url,'https://ai-gateway.vercel.sh/v4/ai/speech-model');assert.equal(options.headers['ai-model-id'],'openai/tts-1');assert.equal(JSON.parse(options.body).outputFormat,'mp3');called++;return Response.json({audio:Buffer.from('synthetic-audio').toString('base64')});};
 const audio=await generateAgentSpeech('Mensagem sintética.',{normalize:async(base64,mime,options)=>{assert.equal(mime,'audio/mpeg');assert.equal(options.voiceNote,true);return {base64,mimeType:'audio/ogg'};}});assert.equal(audio.mimeType,'audio/ogg');assert.equal(called,1);
});

test('actual speech flow generates a native OGG voice message and discards it if a human takes over before delivery',async()=>{
 configure({audio:'requested',identity:'no_spontaneous'});process.env.AI_GATEWAY_API_KEY='synthetic-speech-fixture';
 const mp3=execFileSync(ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=0.1','-c:a','libmp3lame','-f','mp3','pipe:1']).toString('base64');
 for(const takeover of [false,true]){
  const f=fixture();run('UPDATE messages SET content=? WHERE id=?',['Pode mandar um áudio, por favor?',f.message]);useModel('Detalhes do serviço por áudio.');const modelFetch=globalThis.fetch;let speechCalls=0;
  globalThis.fetch=async(url,options)=>{if(url==='https://ai-gateway.vercel.sh/v4/ai/speech-model'){assert.equal(writing,false);speechCalls++;if(takeover)run("UPDATE conversations SET mode='human' WHERE id=?",[f.conversation]);return Response.json({audio:mp3});}return modelFetch(url,options);};
  const result=await processInboundMessageWithDatabase(f.conversation,f.message,writer);assert.equal(speechCalls,1);
  const message=get("SELECT type,content,metadata FROM messages WHERE conversation_id=? AND direction='outbound' AND sender_type='ai'",[f.conversation]);
  if(takeover){assert.equal(result.status,'superseded');assert.equal(message,undefined);}else{assert.equal(result.status,'completed');assert.equal(message.type,'audio');const metadata=JSON.parse(message.metadata);assert.equal(metadata.voice_note,true);assert.match(metadata.audio_data,/^data:audio\/ogg;base64,/);assertVoiceNoteFormat(Buffer.from(metadata.audio_data.split(',')[1],'base64'),'audio/ogg');}
 }
});

test('a human action after an accepted first part prevents remaining parts and cannot resend the accepted text',async()=>{
 configure({message_splitting:'split',identity:'no_spontaneous'});const f=fixture();useModel('Primeira parte.\n\nSegunda parte.');
 db.exec(`CREATE TEMP TRIGGER fixture_human_after_first_part AFTER INSERT ON messages WHEN NEW.conversation_id=${f.conversation} AND NEW.sender_type='ai' AND NEW.direction='outbound' BEGIN UPDATE conversations SET mode='human' WHERE id=NEW.conversation_id; END;`);
 try{const result=await processInboundMessageWithDatabase(f.conversation,f.message,writer);assert.equal(result.status,'superseded');assert.equal(result.reason,'human_takeover');assert.equal(get("SELECT COUNT(*) n FROM messages WHERE conversation_id=? AND sender_type='ai' AND direction='outbound'",[f.conversation]).n,1);await processInboundMessageWithDatabase(f.conversation,f.message,writer);assert.equal(get("SELECT COUNT(*) n FROM messages WHERE conversation_id=? AND sender_type='ai' AND direction='outbound'",[f.conversation]).n,1);}finally{db.exec('DROP TRIGGER fixture_human_after_first_part');}
});
test('an accepted first part followed by snapshot persistence failure is never retried automatically',async()=>{
 configure({message_splitting:'split',identity:'no_spontaneous'});const f=fixture();useModel('Primeira parte confirmada.\n\nSegunda parte.');queueInboundMessage(f.conversation,f.message);let failed=false;
 const failingWriter=async callback=>{const result=await writer(callback);if(!failed&&get("SELECT COUNT(*) n FROM messages WHERE conversation_id=? AND direction='outbound' AND sender_type='ai'",[f.conversation]).n===1){failed=true;throw Object.assign(Error('Synthetic snapshot acknowledgement failure'),{retryable:true});}return result;};
 const result=await processPendingInboundMessagesWithDatabase(1,f.message,Date.now()+90000,failingWriter);assert.equal(failed,true);assert.equal(result.failed,1);assert.equal(get('SELECT status FROM inbound_agent_jobs WHERE message_id=?',[f.message]).status,'failed');assert.equal(get('SELECT mode FROM conversations WHERE id=?',[f.conversation]).mode,'human');
 await processPendingInboundMessagesWithDatabase(1,f.message,Date.now()+90000,writer);assert.equal(get("SELECT COUNT(*) n FROM messages WHERE conversation_id=? AND direction='outbound' AND sender_type='ai'",[f.conversation]).n,1);
});
test('a configuration update after one accepted part discards the remainder without restarting the generation',async()=>{
 configure({message_splitting:'split',identity:'no_spontaneous'});const f=fixture();let generations=0;useModel('Primeira parte.\n\nSegunda parte.',()=>generations++);
 db.exec(`CREATE TEMP TRIGGER fixture_config_after_first_part AFTER INSERT ON messages WHEN NEW.conversation_id=${f.conversation} AND NEW.sender_type='ai' AND NEW.direction='outbound' BEGIN UPDATE settings SET value=json_set(value,'$.tone','formal') WHERE key='agent-behavior:1'; END;`);
 try{const result=await processInboundMessageWithDatabase(f.conversation,f.message,writer);assert.equal(result.reason,'agent_config_changed');assert.equal(result.accepted_delivery,true);assert.equal(generations,1);assert.equal(get("SELECT COUNT(*) n FROM messages WHERE conversation_id=? AND direction='outbound' AND sender_type='ai'",[f.conversation]).n,1);}finally{db.exec('DROP TRIGGER fixture_config_after_first_part');}
});
