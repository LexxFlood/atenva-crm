const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const roleLabels={owner:'Administrador',admin:'Administrador',manager:'Gestor',agent:'Atendente'};
const nameKey=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
const rosterLimit=100;
const normalizeIds=ids=>[...new Set((Array.isArray(ids)?ids:[]).map(Number).filter(id=>Number.isSafeInteger(id)&&id>0))].sort((a,b)=>a-b);
function distributionStyles(){if(!document.head||document.getElementById?.('sales-automation-style'))return;const link=document.createElement('link');link.id='sales-automation-style';link.rel='stylesheet';link.href='/assets/sales-automation.css?v=20261201.1';document.head.append(link);}
export function renderSalesAutomation(host,{config,sellers},{api,toast,isCurrent,isAlive=isCurrent}){
 distributionStyles();
 const people=[...new Map((Array.isArray(sellers)?sellers:[]).filter(person=>Number.isSafeInteger(Number(person.id))&&Number(person.id)>0&&(person.is_active===undefined||Number(person.is_active)===1)).map(person=>[Number(person.id),{...person,id:Number(person.id)}])).values()];
 const selectedIds=new Set(normalizeIds(config.seller_ids)),section=document.createElement('section');section.className='panel automation-panel lead-distribution-workspace';
 section.innerHTML=`<header class="lead-distribution-heading"><div><h3>Distribuição de leads</h3><p>Organize o plantão para dividir os novos leads do WhatsApp entre sua equipe.</p></div><span class="lead-distribution-badge" data-distribution-badge></span></header>
 <form data-lead-distribution-form><fieldset class="lead-distribution-fields">
 <label class="lead-distribution-power"><span><strong>Ativar distribuição automática</strong><small>As alterações entram em vigor ao salvar.</small></span><span class="lead-distribution-switch"><input type="checkbox" name="distribution" ${config.distribution_enabled?'checked':''}><span aria-hidden="true"></span></span></label>
 <div class="lead-distribution-layout"><fieldset class="lead-distribution-roster"><legend>Equipe do plantão</legend><p>Selecione quem está disponível para receber novos leads. Até 100 participantes.</p>
 ${people.length?`<div class="lead-distribution-tools"><label>Buscar na equipe<input type="search" placeholder="Nome do participante" data-distribution-search autocomplete="off"></label><div><button type="button" class="link-button" data-distribution-all>Selecionar todos</button><button type="button" class="link-button" data-distribution-clear>Limpar seleção</button></div></div><p class="lead-distribution-results" data-distribution-results aria-live="polite"></p><div class="lead-distribution-people">${people.map(person=>`<label class="lead-distribution-person" data-distribution-seller data-seller-name="${escape(nameKey(person.name))}"><input type="checkbox" name="seller" value="${person.id}" ${selectedIds.has(person.id)?'checked':''}><span class="lead-distribution-avatar" aria-hidden="true">${escape(String(person.name||'').match(/[\p{L}\p{N}]+/gu)?.slice(0,2).map(part=>part[0]).join('').toUpperCase()||'AT')}</span><span class="lead-distribution-person-copy"><strong>${escape(person.name)}</strong><small>${escape(roleLabels[person.role]||'Atendente')}</small></span><span data-seller-state></span></label>`).join('')}</div><p class="lead-distribution-empty" data-distribution-no-results hidden>Nenhum participante encontrado. Tente outro nome.</p>`:'<div class="lead-distribution-empty"><strong>Nenhum atendente ativo nesta empresa.</strong><p>Cadastre ou ative os acessos em Configurações da Conta para montar o plantão.</p></div>'}
 </fieldset><aside class="lead-distribution-preview" aria-label="Resumo do plantão"><h4>Ordem do rodízio</h4><p class="lead-distribution-total"><strong data-distribution-count></strong><span>participantes selecionados</span></p><p data-distribution-summary></p><ol data-distribution-order></ol><p class="lead-distribution-example" data-distribution-example></p><p class="lead-distribution-rule">A sequência se repete a partir da última distribuição. Vale para todos os funis de vendas, inclusive com Avanço Automático.</p></aside></div>
 <p class="lead-distribution-note">Somente novos leads entram no rodízio. Negócios existentes e responsáveis definidos manualmente continuam como estão.</p>
 <footer class="lead-distribution-footer"><p role="status" aria-live="polite" data-sales-status></p><button class="primary-button" type="submit">Salvar distribuição</button></footer></fieldset></form>`;
 host.replaceChildren(section);
 const form=section.querySelector('form'),fieldset=form.querySelector('fieldset'),status=section.querySelector('[data-sales-status]'),saveButton=section.querySelector('[type=submit]');
 let saving=false,saved={distribution_enabled:Boolean(config.distribution_enabled),seller_ids:normalizeIds(config.seller_ids)};
 const read=()=>{const data=new FormData(form);return {distribution_enabled:data.has('distribution'),seller_ids:normalizeIds(data.getAll('seller')).filter(id=>people.some(person=>person.id===id))};};
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const cards=()=>[...section.querySelectorAll?.('[data-distribution-seller]')||[]];
 const setStatus=(message,error=false)=>{status.textContent=message;status.classList?.toggle('is-error',error);};
 function sync({changed=false,initial=false}={}){
  if(!initial&&!isAlive())return;
  const body=read(),dirty=!same(body,saved),selected=body.seller_ids.map(id=>people.find(person=>person.id===id)),count=section.querySelector('[data-distribution-count]'),summary=section.querySelector('[data-distribution-summary]'),badge=section.querySelector('[data-distribution-badge]'),order=section.querySelector('[data-distribution-order]');
  if(count)count.textContent=String(selected.length);
  if(summary)summary.textContent=selected.length?(body.distribution_enabled?'Os novos leads alternam entre os participantes abaixo.':'Plantão selecionado. Ative a distribuição e salve para começar.'):'Selecione os atendentes, ative a distribuição automática e clique em “Salvar distribuição”.';
  if(order){order.innerHTML=selected.map(person=>`<li>${escape(person.name)}</li>`).join('');order.hidden=!selected.length;}
  const example=section.querySelector('[data-distribution-example]');if(example){example.hidden=!selected.length;example.textContent=selected.length?'Exemplo do rodízio: '+Array.from({length:4},(_,index)=>`lead ${index+1} → ${selected[index%selected.length].name}`).join('; ')+'.':'';}
  if(badge){badge.textContent=dirty?'Alterações não salvas':saved.distribution_enabled?(selected.length?'Distribuição ativa':'Sem participantes disponíveis'):'Distribuição pausada';badge.classList?.toggle('is-active',saved.distribution_enabled&&selected.length>0&&!dirty);badge.classList?.toggle('is-draft',dirty);}
  for(const card of cards()){const checked=card.querySelector('input').checked,label=card.querySelector('[data-seller-state]');card.classList.toggle('is-selected',checked);if(label)label.textContent=checked?'No plantão':'Disponível';}
  if(saveButton){saveButton.disabled=saving||!dirty;saveButton.textContent=saving?'Salvando…':'Salvar distribuição';}
  const clear=section.querySelector('[data-distribution-clear]');if(clear)clear.disabled=!selected.length||saving;
  if(changed)setStatus(dirty?'Alterações ainda não salvas.':'Todas as alterações estão salvas.');
 }
 function filter(){
  const search=section.querySelector('[data-distribution-search]'),query=nameKey(search?.value).trim();let visible=0;
  for(const card of cards()){card.hidden=!card.dataset.sellerName.includes(query);if(!card.hidden)visible++;}
  const empty=section.querySelector('[data-distribution-no-results]');if(empty)empty.hidden=visible>0;
  const result=section.querySelector('[data-distribution-results]');if(result)result.textContent=query?`${visible} de ${people.length} participantes encontrados. A pesquisa mantém sua seleção.`:`${people.length} ${people.length===1?'pessoa disponível':'pessoas disponíveis'} nesta empresa.`;
  const all=section.querySelector('[data-distribution-all]');if(all){all.textContent=query?(visible>rosterLimit?'Selecionar até 100 resultados':'Selecionar resultados'):(people.length>rosterLimit?'Selecionar até 100':'Selecionar todos');all.disabled=visible===0||saving;}
 }
 form.onchange=event=>{if(saving||!isCurrent())return;if(read().seller_ids.length>rosterLimit){if(event?.target?.name==='seller')event.target.checked=false;sync();setStatus('O plantão permite até 100 participantes. Desmarque alguém antes de incluir outra pessoa.',true);return;}sync({changed:true});};
 const allButton=section.querySelector('[data-distribution-all]');if(allButton)allButton.onclick=()=>{if(saving||!isCurrent())return;let count=read().seller_ids.length;const visible=cards().filter(card=>!card.hidden);for(const card of visible){const input=card.querySelector('input');if(!input.checked&&count<rosterLimit){input.checked=true;count++;}}sync({changed:true});if(visible.some(card=>!card.querySelector('input').checked))setStatus('Plantão no limite de 100 participantes. Desmarque alguém para incluir outra pessoa.');};
 const clearButton=section.querySelector('[data-distribution-clear]');if(clearButton)clearButton.onclick=()=>{if(saving||!isCurrent())return;for(const input of section.querySelectorAll?.('[name=seller]')||[])input.checked=false;sync({changed:true});};
 const search=section.querySelector('[data-distribution-search]');if(search)search.oninput=()=>{if(isCurrent()&&!saving)filter();};
 form.onsubmit=async event=>{
  event.preventDefault();if(saving||!isCurrent())return;
  const body=read();
  if(body.distribution_enabled&&!body.seller_ids.length){setStatus('Selecione ao menos um atendente para ativar a distribuição.',true);return;}
  if(body.seller_ids.length>rosterLimit){setStatus('Selecione até 100 participantes para o plantão.',true);return;}
  if(same(body,saved)){setStatus('Todas as alterações estão salvas.');return;}
  saving=true;fieldset.disabled=true;form.setAttribute('aria-busy','true');if(saveButton){saveButton.disabled=true;saveButton.textContent='Salvando…';}setStatus('Salvando distribuição…');
  try{const response=await api('/api/sales-automation',{method:'PUT',body});if(!isAlive())return;const confirmed=response?.config;saved=confirmed?{distribution_enabled:Boolean(confirmed.distribution_enabled),seller_ids:normalizeIds(confirmed.seller_ids)}:body;setStatus(saved.distribution_enabled?'Distribuição ativa para os próximos novos leads.':'Distribuição pausada. Os responsáveis atuais foram preservados.');if(isCurrent())toast('Distribuição atualizada','O plantão foi salvo.');}
  catch(error){if(isAlive()){setStatus(error.message||'Não foi possível salvar. Tente novamente.',true);if(isCurrent())toast('Não foi possível salvar',error.message,'error');}}
  finally{saving=false;if(isAlive()){fieldset.disabled=false;form.setAttribute('aria-busy','false');sync();filter();}}
 };
 sync({initial:true});filter();setStatus(same(read(),saved)?(saved.distribution_enabled?'Todas as alterações estão salvas.':'A distribuição está pausada. Selecione os atendentes, ative e salve para começar.'):'Revise os participantes disponíveis e salve o plantão.');return section;
}
