const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function openConversationLearning({api,isCurrent=()=>true,onComplete=()=>{},document=globalThis.document}){
 const dialog=document.createElement('dialog');dialog.className='task-types-dialog company-preferences-dialog conversation-learning-dialog';dialog.setAttribute('aria-labelledby','conversation-learning-title');
 dialog.innerHTML='<header><div><small>Conhecimento</small><h2 id="conversation-learning-title">Aprender com as conversas</h2></div><button type="button" data-learning-close aria-label="Fechar">×</button></header><p>Analisa o histórico completo da empresa até o início desta leitura, em lotes que podem ser retomados. Extrai padrões do atendimento humano como referência; as regras manuais e fontes oficiais continuam prioritárias.</p><p>Textos e transcrições disponíveis são analisados. Arquivos sem texto não são interpretados. Dados pessoais e credenciais são removidos; nenhuma resposta automática é ativada ou enviada.</p><div data-learning-progress role="status" aria-live="polite">Consultando o progresso…</div><p data-learning-error role="alert" hidden></p><footer><button type="button" class="ghost-button" data-learning-close>Fechar</button><button type="button" class="primary-button" data-learning-run disabled>Iniciar leitura</button></footer>';
 document.body.append(dialog);dialog.showModal();let disposed=false,running=false,job=null,available=false,notified=false;
 const current=()=>!disposed&&dialog.isConnected&&isCurrent(),progress=dialog.querySelector('[data-learning-progress]'),error=dialog.querySelector('[data-learning-error]'),button=dialog.querySelector('[data-learning-run]');
 function paint(){if(!current())return;button.disabled=running||!available||job?.status==='processing'&&!job?.can_resume;button.textContent=running?'Analisando…':job&&job.status!=='completed'?'Retomar leitura':'Iniciar nova leitura';
  if(!job){progress.textContent=available?'Pronto para ler as conversas desta empresa.':'Modelo de IA indisponível. Configure a integração de IA antes de iniciar.';return;}
  const count=Number(job.processed_messages)||0,total=Number(job.messages_total)||0;
  progress.innerHTML=`<p><strong>${escape(count)} de ${escape(total)} mensagens</strong> · ${escape(job.conversations_total)} conversas no histórico</p><progress max="${Math.max(1,total)}" value="${Math.min(total,count)}" aria-label="Mensagens processadas" style="width:100%"></progress><p>${escape(Number(job.chunks_processed)||0)} lotes concluídos${job.cursor_offset?' · mensagem longa em leitura':''}</p><p>${job.status==='completed'?(job.document_id?'Concluído. A referência agregada já está disponível na base.':'Leitura concluída sem padrões humanos suficientes para criar uma fonte.'):'O progresso é salvo após cada lote. Você pode fechar esta janela e retomar depois.'}</p>${job.missing_messages?`<p>${escape(job.missing_messages)} mensagens foram removidas ou ficaram indisponíveis durante a leitura.</p>`:''}${job.status==='processing'&&!running?'<p>Há uma análise em andamento. Consulte novamente em instantes.</p>':''}`;
 }
 async function refresh(){const result=await api('/api/knowledge/conversation-learning');if(!current())return;available=Boolean(result.model?.available);job=result.job;paint();}
 async function run(){if(running||!current())return;running=true;error.hidden=true;paint();try{
   if(!available){await refresh();return;}
   if(!job||job.status==='completed'){const result=await api('/api/knowledge/conversation-learning',{method:'POST',body:{}});if(!current())return;job=result.job||result;}
   while(current()&&job&&job.status!=='completed'){
    const result=await api(`/api/knowledge/conversation-learning/${job.id}/process`,{method:'POST',body:{},timeoutMs:60_000});if(!current())return;
    job=result.job||result.status?.job||result.status||result;paint();
    if(result.busy||job.status==='processing'||job.status==='failed'||!job.id)break;
   }
   if(current()&&job?.status==='completed'&&!notified){notified=true;await onComplete(job);}
  }catch(problem){if(current()){error.textContent=problem.message||'Não foi possível concluir. O progresso anterior está salvo.';error.hidden=false;try{await refresh();}catch{}}}
  finally{running=false;if(current())paint();}
 }
 button.addEventListener('click',()=>{if(job?.status==='processing'&&!job.can_resume){void refresh().catch(problem=>{if(current()){error.textContent=problem.message;error.hidden=false;}});return;}void run();});
 dialog.querySelectorAll('[data-learning-close]').forEach(close=>close.onclick=()=>dialog.close());
 dialog.addEventListener('close',()=>{disposed=true;dialog.remove();});
 // Reads stay fresh; polling only updates this disclosure, never the workspace.
 const timer=setInterval(()=>{if(!current()){clearInterval(timer);if(dialog.isConnected)dialog.close();return;}if(!running)void refresh().catch(()=>{});},5000);
 dialog.addEventListener('close',()=>clearInterval(timer),{once:true});
 void refresh().catch(problem=>{if(current()){error.textContent=problem.message;error.hidden=false;progress.textContent='Não foi possível consultar o aprendizado.';button.disabled=false;button.textContent='Tentar novamente';}});
 return{close:()=>dialog.close()};
}
