import {canAccessAgentKnowledge} from './agent-knowledge-access-policy.js';
import {agentChannelPath,createAgentChannelSelection,agentChannelPicker,ensureAgentChannelStyles} from './agent-channel-selection.js';
import {bindAgentComposer} from './agent-composer.js';
import {linkifyMessageText} from './message-links.js';
import {agentBehaviorFormValue,agentBehaviorFields,readAgentBehaviorFields,bindAgentBehaviorFields,behaviorOptions} from './agent-behavior-form.js';
// Loaded only when this workspace is requested. Application dependencies stay explicit.
const agentIsActive=config=>config.enabled!==0&&config.enabled!==false&&Number(config.autonomy_level??2)!==0;
const behaviorLabels={tone:'Tom de voz',humanization:'Humanização',message_length:'Tamanho das mensagens',message_splitting:'Fracionamento',emojis:'Uso de emojis',proactivity:'Proatividade',questions:'Perguntas por mensagem',audio:'Envio de áudio',identity:'Identificação como IA'};
const argumentLabels={name:'Nome',objective:'Objetivo',tone:'Tom de voz',instruction:'Orientação',applies_to:'Aplicação',example_question:'Exemplo de pergunta',corrected_response:'Resposta de referência',title:'Título',category:'Contexto',content:'Conteúdo',description:'Descrição',due_at:'Prazo',task_type:'Tipo de tarefa'};
const textValue=value=>typeof value==='string'||typeof value==='number'?String(value):'';
export function agentCommandActionDetails(argumentsValue={}){
 const args=argumentsValue&&typeof argumentsValue==='object'?argumentsValue:{},parts=[];
 const add=(label,value)=>{const text=textValue(value);if(text)parts.push(`${label}: ${text}`);};
 const b=args.behavior&&typeof args.behavior==='object'?args.behavior:null;
 for(const[key,label]of Object.entries(argumentLabels))if(!(key==='tone'&&b?.tone))add(label,args[key]);
 if(!b)return parts.join(' · ');
 for(const[key,label]of Object.entries(behaviorLabels)){if(key==='message_splitting'&&b.formatting?.blank_lines&&b[key]==='single')continue;const selected=behaviorOptions[key]?.find(([value])=>value===b[key]);if(selected)add(label,selected[1]);}
 if(Number.isFinite(b.grouping_seconds))add('Espera para agrupar mensagens',`${b.grouping_seconds} s`);
 const response=b.response_time;
 if(response?.mode==='immediate')add('Tempo de resposta','imediato');
 else if(response?.mode==='fixed')add('Tempo de resposta',Number.isFinite(response.fixed_seconds)?`intervalo fixo de ${response.fixed_seconds} s`:'intervalo fixo');
 else if(response?.mode==='variable')add('Tempo de resposta',Number.isFinite(response.min_seconds)&&Number.isFinite(response.max_seconds)?`entre ${response.min_seconds} e ${response.max_seconds} s`:'intervalo variável');
 for(const[key,label]of Object.entries({bold:'Usar negrito',lists:'Usar listas',paragraphs:'Separar parágrafos',line_breaks:'Usar quebras de linha'}))if(typeof b.formatting?.[key]==='boolean')add(label,b.formatting[key]?'sim':'não');
 if(b.formatting?.blank_lines)add('Parágrafos','separados por uma linha em branco na mesma resposta');
 const personal=b.personalization,nameFrequency={never:'nunca',opening:'somente na abertura',occasionally:'ocasionalmente',often:'frequentemente'};
 if(nameFrequency[personal?.name_frequency])add('Uso do nome do cliente',nameFrequency[personal.name_frequency]);
 if(typeof personal?.adapt_language==='boolean')add('Adaptar linguagem',personal.adapt_language?'sim':'não');
 const hours=b.operating_hours;
 if(hours?.mode==='always')add('Horário de funcionamento','24 horas');
 else if(hours?.mode==='scheduled'){
  const days=['dom','seg','ter','qua','qui','sex','sáb'],weekdays=Array.isArray(hours.weekdays)?hours.weekdays.filter(day=>Number.isInteger(day)&&day>=0&&day<7).map(day=>days[day]).join(', '):'';
  const intervals=Array.isArray(hours.intervals)?hours.intervals.filter(item=>typeof item?.start==='string'&&typeof item?.end==='string').map(item=>`${item.start}–${item.end}`).join(', '):'';
  add('Horário de funcionamento',[weekdays,intervals,hours.timezone==='America/Sao_Paulo'?'horário de Brasília':textValue(hours.timezone)].filter(Boolean).join(' · ')||'períodos específicos');
 }
 const human=b.human_intervention,reactivation={manual:'somente manualmente',after_pause:'após o tempo de pausa',new_message:'na próxima mensagem após a pausa'};
 if(typeof human?.auto_pause==='boolean')add('Pausar quando uma pessoa assumir',human.auto_pause?'sim':'não');
 if(Number.isFinite(human?.pause_minutes))add('Tempo de pausa',`${human.pause_minutes} min`);
 if(reactivation[human?.reactivation])add('Reativar agente',reactivation[human.reactivation]);
 return parts.join(' · ');
}
export function createAgentWorkspace(runtime){
 const {state,api,bindViewLinks,document,escapeHtml,icon,initials,relativeTime,scopedPreference,setLoading,setPageHeading,toast,updateAgentNavigation}=runtime;
function workspaceStyles(){if(!document.head||document.getElementById?.('agent-workspace-style'))return;const link=document.createElement('link');link.id='agent-workspace-style';link.rel='stylesheet';link.href='/assets/agent-workspace.css?v=20261201.1';document.head.append(link);}
const selection=createAgentChannelSelection({state,scopedPreference,storage:document.defaultView?.localStorage});
let agentRenderVersion=0,composerBinding=null;
function channelContext(base,snapshot=selection.snapshot()){const authorization=runtime.channelConfirmation?.context('agent');const isCurrent=()=>base.isCurrent()&&selection.matches(snapshot)&&(!runtime.channelConfirmation||runtime.channelConfirmation.matches(authorization));const stale=()=>Object.assign(new Error('O número ou a visualização foi alterado.'),{staleRequest:true});return {...base,phoneNumberId:snapshot.phone,channelSnapshot:snapshot,isCurrent,sendCommand:async(path,options)=>{if(!isCurrent())throw stale();return base.api(agentChannelPath(path,snapshot.phone),options);},api:async(path,options)=>{if(!isCurrent())throw stale();const result=await base.api(agentChannelPath(path,snapshot.phone),options);if(!isCurrent())throw stale();return result;}};}
let settingsDraft=null,settingsDraftScope=null;const settingsDrafts=new Map();
async function renderAgent({initialRead,initialPhoneNumberId=null}={}) {
  const baseContext=runtime.captureContext('agent');if(!baseContext.isCurrent())return;
  if(runtime.channelConfirmation&&!runtime.channelConfirmation.context('agent')){composerBinding?.dispose();composerBinding=null;if(!await runtime.confirmChannel?.()||!baseContext.isCurrent())return;initialRead=null;}
  composerBinding?.dispose();composerBinding=null;workspaceStyles();ensureAgentChannelStyles(document);
  const requestedPhone=selection.current(),requestSnapshot=selection.snapshot();
  let context=channelContext(baseContext,requestSnapshot),{api,toast}=context;
  const version=++agentRenderVersion,scope=scopedPreference('agent-load');
  const host=document.querySelector('#view-agent');setLoading('#view-agent');
  try{
  const query = new URLSearchParams();
  if (state.agentCommandSessionId) query.set('session_id', state.agentCommandSessionId);
  let result;
  try{result=initialRead&&initialPhoneNumberId===requestedPhone?await initialRead:{value:await api(`/api/agent/workspace?${query}`,{fresh:true})};}catch(error){result={error};}
  if(result.error?.status===404&&context.isCurrent()){const catalog=await baseContext.api('/api/agent/channels',{fresh:true});if(!context.isCurrent())return;selection.catalog(catalog);if(selection.current()!==requestedPhone)return renderAgent();}
  if(result.error)throw result.error;
  const workspace=result.value;
  if(version!==agentRenderVersion||scope!==scopedPreference('agent-load')||!context.isCurrent())return;
  selection.catalog(workspace);context=channelContext(baseContext);({api,toast}=context);
  if(runtime.channelConfirmation&&!runtime.channelConfirmation.context('agent'))return renderAgent();
  if(workspace.config?.phone_number_id!=null&&String(workspace.config.phone_number_id)!==selection.current())throw new Error('A configuração recebida pertence a outro número. Atualize a página.');
  if(version!==agentRenderVersion||scope!==scopedPreference('agent-load')||state.view!=='agent'||!context.isCurrent())return;
  state.agentConfig = workspace.config;
  state.agentCommandSessions = workspace.sessions;
  state.agentLearning = workspace.learning;
  const config = state.agentConfig,agentActive=agentIsActive(config),toneLabel=behaviorOptions.tone.find(([value])=>value===config.behavior?.tone)?.[1]||config.tone;
  const modelStatus=config.model_status||{configured:false,provider:'Motor local',model:null};
  if(state.agentCommandSessionId&&!state.agentCommandSessions.some(item=>Number(item.id)===Number(state.agentCommandSessionId)))state.agentCommandSessionId=null;
  state.agentCommandSessionId=state.agentCommandSessionId||state.agentCommandSessions[0]?.id||null;selection.session(state.agentCommandSessionId);
  const session = workspace.session;
  updateAgentNavigation(config); if (state.view === 'agent') setPageHeading('agent',`Agente ${config.name}`);
  const actionsByMessage=new Map();for(const action of session?.actions||[]){const list=actionsByMessage.get(Number(action.message_id))||[];list.push(action);actionsByMessage.set(Number(action.message_id),list);}
  const latestModel=[...(session?.messages||[])].reverse().map(message=>message.metadata?.model).find(Boolean)||null;
  const modelMessage=latestModel?.error?'Modelo indisponível · contingência local ativa':latestModel?.live?`Modelo real ativo · ${latestModel.provider} · ${latestModel.model}`:modelStatus.configured?`Modelo pronto · ${modelStatus.provider} · ${modelStatus.model}`:'Motor local de contingência';
  const modelHealthy=!latestModel?.error;
  const messages=(session?.messages||[]).map(message=>{const model=message.metadata?.model;const questions=Array.isArray(message.metadata?.questions)?message.metadata.questions:[];return `<article class="agent-command-message ${message.role}"><span class="agent-command-avatar">${message.role==='assistant'?icon('spark'):initials(state.user?.name)}</span><div><header><strong>${message.role==='assistant'?escapeHtml(config.name):escapeHtml(state.user?.name||'Você')}</strong><time>${relativeTime(message.created_at)}</time></header><p>${linkifyMessageText(({ '[unsupported]':'Mensagem em formato ainda não disponível', '[image]':'Imagem recebida', '[sticker]':'Figurinha recebida' })[message.content] || message.content)}</p>${message.role==='assistant'&&model?`<small class="agent-message-model ${model.error?'error':''}">${model.error?`${icon('info')} Resposta local: o modelo real não respondeu.`:`${icon('spark')} ${escapeHtml(model.provider)} · ${escapeHtml(model.model||'modelo real')}`}</small>`:''}${questions.length?`<div class="agent-followup-questions">${questions.map(question=>`<button type="button" data-agent-suggestion="${escapeHtml(question)}">${escapeHtml(question)}</button>`).join('')}</div>`:''}${(actionsByMessage.get(Number(message.id))||[]).map(agentCommandActionCard).join('')}</div></article>`;}).join('');
  document.querySelector('#view-agent').innerHTML=`<div class="agent-command-shell agent-workspace-shell">
    <aside class="agent-session-sidebar agent-workspace-sidebar">${agentChannelPicker(selection.channels(),selection.current())}<section class="agent-power-control" aria-label="Atendimento por IA"><strong>Atendimento por IA</strong><p>${!agentActive?'A IA está desativada. O atendimento manual continua disponível.':'A IA atende conforme as configurações deste número e o modo de cada conversa.'}</p><button type="button" class="${!agentActive?'primary-button':'ghost-button'}" id="toggle-agent-power" aria-label="${!agentActive?'Ativar':'Desativar'} Agente de IA" role="switch" aria-checked="${agentActive}" ${['admin','manager'].includes(state.user.role)?'':'disabled'}>${!agentActive?'Ativar':'Desativar'} Agente de IA</button></section><section class="agent-command-context agent-workspace-context" aria-label="Configuração do agente do WhatsApp"><details class="agent-workspace-profile" ${document.defaultView?.matchMedia?.('(max-width:760px)')?.matches?'':'open'}><summary>Perfil e acompanhamento</summary><dl><dt>Objetivo</dt><dd>${escapeHtml(config.objective)}</dd><dt>Tom</dt><dd>${escapeHtml(toneLabel)}</dd><dt>WhatsApp</dt><dd>${config.whatsapp_status?.simulated?'Simulação de desenvolvimento':config.whatsapp_status?.configured?'Número configurado':'Conecte um número para enviar'}</dd><dt>Acompanhamentos</dt><dd>${config.automation_status?.healthy?'Executor ativo':'Executor sem confirmação recente'}</dd><dt>Última execução</dt><dd>${config.automation_status?.last_run_at?new Date(config.automation_status.last_run_at).toLocaleString('pt-BR'):'Ainda não executado'}</dd><dt>Playbook vivo</dt><dd>${state.agentLearning.filter(item=>item.status==='approved').length} comandos ativos</dd></dl></details><button class="ghost-button" data-view-link="knowledge">Abrir conhecimento →</button><button type="button" class="ghost-button" id="open-agent-settings" ${['admin','manager'].includes(state.user.role)?'':'disabled'}>${icon('settings')} Configurações do Agente</button><p class="agent-command-note">Conhecimento define as regras gerais. Os pedidos de funcionamento deste chat passam a valer como regras neste número. Ações que alteram registros ou acessos pedem confirmação.</p></section></aside>
    <section class="agent-command-chat"><header><div><span class="agent-command-orb">${icon('spark')}</span><div><strong>${escapeHtml(session?.title||'Laboratório do agente')}</strong><small>${escapeHtml(modelMessage)}</small></div></div><div class="agent-workspace-chat-actions"><span class="agent-live ${modelHealthy?'':'warning'}"><i></i>${modelHealthy?'Agente disponível':'Usando contingência'}</span></div></header><div class="agent-command-messages" id="agent-command-messages">${messages||`<div class="agent-command-welcome"><span>${icon('spark')}</span><h2>Olá, ${escapeHtml((state.user?.name||'').split(' ')[0]||'Daniel')}</h2><p>Converse com o agente para testar respostas e definir instruções para este número. Suas orientações de funcionamento são salvas como regras para os próximos atendimentos e envios deste número, respeitando Conhecimento.</p><div><button data-agent-suggestion="Sempre termine respostas comerciais com uma pergunta que avance a conversa.">Ensinar uma regra</button><button data-agent-suggestion="Quero mudar o tom de voz para consultivo, humano e objetivo.">Ajustar o tom</button><button data-agent-suggestion="Adicione ao conhecimento as informações que vou enviar a seguir.">Adicionar conhecimento</button><button data-agent-suggestion="Crie uma tarefa para revisar o playbook amanhã às 10h.">Criar tarefa</button></div></div>`}</div><form class="agent-command-composer" id="agent-command-form"><textarea name="content" rows="1" placeholder="Dê um comando, teste uma resposta ou peça uma alteração…" aria-label="Mensagem para o agente" required>${escapeHtml(selection.draft())}</textarea><p class="agent-composer-status" data-agent-composer-status role="status" aria-live="polite"></p><div><span>${icon('info')} Enter envia · Shift + Enter cria uma linha</span><div class="agent-composer-actions"><label class="agent-audio-file-button" title="Transcrever arquivo de áudio">${icon('paperclip')}<input type="file" accept="audio/*" data-agent-audio-file aria-label="Transcrever arquivo de áudio"></label><button type="button" data-agent-voice-cancel hidden aria-label="Cancelar áudio">${icon('close')}</button><button type="button" data-agent-voice aria-label="Gravar áudio" title="Gravar e transcrever áudio">${icon('mic')}</button><button type="submit" class="agent-command-send" aria-label="Enviar">${icon('arrow')}</button></div></div></form></section>

  </div>`;
  bindViewLinks();bindAgentCommand({...context,isCurrent:()=>version===agentRenderVersion&&context.isCurrent()&&state.view==='agent'});
  }finally{if(version===agentRenderVersion&&scope===scopedPreference('agent-load')&&state.view==='agent'&&context.isCurrent())host?.classList?.remove('is-loading');}
}

function agentCommandActionCard(action){const labels={update_agent_config:'Comportamento',add_learning_rule:'Playbook vivo',add_knowledge:'Conhecimento',create_task:'Tarefa'};const details=agentCommandActionDetails(action.arguments);return `<section class="agent-action-card ${action.status}"><header><span>${icon(action.action_type==='create_task'?'calendar':action.action_type==='add_knowledge'?'book':'sliders')} ${labels[action.action_type]||'Ação proposta'}</span><em>${action.status==='pending'?'Aguardando confirmação':action.status==='applied'?'Aplicada':'Recusada'}</em></header><strong>${escapeHtml(action.label)}</strong><p>${escapeHtml(details)}</p>${action.status==='pending'?`<footer><button class="ghost-button" data-agent-action-reject="${action.id}">Descartar</button><button class="primary-button" data-agent-action-apply="${action.id}">Aplicar alteração</button></footer>`:''}</section>`;}

function bindAgentCommand(context){
  const {api,toast}=context;
  document.querySelector('[data-agent-channel]')?.addEventListener('change',async event=>{if(!context.isCurrent())return;const requestedPhone=event.currentTarget.value;selection.draft(document.querySelector('#agent-command-form')?.elements?.content?.value||'');selection.session(state.agentCommandSessionId);settingsDraft=null;settingsDraftScope=null;try{if(runtime.channelConfirmation){composerBinding?.dispose();composerBinding=null;document.querySelectorAll('.agent-settings-dialog').forEach(dialog=>dialog.close());if(!await runtime.confirmChannel?.(requestedPhone))return;}else selection.select(requestedPhone);await renderAgent();}catch(error){if(runtime.captureContext('agent').isCurrent())runtime.toast('Não foi possível abrir o agente',error.message,'error');}});
  document.querySelector('#toggle-agent-power')?.addEventListener('click',async event=>{
    if(!context.isCurrent())return;const button=event.currentTarget;button.disabled=true;
    const enabled=!agentIsActive(state.agentConfig);
    try{
      await api('/api/agent/config',{method:'PUT',body:{enabled}});if(!context.isCurrent())return;
      toast(enabled?'Agente ligado':'Agente desligado',enabled?'A IA seguirá as regras de atendimento configuradas.':'As respostas da IA e os acompanhamentos automáticos estão desativados.');
      await renderAgent();
    }catch(error){if(context.isCurrent()){button.disabled=false;toast('Não foi possível alterar o agente',error.message,'error');}}
  });
  document.querySelector('#open-agent-settings')?.addEventListener('click',()=>openAgentSettings(context));
  document.querySelectorAll('[data-agent-suggestion]').forEach(button=>button.addEventListener('click',()=>{if(!context.isCurrent())return;const textarea=document.querySelector('#agent-command-form textarea');if(!textarea||textarea.disabled)return;textarea.value=button.dataset.agentSuggestion;textarea.focus();}));
  const commandForm=document.querySelector('#agent-command-form');
  if(commandForm){
   const textarea=commandForm.elements.content;let busy=false,pendingRequest=selection.request();
   composerBinding=bindAgentComposer({form:commandForm,api,isCurrent:context.isCurrent,phoneNumberId:context.phoneNumberId,sessionId:state.agentCommandSessionId,onDraft:text=>{if(context.isCurrent())selection.draft(text);},onError:message=>{if(context.isCurrent())toast('Áudio não transcrito',message,'error');},environment:document.defaultView||globalThis});
   commandForm.addEventListener('submit',async event=>{
    event.preventDefault();if(!context.isCurrent()||busy)return;const content=textarea.value.trim();if(!content||composerBinding?.isRecording())return;
    const binding=composerBinding,button=commandForm.querySelector('[type="submit"]')||commandForm.querySelector('button');busy=true;button.disabled=true;textarea.disabled=true;binding?.setBusy(true);selection.draft(content);
    if(!pendingRequest||pendingRequest.content!==content)pendingRequest={content,id:globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random()}`};selection.request(pendingRequest);
    const host=document.querySelector('#agent-command-messages');let pending;
    if(host?.insertAdjacentHTML){host.querySelector('.agent-command-welcome')?.remove();host.insertAdjacentHTML('beforeend',`<div class="agent-command-pending"><article class="agent-command-message user"><span class="agent-command-avatar">${initials(state.user?.name)}</span><div><header><strong>${escapeHtml(state.user?.name||'Você')}</strong><time>agora</time></header><p>${linkifyMessageText(content)}</p></div></article><article class="agent-command-message assistant"><span class="agent-command-avatar">${icon('spark')}</span><div><p class="agent-thinking" role="status"><i></i><i></i><i></i><span>O agente está preparando a resposta…</span></p></div></article></div>`);pending=host.lastElementChild;host.scrollTop=host.scrollHeight;}
    try{
     let sessionId=state.agentCommandSessionId;
     if(!sessionId){const session=await api('/api/agent/command/sessions',{method:'POST',body:{}});if(!context.isCurrent())return;if(!Number.isSafeInteger(Number(session?.id))||Number(session.id)<1)throw new Error('Não foi possível iniciar a conversa.');sessionId=Number(session.id);selection.session(sessionId);}
     selection.draft('');textarea.value='';
     await context.sendCommand(`/api/agent/command/sessions/${sessionId}/messages`,{method:'POST',body:{content,client_request_id:pendingRequest.id},headers:{'Idempotency-Key':pendingRequest.id},timeoutMs:90_000});
     selection.finishRequest(context.channelSnapshot,pendingRequest.id);
     if(!context.isCurrent())return;pendingRequest=null;await renderAgent();
     (document.defaultView?.requestAnimationFrame||globalThis.requestAnimationFrame||((fn)=>fn()))(()=>{if(state.view!=='agent')return;const messages=document.querySelector('#agent-command-messages');if(messages)messages.scrollTop=messages.scrollHeight;document.querySelector('#agent-command-form')?.elements?.content?.focus?.({preventScroll:true});});
    }catch(error){if(context.isCurrent()){pending?.remove();if(!textarea.value)textarea.value=content;selection.draft(textarea.value);toast('Não foi possível enviar',error.message,'error');textarea.disabled=false;button.disabled=false;binding?.setBusy(false);textarea.focus?.();}}
    finally{busy=false;}
   });
  }
  document.querySelectorAll('[data-agent-action-apply]').forEach(button=>button.addEventListener('click',async()=>{if(!context.isCurrent()||button.disabled)return;button.disabled=true;try{await api(`/api/agent/command/actions/${button.dataset.agentActionApply}/apply`,{method:'POST',body:{}});if(!context.isCurrent())return;toast('Alteração aplicada','O agente do WhatsApp já recebeu esta atualização.');await renderAgent();}catch(error){if(context.isCurrent()){toast('Não foi possível aplicar',error.message,'error');button.disabled=false;}}}));
  document.querySelectorAll('[data-agent-action-reject]').forEach(button=>button.addEventListener('click',async()=>{if(!context.isCurrent()||button.disabled)return;button.disabled=true;try{await api(`/api/agent/command/actions/${button.dataset.agentActionReject}/reject`,{method:'POST',body:{}});if(context.isCurrent())await renderAgent();}catch(error){if(context.isCurrent()){button.disabled=false;toast('Não foi possível descartar',error.message,'error');}}}));
}

function openAgentSettings(context){
 if(!context.isCurrent()||!canAccessAgentKnowledge(state.user,'agent'))return;
 const config=state.agentConfig,scope=scopedPreference('agent-settings')+':'+(context.phoneNumberId||'legacy');
 if(settingsDraftScope!==scope){settingsDraftScope=scope;settingsDraft=settingsDrafts.get(scope)||null;}
 const value=settingsDraft||{name:config.name,objective:config.objective,behavior:agentBehaviorFormValue(config)};
 const dialog=document.createElement('dialog');dialog.className='task-types-dialog agent-settings-dialog';dialog.tabIndex=-1;
 dialog.innerHTML=`<header><div><small>Agente deste número</small><h2>Configurações do Agente</h2></div><button type="button" data-close aria-label="Fechar configurações do agente">×</button></header><p>Personalize o funcionamento do agente deste número. As regras gerais ficam em Conhecimento e os ajustes do dia a dia são definidos no chat.</p><form id="agent-settings-form"><fieldset class="agent-behavior-section"><legend>Perfil do agente</legend><div class="agent-settings-fields"><label>Nome<input name="name" value="${escapeHtml(value.name)}" required maxlength="500" autocomplete="off"></label><label class="agent-settings-wide">Objetivo<textarea name="objective" rows="3" required maxlength="2000">${escapeHtml(value.objective)}</textarea></label></div></fieldset>${agentBehaviorFields(value.behavior)}<p data-settings-error role="alert" hidden></p><footer><button type="button" class="ghost-button" data-close>Fechar</button><button type="submit" class="primary-button">Salvar configuração</button></footer></form>`;
 document.body.append(dialog);dialog.showModal();const form=dialog.querySelector('form'),error=dialog.querySelector('[data-settings-error]');let busy=false;
 const current=()=>context.isCurrent()&&settingsDraftScope===scope;
 const behaviorBinding=bindAgentBehaviorFields(form);
 const remember=()=>{if(!current()||busy)return false;settingsDraft={name:form.elements.name.value,objective:form.elements.objective.value,behavior:readAgentBehaviorFields(form,value.behavior)};settingsDrafts.set(scope,settingsDraft);return true;};
 form.addEventListener('input',remember);form.addEventListener('change',remember);
 const close=()=>{if(!current()){dialog.close();return;}if(!busy){remember();dialog.close();}};dialog.querySelectorAll('[data-close]').forEach(button=>button.onclick=close);dialog.oncancel=event=>{event.preventDefault();close();};dialog.onclose=()=>dialog.remove();
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy)return;if(!current()){dialog.close();return;}if(!remember())return;
  const data={name:settingsDraft.name,objective:settingsDraft.objective,tone:behaviorOptions.tone.find(([key])=>key===settingsDraft.behavior.tone)?.[1]||'Acolhedor',behavior:structuredClone(settingsDraft.behavior)};
  busy=true;error.hidden=true;dialog.querySelectorAll('input,select,textarea,button').forEach(control=>control.disabled=true);
  try{await context.api('/api/agent/config',{method:'PUT',body:data});if(!current()){dialog.close();return;}settingsDraft=null;settingsDrafts.delete(scope);dialog.close();context.toast('Configuração salva','As próximas respostas deste número usarão estas configurações.');await renderAgent();}
  catch(problem){if(current()){error.textContent=problem.message;error.hidden=false;}else dialog.close();}
  finally{busy=false;dialog.querySelectorAll('input,select,textarea,button').forEach(control=>control.disabled=false);behaviorBinding.update();}
 });
}

function autonomyLabel(level) { return ['Desativado', 'Copiloto', 'Autonomia segura', 'Autonomia elevada'][Number(level)] || 'Autonomia segura'; }
function runItem(run) { return `<article class="run-item"><div class="run-top"><span class="run-status ${run.status}"></span><strong>${escapeHtml(run.contact_name)}</strong><span class="status-badge">${escapeHtml(run.intent || 'análise')}</span><time>${relativeTime(run.created_at)}</time></div><p>${escapeHtml(run.reasoning_summary || 'Processamento concluído.')}</p><div class="run-tools">${run.tools || 0} ferramentas · ${escapeHtml(run.tool_names || 'nenhuma ação')}</div></article>`; }
function learningRuleItem(rule){return `<article class="learning-rule ${rule.status}"><div><span>${escapeHtml(rule.applies_to)}</span><em>${rule.status==='approved'?'Ativa':rule.status==='proposed'?'Aguardando aprovação':'Rejeitada'}</em></div><strong>${escapeHtml(rule.instruction)}</strong>${rule.corrected_response?`<p>Exemplo: ${escapeHtml(rule.corrected_response)}</p>`:''}<footer><small>${escapeHtml(({conversation:'Correção em conversa',preview:'Teste no laboratório',manual:'Instrução manual'})[rule.source_type]||rule.source_type)} · ${relativeTime(rule.updated_at)}</small><button type="button" data-delete-learning="${rule.id}" title="Remover instrução">${icon('trash')}</button></footer></article>`;}

function bindAgentForm() {
  const form = document.querySelector('#agent-form'); const range = form.elements.autonomy_level;
  const fields=document.querySelector('#agent-fields'); const edit=document.querySelector('#edit-agent-config'); const save=document.querySelector('.agent-save'); edit.addEventListener('click',()=>{const editing=fields.disabled;fields.disabled=!editing;save.hidden=!editing;edit.textContent=editing?'Cancelar':'Editar';});
  range.addEventListener('input', () => { document.querySelector('#autonomy-label').textContent = autonomyLabel(range.value); document.querySelectorAll('.autonomy-step').forEach((step, i) => step.classList.toggle('active', i <= Number(range.value))); });
  form.addEventListener('submit', async event => { event.preventDefault(); const data = Object.fromEntries(new FormData(form)); data.autonomy_level = Number(data.autonomy_level); await api('/api/agent/config', { method: 'PUT', body: data }); document.querySelector('#agent-nav-name').textContent=`Agente ${data.name}`; setPageHeading('agent',`Agente ${data.name}`); fields.disabled=true;save.hidden=true;edit.textContent='Editar';toast('Configuração guardada', `${data.name} usará estas regras nas próximas conversas.`); });
}

function bindAgentLearning(){
  let lastPreview=null;const previewForm=document.querySelector('#agent-preview-form');const feedbackForm=document.querySelector('#preview-learning-form');const result=document.querySelector('#agent-preview-result');
  document.querySelector('#generate-test-question').addEventListener('click',()=>{const samples=['O valor ficou acima do que eu esperava. Por que vale a pena?','Preciso pensar e falar com meu sócio antes de decidir.','Já uso outra solução. O que vocês fazem de diferente?','Quero entender como funciona o acompanhamento depois da contratação.'];previewForm.elements.question.value=samples[Math.floor(Math.random()*samples.length)];previewForm.elements.question.focus();});
  previewForm.addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('[type=submit]');button.disabled=true;try{lastPreview=await api('/api/agent/preview',{method:'POST',body:{question:event.currentTarget.elements.question.value},timeoutMs:45_000});document.querySelector('#agent-preview-response').textContent=lastPreview.response;const generation=lastPreview.generation||{};const modelLabel=generation.live?`${generation.provider} · ${generation.model}`:'Motor local de contingência';const ruleLabel=lastPreview.applied_rules.length?`Regras realmente aplicadas: ${lastPreview.applied_rules.map(rule=>rule.instruction).join(' · ')}`:'Nenhuma regra evolutiva foi aplicada nesta resposta';document.querySelector('#agent-preview-sources').textContent=`${modelLabel} · Intenção: ${lastPreview.intent.replaceAll('_',' ')} · ${ruleLabel}`;result.hidden=false;feedbackForm.hidden=true;}catch(error){toast('Não foi possível testar',error.message,'error');}finally{button.disabled=false;}});
  document.querySelector('#improve-preview').addEventListener('click',()=>{feedbackForm.hidden=false;feedbackForm.elements.instruction.focus();});
  feedbackForm.addEventListener('submit',async event=>{event.preventDefault();if(!lastPreview)return;const button=event.currentTarget.querySelector('[type=submit]');button.disabled=true;try{const data=Object.fromEntries(new FormData(event.currentTarget));await api('/api/agent/learning',{method:'POST',body:{...data,source_type:'preview',example_question:previewForm.elements.question.value,original_response:lastPreview.response,approve:true}});toast('Agente atualizado','A instrução já vale para os próximos testes e conversas.');await renderAgent();}catch(error){if(context.isCurrent()){toast('Não foi possível aplicar',error.message,'error');button.disabled=false;}}});
  document.querySelector('#manual-learning-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('button');button.disabled=true;try{await api('/api/agent/learning',{method:'POST',body:{...Object.fromEntries(new FormData(event.currentTarget)),source_type:'manual',approve:true}});toast('Instrução adicionada','O playbook vivo foi atualizado.');await renderAgent();}catch(error){toast('Não foi possível adicionar',error.message,'error');button.disabled=false;}});
  document.querySelectorAll('[data-delete-learning]').forEach(button=>button.addEventListener('click',async()=>{if(!confirm('Remover esta instrução do agente?'))return;await api(`/api/agent/learning/${button.dataset.deleteLearning}`,{method:'DELETE'});toast('Instrução removida','O agente deixou de aplicar esta orientação.');await renderAgent();}));
}


 return {render:renderAgent};
}
