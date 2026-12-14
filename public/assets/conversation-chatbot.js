const activeStatuses=new Set(['running','waiting','delayed','sending','unknown','failed']);
const statusLabels={running:'Em execução',waiting:'Aguardando resposta',delayed:'Próxima etapa agendada',sending:'Enviando mensagem',unknown:'Envio não confirmado — confira o histórico',failed:'Execução interrompida',completed:'Concluído',handoff_ai:'Transferido para o agente',handoff_human:'Transferido para a equipe',canceled:'Interrompido',cancelled:'Interrompido',human:'Atendimento humano',agent:'Atendimento pelo agente'};
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
function runValue(run){
 if(run===null)return null;
 if(!run||!positive(run.id)||!positive(run.bot_id)||typeof run.status!=='string')throw Error('Não foi possível confirmar o estado do chatbot.');
 return {...run,id:Number(run.id),bot_id:Number(run.bot_id)};
}
const stamp=run=>{const value=String(run?.updated_at||'').replace(' ','T');return Number(run?.version)||Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(value)?value:value+'Z')||0;};
const terminalStatuses=new Set(['completed','handoff_ai','handoff_human','canceled','cancelled','human','agent']);
const older=(next,known)=>Boolean(known&&(!next||next.id<known.id||next.id===known.id&&(terminalStatuses.has(known.status)&&activeStatuses.has(next.status)||stamp(next)&&stamp(known)&&stamp(next)<stamp(known))));
const fingerprint=run=>JSON.stringify(run?[run.id,run.bot_id,run.bot_name,run.status,run.updated_at,run.version,run.step_name]:null);

// Discovery never starts a bot. A POST exists only in the explicit Start action.
export function createConversationChatbot({root,conversationId,api,isCurrent,canEdit,escapeHtml,icon=()=>'',onChange=()=>{}}){
 const esc=value=>escapeHtml(String(value??''));
 let destroyed=false,generation=0,bots=[],run=null,selected='',loaded=false,reading=false,saving=false,error='',uncertain=false,liveRevision=0;
 const current=()=>!destroyed&&root.isConnected!==false&&isCurrent();
 const permitted=()=>current()&&canEdit();
 function parse(data){
  if(!data||!Array.isArray(data.bots)||!Object.hasOwn(data,'run'))throw Error('Não foi possível carregar os chatbots desta conversa.');
  const choices=data.bots.filter(bot=>positive(bot?.id)&&typeof bot.name==='string'&&bot.enabled===true);
  const next=runValue(data.run);if(next?.conversation_id!==undefined&&Number(next.conversation_id)!==Number(conversationId))throw Error('O estado recebido pertence a outra conversa.');
  return {bots:choices.map(bot=>({id:Number(bot.id),name:bot.name})),run:next};
 }
 function paint(){
  if(!current())return;
  const running=activeStatuses.has(run?.status),enabled=permitted()&&!reading&&!saving,botName=run?.bot_name||bots.find(bot=>bot.id===run?.bot_id)?.name||'Chatbot';
  root.innerHTML=`<div class="conversation-chatbot-heading"><h4>Chatbot</h4><button type="button" class="link-button" data-chatbot-refresh ${reading||saving?'disabled':''} aria-label="Atualizar status do chatbot">${icon('refresh')}</button></div>${run?`<div class="conversation-chatbot-run" role="status"><strong>${esc(botName)}</strong><span>${esc(statusLabels[run.status]||'Status indisponível')}</span>${run.step_name?`<small>${esc(run.step_name)}</small>`:''}</div>`:''}${!loaded&&reading?'<p class="conversation-chatbot-note" role="status">Carregando chatbots…</p>':''}<label class="conversation-chatbot-label">Chatbot disponível<select data-chatbot-select aria-label="Selecionar chatbot" ${!enabled||!bots.length||running?'disabled':''}><option value="">— Selecionar chatbot —</option>${bots.map(bot=>`<option value="${bot.id}" ${String(bot.id)===selected?'selected':''}>${esc(bot.name)}</option>`).join('')}</select></label>${loaded&&!bots.length?'<p class="conversation-chatbot-note">Nenhum chatbot ativo disponível para o número desta conversa.</p>':''}${!canEdit()?'<p class="conversation-chatbot-note">Você não tem permissão para iniciar ou parar chatbots.</p>':running?'<p class="conversation-chatbot-note">Pare o chatbot atual antes de iniciar outro. Assumir a conversa também interrompe a execução.</p>':'<p class="conversation-chatbot-note">O chatbot só começa quando você clicar em iniciar. Ele poderá enviar as mensagens configuradas.</p>'}<p data-chatbot-error role="alert" ${error?'':'hidden'}>${esc(error)}</p><div class="conversation-chatbot-actions">${running?`<button type="button" class="ghost-button" data-chatbot-stop ${enabled?'':'disabled'}>${saving?'Parando…':'Parar chatbot'}</button>`:`<button type="button" class="soft-button" data-chatbot-start ${enabled&&selected&&!uncertain?'':'disabled'}>${saving?'Iniciando…':'Iniciar chatbot'}</button>`}</div>`;
  root.querySelector('[data-chatbot-select]').onchange=event=>{if(!permitted()||reading||saving||running)return;selected=bots.some(bot=>String(bot.id)===event.target.value)?event.target.value:'';paint();};
  root.querySelector('[data-chatbot-refresh]').onclick=()=>load();
  root.querySelector('[data-chatbot-start]')?.addEventListener('click',()=>mutate('POST'));
  root.querySelector('[data-chatbot-stop]')?.addEventListener('click',()=>mutate('DELETE'));
 }
 async function load(){
  if(!current()||reading||saving)return;const ticket=++generation,revision=liveRevision;reading=true;error='';paint();
  try{const data=parse(await api(`/api/conversations/${conversationId}/chatbot`,{fresh:true}));if(!current()||ticket!==generation)return;bots=data.bots;if(revision===liveRevision)run=data.run;loaded=true;uncertain=false;if(!bots.some(bot=>String(bot.id)===selected))selected='';if(activeStatuses.has(run?.status)&&bots.some(bot=>bot.id===run.bot_id))selected=String(run.bot_id);}
  catch(problem){if(current()&&ticket===generation)error=problem.message||'Não foi possível carregar os chatbots.';}
  finally{if(ticket===generation){reading=false;paint();}}
 }
 async function mutate(method){
  const running=activeStatuses.has(run?.status),botId=Number(selected);
  if(!permitted()||reading||saving||method==='POST'&&(running||uncertain||!bots.some(bot=>bot.id===botId))||method==='DELETE'&&!running)return;
  const ticket=++generation;saving=true;error='';paint();
  try{const data=parse(await api(`/api/conversations/${conversationId}/chatbot`,{method,...(method==='POST'?{body:{bot_id:botId}}:{}),timeoutMs:35000}));if(!current()||ticket!==generation)return;if(method==='POST'&&data.run?.bot_id!==botId||method==='DELETE'&&activeStatuses.has(data.run?.status))throw Error('Não foi possível confirmar a ação do chatbot.');bots=data.bots;if(!older(data.run,run)||data.run===null)run=data.run;loaded=true;uncertain=false;try{await onChange({bots,run});}catch{if(current())error='A ação foi confirmada. Atualize a conversa para conferir o estado mais recente.';}}
  catch(problem){if(current()&&ticket===generation){uncertain=true;error=`${problem.message||'Não foi possível confirmar a ação.'} Atualize o status antes de iniciar novamente.`;}}
  finally{if(ticket===generation){saving=false;paint();}}
 }
 function sync(value){
  if(!current())return;
  let next;try{next=runValue(value);}catch{return;}
  // A live profile captured before a start cannot erase its newer durable ACK.
  // A fresh discovery read can still confirm that no execution exists.
  if(older(next,run))return;
  if(fingerprint(next)===fingerprint(run))return;run=next;if(activeStatuses.has(run?.status)&&bots.some(bot=>bot.id===run.bot_id))selected=String(run.bot_id);liveRevision++;if(!saving)paint();
 }
 function destroy(){destroyed=true;generation++;}
 paint();
 return {load,refresh:load,sync,destroy};
}
