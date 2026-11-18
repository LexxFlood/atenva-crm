export async function openLossReasonManager({api,escapeHtml,icon,openModal,closeModals,toast,onClose=()=>{}}){
 let overlay=document.querySelector('#loss-reasons-modal');if(overlay)return;
 const previous=[...document.querySelectorAll('.modal-backdrop:not([hidden])')];previous.forEach(node=>node.hidden=true);
 overlay=document.createElement('div');overlay.className='modal-backdrop';overlay.id='loss-reasons-modal';overlay.hidden=true;
 overlay.innerHTML=`<div class="modal loss-reasons-manager"><button type="button" class="modal-close" data-finish-reasons aria-label="Fechar motivos de perda">${icon('x')}</button><div class="modal-icon">${icon('sliders')}</div><p class="overline">Configurações desta conta</p><h2>Motivos de perda</h2><p>Organize os motivos usados em todos os funis desta empresa. Arraste para ordenar ou use as setas.</p><form class="loss-reason-create" id="loss-reason-create"><label>Novo motivo<input name="name" placeholder="Ex.: Prazo de entrega" maxlength="100" required></label><label class="loss-reason-color">Cor<span class="loss-reason-color-swatch" style="background:#b65353"><input type="color" name="color" value="#b65353" aria-label="Cor do novo motivo"></span></label><button type="submit" class="primary-button">${icon('plus')} Adicionar</button></form><p class="loss-reason-error" role="alert" data-reasons-error hidden></p><div class="loss-reason-list" data-reasons-list aria-label="Motivos em ordem de exibição"></div><div class="loss-reason-manager-footer"><p role="status" data-reasons-status>Carregando motivos…</p><button type="button" class="primary-button" data-finish-reasons>Concluir</button></div></div>`;
 document.body.append(overlay);openModal(overlay.id);
 let reasons=[],busy=false,loading=true,changed=false,dragged=null;
 overlay.querySelectorAll('form input,form button').forEach(node=>node.disabled=true);
 const list=overlay.querySelector('[data-reasons-list]'),error=overlay.querySelector('[data-reasons-error]'),status=overlay.querySelector('[data-reasons-status]');
 const finish=async()=>{if(busy)return;closeModals();overlay.remove();previous.filter(node=>node.isConnected).forEach(node=>openModal(node.id));try{await onClose(changed);}catch(problem){toast('Não foi possível atualizar a tela',problem.message,'error');}};
 overlay.querySelectorAll('[data-finish-reasons]').forEach(button=>button.onclick=()=>void finish());
 overlay.onclick=event=>{if(event.target===overlay)void finish();};
 overlay.onkeydown=event=>{if(event.key==='Escape'){event.stopPropagation();event.preventDefault();void finish();}};
 function draw(){
  list.innerHTML=reasons.map((reason,index)=>`<div class="loss-reason-row" data-reason-id="${reason.id}"><button type="button" class="loss-reason-grip" draggable="true" data-drag-reason aria-label="Arrastar ${escapeHtml(reason.name)}">${icon('menu')}</button><label class="loss-reason-name"><span class="sr-only">Nome do motivo ${index+1}</span><input data-reason-name value="${escapeHtml(reason.name)}" maxlength="100" required><small>${Number(reason.usage_count||0)} perda(s) registrada(s)</small></label><label class="loss-reason-color-swatch" style="background:${escapeHtml(reason.color)}"><input type="color" data-reason-color value="${escapeHtml(reason.color)}" aria-label="Cor de ${escapeHtml(reason.name)}"></label><div class="loss-reason-row-actions"><button type="button" class="icon-button" data-reason-up aria-label="Mover ${escapeHtml(reason.name)} para cima" ${index===0?'disabled':''}>↑</button><button type="button" class="icon-button" data-reason-down aria-label="Mover ${escapeHtml(reason.name)} para baixo" ${index===reasons.length-1?'disabled':''}>↓</button><button type="button" class="ghost-button" data-save-reason aria-label="Salvar motivo ${escapeHtml(reason.name)}">Salvar</button><button type="button" class="icon-button danger" data-delete-reason aria-label="Excluir ${escapeHtml(reason.name)}">${icon('trash')}</button></div></div>`).join('')||'<p class="loss-reasons-empty">Nenhum motivo cadastrado. Adicione o primeiro acima.</p>';
  status.textContent=`${reasons.length} motivo(s) · alterações salvas ao confirmar cada ação`;
  list.querySelectorAll('[data-reason-id]').forEach(row=>{
   const id=Number(row.dataset.reasonId),index=reasons.findIndex(reason=>reason.id===id);
   row.querySelector('[data-reason-color]').oninput=event=>event.target.closest('.loss-reason-color-swatch').style.background=event.target.value;
   row.querySelector('[data-save-reason]').onclick=()=>mutate(()=>api(`/api/loss-reasons/${id}`,{method:'PATCH',timeoutMs:90_000,body:{name:row.querySelector('[data-reason-name]').value,color:row.querySelector('[data-reason-color]').value}}),'Motivo atualizado');
   row.querySelector('[data-delete-reason]').onclick=()=>{if(confirm(`Excluir “${reasons[index].name}” das próximas perdas? O histórico e as métricas serão preservados.`))void mutate(()=>api(`/api/loss-reasons/${id}`,{method:'DELETE',timeoutMs:90_000}),'Motivo excluído · histórico preservado');};
   row.querySelector('[data-reason-up]').onclick=()=>reorder(index,index-1);
   row.querySelector('[data-reason-down]').onclick=()=>reorder(index,index+1);
   const grip=row.querySelector('[data-drag-reason]');grip.ondragstart=event=>{if(busy){event.preventDefault();return;}dragged=id;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',String(id));row.classList.add('dragging');};
   grip.ondragend=()=>{dragged=null;list.querySelectorAll('.dragging,.drop-target').forEach(node=>node.classList.remove('dragging','drop-target'));};
   row.ondragover=event=>{if(dragged!==null&&!busy){event.preventDefault();event.dataTransfer.dropEffect='move';row.classList.add('drop-target');}};
   row.ondragleave=()=>row.classList.remove('drop-target');
   row.ondrop=event=>{event.preventDefault();row.classList.remove('drop-target');if(dragged!==null)void reorder(reasons.findIndex(reason=>reason.id===dragged),index);dragged=null;};
  });
 }
 async function mutate(operation,message){
  if(busy||loading)return;busy=true;error.hidden=true;status.textContent='Salvando…';overlay.querySelectorAll('button,input').forEach(node=>node.disabled=true);
  try{await operation();changed=true;reasons=await api('/api/loss-reasons',{fresh:true});draw();status.textContent=message;}
  catch(problem){error.textContent=problem.message;error.hidden=false;status.textContent='Não foi possível salvar. Revise e tente novamente.';}
  finally{busy=false;overlay.querySelectorAll('button,input').forEach(node=>node.disabled=false);list.querySelector('[data-reason-id]:first-child [data-reason-up]')?.setAttribute('disabled','');list.querySelector('[data-reason-id]:last-child [data-reason-down]')?.setAttribute('disabled','');}
 }
 async function reorder(from,to){
  if(busy||from<0||to<0||to>=reasons.length||from===to)return;
  const ids=reasons.map(reason=>reason.id),[moved]=ids.splice(from,1);ids.splice(to,0,moved);
  await mutate(()=>api('/api/loss-reasons/order',{method:'PUT',timeoutMs:90_000,body:{ids}}),'Ordem atualizada');
  list.querySelector(`[data-reason-id="${moved}"] [data-save-reason]`)?.focus();
 }
 overlay.querySelector('form input[type=color]').oninput=event=>event.target.closest('.loss-reason-color-swatch').style.background=event.target.value;
 overlay.querySelector('form').onsubmit=async event=>{event.preventDefault();const form=event.currentTarget;const name=form.elements.name.value,color=form.elements.color.value;await mutate(()=>api('/api/loss-reasons',{method:'POST',timeoutMs:90_000,body:{name,color}}),'Motivo criado');if(error.hidden){form.elements.name.value='';form.elements.name.focus();}};
 try{reasons=await api('/api/loss-reasons',{fresh:true});if(overlay.isConnected)draw();}catch(problem){error.hidden=false;error.textContent=problem.message;status.textContent='Não foi possível carregar os motivos.';toast('Não foi possível carregar',problem.message,'error');}finally{loading=false;overlay.querySelectorAll('form input,form button').forEach(node=>node.disabled=false);}
}
