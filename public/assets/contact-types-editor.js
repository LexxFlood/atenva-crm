import {createLiveOrderPreview,scrollSortableAt} from './live-order-preview.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const protectedType=item=>item?.protected===true||['lead','customer'].includes(item?.key);
const activeType=item=>item?.is_active!==false&&item?.is_active!==0&&!item?.retired;

export async function openContactTypes({api,permissions={create:true,edit:true,delete:true},isCurrent=()=>true,onChange=()=>{}}){
 if(!isCurrent())return;
 const canReorder=permissions.reorder??permissions.edit;
 const dialog=document.createElement('dialog');dialog.className='task-types-dialog company-preferences-dialog contact-types-dialog';dialog.tabIndex=-1;dialog.ariaLabel='Tipos de contato';
 dialog.innerHTML=`<style>.contact-types-dialog .contact-type-editor-row{display:grid;grid-template-columns:44px minmax(0,1fr);gap:10px;padding:10px 0;border-bottom:1px solid var(--line);border-radius:8px}.contact-types-dialog .contact-type-editor-row>div{min-width:0}.contact-types-dialog .contact-type-editor-row form{margin:0;min-width:0}.contact-types-dialog .contact-type-editor-row label{min-width:0;flex:1}.contact-types-dialog .contact-type-editor-row input{max-width:100%;min-width:0}.contact-types-dialog .contact-type-drag{width:44px;min-height:44px;margin-top:18px;padding:0;border:1px solid var(--line);border-radius:9px;color:var(--muted);background:var(--surface-soft);font:inherit;font-size:23px;touch-action:none;cursor:grab}.contact-types-dialog .contact-type-drag:focus-visible{outline:3px solid var(--green-600);outline-offset:2px}.contact-types-dialog .is-dragging{opacity:.65}.contact-types-dialog .is-drop-target{outline:2px solid var(--green-600);outline-offset:2px}.contact-types-dialog [data-contact-type-remove]{padding:12px;background:var(--surface-soft);border-radius:10px}.contact-types-dialog [data-contact-type-remove] p{flex-basis:100%;margin:0;font-size:13px}@media(max-width:600px){.contact-types-dialog .contact-type-editor-row{gap:8px}.contact-types-dialog .contact-type-editor-row label{flex-basis:100%}.contact-types-dialog .contact-type-editor-row form{flex-wrap:wrap}.contact-types-dialog [data-contact-type-remove] button{flex:1}}</style><header><div><small>Preferências da empresa</small><h2>Tipos de contato</h2></div><button type="button" data-close aria-label="Fechar tipos de contato">×</button></header><p>Arraste pelo ícone à esquerda para ordenar. No teclado, use as setas para cima e para baixo. Lead e Cliente são permanentes e podem ser reordenados.</p><form data-contact-type-create data-catalog-create><label>Nome<input name="label" maxlength="60" placeholder="Novo tipo de contato" required></label><button type="submit" class="primary-button">Adicionar</button></form><p data-contact-type-status role="status" aria-live="polite">Carregando…</p><p data-contact-type-error role="alert" hidden></p><div class="task-type-editor-list" data-contact-type-list aria-label="Tipos de contato em ordem de exibição"></div><footer><button type="button" class="primary-button" data-close>Concluir</button></footer>`;
 document.body.append(dialog);dialog.showModal();
 const list=dialog.querySelector('[data-contact-type-list]'),status=dialog.querySelector('[data-contact-type-status]'),error=dialog.querySelector('[data-contact-type-error]'),create=dialog.querySelector('[data-contact-type-create]');
 let allItems=[],items=[],busy=false,removing=null,dragKey=null,pointerDrag=null;
 const preview=createLiveOrderPreview({rows:()=>[...list.querySelectorAll('[data-contact-type-row]')],key:row=>row.dataset.contactTypeRow,isCurrent:()=>current()&&!busy&&Boolean(canReorder)});
 const current=()=>dialog.isConnected&&isCurrent();
 const rowFor=node=>{const row=node?.closest?.('[data-contact-type-row]');return row&&list.contains(row)?row:null;};
 const focusHandle=key=>[...list.querySelectorAll('[data-contact-type-drag]')].find(handle=>handle.dataset.contactTypeDrag===key)?.focus();
 const clearDrag=()=>{try{pointerDrag?.handle?.releasePointerCapture?.(pointerDrag.id);}catch{}pointerDrag=null;dragKey=null;preview.cancel();list.querySelectorAll('.is-dragging,.is-drop-target').forEach(row=>row.classList.remove('is-dragging','is-drop-target'));};
 const commitPreview=async key=>{const gesture=preview.finish();clearDrag();if(!gesture?.changed)return false;const saved=await save('order',null,{keys:gesture.keys});if(!saved&&current())preview.restore(gesture);if(current())focusHandle(key);return saved;};
 const close=()=>{if(!busy)dialog.close();};
 dialog.querySelectorAll('[data-close]').forEach(button=>button.onclick=close);
 dialog.onclose=()=>{clearDrag();document.removeEventListener?.('pointermove',pointerMove);document.removeEventListener?.('pointerup',pointerUp);document.removeEventListener?.('pointercancel',pointerCancel);dialog.remove();};dialog.oncancel=event=>{if(busy)event.preventDefault();};
 const disable=value=>{
  dialog.querySelectorAll('button,input').forEach(node=>node.disabled=value);create.hidden=!permissions.create;
  if(!value){
   create.querySelectorAll('input,button').forEach(node=>node.disabled=!permissions.create);
   list.querySelectorAll('[data-contact-type-edit]').forEach(form=>{const item=items.find(candidate=>candidate.key===form.dataset.contactTypeEdit);form.querySelectorAll('input,[type=submit]').forEach(node=>node.disabled=!permissions.edit||protectedType(item));});
   list.querySelectorAll('[data-contact-type-drag]').forEach(node=>node.disabled=!canReorder);
   list.querySelectorAll('[data-remove-type]').forEach(node=>node.disabled=!permissions.delete);
  }
 };
 function render(){
  list.innerHTML=items.map((item,index)=>`<div class="contact-type-editor-row" data-contact-type-row="${escape(item.key)}"><button type="button" class="contact-type-drag" data-contact-type-drag="${escape(item.key)}" draggable="${Boolean(canReorder)}" aria-label="Reordenar ${escape(item.label)}, posição ${index+1} de ${items.length}. Use as setas, Home ou End." ${canReorder?'':'disabled'}>⠿</button><div><form data-contact-type-edit="${escape(item.key)}"><label><span>Nome do tipo</span><input name="label" value="${escape(item.label)}" maxlength="60" required ${protectedType(item)?'readonly disabled aria-readonly="true"':''}><small>${Number(item.usage_count)||0} contato(s)${protectedType(item)?' · Tipo permanente':''}</small></label>${permissions.edit&&!protectedType(item)?'<button type="submit" class="ghost-button">Salvar</button>':''}${permissions.delete&&!protectedType(item)?`<button type="button" class="ghost-button danger" data-remove-type="${escape(item.key)}">Excluir</button>`:''}</form>${removing===item.key?`<form data-contact-type-remove="${escape(item.key)}"><p>Excluir “${escape(item.label)}” das próximas seleções? Os contatos que já usam este tipo continuam com a mesma classificação. Contatos, conversas, negócios e histórico serão preservados.</p><button type="button" class="ghost-button" data-cancel-remove>Cancelar</button><button type="submit" class="ghost-button danger">Excluir tipo</button></form>`:''}</div></div>`).join('');
  status.textContent=`${items.length} tipo(s) · ordem e alterações salvas para esta empresa`;disable(busy);
 }
 async function load(){
  const loaded=await api('/api/contact-types',{fresh:true});if(!current()){dialog.close();return false;}
  allItems=Array.isArray(loaded)?loaded:[];items=allItems.filter(activeType);return true;
 }
 async function save(action,key,body){
  if(busy||!(action==='order'?canReorder:permissions[action]))return false;
  if(!current()){dialog.close();return false;}
  if(['edit','delete'].includes(action)&&protectedType(items.find(item=>item.key===key)))return false;
  busy=true;clearDrag();disable(true);error.hidden=true;status.textContent=action==='order'?'Salvando ordem…':'Salvando…';
  try{
   await api(action==='order'?'/api/contact-types/order':action==='create'?'/api/contact-types':`/api/contact-types/${encodeURIComponent(key)}`,{method:{create:'POST',edit:'PATCH',delete:'DELETE',order:'PUT'}[action],...(body===undefined?{}:{body})});
   if(!current()){dialog.close();return false;}if(!await load())return false;await onChange(allItems);if(!current()){dialog.close();return false;}
   removing=null;render();status.textContent=action==='order'?'Ordem dos tipos de contato salva.':'Tipos de contato salvos para esta empresa.';return true;
  }catch(problem){if(!current()){dialog.close();return false;}error.textContent=problem.message;error.hidden=false;status.textContent='Não foi possível salvar. Tente novamente.';return false;}
  finally{busy=false;if(current())disable(false);}
 }
 async function reorder(key,to){
  if(busy||!canReorder)return false;if(!current()){dialog.close();return false;}
  const from=items.findIndex(item=>item.key===key);if(from<0||to<0||to>=items.length||from===to)return false;
  const keys=items.map(item=>item.key);keys.splice(to,0,keys.splice(from,1)[0]);const saved=await save('order',null,{keys});if(current()){focusHandle(key);if(saved)status.textContent=`${items.find(item=>item.key===key)?.label||'Tipo'} movido para a posição ${to+1} de ${items.length}. Ordem salva.`;}return saved;
 }
 dialog.addEventListener('submit',async event=>{
  event.preventDefault();const form=event.target;if(form===create){if(await save('create',null,{label:form.elements.label.value})){form.elements.label.value='';form.elements.label.focus();}return;}
  const key=form.dataset.contactTypeEdit||form.dataset.contactTypeRemove,item=items.find(candidate=>candidate.key===key);if(!item||protectedType(item))return;
  if(form.dataset.contactTypeRemove)await save('delete',key);else await save('edit',key,{label:form.elements.label.value});
 });
 dialog.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button||busy)return;if(!current()){dialog.close();return;}
  if(button.hasAttribute('data-cancel-remove')){removing=null;render();return;}
  const key=button.dataset.removeType,item=items.find(candidate=>candidate.key===key);if(item&&permissions.delete&&!protectedType(item)){removing=key;render();list.querySelector('[data-contact-type-remove] [type=submit]')?.focus();}
 });
 dialog.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.stopPropagation();if(dragKey||pointerDrag){event.preventDefault();clearDrag();status.textContent='Ordenação cancelada.';}return;}
  const handle=event.target.closest?.('[data-contact-type-drag]');if(!handle||!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();
  const from=items.findIndex(item=>item.key===handle.dataset.contactTypeDrag),to=event.key==='Home'?0:event.key==='End'?items.length-1:from+(event.key==='ArrowUp'?-1:1);void reorder(handle.dataset.contactTypeDrag,to);
 });
 list.addEventListener('dragstart',event=>{
  const handle=event.target.closest?.('[data-contact-type-drag]');if(!handle||busy||!canReorder||pointerDrag||!current()){event.preventDefault();return;}
  dragKey=handle.dataset.contactTypeDrag;preview.begin(dragKey);event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',dragKey);rowFor(handle)?.classList.add('is-dragging');status.textContent='Arraste até a posição desejada.';
 });
 list.addEventListener('dragover',event=>{const row=rowFor(event.target);if(!dragKey||(!row&&!list.contains(event.target))||busy||!current())return;event.preventDefault();list.querySelectorAll('.is-drop-target').forEach(item=>item.classList.remove('is-drop-target'));row?.classList.add('is-drop-target');if(row)preview.moveAt(row.dataset.contactTypeRow,event);scrollSortableAt(dialog,event);if(event.dataTransfer)event.dataTransfer.dropEffect='move';});
 list.addEventListener('drop',event=>{const row=rowFor(event.target),key=dragKey;if(!key||(!row&&!list.contains(event.target)))return;event.preventDefault();if(row)preview.moveAt(row.dataset.contactTypeRow,event);void commitPreview(key);});
 list.addEventListener('dragend',()=>clearDrag());
 list.addEventListener('pointerdown',event=>{
  const handle=event.target.closest?.('[data-contact-type-drag]');if(!handle||event.pointerType==='mouse'||pointerDrag||event.isPrimary===false||busy||!canReorder||!current()||event.button>0)return;
  event.preventDefault();preview.begin(handle.dataset.contactTypeDrag);pointerDrag={id:event.pointerId,key:handle.dataset.contactTypeDrag,handle,startY:event.clientY,target:handle.dataset.contactTypeDrag,moved:false};try{handle.setPointerCapture?.(event.pointerId);}catch{}
 });
 const pointerMove=event=>{
  const drag=pointerDrag;if(!drag||drag.id!==event.pointerId)return;if(!current()){clearDrag();dialog.close();return;}event.preventDefault();
  if(Math.abs(event.clientY-drag.startY)>5)drag.moved=true;if(!drag.moved)return;
  rowFor(drag.handle)?.classList.add('is-dragging');const row=rowFor(document.elementFromPoint?.(event.clientX,event.clientY));drag.target=row?.dataset.contactTypeRow||null;list.querySelectorAll('.is-drop-target').forEach(item=>item.classList.remove('is-drop-target'));row?.classList.add('is-drop-target');if(row)preview.moveAt(row.dataset.contactTypeRow,event);
  const bounds=dialog.getBoundingClientRect?.();if(bounds){if(event.clientY<bounds.top+40)dialog.scrollTop-=14;else if(event.clientY>bounds.bottom-40)dialog.scrollTop+=14;}status.textContent='Solte o tipo na posição desejada.';
 };
 const pointerUp=event=>{const drag=pointerDrag;if(!drag||drag.id!==event.pointerId)return;event.preventDefault();const hit=document.elementFromPoint?.(event.clientX,event.clientY),row=rowFor(hit),target=row?.dataset.contactTypeRow;if(drag.moved&&(target||hit&&list.contains(hit))){if(target)preview.moveAt(target,event);void commitPreview(drag.key);}else clearDrag();};
 const pointerCancel=event=>{if(!pointerDrag||pointerDrag.id!==event.pointerId)return;clearDrag();if(current()&&!busy)status.textContent='Ordenação cancelada.';};
 list.addEventListener('pointermove',pointerMove);list.addEventListener('pointerup',pointerUp);list.addEventListener('pointercancel',pointerCancel);
 document.addEventListener?.('pointermove',pointerMove,{passive:false});document.addEventListener?.('pointerup',pointerUp);document.addEventListener?.('pointercancel',pointerCancel);
 busy=true;disable(true);try{if(await load())render();}catch(problem){if(current()){error.textContent=problem.message;error.hidden=false;status.textContent='Não foi possível carregar os tipos de contato.';}else dialog.close();}finally{busy=false;if(current())disable(false);}
 return dialog;
}
