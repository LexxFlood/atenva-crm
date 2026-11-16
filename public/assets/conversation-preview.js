import {dateFromUtc} from '../date-utils.js';
// This view performs GETs only. Opening the actual conversation is an explicit action.
export function openConversationPreview({item,api,isCurrent,onOpen,renderHistory,bindMedia,bindPlayers,escapeHtml:esc,avatar,icon,restoreFocus}){
 const dialog=document.createElement('dialog');dialog.className='inbox-conversation-preview';dialog.setAttribute('aria-labelledby','inbox-conversation-preview-title');
 dialog.innerHTML=`<header>${avatar(item)}<div><small>Pré-visualização</small><h2 id="inbox-conversation-preview-title">${esc(item.name)}</h2></div><button type="button" data-preview-close aria-label="Fechar pré-visualização">${icon('x')}</button></header><p class="inbox-conversation-preview-note">Sem marcar como lida</p><section class="messages inbox-conversation-preview-history" tabindex="0" aria-label="Mensagens da conversa" aria-busy="true"><p role="status">Carregando mensagens…</p></section><footer><button type="button" class="ghost-button" data-preview-back>Fechar</button><button type="button" class="primary-button" data-preview-open disabled>Abrir conversa</button></footer>`;
 let stopped=false,conversation=null,loading=false,mediaCleanup=null,playersCleanup=null;
 const current=()=>!stopped&&dialog.open&&isCurrent();
 const history=dialog.querySelector('.inbox-conversation-preview-history'),open=dialog.querySelector('[data-preview-open]');
 const cleanup=()=>{if(stopped)return;stopped=true;mediaCleanup?.();playersCleanup?.();if(dialog.open)dialog.close();dialog.remove();restoreFocus?.();};
 dialog.addEventListener('close',cleanup);dialog.addEventListener('click',event=>{if(event.target===dialog)cleanup();});
 dialog.querySelector('[data-preview-close]').onclick=cleanup;dialog.querySelector('[data-preview-back]').onclick=cleanup;
 open.onclick=()=>{if(!current()||!conversation)return;cleanup();onOpen(item.id);};
 const paint=({older=false}={})=>{
  const oldHeight=history.scrollHeight,oldTop=history.scrollTop;
  mediaCleanup?.();playersCleanup?.();
  history.innerHTML=(conversation.message_page?.has_older?'<button type="button" class="ghost-button" data-preview-older>Carregar mensagens anteriores</button>':'')+renderHistory(conversation);
  history.querySelectorAll('[data-transcribe]').forEach(button=>button.remove());
  history.querySelector('[data-preview-older]')?.addEventListener('click',()=>load(true));
  history.scrollTop=older?oldTop+history.scrollHeight-oldHeight:history.scrollHeight;
  mediaCleanup=bindMedia?.(dialog,conversation,current);playersCleanup=bindPlayers?.(dialog);
 };
 async function load(older=false){
  if(loading||!current())return;loading=true;
  const olderButton=history.querySelector('[data-preview-older]');if(olderButton)olderButton.disabled=true;
  history.setAttribute('aria-busy','true');dialog.querySelector('[data-preview-error]')?.remove();
  try{
   const before=older?`&before_id=${conversation.message_page.oldest_id}`:'';
   const data=await api(`/api/conversations/${item.id}?message_limit=50${before}`);
   if(!current())return;
   conversation=older?{...data,messages:[...new Map([...data.messages,...conversation.messages].map(m=>[m.id,m])).values()].sort((a,b)=>dateFromUtc(a.created_at)-dateFromUtc(b.created_at)||a.id-b.id)}:data;
   paint({older});open.disabled=false;
  }catch(error){
   if(!current())return;
   if(!conversation)history.replaceChildren();
   const notice=document.createElement('div');notice.dataset.previewError='';notice.className='inbox-conversation-preview-error';notice.innerHTML=`<p role="alert">${esc(error.message||'Não foi possível carregar as mensagens.')}</p><button type="button" class="ghost-button">Tentar novamente</button>`;
   notice.querySelector('button').onclick=()=>load(older);history.prepend(notice);
  }finally{loading=false;if(current()){history.setAttribute('aria-busy','false');if(olderButton?.isConnected)olderButton.disabled=false;}}
 }
 document.body.append(dialog);dialog.showModal();dialog.querySelector('[data-preview-close]').focus();void load();return cleanup;
}
