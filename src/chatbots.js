import {randomUUID} from 'node:crypto';
import {all,get,run,now,asJson,transaction} from './db.js';
import {requirePermission} from './role-permissions.js';
import {privateCompanyAllowed} from './private-company.js';
import {whatsappNumberRouting,inboundWhatsAppStage} from './whatsapp-number-routing.js';
import {resolveWorkflowDeal} from './pipeline-workflow.js';
import {inboxBlocked} from './inbox-actions.js';
import {customerWindowIsOpen} from './whatsapp.js';
import {receivedMessageSql} from './received-message-policy.js';
import {takeTextReceipt} from './text-receipts.js';
import {queueAgentInbound} from './agent-runtime.js';
import {companyOwnerCandidates,companyOwnerCandidate,assertCompanyOwner} from './company-owners.js';
import {ensureAgentChannels,readChannelAgentConfig} from './agent-channel-scope.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const active=['running','sending','waiting','delayed','unknown','failed'];
const activeSql="('running','sending','waiting','delayed','unknown','failed')";
const types=new Set(['start','owner','text','delay','options','hours','agent','human','end']);
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const idPattern=/^[a-zA-Z0-9_-]{1,40}$/;
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null;
const text=(value,max,label,required=true)=>{if(typeof value!=='string'||value.includes('\0')||value.length>max||required&&!value.trim())throw fail(`${label} inválido.`);return value.trim();};
function nodeGeometry(raw){
 const position=raw.position||{x:0,y:0};
 if(!object(position)||!Number.isFinite(position.x)||!Number.isFinite(position.y)||Math.abs(position.x)>100000||Math.abs(position.y)>100000)throw fail('Posição do bloco inválida.');
 const geometry={position:{x:position.x,y:position.y}};
 // Existing graphs keep their implicit dimensions. Explicit dimensions must
 // contain both finite numbers; geometry never changes the execution graph.
 if(raw.size!==undefined){
  const size=raw.size;
  if(!object(size)||!Number.isFinite(size.width)||!Number.isFinite(size.height)||size.width<240||size.width>1000||size.height<160||size.height>1600)throw fail('Dimensões do bloco inválidas.');
  geometry.size={width:size.width,height:size.height};
 }
 return geometry;
}

export function validateChatbotGraph(input,{complete=false}={}){
 if(!object(input)||input.version!==1||!Array.isArray(input.nodes)||!Array.isArray(input.edges)||input.nodes.length>80||input.edges.length>160)throw fail('Informe um fluxo com até 80 blocos.');
 const nodes=[],byId=new Map();
 for(const raw of input.nodes){
  if(!object(raw)||!idPattern.test(raw.id)||!types.has(raw.type)||byId.has(raw.id))throw fail('Os blocos precisam de identificadores únicos e tipos válidos.');
  const geometry=nodeGeometry(raw);
  const source=object(raw.data)?raw.data:{},data={};
  if(raw.type==='start'&&Object.hasOwn(source,'phone_number_id')){
   if(typeof source.phone_number_id!=='string'||source.phone_number_id!==''&&!/^\d{1,32}$/.test(source.phone_number_id))throw fail('Selecione um número válido no bloco Início.');
   data.phone_number_id=source.phone_number_id;
  }
  if(raw.type==='owner'){
   if(source.owner_id!==undefined&&source.owner_id!==null&&(!Number.isSafeInteger(source.owner_id)||source.owner_id<1))throw fail('Selecione um responsável válido.');
   if(source.signature_enabled!==undefined&&typeof source.signature_enabled!=='boolean')throw fail('Assinatura do responsável inválida.');
   data.owner_id=source.owner_id??null;data.signature_enabled=source.signature_enabled??false;
   if(data.signature_enabled&&!data.owner_id)throw fail('Selecione um responsável para incluir a assinatura.');
  }
  if(['text','options'].includes(raw.type)){data.text=text(source.text??'',raw.type==='options'?1024:4000,'Texto do bloco',complete);}
  if(raw.type==='delay'){data.seconds=source.seconds??1;if(!Number.isInteger(data.seconds)||data.seconds<1||data.seconds>86400)throw fail('A espera deve durar de 1 segundo a 24 horas.');}
  if(raw.type==='options'){
   const options=source.options??[];if(!Array.isArray(options)||options.length>10||complete&&!options.length)throw fail('Inclua de uma a dez opções.');
   const seen=new Set();data.options=options.map(option=>{if(!object(option)||!idPattern.test(option.id)||seen.has(option.id))throw fail('Identificador da opção inválido.');seen.add(option.id);return {id:option.id,label:text(option.label??'',24,'Nome da opção',complete)};});
  }
  if(raw.type==='hours'){
   data.timezone=text(source.timezone||'America/Sao_Paulo',100,'Fuso horário');try{new Intl.DateTimeFormat('pt-BR',{timeZone:data.timezone}).format();}catch{throw fail('Fuso horário inválido.');}
   data.days=source.days??[1,2,3,4,5];if(!Array.isArray(data.days)||!data.days.length||data.days.some(day=>!Number.isInteger(day)||day<1||day>7)||new Set(data.days).size!==data.days.length)throw fail('Selecione dias da semana válidos.');
   data.start=source.start??'09:00';data.end=source.end??'18:00';if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(data.start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(data.end)||data.end<=data.start)throw fail('Informe um horário final posterior ao inicial no mesmo dia.');
  }
  const node={id:raw.id,type:raw.type,...geometry,data};nodes.push(node);byId.set(node.id,node);
 }
 const start=input.start_node_id??nodes.find(node=>node.type==='start')?.id??'';
 if(start&&!byId.has(start)||start&&byId.get(start).type!=='start'||nodes.filter(node=>node.type==='start').length>1||complete&&!start)throw fail('Defina um único bloco de início.');
 const edgeKeys=new Set(),edges=[];
 for(const raw of input.edges){
  if(!object(raw)||!byId.has(raw.source)||!byId.has(raw.target)||raw.target===start)throw fail('Conecte apenas blocos existentes, sem retornar ao início.');
  const from=byId.get(raw.source),port=raw.sourceHandle??'';
  if(typeof port!=='string'||['agent','human','end'].includes(from.type)||from.type==='options'&&!from.data.options.some(option=>option.id===port)||from.type==='hours'&&!['open','closed'].includes(port)||!['options','hours'].includes(from.type)&&port)throw fail('Conexão de saída inválida.');
  const key=raw.source+':'+port;if(edgeKeys.has(key))throw fail('Cada saída pode ter apenas um destino.');edgeKeys.add(key);edges.push({source:raw.source,target:raw.target,...(port?{sourceHandle:port}:{})});
 }
 const visit=new Set(),done=new Set();function walk(id){if(visit.has(id))throw fail('O fluxo não pode conter ciclos.');if(done.has(id))return;visit.add(id);for(const edge of edges.filter(edge=>edge.source===id))walk(edge.target);visit.delete(id);done.add(id);}
 for(const node of nodes)walk(node.id);
 if(complete){
  const reached=new Set();function reach(id){if(reached.has(id))return;reached.add(id);for(const edge of edges.filter(edge=>edge.source===id))reach(edge.target);}reach(start);
  if(reached.size!==nodes.length)throw fail('Conecte todos os blocos ao início antes de ativar.');
  for(const node of nodes){const ports=node.type==='options'?node.data.options.map(option=>option.id):node.type==='hours'?['open','closed']:['agent','human','end'].includes(node.type)?[]:[''];if(ports.some(port=>!edgeKeys.has(node.id+':'+port)))throw fail('Conecte todas as saídas antes de ativar.');}
 }
 return {version:1,start_node_id:start,nodes,edges};
}

function companyReady(companyId){return Boolean(positive(companyId)&&get(`SELECT 1 FROM company_profiles WHERE id=? AND deleted_at IS NULL AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))`,[companyId]));}
function actor(context,permission){
 if(!context?.user)throw fail('Inicie sessão para acessar os chatbots.',401);
 const user=get('SELECT id,email,role,is_master FROM users WHERE id=? AND is_active=1',[context.user.id]),companyId=positive(context.user.companyId);
 if(!user||!companyReady(companyId)||!privateCompanyAllowed(companyId,user))throw fail('Acesso indisponível nesta empresa.',403);
 const membership=get('SELECT role FROM user_company_memberships WHERE company_id=? AND user_id=? AND is_active=1',[companyId,user.id]);
 if(!membership&&!user.is_master)throw fail('Você não possui acesso a esta empresa.',403);
 const companyRole=membership?.role,role=companyRole==='owner'?'admin':companyRole||user.role;
 if(permission)requirePermission({user:{id:user.id,companyId,role,companyRole,isMaster:Boolean(user.is_master)}},permission);return {companyId,userId:user.id};
}
function botRecord(companyId,id){const bot=get('SELECT * FROM chatbots WHERE id=? AND company_id=? AND deleted_at IS NULL',[positive(id)||0,companyId]);if(!bot)throw fail('Chatbot não encontrado.',404);return bot;}
function graphWithPhone(graph,phone){const value=object(graph)?graph:asJson(graph,{}),copy=structuredClone(value),start=copy.nodes?.find(node=>node.id===copy.start_node_id&&node.type==='start')||copy.nodes?.find(node=>node.type==='start');if(start&&!Object.hasOwn(start.data||{},'phone_number_id'))start.data={...start.data,phone_number_id:String(phone||'')};return copy;}
function effectiveDestination(companyId,phone,previousPipelineId=null){
 const number=whatsappNumberRouting(companyId).numbers.find(number=>number.phone_number_id===String(phone));if(!number)throw fail('Selecione no bloco Início um número desta empresa.');
 const stage=inboundWhatsAppStage(companyId,phone),historical=stage?null:get('SELECT id FROM pipelines WHERE company_id=? ORDER BY(id=?) DESC,is_default DESC,id LIMIT 1',[companyId,positive(previousPipelineId)||0]);
 // The historical column remains a non-null FK in existing snapshots. It is
 // storage compatibility only when the number has no active entry route; it
 // must never gate a chatbot or become an implicit business assignment.
 return {phone_number_id:String(phone),pipeline_id:stage?.pipeline_id||null,stage_id:stage?.id||null,storage_pipeline_id:stage?.pipeline_id||historical?.id||null};
}
function botDto(bot){const graph=graphWithPhone(bot.graph,bot.phone_number_id),conflict=Boolean(bot.enabled&&get('SELECT 1 FROM chatbots WHERE company_id=? AND phone_number_id=? AND enabled=1 AND deleted_at IS NULL AND id<>?',[bot.company_id,bot.phone_number_id,bot.id]));let pipeline=bot.pipeline_id;try{pipeline=effectiveDestination(bot.company_id,bot.phone_number_id).pipeline_id;}catch{}
 return {id:bot.id,name:bot.name,enabled:Boolean(bot.enabled),revision:bot.revision,phone_number_id:bot.phone_number_id,pipeline_id:pipeline,graph,activation_conflict:conflict,...(conflict?{activation_error:'Há mais de um chatbot ativo neste número. Pause os outros fluxos antes de ativar este.'}:{}),created_at:bot.created_at,updated_at:bot.updated_at};}
function safeRun(row){if(!row)return null;return {id:row.id,bot_id:row.bot_id,bot_name:row.bot_name,status:row.status,node_id:row.node_id,revision:row.revision,version:row.version,phone_number_id:row.phone_number_id,started_at:row.started_at,updated_at:row.updated_at,reason:row.reason||null};}
export function conversationChatbotState(companyId,conversationId){return safeRun(get('SELECT * FROM chatbot_runs WHERE company_id=? AND conversation_id=? ORDER BY id DESC LIMIT 1',[companyId,conversationId]));}
export function conversationChatbotVersion(companyId,conversationId){const state=conversationChatbotState(companyId,conversationId);return state?`${state.id}:${state.version}:${state.status}`:'';}
export function conversationHasChatbot(companyId,conversationId){return Boolean(get(`SELECT 1 FROM chatbot_runs WHERE company_id=? AND conversation_id=? AND status IN${activeSql}`,[companyId,conversationId]));}
function conversation(companyId,id){const row=get('SELECT c.*,ct.company_id,ct.phone,ct.whatsapp_id,ct.consent_status,ct.commercial_type FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[positive(id)||0,companyId]);if(!row)throw fail('Conversa não encontrada.',404);return row;}
function lastInbound(conversationId){return get(`SELECT m.id,m.metadata,m.whatsapp_message_id,m.content FROM messages m WHERE m.conversation_id=? AND ${receivedMessageSql('m')} ORDER BY m.id DESC LIMIT 1`,[conversationId]);}
const phoneOf=message=>String(asJson(message?.metadata,{}).phone_number_id||'');
function eligible(companyId,c,{window=true}={}){return companyReady(companyId)&&c.status!=='closed'&&!/[@:a-z]/i.test(String(c.whatsapp_id||c.phone||''))&&/^\d{10,15}$/.test(String(c.whatsapp_id||c.phone||'').replace(/\D/g,''))&&c.consent_status!=='revoked'&&!inboxBlocked(companyId,c.contact_id)&&(!window||customerWindowIsOpen(c.customer_window_until));}
function catalogFor(companyId){const catalog=whatsappNumberRouting(companyId);return {...catalog,numbers:catalog.numbers.map(number=>{const stage=inboundWhatsAppStage(companyId,number.phone_number_id);return {...number,entry_pipeline_id:stage?.pipeline_id||null,entry_stage_id:stage?.id||null};}),pipelines:all('SELECT id,name FROM pipelines WHERE company_id=? AND archived_at IS NULL ORDER BY is_default DESC,id',[companyId]),owners:companyOwnerCandidates(companyId).map(({id,name,role})=>({id,name,role}))};}
function destination(companyId,phone,previousPipelineId=null){return effectiveDestination(companyId,phone,previousPipelineId);}
function cancelRun(row,reason,status='canceled'){
 run('UPDATE chatbot_runs SET status=?,reason=?,version=version+1,updated_at=? WHERE id=?',[status,String(reason||'manual_stop').slice(0,100),now(),row.id]);
 // Preserve an in-flight claim: an accepted provider receipt must still be
 // recorded after a human pauses the run, without continuing its graph.
 run("UPDATE chatbot_jobs SET status='canceled',updated_at=? WHERE run_id=? AND status='pending'",[now(),row.id]);
}
export function cancelConversationChatbot(companyId,conversationId,reason='manual_stop'){return transaction(()=>{const rows=all(`SELECT * FROM chatbot_runs WHERE company_id=? AND conversation_id=? AND status IN${activeSql}`,[companyId,conversationId]);for(const row of rows)cancelRun(row,reason);return conversationChatbotState(companyId,conversationId);});}
function queueNode(row,nodeId,availableAt=now()){
 const graph=asJson(row.graph,{}),node=graph.nodes.find(node=>node.id===nodeId);if(!node)throw fail('O fluxo salvo não contém este bloco.',409);
 run("INSERT OR IGNORE INTO chatbot_jobs(company_id,run_id,node_id,kind,status,available_at,created_at,updated_at) VALUES(?,?,?,?,'pending',?,?,?)",[row.company_id,row.id,node.id,node.type,availableAt,now(),now()]);
}
function nextNode(graph,nodeId,port=''){return graph.edges.find(edge=>edge.source===nodeId&&(edge.sourceHandle||'')===port)?.target||null;}
function setNext(row,nodeId,{delay=0}={}){
 if(!nodeId){cancelRun(row,'flow_complete','completed');return;}
 run('UPDATE chatbot_runs SET node_id=?,status=?,version=version+1,updated_at=? WHERE id=?',[nodeId,delay?'delayed':'running',now(),row.id]);
 queueNode(row,nodeId,new Date(Date.now()+delay*1000).toISOString());
}
function startRun(companyId,c,bot,{userId=null,messageId=null}={}){
 if(conversationHasChatbot(companyId,c.id))throw fail('Pare o chatbot atual antes de iniciar outro.',409);
 if(!eligible(companyId,c))throw fail('A conversa precisa estar aberta, liberada e dentro da janela de atendimento de 24 horas.',409);
 const latest=lastInbound(c.id),phone=phoneOf(latest);if(!phone||phone!==bot.phone_number_id)throw fail('Este chatbot pertence a outro número de WhatsApp.',409);
 const entry=destination(companyId,phone,bot.pipeline_id),graph=validateChatbotGraph(graphWithPhone(bot.graph,bot.phone_number_id),{complete:true});
 if(graph.nodes.find(node=>node.id===graph.start_node_id)?.data.phone_number_id!==phone)throw fail('O número do bloco Início mudou. Salve o chatbot novamente.',409);
 const candidate=entry.pipeline_id?resolveWorkflowDeal(companyId,c.contact_id,c.id):null,deal=candidate&&get('SELECT d.id,d.workflow_uuid FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=? WHERE d.id=? AND d.contact_id=? AND d.status=\'open\' AND s.pipeline_id=?',[companyId,candidate.id,c.contact_id,entry.pipeline_id]);
 const stamp=now(),input=messageId||latest?.id||0,start=get('SELECT COALESCE(MAX(id),0) AS id FROM messages WHERE conversation_id=?',[c.id]).id;
 const result=run(`INSERT INTO chatbot_runs(run_uuid,company_id,bot_id,bot_name,revision,graph,conversation_id,contact_id,phone_number_id,pipeline_id,node_id,status,start_message_id,last_input_id,started_by,started_at,updated_at,deal_id,deal_uuid) VALUES(?,?,?,?,?,?,?,?,?,?,?,'running',?,?,?,?,?,?,?)`,[randomUUID(),companyId,bot.id,bot.name,bot.revision,JSON.stringify(graph),c.id,c.contact_id,phone,entry.storage_pipeline_id||bot.pipeline_id,graph.start_node_id,start,input,userId,stamp,stamp,deal?.id||null,deal?.workflow_uuid||null]);
 const row=get('SELECT * FROM chatbot_runs WHERE id=?',[Number(result.lastInsertRowid)]);queueNode(row,row.node_id);return safeRun(row);
}
function availableBots(companyId,c){const phone=phoneOf(lastInbound(c.id));try{destination(companyId,phone);}catch{return [];}return all('SELECT * FROM chatbots WHERE company_id=? AND enabled=1 AND deleted_at IS NULL AND phone_number_id=? ORDER BY name,id',[companyId,phone]).map(bot=>{const value=botDto(bot);return {id:value.id,name:value.name,enabled:true,phone_number_id:value.phone_number_id,pipeline_id:value.pipeline_id,revision:value.revision,activation_conflict:value.activation_conflict,...(value.activation_error?{activation_error:value.activation_error}:{})};});}
function overview(companyId,id){const c=conversation(companyId,id);return {bots:availableBots(companyId,c),run:conversationChatbotState(companyId,c.id)};}

export function chatbotApi(method,path,body,context,url){
 const base=/^\/api\/chatbots(?:\/(\d+))?$/.exec(path),inbox=/^\/api\/conversations\/(\d+)\/chatbot$/.exec(path);if(!base&&!inbox)return undefined;
 const {companyId,userId}=actor(context,inbox?(method==='GET'?null:'conversations.edit'):'pipelines.edit');
 if(inbox){const id=Number(inbox[1]);if(method==='GET')return overview(companyId,id);if(method==='DELETE')return transaction(()=>{conversation(companyId,id);cancelConversationChatbot(companyId,id);return overview(companyId,id);});if(method==='POST')return transaction(()=>{const c=conversation(companyId,id),bot=botRecord(companyId,body?.bot_id);if(!bot.enabled)throw fail('Ative o chatbot antes de iniciá-lo.',409);startRun(companyId,c,bot,{userId});return overview(companyId,id);});throw fail('Método não permitido.',405);}
 const id=base[1]?Number(base[1]):null;
 if(method==='GET')return id?botDto(botRecord(companyId,id)):{bots:all('SELECT * FROM chatbots WHERE company_id=? AND deleted_at IS NULL ORDER BY id DESC',[companyId]).map(botDto),...catalogFor(companyId)};
 if(!['POST','PATCH','DELETE'].includes(method)||method==='POST'&&id||['PATCH','DELETE'].includes(method)&&!id)throw fail('Método não permitido.',405);
 return transaction(()=>{
  const previous=id?botRecord(companyId,id):null;
  if(method==='DELETE'){run('UPDATE chatbots SET enabled=0,deleted_at=?,updated_at=?,revision=revision+1 WHERE id=?',[now(),now(),id]);for(const row of all(`SELECT * FROM chatbot_runs WHERE bot_id=? AND status IN${activeSql}`,[id]))cancelRun(row,'bot_deleted');return {deleted:true};}
  if(!object(body))throw fail('Informe os dados do chatbot.');
  for(const key of ['company_id','created_by','is_master'])if(Object.hasOwn(body,key))throw fail('O chatbot pertence à empresa ativa.',403);
  if(previous&&body.revision!==previous.revision)throw fail('O chatbot foi alterado. Reabra o editor antes de salvar.',409);
  const enabled=Object.hasOwn(body,'enabled')?body.enabled:Boolean(previous?.enabled);if(typeof enabled!=='boolean')throw fail('Estado do chatbot inválido.');
  const name=text(body.name??previous?.name??'',120,'Nome do chatbot'),graph=validateChatbotGraph(graphWithPhone(body.graph??asJson(previous?.graph),body.phone_number_id??previous?.phone_number_id),{complete:enabled}),startNode=graph.nodes.find(node=>node.id===graph.start_node_id),phone=String(startNode?.data.phone_number_id??body.phone_number_id??previous?.phone_number_id??'');
  if(Object.hasOwn(body,'phone_number_id')&&String(body.phone_number_id??'')!==phone)throw fail('O número deve ser escolhido no bloco Início.');
  const entry=destination(companyId,phone,previous?.pipeline_id),pipeline=entry.storage_pipeline_id;
  if(!pipeline)throw fail('Conclua o cadastro desta organização antes de salvar o chatbot.',409);
  if(Object.hasOwn(body,'pipeline_id')&&!(body.pipeline_id===null&&entry.pipeline_id===null)&&positive(body.pipeline_id)!==(entry.pipeline_id||pipeline))throw fail('O funil é definido nas Configurações de Fluxo por Número. Atualize o chatbot e tente novamente.');
  for(const node of graph.nodes)if(node.type==='owner')assertCompanyOwner(companyId,node.data.owner_id);
  if(enabled&&get('SELECT 1 FROM chatbots WHERE company_id=? AND phone_number_id=? AND enabled=1 AND deleted_at IS NULL AND id<>?',[companyId,phone,id||0]))throw fail('Já existe um chatbot ativo neste número. Pause o outro fluxo antes de ativar este.',409);
  if(previous){run('UPDATE chatbots SET name=?,enabled=?,phone_number_id=?,pipeline_id=?,graph=?,revision=revision+1,updated_at=? WHERE id=?',[name,enabled?1:0,phone,pipeline,JSON.stringify(graph),now(),id]);if(!enabled)for(const row of all(`SELECT * FROM chatbot_runs WHERE bot_id=? AND status IN${activeSql}`,[id]))cancelRun(row,'bot_paused');return botDto(botRecord(companyId,id));}
  const created=run('INSERT INTO chatbots(company_id,name,enabled,phone_number_id,pipeline_id,graph,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[companyId,name,enabled?1:0,phone,pipeline,JSON.stringify(graph),userId,now(),now()]);return botDto(botRecord(companyId,Number(created.lastInsertRowid)));
 });
}

export function onChatbotInbound({companyId,conversationId,messageId,phoneNumberId,isNewConversation=false}){return transaction(()=>{
 const c=conversation(companyId,conversationId),message=get(`SELECT m.* FROM messages m WHERE m.id=? AND m.conversation_id=? AND ${receivedMessageSql('m')}`,[messageId,c.id]);if(!message)return {handled:false};
 let current=get(`SELECT * FROM chatbot_runs WHERE company_id=? AND conversation_id=? AND status IN${activeSql} ORDER BY id DESC LIMIT 1`,[companyId,c.id]);
 if(current){
  if(current.phone_number_id!==String(phoneNumberId||phoneOf(message))){cancelRun(current,'number_changed');return {handled:true,run:conversationChatbotState(companyId,c.id)};}
  if(!eligible(companyId,c)){cancelRun(current,'conversation_unavailable');return {handled:true,run:conversationChatbotState(companyId,c.id)};}
  if(message.id<=current.last_input_id)return {handled:true,run:safeRun(current)};
  if(current.status==='waiting'){
   const graph=asJson(current.graph),node=graph.nodes.find(node=>node.id===current.node_id),metadata=asJson(message.metadata),interactive=metadata.interactive_reply;
   let choice=null;if(interactive){const expected=`cb:${current.run_uuid}:${node.id}:`;if(typeof interactive.id==='string'&&interactive.id.startsWith(expected)&&(!metadata.reply_to_provider_id||metadata.reply_to_provider_id===current.prompt_provider_id))choice=node.data.options.find(option=>interactive.id===expected+option.id);}
   else{const input=String(message.content||'').trim().toLocaleLowerCase('pt-BR');choice=node.data.options.find((option,index)=>input===String(index+1)||input===option.label.toLocaleLowerCase('pt-BR'));}
   run('UPDATE chatbot_runs SET last_input_id=?,updated_at=? WHERE id=?',[message.id,now(),current.id]);if(choice)setNext(current,nextNode(graph,node.id,choice.id));
  }
  return {handled:true,run:conversationChatbotState(companyId,c.id)};
 }
 if(!isNewConversation||!eligible(companyId,c)||get('SELECT 1 FROM chatbot_runs WHERE company_id=? AND conversation_id=? LIMIT 1',[companyId,c.id]))return {handled:false};
 const phone=String(phoneNumberId||phoneOf(message)),bots=all('SELECT * FROM chatbots WHERE company_id=? AND phone_number_id=? AND enabled=1 AND deleted_at IS NULL ORDER BY id LIMIT 2',[companyId,phone]);
 if(bots.length!==1)return {handled:false,...(bots.length>1?{reason:'ambiguous_chatbot'}:{})};const bot=bots[0];
 try{return {handled:true,run:startRun(companyId,c,bot,{messageId})};}catch(error){if(error.statusCode===409)return {handled:false};throw error;}
});}

function runValid(row){
 const bot=get('SELECT enabled,deleted_at FROM chatbots WHERE id=? AND company_id=?',[row.bot_id,row.company_id]);if(!bot?.enabled||bot.deleted_at)return false;
 let c;try{c=conversation(row.company_id,row.conversation_id);}catch{return false;}
 if(!eligible(row.company_id,c)||phoneOf(lastInbound(c.id))!==row.phone_number_id)return false;
 if(get("SELECT 1 FROM messages WHERE conversation_id=? AND id>? AND direction='outbound' AND sender_type='human' AND status NOT IN('failed','queued') LIMIT 1",[c.id,row.start_message_id]))return false;
 try{destination(row.company_id,row.phone_number_id,row.pipeline_id);}catch{return false;}return true;
}
function stateResult(handoffs=[]){return {kind:'state',handoffs};}
function chatbotHumanMode(row){
 run("UPDATE conversations SET mode='human',updated_at=? WHERE id=?",[now(),row.conversation_id]);
 const latest=lastInbound(row.conversation_id)?.id||row.last_input_id;
 run("UPDATE inbound_agent_jobs SET status='completed',error=NULL,updated_at=? WHERE conversation_id=? AND message_id<=? AND status='pending'",[now(),row.conversation_id,latest]);
}
function chatbotContent(row,node){
 const limit=node.type==='options'?1024:4000,body=String(node.data.text||'').trim();
 if(!row.signature_enabled)return {text:body.slice(0,limit),signature:null};
 const owner=companyOwnerCandidate(row.company_id,row.owner_id),c=conversation(row.company_id,row.conversation_id);
 if(!owner||c.assigned_to!==owner.id)return null;
 const name=String(owner.name||'').replace(/[\r\n\t*]/g,' ').replace(/:+$/,'').trim();if(!name)return null;
 const prefix=`*${name}:*\n\n`,signed=body.startsWith(prefix)?body:prefix+body;
 return {text:signed.slice(0,limit),signature:{owner_id:owner.id,name}};
}
function applyChatbotOwner(row,node){
 const owner=node.data.owner_id===null?null:companyOwnerCandidate(row.company_id,node.data.owner_id);
 if(node.data.owner_id!==null&&!owner){cancelRun(row,'responsible_unavailable','failed');return false;}
 const ownerId=owner?.id||null,stamp=now(),deal=row.deal_id&&row.deal_uuid&&get(`SELECT d.id FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id AND ct.company_id=? JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id WHERE d.id=? AND d.workflow_uuid=? AND d.contact_id=? AND d.status='open' AND s.pipeline_id=?`,[row.company_id,row.deal_id,row.deal_uuid,row.contact_id,row.pipeline_id]);
 run('UPDATE conversations SET assigned_to=?,updated_at=? WHERE id=? AND contact_id=? AND assigned_to IS NOT ?',[ownerId,stamp,row.conversation_id,row.contact_id,ownerId]);
 if(deal)run('UPDATE deals SET owner_id=?,updated_at=?,workflow_version=workflow_version+1 WHERE id=? AND contact_id=? AND owner_id IS NOT ?',[ownerId,stamp,deal.id,row.contact_id,ownerId]);
 run(`UPDATE tasks SET assigned_to=? WHERE company_id=? AND status='pending' AND assigned_to IS NOT ?
 AND(conversation_id=? OR deal_id=?) AND(contact_id IS NULL OR contact_id=?)
 AND(conversation_id IS NULL OR conversation_id=?) AND(deal_id IS NULL OR deal_id=?)`,[ownerId,row.company_id,ownerId,row.conversation_id,deal?.id||null,row.contact_id,row.conversation_id,deal?.id||null]);
 run('UPDATE chatbot_runs SET owner_id=?,signature_enabled=?,version=version+1,updated_at=? WHERE id=?',[ownerId,node.data.signature_enabled?1:0,stamp,row.id]);
 run('UPDATE contacts SET updated_at=? WHERE id=? AND company_id=?',[stamp,row.contact_id,row.company_id]);
 run("INSERT INTO activities(contact_id,deal_id,conversation_id,actor_type,action,description,metadata) VALUES(?,?,?,'system','chatbot_responsible',?,?)",[row.contact_id,deal?.id||null,row.conversation_id,owner?`Responsável do fluxo definido como ${owner.name}.`:'O fluxo deixou este atendimento sem responsável.',JSON.stringify({chatbot_run_id:row.id,owner_id:ownerId,signature_enabled:Boolean(node.data.signature_enabled)})]);
 return true;
}
export function claimChatbotJob({companyId=null,conversationId=null}={}){return transaction(()=>{
 const filters=[companyId?'j.company_id=?':null,conversationId?'r.conversation_id=?':null].filter(Boolean),params=[...(companyId?[companyId]:[]),...(conversationId?[conversationId]:[])];
 // A process may have died after the provider accepted. Never resend an expired claim.
 for(const expired of all(`SELECT r.*,j.id AS expired_job FROM chatbot_jobs j JOIN chatbot_runs r ON r.id=j.run_id WHERE j.status='processing' AND julianday(j.claim_until)<=julianday('now')${filters.length?' AND '+filters.join(' AND '):''}` ,params)){
  run("UPDATE chatbot_jobs SET status='unknown',error_code='DELIVERY_UNKNOWN',updated_at=? WHERE id=?",[now(),expired.expired_job]);
  if(active.includes(expired.status))cancelRun(expired,'delivery_unconfirmed','unknown');
 }
 for(let step=0;step<160;step++){
  const job=get(`SELECT j.* FROM chatbot_jobs j JOIN chatbot_runs r ON r.id=j.run_id WHERE j.status='pending' AND julianday(j.available_at)<=julianday('now') AND r.status IN${activeSql}${filters.length?' AND '+filters.join(' AND '):''} ORDER BY j.available_at,j.id LIMIT 1`,params);if(!job)return null;
  const row=get('SELECT * FROM chatbot_runs WHERE id=?',[job.run_id]);if(!runValid(row)){cancelRun(row,'conversation_changed');return stateResult();}
  const graph=asJson(row.graph),node=graph.nodes.find(node=>node.id===job.node_id);if(!node){cancelRun(row,'invalid_saved_flow','failed');return stateResult();}
  if(['text','options'].includes(node.type)){
   const content=chatbotContent(row,node);if(!content){cancelRun(row,'responsible_unavailable','failed');return stateResult();}
   const token=randomUUID();run("UPDATE chatbot_jobs SET status='processing',claim_token=?,claim_until=?,updated_at=? WHERE id=? AND status='pending'",[token,new Date(Date.now()+120000).toISOString(),now(),job.id]);run("UPDATE chatbot_runs SET status='sending',version=version+1,updated_at=? WHERE id=?",[now(),row.id]);
   const c=conversation(row.company_id,row.conversation_id),fresh=get('SELECT version FROM chatbot_runs WHERE id=?',[row.id]);return {kind:node.type,job:{id:job.id,claim_token:token},run:{id:row.id,version:fresh.version},company_id:row.company_id,conversation_id:row.conversation_id,contact_id:row.contact_id,to:String(c.whatsapp_id||c.phone).replace(/\D/g,''),...content,...(node.type==='options'?{options:node.data.options.map(option=>({id:`cb:${row.run_uuid}:${node.id}:${option.id}`,title:option.label}))}:{}),phone_number_id:row.phone_number_id};
  }
  run("UPDATE chatbot_jobs SET status='completed',updated_at=? WHERE id=?",[now(),job.id]);
  if(node.type==='start')setNext(row,nextNode(graph,node.id));
  else if(node.type==='owner'){if(!applyChatbotOwner(row,node))return stateResult();setNext(row,nextNode(graph,node.id));}
  else if(node.type==='delay')setNext(row,nextNode(graph,node.id),{delay:node.data.seconds});
  else if(node.type==='hours'){
   const parts=new Intl.DateTimeFormat('en-US',{timeZone:node.data.timezone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()),value=key=>parts.find(part=>part.type===key)?.value,day={Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7}[value('weekday')],time=value('hour')+':'+value('minute'),open=node.data.days.includes(day)&&time>=node.data.start&&time<node.data.end;setNext(row,nextNode(graph,node.id,open?'open':'closed'));
  }else if(node.type==='agent'){
   ensureAgentChannels(row.company_id);const config=readChannelAgentConfig(row.company_id,row.phone_number_id),allowed=Boolean(config?.enabled&&config.autonomy_level>0);cancelRun(row,allowed?'agent_handoff':'agent_unavailable',allowed?'handoff_ai':'handoff_human');
   const messageId=lastInbound(row.conversation_id)?.id||row.start_message_id;
   if(allowed){run("UPDATE conversations SET mode='autopilot',updated_at=? WHERE id=?",[now(),row.conversation_id]);queueAgentInbound(row.conversation_id,messageId);run("UPDATE inbound_agent_jobs SET next_attempt_at=?,updated_at=? WHERE conversation_id=? AND message_id=? AND status='pending'",[now(),now(),row.conversation_id,messageId]);}
   else chatbotHumanMode(row);
   return stateResult(allowed?[{company_id:row.company_id,conversation_id:row.conversation_id,message_id:messageId}]:[]);
  }else if(node.type==='human'){cancelRun(row,'human_handoff','handoff_human');chatbotHumanMode(row);return stateResult();}
  else if(node.type==='end'){cancelRun(row,'flow_complete','completed');chatbotHumanMode(row);return stateResult();}
 }
 return stateResult();
});}

export function validateChatbotJob(prepared){
 if(!prepared?.job||!prepared?.run)return false;const job=get("SELECT * FROM chatbot_jobs WHERE id=? AND company_id=? AND status='processing' AND claim_token=?",[prepared.job.id,prepared.company_id,prepared.job.claim_token]),row=job&&get('SELECT * FROM chatbot_runs WHERE id=? AND company_id=?',[job.run_id,prepared.company_id]);
 if(!row||row.id!==prepared.run.id||row.version!==prepared.run.version||row.status!=='sending'||!runValid(row))return false;
 const node=asJson(row.graph).nodes?.find(node=>node.id===job.node_id);if(!node||!['text','options'].includes(node.type))return false;const content=chatbotContent(row,node);
 return Boolean(content&&content.text===prepared.text&&JSON.stringify(content.signature)===JSON.stringify(prepared.signature));
}
export function finishChatbotJob(prepared,{status,delivery,error}={}){return transaction(()=>{
 const job=get('SELECT * FROM chatbot_jobs WHERE id=? AND company_id=?',[prepared?.job?.id||0,prepared?.company_id||0]);if(!job||!['processing','unknown'].includes(job.status)||job.claim_token!==prepared?.job?.claim_token)return {applied:false,run:job?safeRun(get('SELECT * FROM chatbot_runs WHERE id=?',[job.run_id])):null,handoffs:[]};
 const row=get('SELECT * FROM chatbot_runs WHERE id=?',[job.run_id]),graph=asJson(row.graph),node=graph.nodes.find(node=>node.id===job.node_id);
 const providerId=typeof delivery?.id==='string'&&delivery.id.length<=300?delivery.id:null;
 if(status==='sent'&&!providerId)status='unknown';
 if(status==='sent'){
  const metadata={phone_number_id:row.phone_number_id,provider:'whatsapp',simulated:delivery?.simulated===true,chatbot:{run_id:row.id,bot_id:row.bot_id,name:row.bot_name,revision:row.revision,node_id:node.id,...(prepared.signature?{signature:prepared.signature}:{})},...(node.type==='options'?{interactive:{type:'list',body:{text:prepared.text},action:{sections:[{rows:prepared.options.map(option=>({id:option.id,title:option.title}))}]}}}:{})};
  const existing=get('SELECT m.id,m.metadata,m.conversation_id,ct.company_id FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE m.whatsapp_message_id=?',[providerId]);
  if(existing&&(existing.conversation_id!==row.conversation_id||existing.company_id!==row.company_id))throw fail('A confirmação de envio pertence a outra conversa.',409);
  const receipt=takeTextReceipt(row.company_id,providerId),prior=existing?get('SELECT status FROM messages WHERE id=?',[existing.id]):null,rank={queued:0,sent:1,delivered:2,read:3,failed:4},messageStatus=[delivery?.status||'sent',prior?.status,receipt?.status].filter(value=>Object.hasOwn(rank,value)).sort((a,b)=>rank[b]-rank[a])[0]||'sent';
  const merged={...asJson(existing?.metadata),...metadata,...(receipt?.times?{delivery_times:{...asJson(existing?.metadata).delivery_times,...receipt.times}}:{}),...(receipt?.error?{delivery_error:receipt.error}:{})};
  const content=node.type==='options'?prepared.text+'\n'+node.data.options.map((option,index)=>`${index+1}. ${option.label}`).join('\n'):prepared.text;
  let messageId=existing?.id;if(existing)run("UPDATE messages SET metadata=?,content=?,type=?,status=?,sender_type='system',sender_id=NULL WHERE id=?",[JSON.stringify(merged),content,node.type==='options'?'interactive':'text',messageStatus,existing.id]);
  else messageId=Number(run("INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,type,content,status,metadata,created_at) VALUES(?,?,'outbound','system',?,?,?,?,?)",[row.conversation_id,providerId,node.type==='options'?'interactive':'text',content,messageStatus,JSON.stringify(merged),now()]).lastInsertRowid);
  run("UPDATE chatbot_jobs SET status='sent',provider_id=?,message_id=?,claim_token=NULL,updated_at=? WHERE id=?",[providerId,messageId,now(),job.id]);
  run('UPDATE conversations SET last_message_at=?,updated_at=? WHERE id=?',[now(),now(),row.conversation_id]);
  if(row.status==='sending'&&row.version===prepared.run.version){if(node.type==='options')run("UPDATE chatbot_runs SET status='waiting',prompt_provider_id=?,version=version+1,updated_at=? WHERE id=?",[providerId,now(),row.id]);else setNext(row,nextNode(graph,node.id));}
 }else{
  const final=status==='skipped'?'canceled':status==='failed'?'failed':'unknown',code=/^[A-Z0-9_]{1,100}$/.test(error?.code)?error.code:'DELIVERY_UNCONFIRMED';run('UPDATE chatbot_jobs SET status=?,provider_id=?,error_code=?,updated_at=? WHERE id=?',[final,providerId,code,now(),job.id]);if(active.includes(row.status))cancelRun(row,final==='canceled'?'conversation_changed':'delivery_'+final,final);
 }
 return {applied:true,run:conversationChatbotState(row.company_id,row.conversation_id),handoffs:[]};
});}
export function nextChatbotJobDue({companyId=null,conversationId=null}={}){return get(`SELECT MIN(j.available_at) AS due FROM chatbot_jobs j JOIN chatbot_runs r ON r.id=j.run_id WHERE j.status='pending' AND r.status IN${activeSql}${companyId?' AND j.company_id=?':''}${conversationId?' AND r.conversation_id=?':''}`,[...(companyId?[companyId]:[]),...(conversationId?[conversationId]:[])])?.due||null;}
