const filterNames=['company','pipeline','stage','acquisition','qualification','lifecycle'];
export function readContactViews(storage,key) {
 try {
  const values=JSON.parse(storage.getItem(key)||'[]');
  if(!Array.isArray(values))return [];
  return values.filter(v=>v&&typeof v.id==='string'&&typeof v.name==='string'&&v.name.trim()).slice(0,12).map(v=>({
   id:v.id.slice(0,80),name:v.name.trim().slice(0,60),q:String(v.q||'').slice(0,160),scope:['all','name','company'].includes(v.scope)?v.scope:'all',
   filters:Object.fromEntries(filterNames.map(name=>[name,String(v.filters?.[name]||'').slice(0,160)]))
  }));
 }catch{return [];}
}
export function bindContactViews({root,storage,key,readCurrent,applyView,openModal,closeModals,toast,isCurrent=()=>true}) {
 const toolbar=root.querySelector('.table-toolbar');
 const group=document.createElement('div');group.className='saved-contact-views';
 group.innerHTML='<select aria-label="Visualizações salvas"></select><button type="button" class="ghost-button">Salvar visualização</button><button type="button" class="ghost-button" aria-label="Excluir visualização salva" title="Excluir visualização salva">Excluir visão</button>';
 toolbar.append(group);
 const select=group.querySelector('select'),[save,remove]=group.querySelectorAll('button');
 let views=readContactViews(storage,key);
 function draw(id='') {
  select.replaceChildren(new Option('Visualizações salvas',''));
  for(const view of views)select.add(new Option(view.name,view.id));
  select.value=id;remove.disabled=!select.value;
 }
 function persist(){try{storage.setItem(key,JSON.stringify(views));return true;}catch{toast('Preferência não salva','O navegador não permitiu salvar esta visualização.','error');return false;}}
 select.onchange=()=>{if(!group.isConnected||!isCurrent())return;remove.disabled=!select.value;const view=views.find(v=>v.id===select.value);if(view)applyView(view);};
 save.onclick=()=>{
  if(!group.isConnected||!isCurrent())return;
  const selected=views.find(v=>v.id===select.value);
  const host=document.querySelector('#detail-modal-content');
  host.innerHTML='<h2>Salvar visualização de contatos</h2><p>Salva os filtros e a busca neste navegador, para este usuário e esta empresa.</p><form id="save-contact-view"><label>Nome<input name="name" required maxlength="60" placeholder="Ex.: Leads sem resposta"></label><div class="modal-actions"><button type="button" class="ghost-button">Cancelar</button><button class="primary-button" type="submit">Salvar visualização</button></div></form>';
  host.querySelector('input').value=selected?.name||'';
  host.querySelector('[type=button]').onclick=closeModals;
  host.querySelector('form').onsubmit=event=>{
   event.preventDefault();if(!group.isConnected||!isCurrent())return closeModals();
   const name=host.querySelector('input').value.trim();if(!name)return;
   const existing=views.find(v=>v.name===name);
   if(!existing&&views.length>=12)return toast('Limite de visualizações','Exclua uma visualização para salvar outra.','error');
   const view={...readCurrent(),id:existing?.id||crypto.randomUUID(),name};
   const before=views;views=views.filter(v=>v.id!==view.id).concat(view);
   if(!persist()){views=before;return;}
   draw(view.id);closeModals();toast('Visualização salva','Ela pode ser aberta novamente pelo seletor.');
  };
  openModal('detail-modal');
 };
 remove.onclick=()=>{if(!group.isConnected||!isCurrent())return;const before=views;views=views.filter(v=>v.id!==select.value);if(!persist()){views=before;return;}draw();};
 draw();
}
