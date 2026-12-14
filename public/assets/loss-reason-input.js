const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function lossReasonNeedsDetails(reason){return Boolean(reason?.requires_details)||['outro','outros'].includes(String(reason?.name||'').normalize('NFKC').trim().toLocaleLowerCase('pt-BR'));}
export function lossReasonFieldsMarkup(reasons,{initial={},includeRecovery=true}={}){
 return `<label>Motivo da perda<select name="lost_reason_id" required><option value="">Selecionar motivo</option>${reasons.map(reason=>`<option value="${Number(reason.id)}" ${Number(initial.lost_reason_id)===Number(reason.id)?'selected':''}>${escape(reason.name)}</option>`).join('')}</select></label><label data-loss-details hidden>Descreva o motivo<textarea name="lost_reason_details" rows="3" maxlength="4000" placeholder="Informe o que motivou a perda">${escape(initial.lost_reason_details||'')}</textarea></label>${includeRecovery?`<label>Após a perda<select name="recovery_strategy"><option value="arquivar">Arquivar</option><option value="retomada" ${initial.recovery_strategy==='retomada'?'selected':''}>Retomada comercial</option><option value="remarketing" ${initial.recovery_strategy==='remarketing'?'selected':''}>Remarketing</option></select></label>`:''}${reasons.length?'':'<p role="alert">Nenhum motivo disponível. O administrador da conta precisa cadastrar os motivos em Preferências da empresa.</p>'}`;
}
export function bindLossReasonFields(root,reasons){
 const select=root.querySelector('[name=lost_reason_id]'),details=root.querySelector('[data-loss-details]'),text=root.querySelector('[name=lost_reason_details]');
 const update=()=>{const required=lossReasonNeedsDetails(reasons.find(reason=>Number(reason.id)===Number(select.value)));details.hidden=!required;text.required=required;text.disabled=!required;};
 select.addEventListener('change',update);update();return update;
}
export function readLossReasonFields(root,reasons){
 const reason=reasons.find(item=>Number(item.id)===Number(root.querySelector('[name=lost_reason_id]')?.value));if(!reason)throw Error('Selecione um motivo de perda disponível nesta conta.');
 const details=String(root.querySelector('[name=lost_reason_details]')?.value||'').trim();if(lossReasonNeedsDetails(reason)&&!details)throw Error('Descreva o motivo ao selecionar Outros.');if(details.length>4000)throw Error('Use até 4.000 caracteres para descrever o motivo.');
 return {lost_reason_id:Number(reason.id),...(lossReasonNeedsDetails(reason)?{lost_reason_details:details}:{}),recovery_strategy:root.querySelector('[name=recovery_strategy]')?.value||'arquivar'};
}
export function openLossReasonPrompt({api,isCurrent=()=>true,initial={},document=globalThis.document}={}){
 if(!isCurrent())return Promise.resolve(null);
 return new Promise(resolve=>{
  const active=document.activeElement,dialog=document.createElement('dialog');dialog.className='loss-reason-prompt';dialog.setAttribute('aria-label','Registrar motivo da perda');dialog.innerHTML='<h2>Qual foi o motivo da perda?</h2><p>O motivo será registrado nas anotações dos negócios encerrados.</p><div data-loss-prompt-content><p role="status">Carregando motivos…</p></div><button type="button" class="ghost-button" data-loss-prompt-cancel>Cancelar</button>';document.body.append(dialog);
  let settled=false,ticket=0;const current=()=>!settled&&dialog.isConnected&&isCurrent(),finish=value=>{if(settled)return;settled=true;clearInterval(monitor);dialog.close();dialog.remove();if(isCurrent()&&active?.isConnected)active.focus({preventScroll:true});resolve(value);};
  const monitor=setInterval(()=>{if(!isCurrent()||!dialog.isConnected)finish(null);},250);
  dialog.addEventListener('cancel',event=>{event.preventDefault();finish(null);});dialog.addEventListener('close',()=>finish(null));dialog.querySelector('[data-loss-prompt-cancel]').onclick=()=>finish(null);dialog.showModal();
  async function load(){const generation=++ticket,host=dialog.querySelector('[data-loss-prompt-content]');host.innerHTML='<p role="status">Carregando motivos…</p>';
   try{const reasons=await api('/api/loss-reasons',{fresh:true});if(!current()||generation!==ticket)return;if(!Array.isArray(reasons))throw Error('Não foi possível carregar os motivos desta conta.');host.innerHTML=`<form data-loss-prompt-form>${lossReasonFieldsMarkup(reasons,{initial})}<p role="alert" data-loss-prompt-error></p><button type="submit" class="danger-button" ${reasons.length?'':'disabled'}>Registrar perda</button></form>`;const form=host.querySelector('form');bindLossReasonFields(form,reasons);form.onsubmit=event=>{event.preventDefault();if(!current())return finish(null);try{const values=readLossReasonFields(form,reasons);finish(values);}catch(error){form.querySelector('[data-loss-prompt-error]').textContent=error.message;}};form.querySelector('select')?.focus();}
   catch(error){if(!current()||generation!==ticket)return;host.innerHTML=`<p role="alert">${escape(error.message||'Não foi possível carregar os motivos.')}</p><button type="button" class="ghost-button" data-loss-prompt-retry>Tentar novamente</button>`;host.querySelector('[data-loss-prompt-retry]').onclick=()=>void load();}
  }
  void load();
 });
}
