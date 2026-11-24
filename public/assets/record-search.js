const fold=value=>String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');

// The application supplies only actions the current person is allowed to use.
export function matchLocalSearch(views,query=''){
 const text=fold(query),terms=text.split(' ').filter(Boolean);
 if(String(query).trim()&&!text)return [];
 return (Array.isArray(views)?views:[]).map((item,index)=>{const label=fold(item.label),keywords=Array.isArray(item.keywords)?item.keywords.join(' '):item.keywords,haystack=fold([item.label,keywords,item.description,item.section].filter(Boolean).join(' '));return {item,index,label,haystack};})
  .filter(entry=>terms.every(term=>entry.haystack.includes(term)))
  .sort((a,b)=>{if(!text)return a.index-b.index;const score=entry=>entry.label===text?4:entry.label.startsWith(text)?3:entry.label.includes(text)?2:1;return score(b)-score(a)||a.index-b.index;})
  .map(entry=>entry.item);
}

const groups=[['contact','Contatos'],['deal','Negócios'],['company','Empresas'],['pipeline','Funis'],['stage','Etapas'],['task','Tarefas'],['form','Formulários'],['knowledge','Conhecimento'],['campaign','Disparos'],['cadence','Relacionamentos']];
const types={contact:'Contato',deal:'Negócio',company:'Empresa',pipeline:'Funil',stage:'Etapa',task:'Tarefa',form:'Formulário',knowledge:'Conhecimento',campaign:'Disparo',cadence:'Relacionamento'};
function detail(item){
 const related=item.type==='contact'?[item.company_name,item.deal_title]:item.type==='deal'?[item.contact_name,item.company_name,item.pipeline_name,item.stage_name]:item.type==='task'?[item.contact_name,item.deal_title,item.assigned_name]:item.type==='stage'?[item.pipeline_name]:item.type==='company'?[item.contact_name]:[];
 const seen=new Set();return [item.subtitle,...related].filter(value=>{const key=fold(value);if(!key||seen.has(key))return false;seen.add(key);return true;}).join(' · ');
}

export function openRecordSearch({host,api,escapeHtml:esc,openModal,scopeKey,isOpen,onResult,views=[],onNavigate,onAction,onClose,document=host.ownerDocument||globalThis.document,debounceMs=150}){
 const initialScope=scopeKey();let generation=0,timer,controller,disposed=false,query='',remote=[],local=[],busy=false,failure='',selecting=false,activeKey='';
 host.innerHTML='<div class="record-search-heading"><p class="overline">Busca global</p><h2>Pesquisar no Atenva</h2></div><label class="record-search-label" for="record-search-input">Menus, opções e registros<input id="record-search-input" type="search" autocomplete="off" maxlength="160" placeholder="Nome, telefone, empresa, tarefa ou opção…" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="record-search-results" aria-describedby="record-search-status"></label><p id="record-search-status" role="status" aria-live="polite"></p><div id="record-search-results" class="record-search-results" role="listbox" aria-label="Resultados da pesquisa"></div><div class="record-search-feedback"><p data-search-error role="alert" hidden></p><button type="button" class="ghost-button" data-search-retry hidden>Tentar novamente</button></div><p class="record-search-help">↑ ↓ para escolher · Enter para abrir · Esc para fechar</p>';
 const input=host.querySelector('#record-search-input'),results=host.querySelector('#record-search-results'),status=host.querySelector('#record-search-status'),errorBox=host.querySelector('[data-search-error]'),retry=host.querySelector('[data-search-retry]');
 const valid=()=>!disposed&&host.isConnected&&host.querySelector('#record-search-input')===input&&initialScope===scopeKey()&&isOpen();
 const options=()=>[...results.querySelectorAll('[data-search-key]')];
 function markActive(key,focus=false){
  activeKey=key||'';const buttons=options();buttons.forEach(button=>button.setAttribute('aria-selected',String(button.dataset.searchKey===activeKey)));
  const active=buttons.find(button=>button.dataset.searchKey===activeKey);if(active)input.setAttribute('aria-activedescendant',active.id);else input.removeAttribute('aria-activedescendant');
  if(focus&&active){active.focus({preventScroll:true});active.scrollIntoView?.({block:'nearest'});}
 }
 async function choose(item,button,kind){
  if(!valid()||selecting||button.disabled)return;const version=generation,selectionValid=()=>valid()&&version===generation;selecting=true;failure='';errorBox.hidden=true;options().forEach(option=>option.disabled=true);status.textContent='Abrindo '+(item.label||item.title||'resultado')+'…';
  try{if(kind==='local'){if(onAction&&!item.view)await onAction(item,selectionValid);else await onNavigate?.(item.view,item,selectionValid);}else await onResult(item,selectionValid);}
  catch(error){if(selectionValid()){errorBox.textContent=error.message||'Não foi possível abrir este resultado.';errorBox.hidden=false;status.textContent='Escolha outro resultado ou tente abrir novamente.';}}
  finally{if(version===generation){selecting=false;if(valid())options().forEach(option=>option.disabled=false);}}
 }
 function draw(){
  if(!valid())return;
  const focused=document.activeElement,focusedKey=focused?.dataset?.searchKey,wasFocused=Boolean(focusedKey&&results.contains?.(focused));
  const localMarkup=local.length?'<section class="record-search-group" data-search-group="local" role="group" aria-labelledby="record-search-group-local"><h3 id="record-search-group-local">Acessos e opções <span>'+local.length+'</span></h3>'+local.map((item,index)=>'<button type="button" role="option" tabindex="-1" id="record-search-local-'+index+'" data-search-local="'+index+'" data-search-key="'+esc('local:'+String(item.id||item.view||item.label))+ '" aria-selected="false"><span class="record-search-result-kind">'+esc(item.section||'Atalho')+'</span><strong>'+esc(item.label)+'</strong><small>'+esc(item.description||'Abrir área')+'</small></button>').join('')+'</section>':'';
  const order=[...groups,...(remote.some(item=>!types[item.type])?[['other','Outros registros']]:[])];
  results.innerHTML=localMarkup+order.map(([type,label])=>{const items=remote.map((item,index)=>({item,index})).filter(({item})=>type==='other'?!types[item.type]:item.type===type);return items.length?'<section class="record-search-group" data-search-group="'+type+'" role="group" aria-labelledby="record-search-group-'+type+'"><h3 id="record-search-group-'+type+'">'+label+' <span>'+items.length+'</span></h3>'+items.map(({item,index})=>'<button type="button" role="option" tabindex="-1" id="record-search-result-'+index+'" data-search-result="'+index+'" data-search-key="'+esc('record:'+item.type+':'+item.id)+'" aria-selected="false"><span class="record-search-result-kind">'+esc(types[item.type]||'Registro')+'</span><strong>'+esc(item.title||types[item.type]||'Registro')+'</strong>'+(detail(item)?'<small>'+esc(detail(item))+'</small>':'')+'</button>').join('')+'</section>':'';}).join('');
  results.setAttribute('aria-busy',String(busy));
  status.textContent=busy?(local.length?local.length+' '+(local.length===1?'atalho disponível':'atalhos disponíveis')+'. ':'')+'Pesquisando registros…':query.length<2?(local.length?local.length+' '+(local.length===1?'opção disponível':'opções disponíveis')+'. ':'')+'Digite pelo menos 2 caracteres para pesquisar registros.':failure?(local.length?local.length+' '+(local.length===1?'atalho continua disponível':'atalhos continuam disponíveis')+'. ':'')+'A consulta aos registros não foi concluída.':local.length+remote.length?(local.length+remote.length)+' '+(local.length+remote.length===1?'resultado encontrado':'resultados encontrados')+'.':'Nenhum resultado encontrado. Tente outro nome, telefone ou opção.';
  errorBox.textContent=failure;errorBox.hidden=!failure;retry.hidden=!failure;retry.disabled=busy;
  results.querySelectorAll('[data-search-local]').forEach(button=>button.onclick=()=>choose(local[Number(button.dataset.searchLocal)],button,'local'));
  results.querySelectorAll('[data-search-result]').forEach(button=>button.onclick=()=>choose(remote[Number(button.dataset.searchResult)],button,'remote'));
  if(selecting)options().forEach(button=>button.disabled=true);
  const buttons=options(),key=focusedKey||activeKey,matching=buttons.find(button=>button.dataset.searchKey===key);markActive(matching?key:'',wasFocused&&Boolean(matching));
  if(wasFocused&&!matching)input.focus({preventScroll:true});
 }
 async function search(version){
  if(!valid()||version!==generation||query.length<2)return;controller=new AbortController();const text=query;
  try{const response=await api('/api/search?'+new URLSearchParams({q:text}),{signal:controller.signal});if(!valid()||version!==generation)return;if(!response||!Array.isArray(response.results))throw Error('A busca retornou uma resposta inválida. Tente novamente.');
   const seen=new Set();remote=response.results.filter(item=>{if(!item||typeof item.type!=='string'||item.id==null)return false;const key=item.type+':'+item.id;if(seen.has(key))return false;seen.add(key);return true;});failure='';
  }catch(error){if(!valid()||version!==generation)return;remote=[];failure=error.name==='AbortError'?'A consulta foi interrompida. Tente novamente.':error.message||'Não foi possível pesquisar os registros. Tente novamente.';}
  finally{if(valid()&&version===generation){busy=false;draw();}}
 }
 function update(){
  if(!valid())return;generation++;controller?.abort();clearTimeout(timer);query=input.value.trim();remote=[];failure='';activeKey='';selecting=false;local=matchLocalSearch(views,query);busy=query.length>=2;draw();if(busy){const version=generation;timer=setTimeout(()=>void search(version),Math.max(0,debounceMs));}
 }
 const keydown=event=>{
  if(!valid())return;
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cleanup();if(onClose)onClose();else document.querySelector('#detail-modal [data-close-modal]')?.click();return;}
  if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
   if((event.key==='Home'||event.key==='End')&&document.activeElement===input)return;
   const buttons=options().filter(button=>!button.disabled);if(!buttons.length)return;event.preventDefault();let index=buttons.indexOf(document.activeElement);if(index<0)index=buttons.findIndex(button=>button.dataset.searchKey===activeKey);const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:index<0?(event.key==='ArrowDown'?0:buttons.length-1):(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;markActive(buttons[next].dataset.searchKey,true);
  }else if(event.key==='Enter'&&document.activeElement===input){const buttons=options().filter(button=>!button.disabled),button=buttons.find(item=>item.dataset.searchKey===activeKey)||buttons[0];if(button){event.preventDefault();button.click();}}
 };
 function cleanup(){if(disposed)return;disposed=true;generation++;clearTimeout(timer);controller?.abort();if(host.onkeydown===keydown)host.onkeydown=null;if(input.oninput===update)input.oninput=null;}
 input.oninput=update;retry.onclick=()=>{if(!valid()||busy)return;generation++;failure='';busy=true;draw();void search(generation);};host.onkeydown=keydown;
 openModal('detail-modal');local=matchLocalSearch(views,'');draw();input.focus();
 return cleanup;
}
