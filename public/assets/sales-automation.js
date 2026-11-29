const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderSalesAutomation(host,{config,sellers},{api,toast,isCurrent}){
 const section=document.createElement('section');section.className='panel automation-panel';
 section.innerHTML=`<div class="panel-header"><div><h3>Distribuição de leads</h3><span>Escolha quem está no plantão para receber os novos leads do WhatsApp.</span></div></div><form class="qualification-form" data-lead-distribution-form><fieldset style="border:0;padding:0;margin:0;min-width:0"><label class="automation-toggle"><input type="checkbox" name="distribution" ${config.distribution_enabled?'checked':''}><span><strong>Ativar distribuição automática</strong><small>Cada novo lead vai para o próximo atendente selecionado, alternando entre os participantes.</small></span></label><fieldset><legend>Atendentes deste plantão</legend>${sellers.map(s=>`<label class="automation-toggle"><input type="checkbox" name="seller" value="${s.id}" ${config.seller_ids.includes(s.id)?'checked':''}><span>${escape(s.name)}</span></label>`).join('')||'<p>Nenhum atendente ativo nesta empresa. Cadastre ou ative os acessos em Configurações da Conta.</p>'}</fieldset><p>Vale para novos leads em todos os funis de vendas, inclusive os que usam Avanço Automático. Negócios existentes e responsáveis escolhidos manualmente são preservados.</p><div class="form-footer"><button class="primary-button" type="submit">Salvar distribuição</button><span role="status" aria-live="polite" data-sales-status></span></div></fieldset></form>`;
 host.replaceChildren(section);
 let saving=false;
 section.querySelector('form').onsubmit=async event=>{
  event.preventDefault();if(saving||!isCurrent())return;
  const form=event.currentTarget,fieldset=form.querySelector('fieldset'),status=section.querySelector('[data-sales-status]'),data=new FormData(form);
  const body={distribution_enabled:data.has('distribution'),seller_ids:data.getAll('seller').map(Number)};
  if(body.distribution_enabled&&!body.seller_ids.length){status.textContent='Selecione ao menos um atendente para ativar a distribuição.';return;}
  saving=true;fieldset.disabled=true;form.setAttribute('aria-busy','true');status.textContent='Salvando…';
  try{await api('/api/sales-automation',{method:'PUT',body});if(!isCurrent())return;status.textContent=body.distribution_enabled?'Distribuição ativa para os próximos novos leads.':'Distribuição desativada. Os responsáveis atuais foram preservados.';toast('Distribuição atualizada','O plantão foi salvo.');}
  catch(error){if(isCurrent()){status.textContent=error.message;toast('Não foi possível salvar',error.message,'error');}}
  finally{saving=false;if(isCurrent()){fieldset.disabled=false;form.setAttribute('aria-busy','false');}}
 };
 return section;
}
