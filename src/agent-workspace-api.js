import {all,get,run,asJson,now,transaction} from './db.js';
import {requireRole} from './auth.js';
import {requireAgentKnowledgeAccess} from './agent-knowledge-access.js';
import {requirePermission} from './role-permissions.js';
import {assertCompanyOwner,companyOwnerCandidate} from './company-owners.js';
import {validateAgentConfig} from './automation-policy.js';
import {agentModelStatus,companyAgentConfig,ensureCompanyAgentConfig,prepareAgentCommand,completeAgentCommand,previewAgentResponse,explicitAgentRefinement,safeAgentRefinement,agentCommandRefinements} from './agent.js';
import {agentBehaviorVersion} from './agent-runtime.js';
import {agentBehaviorConfigured,agentSettingsBehaviorConfigured,readAgentBehavior,readAgentSettingsBehavior,saveAgentBehavior,validateAgentBehavior} from './agent-behavior.js';
import {agentInstructionHierarchy,suppressHistoricalAgentInstruction} from './agent-instruction-hierarchy.js';
import {agentCommandText} from './agent-command-instructions.js';
import {agentChannelCatalog,resolveAgentChannel,agentChannelRowSql,agentChannelStorageId,writeChannelAgentConfig,messageAgentPhoneSql} from './agent-channel-scope.js';
import {createKnowledgeDocument} from './knowledge-channel.js';
import {approvedTemplates} from './campaigns.js';
import {whatsappDeliveryStatus} from './whatsapp.js';

const fail=(message,statusCode=400,code)=>Object.assign(new Error(message),{statusCode,...(code?{code}:{})});
const id=value=>{const parsed=Number(value);if(!Number.isSafeInteger(parsed)||parsed<1)throw fail('Identificador inválido.');return parsed;};
const metadataSql=alias=>`CASE WHEN json_valid(${alias}.metadata) THEN ${alias}.metadata ELSE '{}' END`;
function requestedAgentChannel(url,body={}){
 const query=url?.searchParams?.has('phone_number_id')?url.searchParams.get('phone_number_id'):undefined;
 const value=body&&Object.hasOwn(body,'phone_number_id')?body.phone_number_id:undefined;
 const present=x=>x!==undefined&&x!==null&&x!=='';
 if(present(query)&&present(value)&&String(query)!==String(value))throw fail('O número selecionado mudou. Atualize a visualização.');
 return present(query)?query:present(value)?value:undefined;
}
export function requestAgentChannel(companyId,url,body={}){
 const selected=requestedAgentChannel(url,body);
 if(selected===undefined&&agentChannelCatalog(companyId).channels.length>=2)throw fail('Selecione e confirme o número de WhatsApp antes de continuar.',409,'AGENT_CHANNEL_REQUIRED');
 return resolveAgentChannel(companyId,selected);
}
export const isAgentWorkspacePath=path=>/^\/api\/agent\/(?:channels|config|workspace|preview|learning(?:\/\d+)?|command\/(?:sessions(?:\/\d+(?:\/messages)?)?|actions\/\d+\/(?:apply|reject)))$/.test(path);
const sessionFor=(companyId,sessionId,phone)=>{const session=get(`SELECT s.* FROM agent_command_sessions s WHERE s.company_id=? AND s.id=? AND ${agentChannelRowSql(companyId,phone,'s')}`,[companyId,id(sessionId)]);if(!session)throw fail('Conversa do agente não encontrada neste número.',404);return session;};
const messageResult=(sessionId,userMessageId)=>{const assistant=get(`SELECT m.* FROM agent_command_messages m WHERE m.session_id=? AND m.role='assistant' AND json_extract(${metadataSql('m')},'$.user_message_id')=? ORDER BY m.id LIMIT 1`,[sessionId,userMessageId]);return assistant?{message:{...assistant,metadata:asJson(assistant.metadata,{})},actions:all('SELECT * FROM agent_action_proposals WHERE message_id=? ORDER BY id',[assistant.id]).map(action=>({...action,arguments:asJson(action.arguments,{})}))}:null;};
function synchronizeTone(companyId,value,phone,{communicationOnly=false}={}){
 if(typeof value!=='string'||!agentBehaviorConfigured(companyId,phone))return;
 if(!communicationOnly&&!agentSettingsBehaviorConfigured(companyId,phone))return;
 const text=value.toLowerCase(),tone=/informal|menos\s+formal/.test(text)?'informal':/formal/.test(text)?'formal':/consultiv/.test(text)?'consultative':/acolhedor/.test(text)?'welcoming':/descontra/.test(text)?'relaxed':null;
 if(tone)saveAgentBehavior(companyId,{tone},phone,{communicationOnly});
}
function saveConfig(companyId,phone,input,{communicationOnly=false}={}){
 const {behavior:requested,phone_number_id:ignored,...legacy}=input||{};
 const behavior=requested===undefined?null:validateAgentBehavior(requested,readAgentSettingsBehavior(companyId,phone)),values=validateAgentConfig(legacy);
 const followups=values.followup_rules?JSON.parse(values.followup_rules):null;
 if(followups?.template_id){const template=get("SELECT body FROM message_templates WHERE id=? AND company_id=? AND source='meta' AND status='approved'",[followups.template_id,companyId]);if(!template)throw fail('Escolha um modelo aprovado desta empresa.');if(/\{\{/.test(template.body))throw fail('Para retomadas automáticas, escolha um modelo aprovado sem variáveis.');}
 const current=companyAgentConfig(companyId,phone);
 if(legacy.enabled===true&&legacy.autonomy_level===undefined&&Number(current.autonomy_level)===0)values.autonomy_level=2;
 if(phone===null){ensureCompanyAgentConfig(companyId);const entries=Object.entries(values);if(entries.length)run(`UPDATE company_agent_config SET ${entries.map(([key])=>`${key}=?`).join(',')},updated_at=? WHERE company_id=?`,[...entries.map(([,value])=>value),now(),companyId]);}
 else writeChannelAgentConfig(companyId,phone,{...current,...values,updated_at:now()});
 if(behavior)saveAgentBehavior(companyId,communicationOnly?requested:behavior,phone,{communicationOnly});else synchronizeTone(companyId,values.tone,phone,{communicationOnly});
 return {...companyAgentConfig(companyId,phone),phone_number_id:phone,behavior:readAgentSettingsBehavior(companyId,phone),effective_behavior:readAgentBehavior(companyId,phone),instruction_hierarchy:agentInstructionHierarchy};
}
function addRule(companyId,phone,args,userId){
 const instruction=agentCommandText(args.instruction),appliesTo=String(args.applies_to||'Todas as conversas e respostas').trim().slice(0,160);
 if(!instruction)throw fail('A instrução está vazia.');
 const prior=get(`SELECT r.id FROM agent_learning_rules r WHERE r.company_id=? AND ${agentChannelRowSql(companyId,phone,'r')} AND r.instruction=? AND r.applies_to=? AND r.status='approved'`,[companyId,instruction,appliesTo]);
 if(prior){
  // Repeating a directive makes it current again, even if two commands are
  // applied in the same millisecond. No duplicate rule or action is needed.
  const latest=get(`SELECT r.updated_at FROM agent_learning_rules r WHERE r.company_id=? AND ${agentChannelRowSql(companyId,phone,'r')} AND r.status='approved' ORDER BY r.updated_at DESC,r.id DESC LIMIT 1`,[companyId]);
  const updatedAt=new Date(Math.max(Date.now(),(Date.parse(latest?.updated_at)||0)+1)).toISOString();
  run('UPDATE agent_learning_rules SET updated_at=?,approved_by=? WHERE id=? AND company_id=?',[updatedAt,userId,prior.id,companyId]);return prior.id;
 }
 return Number(run("INSERT INTO agent_learning_rules(company_id,phone_number_id,instruction,applies_to,source_type,status,created_by,approved_by,updated_at) VALUES(?,?,?,?,'manual','approved',?,?,?)",[companyId,agentChannelStorageId(companyId,phone),instruction,appliesTo,userId,userId,now()]).lastInsertRowid);
}
function applyAction(action,companyId,phone,context,dependencies={}){
 const args=action.arguments||{};
 if(action.type==='update_agent_config')return saveConfig(companyId,phone,args,{communicationOnly:dependencies.communicationOnly===true});
 if(action.type==='add_learning_rule')return addRule(companyId,phone,args,context.user.id);
 if(action.type==='add_knowledge'){const document=createKnowledgeDocument(companyId,context.user.id,{title:args.title||'Conhecimento adicionado pelo agente',category:args.category||'Geral',content:args.content,priority:60},phone);if(phone===null&&document.category.toLowerCase()==='playbook')dependencies.syncLegacyPlaybook?.(document.content,companyId);return document;}
 if(action.type==='create_task'){requirePermission(context,'tasks.create');const title=String(args.title||'').trim().slice(0,160);if(!title)throw Object.assign(new Error('O título da tarefa está vazio.'),{statusCode:400});const dueAt=args.due_at&&!Number.isNaN(new Date(args.due_at).getTime())?new Date(args.due_at).toISOString():null;const assignedTo=args.assigned_to?assertCompanyOwner(context.user.companyId,args.assigned_to).id:companyOwnerCandidate(context.user.companyId,context.user.id)?.id||null;const contactId=args.contact_id?id(args.contact_id):null;const dealId=args.deal_id?id(args.deal_id):null;if(contactId&&!get('SELECT 1 FROM contacts WHERE id=? AND company_id=?',[contactId,context.user.companyId]))throw Object.assign(new Error('O contato proposto não pertence a esta empresa.'),{statusCode:400});if(dealId&&!get('SELECT 1 FROM deals d JOIN contacts c ON c.id=d.contact_id WHERE d.id=? AND c.company_id=?',[dealId,context.user.companyId]))throw Object.assign(new Error('O negócio proposto não pertence a esta empresa.'),{statusCode:400});const type=['followup','call','meeting','email','internal'].includes(args.type)?args.type:'followup';const priority=['low','normal','high','urgent'].includes(args.priority)?args.priority:'normal';run(`INSERT INTO tasks(company_id,contact_id,deal_id,assigned_to,title,description,due_at,type,priority,created_by) VALUES (?,?,?,?,?,?,?,?,?,'ai')`,[context.user.companyId,contactId,dealId,assignedTo,title,String(args.description||'Criada pela central de comando do agente.').slice(0,1000),dueAt,type,priority]);}
}
export function beginAgentCommandMessage({sessionId,content,phoneNumberId=undefined,clientRequestId=null,context}){return transaction(()=>{
 requireAgentKnowledgeAccess(context);
 requireRole(context,['admin','manager']);const companyId=context.user.companyId,phone=resolveAgentChannel(companyId,phoneNumberId),session=sessionFor(companyId,sessionId,phone);
 const message=agentCommandText(content);if(!message)throw fail('Escreva uma mensagem.');
 const requestId=clientRequestId==null?null:String(clientRequestId);if(requestId&&!/^[A-Za-z0-9_.:-]{8,120}$/.test(requestId))throw fail('Identificador de envio inválido.');
 let userMessage=requestId?get(`SELECT m.* FROM agent_command_messages m WHERE m.session_id=? AND m.role='user' AND json_extract(${metadataSql('m')},'$.client_request_id')=? ORDER BY m.id LIMIT 1`,[session.id,requestId]):null;
 if(userMessage&&userMessage.content!==message)throw fail('Este identificador já foi usado para outra mensagem.',409);
 if(!userMessage){const inserted=run("INSERT INTO agent_command_messages(session_id,role,content,metadata) VALUES(?,'user',?,?)",[session.id,message,JSON.stringify({client_request_id:requestId,phone_number_id:phone})]);userMessage={id:Number(inserted.lastInsertRowid),content:message};}
 const history=all('SELECT role,content FROM agent_command_messages WHERE session_id=? AND id<=? ORDER BY id DESC LIMIT 20',[session.id,userMessage.id]).reverse(),completed=messageResult(session.id,userMessage.id);
 return {sessionId:session.id,companyId,userId:context.user.id,userMessageId:userMessage.id,phoneNumberId:phone,...(completed?{completed}:{}),prepared:prepareAgentCommand({companyId,message,history,phoneNumberId:phone})};
});}
export function refreshAgentCommandMessage({task,context}){
 requireAgentKnowledgeAccess(context);
 requireRole(context,['admin','manager']);if(context.user.companyId!==task.companyId||context.user.id!==task.userId)throw fail('Sessão alterada durante a solicitação.',403);
 const phone=resolveAgentChannel(task.companyId,task.phoneNumberId??undefined);if(phone!==task.phoneNumberId)throw fail('O número do agente mudou durante a solicitação.',409);sessionFor(task.companyId,task.sessionId,phone);
 const history=all('SELECT role,content FROM agent_command_messages WHERE session_id=? AND id<=? ORDER BY id DESC LIMIT 20',[task.sessionId,task.userMessageId]).reverse();
 return {...task,prepared:prepareAgentCommand({companyId:task.companyId,message:task.prepared.prompt,history,phoneNumberId:phone})};
}
export function finishAgentCommandMessage({task,plan,context}){return transaction(()=>{
 requireAgentKnowledgeAccess(context);
 requireRole(context,['admin','manager']);if(context.user.companyId!==task.companyId||context.user.id!==task.userId)throw fail('Sessão não autorizada para este usuário.',403);
 const phone=resolveAgentChannel(task.companyId,task.phoneNumberId??undefined);if(phone!==task.phoneNumberId)throw fail('O número do agente mudou durante a solicitação.',409);const session=sessionFor(task.companyId,task.sessionId,phone),existing=messageResult(session.id,task.userMessageId);if(existing)return existing;
 if(task.prepared.behaviorVersion&&task.prepared.behaviorVersion!==agentBehaviorVersion(task.companyId,phone))throw fail('As instruções do agente mudaram. A resposta anterior foi descartada.',409,'AGENT_CONFIGURATION_CHANGED');
 const proposed=Array.isArray(plan.actions)?plan.actions:[],automatic=agentCommandRefinements(task.prepared.prompt,plan,task.prepared.history).filter(safeAgentRefinement);
 if(automatic.length&&get(`SELECT a.id FROM agent_action_proposals a JOIN agent_command_messages answer ON answer.id=a.message_id JOIN agent_command_sessions newer_session ON newer_session.id=a.session_id WHERE a.company_id=? AND newer_session.company_id=a.company_id AND ${agentChannelRowSql(task.companyId,phone,'newer_session')} AND a.status='applied' AND a.action_type IN('add_learning_rule','update_agent_config') AND CAST(json_extract(${metadataSql('answer')},'$.user_message_id') AS INTEGER)>? LIMIT 1`,[task.companyId,task.userMessageId]))throw fail('Uma orientação mais recente já foi aplicada neste número. Reenvie o ajuste se ainda quiser aplicá-lo.',409,'AGENT_COMMAND_SUPERSEDED');
 const actions=automatic.length?[...automatic,...proposed.filter(action=>!['add_learning_rule','update_agent_config'].includes(action.type))]:proposed;
 const scopeLabel=phone?'deste número de WhatsApp':'desta empresa';
 const reply=automatic.length?`${automatic.length===actions.length?'Regra salva e aprovada. As orientações já valem para todas as próximas conversas, respostas e envios '+scopeLabel+', respeitando as diretrizes de Conhecimento.':String(plan.reply||'')+'\n\nA orientação de funcionamento foi salva como regra aprovada e segue as diretrizes de Conhecimento; as demais ações ainda precisam da sua confirmação.'}${plan.model?.error?' O modelo não respondeu; a instrução explícita foi salva pela interpretação local.':''}`:String(plan.reply||'Não foi possível concluir a resposta. Tente novamente.');
 // Name/tone/format changes must remain execution rules after a subsequent
 // Settings save. Preserve the operator's wording independently of the UI
 // preferences and of any model paraphrase.
 const commandRule=automatic.length?addRule(task.companyId,phone,{instruction:automatic.find(action=>action.type==='add_learning_rule')?.arguments?.instruction||task.prepared.prompt,applies_to:'Todas as conversas e respostas'},context.user.id):null;
 const metadata={model:plan.model,questions:plan.questions||[],user_message_id:task.userMessageId||null,phone_number_id:phone,...(commandRule?{daily_command_rule_id:commandRule}:{})},inserted=run("INSERT INTO agent_command_messages(session_id,role,content,metadata) VALUES(?,'assistant',?,?)",[session.id,reply,JSON.stringify(metadata)]),messageId=Number(inserted.lastInsertRowid),proposals=[];
 for(const action of actions){const result=run('INSERT INTO agent_action_proposals(session_id,message_id,company_id,action_type,label,arguments,created_by) VALUES(?,?,?,?,?,?,?)',[session.id,messageId,task.companyId,action.type,String(action.label||'Ajuste do agente').slice(0,240),JSON.stringify(action.arguments||{}),context.user.id]),actionId=Number(result.lastInsertRowid);if(automatic.includes(action)){applyAction(action,task.companyId,phone,context,{communicationOnly:true});run("UPDATE agent_action_proposals SET status='applied',applied_by=?,applied_at=? WHERE id=?",[context.user.id,now(),actionId]);}proposals.push({...get('SELECT * FROM agent_action_proposals WHERE id=?',[actionId]),arguments:action.arguments});}
 const first=get("SELECT content FROM agent_command_messages WHERE session_id=? AND role='user' ORDER BY id LIMIT 1",[session.id])?.content;
 if(session.title==='Nova sessão'&&first)run('UPDATE agent_command_sessions SET title=?,updated_at=? WHERE id=?',[first.slice(0,58),now(),session.id]);else run('UPDATE agent_command_sessions SET updated_at=? WHERE id=?',[now(),session.id]);
 return {message:{id:messageId,session_id:session.id,role:'assistant',content:reply,metadata},actions:proposals};
});}

export async function agentWorkspaceApi(request,response,url,body,context,dependencies={}){
 requireAgentKnowledgeAccess(context);
 const method=request.method,path=url.pathname,companyId=context.user.companyId;
 if(method==='GET'&&path==='/api/agent/channels')return agentChannelCatalog(companyId,requestedAgentChannel(url,body));
 const phone=requestAgentChannel(companyId,url,body),row=alias=>agentChannelRowSql(companyId,phone,alias);
 if(path==='/api/agent/config'){
  if(method==='PUT'){requireRole(context,['admin','manager']);return transaction(()=>saveConfig(companyId,phone,body));}
  if(method==='GET'){const config=companyAgentConfig(companyId,phone);return {...config,phone_number_id:phone,behavior:readAgentSettingsBehavior(companyId,phone),effective_behavior:readAgentBehavior(companyId,phone),instruction_hierarchy:agentInstructionHierarchy,handoff_rules:asJson(config.handoff_rules,[]),followup_rules:asJson(config.followup_rules,{}),business_hours:asJson(config.business_hours,{}),model_status:agentModelStatus(),automation_status:dependencies.automationStatus?.(companyId)||{},whatsapp_status:whatsappDeliveryStatus(companyId,phone),followup_templates:approvedTemplates(companyId).filter(item=>item.source==='meta')};}
 }
 if(path==='/api/agent/command/sessions'){
  if(method==='GET')return all(`SELECT s.*,(SELECT content FROM agent_command_messages m WHERE m.session_id=s.id ORDER BY m.id DESC LIMIT 1) AS last_message,(SELECT COUNT(*) FROM agent_action_proposals a WHERE a.session_id=s.id AND a.status='pending') AS pending_actions FROM agent_command_sessions s WHERE s.company_id=? AND ${row('s')} ORDER BY s.updated_at DESC,s.id DESC LIMIT 40`,[companyId]);
  if(method==='POST'){requireRole(context,['admin','manager']);const title=String(body?.title||'Nova sessão').trim().slice(0,100)||'Nova sessão',created=run('INSERT INTO agent_command_sessions(company_id,phone_number_id,title,created_by) VALUES(?,?,?,?)',[companyId,agentChannelStorageId(companyId,phone),title,context.user.id]);return sessionFor(companyId,Number(created.lastInsertRowid),phone);}
 }
 let match=path.match(/^\/api\/agent\/command\/sessions\/(\d+)$/);
 if(method==='GET'&&match){const session=sessionFor(companyId,match[1],phone);return {...session,messages:all('SELECT * FROM agent_command_messages WHERE session_id=? ORDER BY id',[session.id]).map(m=>({...m,metadata:asJson(m.metadata,{})})),actions:all('SELECT * FROM agent_action_proposals WHERE session_id=? ORDER BY id',[session.id]).map(a=>({...a,arguments:asJson(a.arguments,{})}))};}
 match=path.match(/^\/api\/agent\/command\/sessions\/(\d+)\/messages$/);
 if(method==='POST'&&match){const task=beginAgentCommandMessage({sessionId:match[1],content:body?.content,phoneNumberId:phone,clientRequestId:body?.client_request_id,context});if(task.completed)return task.completed;return finishAgentCommandMessage({task,plan:await completeAgentCommand(task.prepared),context});}
 match=path.match(/^\/api\/agent\/command\/actions\/(\d+)\/(apply|reject)$/);
 if(method==='POST'&&match){requireRole(context,['admin','manager']);const action=get(`SELECT a.* FROM agent_action_proposals a JOIN agent_command_sessions s ON s.id=a.session_id WHERE a.id=? AND a.company_id=? AND s.company_id=a.company_id AND ${row('s')}`,[id(match[1]),companyId]);if(!action)throw fail('Ação não encontrada neste número.',404);if(action.status!=='pending')throw fail('Esta ação já foi revisada.',409);if(match[2]==='reject'){run("UPDATE agent_action_proposals SET status='rejected',applied_by=?,applied_at=? WHERE id=?",[context.user.id,now(),action.id]);return {status:'rejected'};}return transaction(()=>{applyAction({type:action.action_type,arguments:asJson(action.arguments,{})},companyId,phone,context,dependencies);run("UPDATE agent_action_proposals SET status='applied',applied_by=?,applied_at=? WHERE id=?",[context.user.id,now(),action.id]);return {status:'applied',action_type:action.action_type};});}
 if(method==='GET'&&path==='/api/agent/learning')return all(`SELECT r.*,u.name AS created_by_name,a.name AS approved_by_name FROM agent_learning_rules r LEFT JOIN users u ON u.id=r.created_by LEFT JOIN users a ON a.id=r.approved_by WHERE r.company_id=? AND ${row('r')} ORDER BY CASE r.status WHEN 'proposed' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,r.updated_at DESC,r.id DESC`,[companyId]);
 if(method==='POST'&&path==='/api/agent/preview'){const result=await previewAgentResponse({companyId,question:body?.question,phoneNumberId:phone});requireAgentKnowledgeAccess(context);return result;}
 if(method==='POST'&&path==='/api/agent/learning'){
  requireRole(context,['admin','manager']);const instruction=agentCommandText(body?.instruction);if(!instruction)throw fail('Explique o que o agente deve aprender.');
  const source=body?.source_message_id?id(body.source_message_id):null;
  if(source&&!get(`SELECT 1 FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE m.id=? AND ct.company_id=? AND ${messageAgentPhoneSql(companyId)}=?`,[source,companyId,phone||'']))throw fail('Mensagem de origem inválida para este número.');
  const approved=body?.approve!==false,created=run('INSERT INTO agent_learning_rules(company_id,phone_number_id,instruction,applies_to,example_question,original_response,corrected_response,source_type,source_message_id,status,created_by,approved_by,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[companyId,agentChannelStorageId(companyId,phone),instruction,String(body.applies_to||'Toda a jornada comercial').trim().slice(0,160),String(body.example_question||'').slice(0,4000)||null,String(body.original_response||'').slice(0,4000)||null,String(body.corrected_response||'').slice(0,4000)||null,['preview','conversation'].includes(body.source_type)?body.source_type:'manual',source,approved?'approved':'proposed',context.user.id,approved?context.user.id:null,now()]);return get('SELECT * FROM agent_learning_rules WHERE id=?',[Number(created.lastInsertRowid)]);
 }
 match=path.match(/^\/api\/agent\/learning\/(\d+)$/);
 if(['PATCH','DELETE'].includes(method)&&match){requireRole(context,['admin','manager']);const rule=get(`SELECT r.id,r.instruction FROM agent_learning_rules r WHERE r.id=? AND r.company_id=? AND ${row('r')}`,[id(match[1]),companyId]);if(!rule)throw fail('Instrução não encontrada neste número.',404);if(method==='DELETE')return transaction(()=>{suppressHistoricalAgentInstruction(companyId,phone,rule.instruction);run('DELETE FROM agent_learning_rules WHERE id=?',[rule.id]);return {deleted:true};});if(!['approved','rejected','proposed'].includes(body?.status))throw fail('Status inválido.');run('UPDATE agent_learning_rules SET status=?,approved_by=?,updated_at=? WHERE id=?',[body.status,body.status==='approved'?context.user.id:null,now(),rule.id]);return get('SELECT * FROM agent_learning_rules WHERE id=?',[rule.id]);}
 if(method==='GET'&&path==='/api/agent/workspace'){
  const read=endpoint=>agentWorkspaceApi(request,response,new URL(endpoint,url),{},context,dependencies),suffix=phone?'?phone_number_id='+encodeURIComponent(phone):'',config=await read('/api/agent/config'+suffix),sessions=await read('/api/agent/command/sessions'+suffix),requested=url.searchParams.get('session_id'),selected=sessions.find(s=>String(s.id)===requested)?.id||sessions[0]?.id,session=selected?await read('/api/agent/command/sessions/'+selected+suffix):null,learning=await read('/api/agent/learning'+suffix);return {config,sessions,session,learning,...agentChannelCatalog(companyId,phone)};
 }
 throw fail('Opção do agente não encontrada.',404);
}
