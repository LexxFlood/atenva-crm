const statuses={open:'Em aberto',completed:'Suporte Concluído'};
const imageTypes=new Set(['image/png','image/jpeg','image/webp']);
const id=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null;
const normalized=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

// Only imported when the platform's Support tab is opened. The captured API
// context supplies authentication; attachments never receive a public URL.
export function createPlatformSupportWorkspace({root,api,isCurrent,escapeHtml,icon,toast,createObjectURL=value=>URL.createObjectURL(value),revokeObjectURL=value=>URL.revokeObjectURL(value)}){
 const esc=value=>escapeHtml(String(value??''));
 let destroyed=false,version=0,rows=[],filter='open',search='',limit=50,pending=null,preview=0,urls=[],hasMore=false,offset=0;
 const current=()=>!destroyed&&isCurrent()&&root.isConnected!==false;
 const revoke=()=>{urls.forEach(revokeObjectURL);urls=[];};
 function destroy(){destroyed=true;version++;preview++;revoke();}
 function validTicket(ticket){return ticket&&id(ticket.id)&&id(ticket.company_id)&&typeof ticket.ticket_uuid==='string'&&ticket.ticket_uuid.length>0&&typeof ticket.description==='string'&&typeof ticket.company_name==='string'&&Object.hasOwn(statuses,ticket.status)&&Array.isArray(ticket.attachments)&&ticket.attachments.length<=6;}
 const date=value=>{const parsed=new Date(value);return Number.isNaN(parsed.getTime())?'—':parsed.toLocaleString('pt-BR');};
 function paint(){
  if(!current())return;preview++;revoke();
  const query=normalized(search),filtered=rows.filter(ticket=>(!filter||ticket.status===filter)&&(!query||normalized(`${ticket.company_name} ${ticket.description} ${ticket.creator_name||''}`).includes(query)));
  root.innerHTML=`<div class="platform-admin-section-heading"><div><h3 id="platform-support-title">Suporte</h3><p>Acompanhe as solicitações das organizações e compartilhe a conclusão com a equipe de cada empresa.</p></div><button type="button" class="ghost-button" data-support-refresh>${icon('refresh')} Atualizar</button></div><div class="platform-admin-toolbar"><label class="platform-admin-search">Buscar solicitação${icon('search')}<input type="search" data-support-search placeholder="Organização ou descrição" value="${esc(search)}"></label><label>Status<select data-support-status><option value="open" ${filter==='open'?'selected':''}>Em aberto</option><option value="completed" ${filter==='completed'?'selected':''}>Suporte Concluído</option><option value="" ${filter===''?'selected':''}>Todos os status</option></select></label><span role="status">${filtered.length} ${filtered.length===1?'solicitação':'solicitações'}${hasMore?' carregadas':''}</span></div><div class="platform-support-tickets">${filtered.length?filtered.slice(0,limit).map(ticket=>`<article class="platform-support-ticket" data-support-ticket="${ticket.id}"><div class="platform-support-ticket-heading"><div><h4>${esc(ticket.company_name)}</h4><small>${esc(ticket.creator_name||ticket.creator_email||'Equipe da organização')} · ${esc(date(ticket.created_at))}</small></div><span class="platform-admin-status ${ticket.status==='completed'?'status-active':'status-trial'}">${statuses[ticket.status]}</span></div><p class="platform-support-description">${esc(ticket.description)}</p>${ticket.status==='completed'?`<p class="platform-support-completion">Concluído em ${esc(date(ticket.completed_at))}${ticket.completed_by_name?` por ${esc(ticket.completed_by_name)}`:''}</p>`:''}<div class="platform-admin-row-actions">${ticket.attachments.length?`<button type="button" class="ghost-button" data-support-prints="${ticket.id}">${icon('image')} Ver prints (${ticket.attachments.length})</button>`:''}${ticket.status==='open'?`<button type="button" class="primary-button" data-support-complete="${ticket.id}">${icon('check')} Suporte Concluído</button>`:''}</div><p data-support-error="${ticket.id}" role="alert" hidden></p><div data-support-gallery="${ticket.id}" class="platform-support-gallery" hidden></div></article>`).join(''):'<p class="platform-admin-empty">Nenhuma solicitação corresponde aos filtros.</p>'}</div>${filtered.length>limit?'<button type="button" class="ghost-button platform-admin-load-more" data-support-more>Carregar mais solicitações</button>':''}${hasMore?'<button type="button" class="ghost-button platform-admin-load-more" data-support-next-page>Carregar solicitações anteriores</button>':''}`;
  root.querySelector('[data-support-refresh]').onclick=()=>render();
  root.querySelector('[data-support-status]').onchange=event=>{if(current()){filter=event.target.value;limit=50;return render();}};
  root.querySelector('[data-support-search]').oninput=event=>{if(!current())return;search=event.target.value;limit=50;const position=event.target.selectionStart;paint();const control=root.querySelector('[data-support-search]');control?.focus();control?.setSelectionRange?.(position,position);};
  root.querySelector('[data-support-more]')?.addEventListener('click',()=>{if(current()){limit+=50;paint();}});
  const more=root.querySelector('[data-support-next-page]');if(more)more.onclick=async()=>{
   if(!current()||more.disabled)return;more.disabled=true;more.textContent='Carregando…';
   try{const page=await api(`/api/platform/support/tickets?limit=100&offset=${offset}${filter?'&status='+filter:''}`,{fresh:true});if(!current()||more.isConnected===false)return;if(!Array.isArray(page)||!page.every(validTicket))throw Error('Não foi possível carregar as solicitações anteriores.');hasMore=page.length===100;offset+=page.length;const known=new Set(rows.map(row=>row.ticket_uuid));rows.push(...page.filter(row=>!known.has(row.ticket_uuid)));limit+=100;paint();}
   catch(error){if(current()&&more.isConnected!==false){more.disabled=false;more.textContent='Tentar carregar solicitações anteriores';toast?.('Não foi possível carregar',error.message,'error');}}
  };
  root.querySelectorAll('[data-support-complete]').forEach(button=>button.onclick=async()=>{
   const ticket=rows.find(row=>row.id===Number(button.dataset.supportComplete));if(!current()||button.disabled||!ticket||ticket.status!=='open')return;
   button.disabled=true;button.textContent='Salvando conclusão…';const error=root.querySelector(`[data-support-error="${ticket.id}"]`);error.hidden=true;
   try{const updated=await api(`/api/platform/support/tickets/${ticket.id}`,{method:'PATCH',body:{status:'completed'}});if(!current())return;if(!validTicket(updated)||Number(updated.id)!==ticket.id||updated.ticket_uuid!==ticket.ticket_uuid||updated.company_id!==ticket.company_id||updated.status!=='completed')throw Error('Não foi possível confirmar a conclusão. Atualize a lista antes de tentar novamente.');rows=rows.map(row=>row.id===ticket.id?updated:row);paint();toast?.('Suporte concluído','A organização já pode consultar o novo status.');}
   catch(failure){if(current()&&button.isConnected!==false){error.textContent=failure.message||'Não foi possível concluir o suporte.';error.hidden=false;button.disabled=false;button.textContent='Suporte Concluído';}}
  });
  root.querySelectorAll('[data-support-prints]').forEach(button=>button.onclick=()=>showPrints(Number(button.dataset.supportPrints)));
 }
 async function showPrints(ticketId){
  const ticket=rows.find(row=>row.id===ticketId);if(!current()||!ticket)return;const gallery=root.querySelector(`[data-support-gallery="${ticketId}"]`),ticketVersion=++preview;
  revoke();root.querySelectorAll('[data-support-gallery]').forEach(node=>{node.innerHTML='';node.hidden=true;});gallery.hidden=false;gallery.innerHTML='<p role="status">Carregando prints…</p>';
  const same=()=>current()&&preview===ticketVersion&&gallery.isConnected!==false;
  try{
   const images=[];
   for(const attachment of ticket.attachments){
    if(!id(attachment.id))throw Error('Print indisponível.');
    const image=await api(`/api/platform/support/tickets/${ticket.id}/attachments/${attachment.id}`,{fresh:true});if(!same())return;
    if(!image||Number(image.id)!==Number(attachment.id)||!imageTypes.has(image.mime_type)||!Number.isSafeInteger(image.size)||image.size<1||image.size>250000||typeof image.data_base64!=='string'||image.data_base64.length>333336||!/^[A-Za-z0-9+/]+={0,2}$/.test(image.data_base64))throw Error('Não foi possível carregar este print.');
    const binary=atob(image.data_base64);if(binary.length!==image.size)throw Error('O print recebido está incompleto.');
    const bytes=Uint8Array.from(binary,character=>character.charCodeAt(0)),url=createObjectURL(new Blob([bytes],{type:image.mime_type}));urls.push(url);images.push({url,name:image.name||attachment.name||'Print do suporte'});
   }
   if(!same())return;gallery.innerHTML=`<button type="button" class="table-action" data-support-close-prints>Fechar prints</button><div class="platform-support-images">${images.map(image=>`<a href="${esc(image.url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(image.url)}" alt="${esc(image.name)}" loading="lazy"><span>${esc(image.name)}</span></a>`).join('')}</div>`;gallery.querySelector('[data-support-close-prints]').onclick=()=>{if(same()){preview++;revoke();gallery.innerHTML='';gallery.hidden=true;}};
  }catch(error){if(same()){revoke();gallery.innerHTML=`<p role="alert">${esc(error.message||'Não foi possível carregar os prints.')}</p>`;}}
 }
 async function render({initialRead=null}={}){
  if(!current()||pending)return pending;const ticket=++version;preview++;revoke();root.innerHTML='<h3 id="platform-support-title">Suporte</h3><p role="status">Carregando solicitações de suporte…</p>';
  const operation=Promise.resolve().then(async()=>{try{const response=initialRead?await initialRead:{value:await api(`/api/platform/support/tickets?limit=100${filter?'&status='+filter:''}`,{fresh:true})};if(response.error)throw response.error;const result=response.value;if(!current()||ticket!==version)return;if(!Array.isArray(result)||!result.every(validTicket))throw Error('Não foi possível carregar as solicitações de suporte.');rows=result;offset=result.length;hasMore=result.length===100;paint();}catch(error){if(current()&&ticket===version){root.innerHTML=`<h3 id="platform-support-title">Suporte</h3><p role="alert">${esc(error.message||'Não foi possível carregar o suporte.')}</p><button type="button" class="ghost-button" data-support-retry>Tentar novamente</button>`;root.querySelector('[data-support-retry]').onclick=()=>render();}}finally{if(pending===operation)pending=null;}});pending=operation;return operation;
 }
 return {render,destroy};
}
