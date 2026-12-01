import {reportPeriodOptions,bindReportPeriodFields} from './assets/report-periods.js';
import { createReadCache } from './assets/read-cache.js?v=20261110.2';
import { emailHighlight, markEmailDocument } from './assets/email-highlight.js?v=20261109.7';
import { gmailPageInfo, gmailInboxPath } from './assets/gmail-page.js?v=20261109.5';
import { emailPaneShare } from './assets/email-layout.js?v=20261109.4';
export function emailDocument(html, { showImages = true, scale = 1, search = '' } = {}) {
  const template = document.createElement('template');
  template.innerHTML = String(html);
  const doc = template.content;
  doc.querySelectorAll('script,iframe,object,embed,form,input,button,textarea,select,base,meta,link,svg,math').forEach(e => e.remove());
  for (const element of doc.querySelectorAll('*')) {
    for (const attr of [...element.attributes]) {
      if (/^on/i.test(attr.name) || ['srcdoc', 'srcset', 'ping', 'action', 'formaction'].includes(attr.name)) element.removeAttribute(attr.name);
    }
    if (element.hasAttribute('src') && !/^(https?:|data:image\/(png|gif|jpeg|webp);base64,)/i.test(element.getAttribute('src'))) element.removeAttribute('src');
    if (element.hasAttribute('href')) {
      if (!/^(https?:|mailto:)/i.test(element.getAttribute('href'))) element.removeAttribute('href');
      element.setAttribute('target', '_blank');
      element.setAttribute('rel', 'noopener noreferrer');
    }
  }
  markEmailDocument(doc, search);
  const policy = `default-src 'none'; style-src 'unsafe-inline'; img-src data: ${showImages ? 'https:' : ''}; font-src data:; base-uri 'none'; form-action 'none'`;
  const safeScale = Math.max(1, Math.min(3, Number(scale) || 1));
  // Templates are inert: sender resources cannot load before sanitizing and isolating the document.
  const style = `html{background:#fff;color:#202124}body{margin:0;padding:24px;font-family:Arial,sans-serif;font-size:14px;line-height:1.5;overflow-wrap:anywhere;zoom:${safeScale}}img{max-width:100%;height:auto}pre{white-space:pre-wrap}a{color:#1a73e8}mark.email-search-match{background:#b8f24a!important;color:#142a1a!important;border-radius:3px;padding:0 .04em;box-decoration-break:clone;-webkit-box-decoration-break:clone}@media(max-width:600px){body{padding:14px}}`;
  return `<!doctype html><html><head><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="${policy}"><style>${style}</style></head><body>${template.innerHTML}</body></html>`;
}

export function createEmailModule({ state, api, escapeHtml: esc, icon, openModal, closeModals, toast, relativeTime, onExit, getNavigationToken=()=>0 }) {
  const folders = { inbox: 'Caixa de entrada', starred: 'Com estrela', sent: 'Enviados', drafts: 'Rascunhos', spam: 'Spam', trash: 'Lixeira', all: 'Todos os e-mails' };
  let scope = '', folder = 'inbox', query = '', start = '', end = '', pageToken = '', pageStack = [];
  let inbox = null, selected = null, requestId = 0, showImages = true;
  let paneShare = 38,listLoading=false,lastInboxKey='',listError='';
  const pageCache=createReadCache({ttl:45000,maxEntries:16});
  const cache = new Map();
  const pending = new Map();
  let listRequest = 0;
  const baseScopeKey = () => `${state.user?.id || ''}:${state.user?.companyId || ''}`;
  const scopeKey = () => `${baseScopeKey()}:${JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions])}:${state.googleIntegrationRevision||0}`;
  function ensureScope() {
    if (scope === scopeKey()) return;
    scope = scopeKey(); folder = 'inbox'; query = ''; start = ''; end = ''; pageToken = ''; pageStack = [];
    inbox = null; selected = null; paneShare=38;
    try{paneShare=emailPaneShare(localStorage.getItem(`atenva:email-pane:${baseScopeKey()}`)||38);}catch{}
    cache.clear(); pending.clear();pageCache.clear();lastInboxKey='';listError=''; requestId++; listRequest++;
  }
  const dateLabel = message => {
    const date = message.received_at || message.date;
    return date && Number.isFinite(Date.parse(date)) ? new Date(date).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  };
  const highlight = text => emailHighlight(text,query,esc);
  function rows() {
    if(listError&&!inbox.messages.length)return `<div class="email-empty"><h3>Não foi possível atualizar as mensagens</h3><p>${esc(listError)}</p></div>`;
    if(listLoading&&!inbox.messages.length)return '<div class="email-message-loading" role="status">Carregando mensagens…</div>';
    return inbox.messages.map(m => `<button type="button" class="email-list-item ${m.unread ? 'email-unread' : 'email-read'} ${selected?.id === m.id ? 'active' : ''}" data-email-id="${esc(m.id)}" aria-pressed="${selected?.id === m.id}"><span class="email-sender"><strong>${highlight(m.from)}</strong><time title="${esc(dateLabel(m))}">${esc(relativeTime(m.received_at || m.date))}</time></span><b>${highlight(m.subject)}</b><small>${highlight(m.snippet)}</small><span class="email-read-status">${m.unread ? 'Não lido' : 'Lido'}</span></button>`).join('') || '<div class="email-empty"><h3>Nenhuma mensagem</h3><p>Tente outra pasta ou período.</p></div>';
  }
  function renderRows() {
    const host = document.querySelector('#email-message-list');
    if (!host) return;
    host.innerHTML = rows();
    host.querySelectorAll('[data-email-id]').forEach(button => button.onclick = () => selectMessage(button.dataset.emailId));
  }
  function messageRequest(id) {
    if (cache.has(id)) return Promise.resolve(cache.get(id));
    if (pending.has(id)) return pending.get(id);
    const currentScope = scope;
    const request = api(`/api/email/messages/${encodeURIComponent(id)}`, { suppressSessionExpiry: true }).then(message => {
      if (currentScope === scopeKey() && currentScope === scope) {
        if (cache.size >= 40) cache.delete(cache.keys().next().value);
        cache.set(id, message);
      }
      return message;
    }).finally(() => { if (pending.get(id) === request) pending.delete(id); });
    pending.set(id, request);
    return request;
  }
  function drawBody() {
    if (!selected) return;
    const host = document.querySelector('#email-body');
    if (!host) return;
    host.replaceChildren();
    if (selected.html_body) {
      const frame = document.createElement('iframe');
      frame.className = 'email-html-frame';
      frame.title = `Mensagem: ${selected.subject}`;
      frame.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');
      frame.referrerPolicy = 'no-referrer';
      frame.srcdoc = emailDocument(selected.html_body, { showImages, search: query, scale: getComputedStyle(document.documentElement).fontSize.replace('px', '') / 16 });
      host.append(frame);
    } else {
      const text = document.createElement('div');
      text.className = 'email-plain-body';
      text.innerHTML = highlight(selected.body || selected.snippet || 'Mensagem sem conteúdo de texto.');
      host.append(text);
    }
  }
  function drawReader() {
    const reader = document.querySelector('#email-reader');
    if (!reader || !selected) return;
    reader.setAttribute('aria-busy', 'false');
    reader.innerHTML = `<div class="email-reader-toolbar"><span class="email-folder-badge">${esc(folders[folder])}</span><button class="ghost-button" type="button" id="reply-email">${icon('send')} Responder</button><button class="email-close-icon email-back" type="button" id="email-back" aria-label="Fechar mensagem" title="Fechar mensagem">${icon('x')}</button></div><header class="email-message-header"><div><h2 tabindex="-1">${highlight(selected.subject)}</h2><p><strong>${highlight(selected.from)}</strong></p><details><summary>para ${esc(selected.to || inbox.email)}</summary><dl><dt>De</dt><dd>${esc(selected.from)}</dd><dt>Para</dt><dd>${esc(selected.to)}</dd><dt>Data</dt><dd>${esc(dateLabel(selected))}</dd></dl></details></div><time>${esc(dateLabel(selected))}</time></header>${selected.html_body ? '<div class="email-image-notice"><span>Imagens automáticas.</span><button class="link-button" type="button" id="email-show-images">Ocultar imagens</button></div>' : ''}<div class="email-body" id="email-body"></div><footer class="email-reply-footer"><button class="ghost-button" type="button" id="reply-email-bottom">${icon('send')} Responder</button></footer>`;
    reader.querySelector('#email-back').onclick = closeMessage;
    reader.querySelector('#reply-email').onclick = reader.querySelector('#reply-email-bottom').onclick = () => openComposer(true);
    reader.querySelector('#email-show-images')?.addEventListener('click', () => { showImages = !showImages; drawBody(); const button=reader.querySelector('#email-show-images');button.textContent=showImages?'Ocultar imagens':'Mostrar imagens';reader.querySelector('.email-image-notice span').textContent=showImages?'Imagens automáticas.':'Imagens ocultas nesta mensagem.'; });
    drawBody();
    applyLayout();
  }
  async function selectMessage(id) {
    const token = ++requestId, currentScope = scope,navigation=getNavigationToken();
    selected = inbox.messages.find(m => m.id === id);
    showImages = true;
    renderRows();
    applyLayout();
    const shell = document.querySelector('.email-shell');
    shell?.classList.add('email-reading');
    const reader = document.querySelector('#email-reader');
    reader.innerHTML = `<div class="email-reader-toolbar"><button class="email-close-icon" type="button" id="email-back-loading" aria-label="Fechar mensagem" title="Fechar mensagem">${icon('x')}</button></div><div class="email-message-loading" role="status"><h2>${esc(selected?.subject || 'Mensagem')}</h2><p>Carregando mensagem…</p></div>`;
    reader.setAttribute('aria-busy', 'true');
    reader.querySelector('button').onclick = closeMessage;
    try {
      const message = await messageRequest(id);
      if (token !== requestId || currentScope !== scopeKey() || navigation!==getNavigationToken() || state.view !== 'email') return;
      selected = message;
      drawReader();
      document.querySelector('.email-message-header h2')?.focus({ preventScroll: true });
      // Reading is optimistic and independent: it never delays displaying the message.
      const item = inbox.messages.find(m => m.id === id);
      const wasUnread = item?.unread;
      if (item) item.unread = false;
      selected.unread = false;
      pageCache.clear();if(lastInboxKey)pageCache.put(lastInboxKey,inbox);
      renderRows();
      if (wasUnread) void api(`/api/email/messages/${encodeURIComponent(id)}`, { method: 'POST', body: { action: 'read' }, suppressSessionExpiry: true }).catch(() => {
        if (currentScope !== scopeKey()) return;
        if (item) item.unread = true;
        if (state.view === 'email') renderRows();
        toast('Leitura não sincronizada', 'A mensagem abriu, mas não foi possível marcá-la como lida no Gmail.', 'error');
      });
    } catch (error) {
      if (token !== requestId || currentScope !== scopeKey() || navigation!==getNavigationToken() || state.view !== 'email') return;
      reader.setAttribute('aria-busy', 'false');
      reader.innerHTML = `<div class="email-empty"><h3>Não foi possível abrir</h3><p>${esc(error.message)}</p><button class="ghost-button" id="email-retry">Tentar novamente</button><button class="ghost-button" id="email-error-back">Voltar à lista</button></div>`;
      reader.querySelector('#email-retry').onclick = () => selectMessage(id);
      reader.querySelector('#email-error-back').onclick = closeMessage;
    }
  }
  function applyLayout() {
    const root=document.querySelector('#view-email');
    const shell=root?.querySelector('.email-shell');
    if(!shell)return;
    shell.classList.toggle('email-reading',Boolean(selected));
    shell.style.setProperty('--email-list-share',`${paneShare}%`);
    const divider=root.querySelector('#email-pane-divider');
    divider?.setAttribute('aria-valuenow',String(Math.round(paneShare)));
    divider?.setAttribute('aria-valuetext',`${Math.round(paneShare)}% para a caixa de entrada`);
  }
  function savePaneShare(){try{localStorage.setItem(`atenva:email-pane:${baseScopeKey()}`,String(paneShare));}catch{}}
  function closeMessage() {
    const id=selected?.id;
    requestId++;
    selected=null;
    const root=document.querySelector('#view-email');
    root.querySelector('.email-shell')?.classList.remove('email-reading');
    const reader=root.querySelector('#email-reader');
    if(reader){reader.setAttribute('aria-busy','false');reader.innerHTML='<div class="email-empty"><h3>Selecione uma mensagem</h3><p>Abra um e-mail para ler o conteúdo.</p></div>';}
    renderRows();applyLayout();
    if(id)root.querySelector(`[data-email-id="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
  }
  function bindLayout() {
    const root=document.querySelector('#view-email');
    root.querySelector('#email-exit').onclick=()=>{requestId++;listRequest++;onExit?.();};
    root.onkeydown=event=>{
      if(event.key!=='Escape'||event.target.closest('.modal-backdrop')||!selected)return;
      closeMessage();event.preventDefault();event.stopPropagation();
    };
    const divider=root.querySelector('#email-pane-divider');
    divider.onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      event.preventDefault();paneShare=emailPaneShare(event.key==='Home'?25:event.key==='End'?65:paneShare+(event.key==='ArrowRight'?3:-3));applyLayout();savePaneShare();
    };
    divider.ondblclick=()=>{paneShare=38;applyLayout();savePaneShare();};
    divider.onpointerdown=event=>{
      if(event.button!==0||event.isPrimary===false)return;
      const shell=divider.parentElement,bounds=shell.getBoundingClientRect(),currentScope=scope;
      if(!bounds.width)return;
      divider.setPointerCapture(event.pointerId);event.preventDefault();
      shell.classList.add('email-resizing');
      divider.onpointermove=move=>{
        if(move.pointerId!==event.pointerId||!divider.isConnected||currentScope!==scopeKey())return;
        paneShare=emailPaneShare((move.clientX-bounds.left)/bounds.width*100);applyLayout();
      };
      const finish=()=>{
        divider.onpointermove=null;divider.onpointerup=null;divider.onpointercancel=null;divider.onlostpointercapture=null;
        shell.classList.remove('email-resizing');
        if(divider.hasPointerCapture(event.pointerId))divider.releasePointerCapture(event.pointerId);
        if(currentScope===scopeKey())savePaneShare();
      };
      divider.onpointerup=finish;divider.onpointercancel=finish;divider.onlostpointercapture=finish;
    };
  }
  function openComposer(reply = false) {
    const composerScope = scopeKey();
    const host = document.querySelector('#detail-modal-content');
    const recipient = selected?.reply_to?.match(/<([^>]+)>/)?.[1] || selected?.reply_to || '';
    host.innerHTML = `<div class="modal-icon">${icon('send')}</div><p class="overline">E-mail</p><h2>${reply ? 'Responder' : 'Nova mensagem'}</h2><form class="config-form" id="email-compose"><label class="full">Para<input name="to" type="email" value="${esc(reply ? recipient : '')}" required /></label><label class="full">Assunto<input name="subject" value="${esc(reply ? (/^re:/i.test(selected.subject) ? selected.subject : `Re: ${selected.subject}`) : '')}" required /></label><label class="full">Mensagem<textarea name="body" rows="9" required></textarea></label><div class="modal-actions"><button type="button" class="ghost-button" id="email-save-draft">Salvar rascunho</button><button type="submit" class="primary-button">Enviar e-mail</button></div></form>`;
    openModal('detail-modal');
    host.querySelector('#email-save-draft').onclick = async event => {
      if (composerScope !== scopeKey()) { closeModals(); return; }
      const button=event.currentTarget;button.disabled=true;
      try { await api('/api/email/drafts',{method:'POST',body:{...Object.fromEntries(new FormData(host.querySelector('form'))),thread_id:reply?selected?.thread_id:'',in_reply_to:reply?selected?.message_id:''},suppressSessionExpiry:true});closeModals();cache.clear();pageCache.clear();toast('Rascunho salvo','A mensagem ficou em Rascunhos no Gmail; nenhum e-mail foi enviado.'); }
      catch(error){toast('Não foi possível salvar',error.message,'error');button.disabled=false;}
    };
    host.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      if (composerScope !== scopeKey()) { closeModals(); return toast('Empresa alterada', 'Abra uma nova mensagem no ambiente atual.', 'error'); }
      const form = event.currentTarget, button = form.querySelector('[type=submit]');
      button.disabled = true;
      try {
        await api('/api/email/send', { method: 'POST', body: { ...Object.fromEntries(new FormData(form)), thread_id: reply ? selected?.thread_id : '', in_reply_to: reply ? selected?.message_id : '' }, suppressSessionExpiry: true });
        closeModals();pageCache.clear(); toast('E-mail enviado', 'A mensagem saiu pela conta Google conectada.');
      } catch (error) { toast('Não foi possível enviar', error.message, 'error'); button.disabled = false; }
    };
  }
  async function renderEmail({force=false,initialRead=null}={}) {
    ensureScope();
    const root=document.querySelector('#view-email'),token=++listRequest,currentScope=scope,navigation=getNavigationToken();
    const path=gmailInboxPath({folder,q:query,start,end,pageToken}),key=`${currentScope}:${path}`;
    const cached=!force?pageCache.get(key):null;
    if(lastInboxKey!==key){selected=null;requestId++;}
    listError='';
    if(cached){inbox=cached;lastInboxKey=key;listLoading=false;paintEmail();return;}
    inbox=lastInboxKey===key&&inbox?inbox:{email:inbox?.email||'',messages:[],result_size:0,next_page_token:null};
    listLoading=true;paintEmail();
    try{
      const response=await pageCache.load(key,async()=>{
        if(initialRead&&!force&&path===gmailInboxPath()){
          const result=await initialRead;
          if(result.error)throw result.error;
          return result.value;
        }
        return api(path+(force?'&refresh=1':''),{suppressSessionExpiry:true});
      },{force});
      if(token!==listRequest||currentScope!==scopeKey()||navigation!==getNavigationToken()||state.view!=='email')return;
      inbox=response;lastInboxKey=key;listLoading=false;if(selected&&!inbox.messages.some(message=>message.id===selected.id)){selected=null;requestId++;}paintEmail();
    }catch(error){
      if(token!==listRequest||currentScope!==scopeKey()||navigation!==getNavigationToken()||state.view!=='email')return;
      listLoading=false;listError=error.message;paintEmail();
    }
  }
  function paintEmail(){
    const root=document.querySelector('#view-email');
    const reader=selected?root.querySelector('#email-reader'):null;
    root.innerHTML = `<header class="email-workspace-header"><div class="email-account"><h2>Gmail</h2><p title="${esc(inbox.email || 'Conta Google conectada')}">${esc(inbox.email || 'Conta Google conectada')}</p></div><form class="email-search-form" id="gmail-search" role="search" aria-label="Pesquisar no Gmail"><input type="search" name="q" aria-label="Pesquisar no Gmail" value="${esc(query)}" placeholder="Pesquisar no Gmail" /><button class="email-search-submit" type="submit" aria-label="Pesquisar e-mails" title="Pesquisar e-mails">${icon('search')}</button><details class="email-search-options"><summary aria-label="Filtrar por período" title="Filtrar por período" ${start||end?'class="filters-applied"':''}>${icon('sliders')}</summary><div class="email-date-options"><label>Período<select name="period">${reportPeriodOptions({start,end},{allowAll:true,allLabel:'Todas as datas'})}</select></label><label>De<input name="start" type="date" value="${esc(start)}" /></label><label>Até<input name="end" type="date" value="${esc(end)}" /></label><div><button class="link-button" id="email-clear" type="button">Limpar</button><button class="primary-button" type="submit">Aplicar filtros</button></div></div></details></form><div class="email-header-actions"><button class="primary-button" id="new-email">${icon('plus')} Novo e-mail</button><button class="email-close-icon" id="email-exit" type="button" aria-label="Fechar e-mail" title="Fechar e-mail">${icon('x')}</button></div></header><p class="email-loading-status" role="status">${listLoading?'Atualizando caixa de e-mail…':listError?'Não foi possível atualizar: '+esc(listError):''}</p>${listError?'<div class="email-header-actions"><button type="button" class="ghost-button" id="email-reload">Tentar novamente</button><button type="button" class="ghost-button" id="email-review-connection">Ver conexão Google</button></div>':''}<div class="email-workspace"><nav class="email-folders" aria-label="Pastas do Gmail">${Object.entries(folders).map(([key, label]) => `<button type="button" data-email-folder="${key}" ${folder === key ? 'aria-current="page"' : ''}>${icon(key === 'spam' ? 'shield' : key === 'sent' ? 'send' : key === 'trash' ? 'trash' : 'message')}<span>${label}</span></button>`).join('')}</nav><div class="email-main"><div class="email-list-toolbar"><strong>${esc(folders[folder])}</strong><span title="Estimativa informada pelo Gmail">Cerca de ${Number(inbox.result_size)} mensagem(ns)</span><button class="link-button" id="email-refresh" type="button" ${listLoading?'disabled':''}>Atualizar</button><span class="email-page-indicator" role="status" aria-live="polite">${gmailPageInfo(pageStack.length,inbox.messages.length)}</span><button class="ghost-button" id="email-prev" type="button" ${listLoading||!pageStack.length ? 'disabled' : ''} aria-label="Página anterior">Anterior</button><button class="ghost-button" id="email-next" type="button" ${listLoading||!inbox.next_page_token ? 'disabled' : ''} aria-label="Próxima página">Próxima</button></div><div class="email-shell"><aside class="email-list" aria-label="Mensagens"><div id="email-message-list"></div></aside><div class="email-pane-divider" id="email-pane-divider" role="separator" tabindex="0" aria-label="Ajustar largura da caixa de entrada" title="Arraste para ajustar a caixa de entrada. Clique duas vezes para restaurar." aria-orientation="vertical" aria-controls="email-message-list email-reader" aria-valuemin="25" aria-valuemax="65"></div><section class="email-reader" id="email-reader" aria-label="Leitura da mensagem"><div class="email-empty">${icon('send')}<h3>Selecione uma mensagem</h3><p>Leia o e-mail com sua formatação original.</p></div></section></div></div></div>`;
    if(reader)root.querySelector('#email-reader').replaceWith(reader);
    root.querySelector('#email-reload')?.addEventListener('click',()=>renderEmail({force:true}));root.querySelector('#email-review-connection')?.addEventListener('click',()=>document.querySelector('.nav-item[data-view="meta"]').click());
    renderRows();
    bindLayout();
    applyLayout();
    root.querySelector('#new-email').onclick = () => openComposer();
    root.querySelectorAll('[data-email-folder]').forEach(button => button.onclick = () => { folder = button.dataset.emailFolder; pageToken = ''; pageStack = []; requestId++; renderEmail(); });
    root.querySelector('#gmail-search').onsubmit = event => {
      event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget));
      if (values.start && values.end && values.start > values.end) return toast('Confira as datas', 'A data inicial deve vir antes da final.', 'error');
      query = values.q.trim(); start = values.start; end = values.end; pageToken = ''; pageStack = []; requestId++; renderEmail();
    };
    bindReportPeriodFields(root.querySelector('#gmail-search'));
    root.querySelector('#email-clear').onclick = () => { query = ''; start = ''; end = ''; pageToken = ''; pageStack = []; renderEmail(); };
    root.querySelector('#email-refresh').onclick = () => { cache.clear();pageCache.clear(); renderEmail({force:true}); };
    root.querySelector('#email-next').onclick = () => { pageStack.push(pageToken); pageToken = inbox.next_page_token; renderEmail(); };
    root.querySelector('#email-prev').onclick = () => { pageToken = pageStack.pop() || ''; renderEmail(); };
  }
  new MutationObserver(() => { if (state.view === 'email' && scope===scopeKey() && selected && document.querySelector('#email-body')) drawBody(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  return { renderEmail };
}
