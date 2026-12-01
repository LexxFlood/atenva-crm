const allowedImages=new Set(['image/png','image/jpeg','image/webp']);
const maxImages=6,maxImageBytes=250000;
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const date=value=>{const parsed=new Date(value);return Number.isNaN(parsed.getTime())?'—':parsed.toLocaleString('pt-BR');};
const imageBlob=async file=>{
 if(!allowedImages.has(file.type)||file.size>10000000)throw Error('Escolha imagens PNG, JPG ou WebP de até 10 MB.');
 const source=URL.createObjectURL(file),picture=new Image();
 try{
  await new Promise((resolve,reject)=>{picture.onload=resolve;picture.onerror=()=>reject(Error('Não foi possível ler uma das imagens.'));picture.src=source;});
  if(!picture.naturalWidth||!picture.naturalHeight||picture.naturalWidth*picture.naturalHeight>40000000)throw Error('A imagem é muito grande. Envie uma captura menor.');
  let scale=Math.min(1,2200/Math.max(picture.naturalWidth,picture.naturalHeight));
  const canvas=document.createElement('canvas');
  for(let step=0;step<9;step++){
   canvas.width=Math.max(1,Math.round(picture.naturalWidth*scale));canvas.height=Math.max(1,Math.round(picture.naturalHeight*scale));
   const drawing=canvas.getContext('2d');if(!drawing)throw Error('Não foi possível preparar a imagem neste navegador.');drawing.drawImage(picture,0,0,canvas.width,canvas.height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',Math.max(.56,.9-step*.045)));
   if(blob&&allowedImages.has(blob.type)&&blob.size<=maxImageBytes)return blob;
   scale*=.84;
  }
  throw Error('Não foi possível reduzir a imagem. Envie uma captura menor.');
 }finally{URL.revokeObjectURL(source);}
};
const blobBase64=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('Não foi possível preparar o anexo.'));reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(blob);});
const attachmentUrl=attachment=>{
 if(!allowedImages.has(attachment.mime_type)||typeof attachment.data_base64!=='string')throw Error('O anexo não está disponível.');
 const decoded=atob(attachment.data_base64),bytes=Uint8Array.from(decoded,char=>char.charCodeAt(0));
 return URL.createObjectURL(new Blob([bytes],{type:attachment.mime_type}));
};

export function createSupportWorkspace({state,document:doc=document,captureContext,api,icon=()=>'',toast=()=>{}}){
 let generation=0,identity='',draft={description:'',images:[],requestId:crypto.randomUUID()},urls=new Set();
 const revoke=url=>{URL.revokeObjectURL(url);urls.delete(url);};
 const clearImages=()=>{draft.images.forEach(item=>revoke(item.preview));draft.images=[];};
 const reset=()=>{clearImages();for(const url of urls)URL.revokeObjectURL(url);urls.clear();draft={description:'',images:[],requestId:crypto.randomUUID()};};
 function destroy(){generation++;identity='';reset();}
 async function render({initialRead}={}){
  const nextIdentity=`${state.user?.id}:${state.user?.companyId}`;if(identity!==nextIdentity){reset();identity=nextIdentity;}
  const version=++generation,context=captureContext?.('support'),host=doc.querySelector('#view-support');
  const draftPreviews=new Set(draft.images.map(item=>item.preview));for(const url of urls)if(!draftPreviews.has(url))revoke(url);
  const current=()=>version===generation&&state.view==='support'&&identity===`${state.user?.id}:${state.user?.companyId}`&&(!context||context.isCurrent());
  const request=(path,options)=>context?context.api(path,options):api(path,options);
  if(!current())return;
  host.innerHTML=`<div class="support-workspace"><div class="section-head"><div><h2>Contato com suporte</h2><p>Conte o que aconteceu. A equipe Atenva acompanhará sua solicitação por aqui.</p></div></div><div class="support-layout"><section class="panel support-form-panel"><h3>Como podemos ajudar?</h3><form id="support-ticket-form"><label>Descrição do problema<textarea name="description" minlength="10" maxlength="6000" rows="7" placeholder="Explique o problema e em qual parte da Atenva ele aconteceu." required>${escape(draft.description)}</textarea></label><label>Capturas de tela <small>(opcional)</small><input name="images" type="file" accept="image/png,image/jpeg,image/webp" multiple><small>Até 6 imagens. Seus arquivos serão otimizados para envio.</small></label><div class="support-image-previews" data-support-previews></div><p role="alert" data-support-error hidden></p><div class="support-form-footer"><span role="status" data-support-status></span><button type="submit" class="primary-button">${icon('send')} Enviar ao suporte</button></div></form></section><section class="panel support-history-panel"><h3>Solicitações da organização</h3><p class="support-history-note">Acompanhe o status das solicitações da sua empresa.</p><div data-support-history aria-live="polite"><p role="status">Carregando solicitações…</p></div></section></div></div>`;
  const form=host.querySelector('#support-ticket-form'),input=form.elements.images,status=form.querySelector('[data-support-status]'),error=form.querySelector('[data-support-error]'),submit=form.querySelector('[type=submit]');
  let saving=false,preparing=false,historyVersion=0,historyStatus='';const historyUrls=new Set();
  const historyPanel=host.querySelector('.support-history-panel'),filter=doc.createElement('label');filter.className='support-history-filter';filter.innerHTML='<span>Status</span><select aria-label="Status das solicitações"><option value="">Todas</option><option value="open">Em aberto</option><option value="completed">Suporte Concluído</option></select>';historyPanel.insertBefore(filter,historyPanel.querySelector('[data-support-history]'));filter.querySelector('select').onchange=()=>{historyStatus=filter.querySelector('select').value;void loadTickets();};
  const controls=()=>{input.disabled=saving||preparing;submit.disabled=saving||preparing;form.querySelectorAll('[data-remove-support-image]').forEach(button=>button.disabled=saving||preparing);};
  const showError=message=>{error.textContent=message;error.hidden=!message;};
  const previews=()=>{
   form.querySelector('[data-support-previews]').innerHTML=draft.images.map((item,index)=>`<figure><img src="${escape(item.preview)}" alt="${escape(item.name)}"><figcaption><span>${escape(item.name)}</span><button type="button" data-remove-support-image="${index}" aria-label="Remover ${escape(item.name)}">×</button></figcaption></figure>`).join('');
   form.querySelectorAll('[data-remove-support-image]').forEach(button=>button.onclick=()=>{if(saving||preparing||!current())return;const [removed]=draft.images.splice(Number(button.dataset.removeSupportImage),1);if(removed)revoke(removed.preview);previews();});controls();
  };
  previews();
  form.elements.description.oninput=()=>{if(current())draft.description=form.elements.description.value;};
  input.onchange=async()=>{
   if(saving||preparing||!current())return;const files=Array.from(input.files||[]);input.value='';showError('');
   if(draft.images.length+files.length>maxImages){showError('Você pode anexar até 6 imagens por solicitação.');return;}
   preparing=true;status.textContent='Preparando imagens…';controls();
   try{for(const file of files){const blob=await imageBlob(file),data=await blobBase64(blob);if(!current())return;const preview=URL.createObjectURL(blob);urls.add(preview);draft.images.push({name:file.name.replace(/\.[^.]+$/,'')+(blob.type==='image/webp'?'.webp':blob.type==='image/png'?'.png':'.jpg'),mime_type:blob.type,data_base64:data,preview});}if(current())previews();}
   catch(problem){if(current()){showError(problem.message);previews();}}
   finally{preparing=false;if(current()){status.textContent='';controls();}}
  };
  async function loadTickets(offset=0,initial=null){
   const load=++historyVersion,history=host.querySelector('[data-support-history]');
   try{
    const query=new URLSearchParams({limit:'21',offset:String(offset)});if(historyStatus)query.set('status',historyStatus);
    const result=initial?await initial:{value:await request('/api/support/tickets?'+query,{fresh:true})};if(!current()||load!==historyVersion)return;if(result.error)throw result.error;const data=result.value,rows=Array.isArray(data)?data:data.tickets;
    if(!Array.isArray(rows))throw Error('Não foi possível carregar as solicitações.');
    for(const url of historyUrls)revoke(url);historyUrls.clear();const hasMore=rows.length>20,tickets=rows.slice(0,20);
    history.innerHTML=tickets.length?tickets.map(ticket=>`<article class="support-ticket"><header><strong>Solicitação #${Number(ticket.id)}</strong><span class="support-status ${ticket.status==='completed'?'is-completed':''}">${ticket.status==='completed'?'Suporte Concluído':'Em aberto'}</span></header><p>${escape(ticket.description)}</p><small>${escape(ticket.created_by_name||ticket.creator_name||'Equipe')} · ${escape(date(ticket.created_at))}</small>${ticket.status==='completed'&&ticket.completed_at?`<small>Concluído em ${escape(date(ticket.completed_at))}</small>`:''}${ticket.attachments?.length?`<button class="ghost-button" type="button" data-support-ticket-images="${Number(ticket.id)}">Ver ${ticket.attachments.length} imagem(ns)</button><div class="support-ticket-images" data-support-images="${Number(ticket.id)}"></div>`:''}</article>`).join(''):'<p class="support-empty">Nenhuma solicitação por aqui ainda.</p>';
    history.querySelectorAll('[data-support-ticket-images]').forEach(button=>button.onclick=async()=>{
     if(!current()||button.disabled)return;button.disabled=true;const ticket=tickets.find(item=>Number(item.id)===Number(button.dataset.supportTicketImages)),slot=history.querySelector(`[data-support-images="${Number(ticket.id)}"]`);slot.innerHTML='<p role="status">Carregando imagens…</p>';
     const loaded=[];
     try{
      for(const attachment of ticket.attachments){const data=await request(`/api/support/tickets/${Number(ticket.id)}/attachments/${Number(attachment.id)}`);if(!current()||load!==historyVersion)return;const url=attachmentUrl(data);urls.add(url);historyUrls.add(url);loaded.push(url);const link=doc.createElement('a');link.href=url;link.target='_blank';link.rel='noopener';const picture=doc.createElement('img');picture.src=url;picture.alt=attachment.name||'Captura de tela';link.append(picture);if(loaded.length===1)slot.innerHTML='';slot.append(link);}
      button.hidden=true;
     }catch(problem){loaded.forEach(revoke);if(current()&&load===historyVersion){slot.textContent=problem.message;button.disabled=false;}}
    });
    if(offset||hasMore){const pager=doc.createElement('nav');pager.className='support-history-pages';pager.setAttribute('aria-label','Páginas de solicitações');pager.innerHTML=`<button type="button" class="ghost-button" data-support-previous ${offset?'':'disabled'}>Anterior</button><span>Página ${Math.floor(offset/20)+1}</span><button type="button" class="ghost-button" data-support-next ${hasMore?'':'disabled'}>Próxima</button>`;history.append(pager);pager.querySelector('[data-support-previous]').onclick=()=>void loadTickets(Math.max(0,offset-20));pager.querySelector('[data-support-next]').onclick=()=>void loadTickets(offset+20);}
   }catch(problem){if(current()&&load===historyVersion){history.innerHTML=`<p role="alert">${escape(problem.message)}</p><button class="ghost-button" type="button" data-support-retry>Tentar novamente</button>`;history.querySelector('[data-support-retry]').onclick=()=>void loadTickets();}}
  }
  form.onsubmit=async event=>{
   event.preventDefault();if(saving||preparing||!current())return;draft.description=form.elements.description.value.trim();showError('');
   if(draft.description.length<10){showError('Descreva o problema com pelo menos 10 caracteres.');return;}
   saving=true;status.textContent='Enviando solicitação…';controls();form.elements.description.disabled=true;
   try{
    await request('/api/support/tickets',{method:'POST',timeoutMs:90000,body:{description:draft.description,client_request_id:draft.requestId,attachments:draft.images.map(({name,mime_type,data_base64})=>({name,mime_type,data_base64}))}});
    if(!current())return;clearImages();draft.description='';draft.requestId=crypto.randomUUID();form.elements.description.value='';previews();status.textContent='Solicitação enviada. Acompanhe o status ao lado.';toast('Solicitação enviada','A equipe Atenva recebeu seu pedido de suporte.');historyStatus='';filter.querySelector('select').value='';await loadTickets();
   }catch(problem){if(current()){showError(problem.message);status.textContent='';}}
   finally{saving=false;if(current()){controls();form.elements.description.disabled=false;}}
  };
  void loadTickets(0,initialRead);
 }
 return {render,destroy};
}
