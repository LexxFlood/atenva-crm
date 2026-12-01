import {agentBehaviorFormValue,agentBehaviorFields,readAgentBehaviorFields,bindAgentBehaviorFields,behaviorOptions} from './agent-behavior-form.js';
// Loaded only when this workspace is requested. Application dependencies stay explicit.
const agentIsActive=config=>config.enabled!==0&&config.enabled!==false&&Number(config.autonomy_level??2)!==0;
export function createAgentWorkspace(runtime){
 const {state,api,bindViewLinks,document,escapeHtml,icon,initials,relativeTime,scopedPreference,setLoading,setPageHeading,toast,updateAgentNavigation}=runtime;
function workspaceStyles(){if(!document.head||document.getElementById?.('agent-workspace-style'))return;const link=document.createElement('link');link.id='agent-workspace-style';link.rel='stylesheet';link.href='/assets/agent-workspace.css?v=20261130.1';document.head.append(link);}
let agentRenderVersion=0;
let settingsDraft=null,settingsDraftScope=null;
async function renderAgent({initialRead}={}) {
  const context=runtime.captureContext('agent'),{api,toast}=context;if(!context.isCurrent())return;workspaceStyles();
  const version=++agentRenderVersion,scope=scopedPreference('agent-load');
  setLoading('#view-agent');
  const query = new URLSearchParams();
  if (state.agentCommandSessionId) query.set('session_id', state.agentCommandSessionId);
  const result=initialRead?await initialRead:{value:await api(`/api/agent/workspace?${query}`)};
  if(result.error)throw result.error;
  const workspace=result.value;
  if(version!==agentRenderVersion||scope!==scopedPreference('agent-load')||state.view!=='agent'||!context.isCurrent())return;
  state.agentConfig = workspace.config;
  state.agentCommandSessions = workspace.sessions;
  state.agentLearning = workspace.learning;
  const config = state.agentConfig,agentActive=agentIsActive(config);
  const modelStatus=config.model_status||{configured:false,provider:'Motor local',model:null};
  if(state.agentCommandSessionId&&!state.agentCommandSessions.some(item=>Number(item.id)===Number(state.agentCommandSessionId)))state.agentCommandSessionId=null;
  state.agentCommandSessionId=state.agentCommandSessionId||state.agentCommandSessions[0]?.id||null;
  const session = workspace.session;
  updateAgentNavigation(config); if (state.view === 'agent') setPageHeading('agent',`Agente ${config.name}`);
  const actionsByMessage=new Map();for(const action of session?.actions||[]){const list=actionsByMessage.get(Number(action.message_id))||[];list.push(action);actionsByMessage.set(Number(action.message_id),list);}
  const latestModel=[...(session?.messages||[])].reverse().map(message=>message.metadata?.model).find(Boolean)||null;
  const modelMessage=latestModel?.error?'Modelo indisponível · contingência local ativa':latestModel?.live?`Modelo real ativo · ${latestModel.provider} · ${latestModel.model}`:modelStatus.configured?`Modelo pronto · ${modelStatus.provider} · ${modelStatus.model}`:'Motor local de contingência';
  const modelHealthy=!latestModel?.error;
  const messages=(session?.messages||[]).map(message=>{const model=message.metadata?.model;const questions=Array.isArray(message.metadata?.questions)?message.metadata.questions:[];return `<article class="agent-command-message ${message.role}"><span class="agent-command-avatar">${message.role==='assistant'?icon('spark'):initials(state.user?.name)}</span><div><header><strong>${message.role==='assistant'?escapeHtml(config.name):escapeHtml(state.user?.name||'Você')}</strong><time>${relativeTime(message.created_at)}</time></header><p>${escapeHtml(({ '[unsupported]':'Mensagem em formato ainda não disponível', '[image]':'Imagem recebida', '[sticker]':'Figurinha recebida' })[message.content] || message.content)}</p>${message.role==='assistant'&&model?`<small class="agent-message-model ${model.error?'error':''}">${model.error?`${icon('info')} Resposta local: o modelo real não respondeu.`:`${icon('spark')} ${escapeHtml(model.provider)} · ${escapeHtml(model.model||'modelo real')}`}</small>`:''}${questions.length?`<div class="agent-followup-questions">${questions.map(question=>`<button type="button" data-agent-suggestion="${escapeHtml(question)}">${escapeHtml(question)}</button>`).join('')}</div>`:''}${(actionsByMessage.get(Number(message.id))||[]).map(agentCommandActionCard).join('')}</div></article>`;}).join('');
  document.querySelector('#view-agent').innerHTML=`<div class="agent-command-shell agent-workspace-shell">
    <aside class="agent-session-sidebar agent-workspace-sidebar"><section class="agent-power-control" aria-label="Atendimento por IA"><strong>Atendimento por IA</strong><p>${!agentActive?'A IA está desativada. O atendimento manual continua disponível.':'A IA atende conforme as configurações da empresa e o modo de cada conversa.'}</p><button type="button" class="${!agentActive?'primary-button':'ghost-button'}" id="toggle-agent-power" aria-label="${!agentActive?'Ativar':'Desativar'} Agente de IA" role="switch" aria-checked="${agentActive}" ${['admin','manager'].includes(state.user.role)?'':'disabled'}>${!agentActive?'Ativar':'Desativar'} Agente de IA</button></section><section class="agent-command-context agent-workspace-context" aria-label="Configuração do agente do WhatsApp"><details class="agent-workspace-profile" ${document.defaultView?.matchMedia?.('(max-width:760px)')?.matches?'':'open'}><summary>Perfil e acompanhamento</summary><dl><dt>Objetivo</dt><dd>${escapeHtml(config.objective)}</dd><dt>Tom</dt><dd>${escapeHtml(config.tone)}</dd><dt>WhatsApp</dt><dd>${config.whatsapp_status?.simulated?'Simulação de desenvolvimento':config.whatsapp_status?.configured?'Número configurado':'Conecte um número para enviar'}</dd><dt>Acompanhamentos</dt><dd>${config.automation_status?.healthy?'Executor ativo':'Executor sem confirmação recente'}</dd><dt>Última execução</dt><dd>${config.automation_status?.last_run_at?new Date(config.automation_status.last_run_at).toLocaleString('pt-BR'):'Ainda não executado'}</dd><dt>Playbook vivo</dt><dd>${state.agentLearning.filter(item=>item.status==='approved').length} comandos ativos</dd></dl></details><button class="ghost-button" data-view-link="knowledge">Abrir conhecimento →</button><button type="button" class="ghost-button" id="open-agent-settings" ${['admin','manager'].includes(state.user.role)?'':'disabled'}>${icon('settings')} Configurações do Agente</button><p class="agent-command-note">Ajustes de comunicação são salvos automaticamente para todas as conversas desta empresa. Ações operacionais pedem confirmação.</p></section></aside>
    <section class="agent-command-chat"><header><div><span class="agent-command-orb">${icon('spark')}</span><div><strong>${escapeHtml(session?.title||'Laboratório do agente')}</strong><small>${escapeHtml(modelMessage)}</small></div></div><div class="agent-workspace-chat-actions"><span class="agent-live ${modelHealthy?'':'warning'}"><i></i>${modelHealthy?'Agente disponível':'Usando contingência'}</span></div></header><div class="agent-command-messages" id="agent-command-messages">${messages||`<div class="agent-command-welcome"><span>${icon('spark')}</span><h2>Olá, ${escapeHtml((state.user?.name||'').split(' ')[0]||'Daniel')}</h2><p>Use este chat para testar o atendimento, ensinar regras e comandar alterações no agente do WhatsApp.</p><div><button data-agent-suggestion="Sempre termine respostas comerciais com uma pergunta que avance a conversa.">Ensinar uma regra</button><button data-agent-suggestion="Quero mudar o tom de voz para consultivo, humano e objetivo.">Ajustar o tom</button><button data-agent-suggestion="Adicione ao conhecimento as informações que vou enviar a seguir.">Adicionar conhecimento</button><button data-agent-suggestion="Crie uma tarefa para revisar o playbook amanhã às 10h.">Criar tarefa</button></div></div>`}</div><form class="agent-command-composer" id="agent-command-form"><textarea name="content" rows="1" placeholder="Dê um comando, teste uma resposta ou peça uma alteração…" required></textarea><div><span>${icon('info')} Alterações sensíveis pedem sua confirmação</span><button class="agent-command-send" aria-label="Enviar">${icon('arrow')}</button></div></form></section>

  </div>`;
  bindViewLinks();bindAgentCommand({...context,isCurrent:()=>version===agentRenderVersion&&context.isCurrent()&&state.view==='agent'});
}

function agentCommandActionCard(action){const labels={update_agent_config:'Comportamento',add_learning_rule:'Playbook vivo',add_knowledge:'Conhecimento',create_task:'Tarefa'};const details=Object.entries(action.arguments||{}).map(([key,value])=>`${key.replaceAll('_',' ')}: ${value}`).join(' · ');return `<section class="agent-action-card ${action.status}"><header><span>${icon(action.action_type==='create_task'?'calendar':action.action_type==='add_knowledge'?'book':'sliders')} ${labels[action.action_type]||'Ação proposta'}</span><em>${action.status==='pending'?'Aguardando confirmação':action.status==='applied'?'Aplicada':'Recusada'}</em></header><strong>${escapeHtml(action.label)}</strong><p>${escapeHtml(details)}</p>${action.status==='pending'?`<footer><button class="ghost-button" data-agent-action-reject="${action.id}">Descartar</button><button class="primary-button" data-agent-action-apply="${action.id}">Aplicar alteração</button></footer>`:''}</section>`;}

function bindAgentCommand(context){
  const {api,toast}=context;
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
  document.querySelector('#agent-command-form')?.addEventListener('submit',async event=>{
    event.preventDefault();if(!context.isCurrent())return;const form=event.currentTarget,button=form.querySelector('button'),textarea=form.elements.content,content=textarea.value.trim();if(!content||button.disabled)return;
    button.disabled=true;textarea.disabled=true;
    try{let sessionId=state.agentCommandSessionId;if(!sessionId){const session=await api('/api/agent/command/sessions',{method:'POST',body:{}});if(!context.isCurrent())return;if(!Number.isSafeInteger(Number(session?.id))||Number(session.id)<1)throw new Error('Não foi possível iniciar a conversa.');sessionId=Number(session.id);state.agentCommandSessionId=sessionId;}await api(`/api/agent/command/sessions/${sessionId}/messages`,{method:'POST',body:{content},timeoutMs:90_000});if(!context.isCurrent())return;await renderAgent();requestAnimationFrame(()=>{if(state.view!=='agent')return;const host=document.querySelector('#agent-command-messages');if(host)host.scrollTop=host.scrollHeight;});}
    catch(error){if(context.isCurrent()){toast('Não foi possível enviar',error.message,'error');button.disabled=false;textarea.disabled=false;}}
  });
  document.querySelectorAll('[data-agent-action-apply]').forEach(button=>button.addEventListener('click',async()=>{if(!context.isCurrent()||button.disabled)return;button.disabled=true;try{await api(`/api/agent/command/actions/${button.dataset.agentActionApply}/apply`,{method:'POST',body:{}});if(!context.isCurrent())return;toast('Alteração aplicada','O agente do WhatsApp já recebeu esta atualização.');await renderAgent();}catch(error){if(context.isCurrent()){toast('Não foi possível aplicar',error.message,'error');button.disabled=false;}}}));
  document.querySelectorAll('[data-agent-action-reject]').forEach(button=>button.addEventListener('click',async()=>{if(!context.isCurrent()||button.disabled)return;button.disabled=true;try{await api(`/api/agent/command/actions/${button.dataset.agentActionReject}/reject`,{method:'POST',body:{}});if(context.isCurrent())await renderAgent();}catch(error){if(context.isCurrent()){button.disabled=false;toast('Não foi possível descartar',error.message,'error');}}}));
}

function openAgentSettings(context){
 if(!context.isCurrent()||!['admin','manager'].includes(state.user.role))return;
 const config=state.agentConfig,scope=scopedPreference('agent-settings');
 if(settingsDraftScope!==scope){settingsDraftScope=scope;settingsDraft=null;}
 const value=settingsDraft||{name:config.name,objective:config.objective,behavior:agentBehaviorFormValue(config)};
 const dialog=document.createElement('dialog');dialog.className='task-types-dialog agent-settings-dialog';dialog.tabIndex=-1;
 dialog.innerHTML=`<header><div><small>Agente da empresa</small><h2>Configurações do Agente</h2></div><button type="button" data-close aria-label="Fechar configurações do agente">×</button></header><p>Personalize o atendimento usado nas conversas desta empresa.</p><form id="agent-settings-form"><fieldset class="agent-behavior-section"><legend>Perfil do agente</legend><div class="agent-settings-fields"><label>Nome<input name="name" value="${escapeHtml(value.name)}" required maxlength="500" autocomplete="off"></label><label class="agent-settings-wide">Objetivo<textarea name="objective" rows="3" required maxlength="2000">${escapeHtml(value.objective)}</textarea></label></div></fieldset>${agentBehaviorFields(value.behavior)}<p data-settings-error role="alert" hidden></p><footer><button type="button" class="ghost-button" data-close>Fechar</button><button type="submit" class="primary-button">Salvar configuração</button></footer></form>`;
 document.body.append(dialog);dialog.showModal();const form=dialog.querySelector('form'),error=dialog.querySelector('[data-settings-error]');let busy=false;
 const current=()=>context.isCurrent()&&settingsDraftScope===scope;
 const behaviorBinding=bindAgentBehaviorFields(form);
 const remember=()=>{if(!current()||busy)return false;settingsDraft={name:form.elements.name.value,objective:form.elements.objective.value,behavior:readAgentBehaviorFields(form,value.behavior)};return true;};
 form.addEventListener('input',remember);form.addEventListener('change',remember);
 const close=()=>{if(!current()){dialog.close();return;}if(!busy){remember();dialog.close();}};dialog.querySelectorAll('[data-close]').forEach(button=>button.onclick=close);dialog.oncancel=event=>{event.preventDefault();close();};dialog.onclose=()=>dialog.remove();
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy)return;if(!current()){dialog.close();return;}if(!remember())return;
  const data={name:settingsDraft.name,objective:settingsDraft.objective,tone:behaviorOptions.tone.find(([key])=>key===settingsDraft.behavior.tone)?.[1]||'Acolhedor',behavior:structuredClone(settingsDraft.behavior)};
  busy=true;error.hidden=true;dialog.querySelectorAll('input,select,textarea,button').forEach(control=>control.disabled=true);
  try{await context.api('/api/agent/config',{method:'PUT',body:data});if(!current()){dialog.close();return;}settingsDraft=null;dialog.close();context.toast('Configuração salva','As próximas respostas usarão as configurações da empresa.');await renderAgent();}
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
