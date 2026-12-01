const escape=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const protectedType=item=>item?.protected===true||['lead','customer'].includes(item?.key);

export async function openContactTypes({api,permissions={create:true,edit:true,delete:true},isCurrent=()=>true,onChange=()=>{}}){
 if(!isCurrent())return;
 const dialog=document.createElement('dialog');dialog.className='task-types-dialog company-preferences-dialog';dialog.tabIndex=-1;dialog.ariaLabel='Tipos de contato';
 dialog.innerHTML='<header><div><small>Preferências da empresa</small><h2>Tipos de contato</h2></div><button type="button" data-close aria-label="Fechar tipos de contato">×</button></header><p>Configure os tipos disponíveis para os contatos desta empresa. Somente contatos classificados como Lead participam dos funis e das métricas comerciais. Lead e Cliente são tipos permanentes.</p><form data-contact-type-create data-catalog-create><label>Nome<input name="label" maxlength="60" placeholder="Novo tipo de contato" required></label><button type="submit" class="primary-button">Adicionar</button></form><p data-contact-type-status role="status">Carregando…</p><p data-contact-type-error role="alert" hidden></p><div class="task-type-editor-list" data-contact-type-list aria-label="Tipos de contato desta empresa"></div><footer><button type="button" class="primary-button" data-close>Concluir</button></footer>';
 document.body.append(dialog);dialog.showModal();
 const list=dialog.querySelector('[data-contact-type-list]'),status=dialog.querySelector('[data-contact-type-status]'),error=dialog.querySelector('[data-contact-type-error]'),create=dialog.querySelector('[data-contact-type-create]');
 let items=[],busy=false,removing=null;
 const current=()=>dialog.isConnected&&isCurrent();
 const close=()=>{if(!busy)dialog.close();};
 dialog.querySelectorAll('[data-close]').forEach(button=>button.onclick=close);
 dialog.onclose=()=>dialog.remove();dialog.oncancel=event=>{if(busy)event.preventDefault();};
 dialog.addEventListener('keydown',event=>{if(event.key==='Escape')event.stopPropagation();});
 const disable=value=>{
  dialog.querySelectorAll('button,input,select').forEach(node=>node.disabled=value);
  create.hidden=!permissions.create;
  if(!value){create.querySelectorAll('input,button').forEach(node=>node.disabled=!permissions.create);list.querySelectorAll('[data-contact-type-edit] input,[data-contact-type-edit] [type=submit]').forEach(node=>node.disabled=!permissions.edit);}
 };
 function render(){
  list.innerHTML=items.map(item=>`<div data-contact-type-row="${escape(item.key)}"><form data-contact-type-edit="${escape(item.key)}"><label><span>Nome do tipo</span><input name="label" value="${escape(item.label)}" maxlength="60" required><small>${Number(item.usage_count)||0} contato(s)${protectedType(item)?' · Tipo permanente':''}</small></label>${permissions.edit?'<button type="submit" class="ghost-button">Salvar</button>':''}${permissions.delete&&!protectedType(item)?`<button type="button" class="ghost-button danger" data-remove-type="${escape(item.key)}">Excluir</button>`:''}</form>${removing===item.key?`<form data-contact-type-remove="${escape(item.key)}"><label>Reclassificar contatos como<select name="replacement_key" required><option value="">Selecione outro tipo</option>${items.filter(candidate=>candidate.key!==item.key).map(candidate=>`<option value="${escape(candidate.key)}">${escape(candidate.label)}</option>`).join('')}</select><small>Todos os contatos de ${escape(item.label)} receberão o tipo escolhido. Os contatos, conversas, negócios e históricos serão preservados. Ao escolher Lead, os contatos passam a participar dos funis e métricas comerciais.</small></label><button type="button" class="ghost-button" data-cancel-remove>Cancelar</button><button type="submit" class="ghost-button danger">Excluir e reclassificar</button></form>`:''}</div>`).join('');
  status.textContent=`${items.length} tipo(s) · alterações salvas por ação`;
  disable(busy);
 }
 async function load(){
  const loaded=await api('/api/contact-types',{fresh:true});
  if(!current()){dialog.close();return false;}
  items=Array.isArray(loaded)?loaded:[];
  return true;
 }
 async function save(action,key,body){
  if(busy||!permissions[action])return false;
  if(!current()){dialog.close();return false;}
  if(action==='delete'&&protectedType(items.find(item=>item.key===key)))return false;
  busy=true;disable(true);error.hidden=true;status.textContent='Salvando…';
  try{
   await api(action==='create'?'/api/contact-types':`/api/contact-types/${encodeURIComponent(key)}`,{method:{create:'POST',edit:'PATCH',delete:'DELETE'}[action],body});
   if(!current()){dialog.close();return false;}
   if(!await load())return false;
   await onChange(items);
   if(!current()){dialog.close();return false;}
   removing=null;render();status.textContent='Tipos de contato salvos para esta empresa.';return true;
  }catch(problem){
   if(!current()){dialog.close();return false;}
   error.textContent=problem.message;error.hidden=false;status.textContent='Não foi possível salvar. Tente novamente.';return false;
  }finally{busy=false;if(current())disable(false);}
 }
 dialog.addEventListener('submit',async event=>{
  event.preventDefault();const form=event.target;
  if(form===create){if(await save('create',null,{label:form.elements.label.value})){form.elements.label.value='';form.elements.label.focus();}return;}
  const key=form.dataset.contactTypeEdit||form.dataset.contactTypeRemove,item=items.find(candidate=>candidate.key===key);if(!item)return;
  if(form.dataset.contactTypeRemove){const replacement=form.elements.replacement_key.value;if(!items.some(candidate=>candidate.key===replacement&&candidate.key!==key))return;await save('delete',key,{replacement_key:replacement});}
  else await save('edit',key,{label:form.elements.label.value});
 });
 dialog.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button||busy)return;
  if(!current()){dialog.close();return;}
  if(button.hasAttribute('data-cancel-remove')){removing=null;render();return;}
  const key=button.dataset.removeType,item=items.find(candidate=>candidate.key===key);
  if(item&&permissions.delete&&!protectedType(item)){removing=key;render();list.querySelector('[name=replacement_key]')?.focus();}
 });
 busy=true;disable(true);
 try{if(await load())render();}catch(problem){if(current()){error.textContent=problem.message;error.hidden=false;status.textContent='Não foi possível carregar os tipos de contato.';}else dialog.close();}finally{busy=false;if(current())disable(false);}
 return dialog;
}
