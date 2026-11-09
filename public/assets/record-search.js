export function openRecordSearch({host,api,escapeHtml:esc,openModal,scopeKey,isOpen,onResult,views,onNavigate}) {
  const initialScope=scopeKey();
  let generation=0,timer,controller,disposed=false;
  host.innerHTML='<h2>Pesquisar no Atenva</h2><label class="record-search-label">Contatos, empresas, negócios ou tarefas<input id="record-search-input" type="search" autocomplete="off" maxlength="160" placeholder="Digite pelo menos 2 caracteres"></label><p id="record-search-status" role="status" aria-live="polite">Escolha uma área ou pesquise um registro.</p><div id="record-search-results" class="record-search-results"></div>';
  const input=host.querySelector('input'),results=host.querySelector('#record-search-results'),status=host.querySelector('#record-search-status');
  const labels={contact:'Contato',company:'Empresa',deal:'Negócio',task:'Tarefa'};
  const valid=()=>!disposed&&initialScope===scopeKey()&&isOpen();
  function drawViews(query='') {
    results.innerHTML=views.filter(v=>!query||v.label.toLowerCase().includes(query)).map(v=>`<button type="button" data-search-view="${esc(v.view)}"><strong>${esc(v.label)}</strong><small>Abrir área</small></button>`).join('');
    results.querySelectorAll('[data-search-view]').forEach(button=>button.onclick=()=>{if(valid())onNavigate(button.dataset.searchView);});
  }
  async function search() {
    const query=input.value.trim(),version=++generation;
    controller?.abort();
    if(query.length<2){status.textContent='Digite pelo menos 2 caracteres para pesquisar registros.';drawViews(query.toLowerCase());return;}
    status.textContent='Pesquisando…';results.setAttribute('aria-busy','true');controller=new AbortController();
    try {
      const response=await api('/api/search?'+new URLSearchParams({q:query}),{signal:controller.signal});
      if(!valid()||version!==generation)return;
      results.removeAttribute('aria-busy');
      status.textContent=response.results.length?`${response.results.length} resultado(s).`:'Nenhum registro encontrado.';
      results.innerHTML=response.results.map((item,index)=>`<button type="button" data-search-result="${index}"><small>${esc(labels[item.type]||'Registro')}</small><strong>${esc(item.title)}</strong><span>${esc(item.subtitle||'')}</span></button>`).join('');
      results.querySelectorAll('[data-search-result]').forEach(button=>button.onclick=async()=>{
        if(!valid())return;button.disabled=true;
        try{await onResult(response.results[Number(button.dataset.searchResult)],valid);}catch(error){if(valid()){status.textContent=error.message;button.disabled=false;}}
      });
    }catch(error){if(valid()&&version===generation&&error.name!=='AbortError'){results.removeAttribute('aria-busy');status.textContent='Não foi possível pesquisar. Tente novamente.';results.innerHTML='';}}
  }
  input.oninput=()=>{generation++;controller?.abort();clearTimeout(timer);timer=setTimeout(search,220);};
  host.onkeydown=event=>{
    if(!['ArrowDown','ArrowUp'].includes(event.key))return;
    const buttons=[...results.querySelectorAll('button:not(:disabled)')];
    if(!buttons.length)return;
    event.preventDefault();const current=buttons.indexOf(document.activeElement);
    buttons[(current+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
  };
  drawViews();openModal('detail-modal');input.focus();
  return ()=>{disposed=true;generation++;clearTimeout(timer);controller?.abort();host.onkeydown=null;};
}
