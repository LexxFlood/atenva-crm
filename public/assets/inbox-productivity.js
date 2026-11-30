const blockedLayers='dialog[open],.modal-backdrop:not([hidden]),[role="dialog"],[role="menu"],.chat-popover:not([hidden]),.notification-panel:not([hidden]),.tour-overlay,.voice-recording-panel:not([hidden])';
const editorSelector='input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="combobox"],[role="textbox"]';
let helpSequence=0;

export function inboxShortcutCommand(event){
 if(event.defaultPrevented||event.isComposing||event.keyCode===229||event.repeat||event.ctrlKey||event.metaKey||!event.altKey)return null;
 const key=String(event.key||'').toLowerCase();
 if(!event.shiftKey&&key==='arrowup')return'previous';
 if(!event.shiftKey&&key==='arrowdown')return'next';
 if(event.shiftKey&&(key==='k'||event.code==='KeyK'))return'search';
 if(event.shiftKey&&(key==='m'||event.code==='KeyM'))return'composer';
 return null;
}
export function nextInboxConversation(ids,selectedId,direction){
 const ordered=[...new Set(ids.map(Number).filter(id=>Number.isSafeInteger(id)&&id>0))],index=ordered.indexOf(Number(selectedId));
 if(!ordered.length)return null;
 if(index<0)return direction<0?ordered.at(-1):ordered[0];
 return ordered[index+(direction<0?-1:1)]??null;
}

export function bindInboxProductivity({root,isCurrent=()=>true,getConversationIds=()=>[],getSelectedId=()=>null,onSelect=()=>{},document:doc=root?.ownerDocument,window:win=doc?.defaultView||globalThis}){
 if(!root||!doc)return{refresh(){},destroy(){},focusComposer:()=>false,openHelp(){}};
 let disposed=false,help=null,pending=null,selectionTicket=0,focusRevision=0,toolsFocusFrame=null;
 const listeners=[],helpId=`inbox-shortcuts-help-${++helpSequence}`;
 const valid=()=>!disposed&&root.isConnected&&isCurrent();
 const later=callback=>typeof win.queueMicrotask==='function'?win.queueMicrotask(callback):Promise.resolve().then(callback);
 const listen=(node,event,callback,options)=>{node?.addEventListener(event,callback,options);listeners.push(()=>node?.removeEventListener(event,callback,options));};
 const visible=node=>Boolean(node?.isConnected&&!node.hidden&&node.getClientRects().length&&(!win.getComputedStyle||win.getComputedStyle(node).visibility!=='hidden'));
 const layerOpen=()=>[...doc.querySelectorAll(blockedLayers)].some(visible);
 const editing=target=>Boolean(target?.isContentEditable||target?.closest?.(editorSelector));
 const announce=message=>{if(!valid())return;const node=root.querySelector('[data-inbox-shortcut-status]');if(node)node.textContent=message;};
 const focus=node=>{if(!valid()||!visible(node)||node.disabled||node.closest?.('[inert]'))return false;node.focus({preventScroll:true});return doc.activeElement===node;};
 function focusComposer(){
  if(!valid()||layerOpen())return false;
  const text=root.querySelector('#message-form textarea');
  if(!text||text.readOnly||!focus(text)){announce('Abra uma conversa para escrever uma resposta.');return false;}
  return true;
 }
 function focusSearch(){if(!valid()||layerOpen())return false;return focus(root.querySelector('#conversation-search'));}
 function row(id){return root.querySelector(`[data-conversation="${Number(id)}"]`);}
 function finishFocus(){
  if(!valid()||!pending)return;
  const selected=Number(getSelectedId());
  if(selected&&selected!==pending.id&&selected!==pending.previous){pending=null;return;}
  if(selected!==pending.id||root.querySelector('.chat-column[aria-busy="true"]'))return;
  const request=pending;pending=null;
  if(focusRevision!==request.focusRevision||layerOpen()||!getConversationIds().map(Number).includes(request.id))return;
  if(request.kind==='search'){
   const mobile=win.matchMedia?.('(max-width: 760px), (pointer: coarse)')?.matches;
   if(!mobile)focusComposer();
  }else if(request.kind==='navigate'){
   const target=row(request.id);if(focus(target))target.scrollIntoView?.({block:'nearest',inline:'nearest'});
  }
 }
 function select(id,kind){
  if(!valid()||layerOpen()||pending)return false;
  const allowed=getConversationIds().map(Number);if(!allowed.includes(id))return false;
  const request={id,kind,previous:Number(getSelectedId()),focusRevision,ticket:++selectionTicket};pending=request;
  try{
   const result=onSelect(id);
   Promise.resolve(result).then(()=>{
    if(!valid()||pending?.ticket!==request.ticket)return;
    finishFocus();
    // A returned Promise represents a finished read; a failed/empty opening
    // must remain retryable. Void callbacks finish through refresh after paint.
    if(result&&typeof result.then==='function'&&pending?.ticket===request.ticket)pending=null;
   },()=>{if(valid()&&pending?.ticket===request.ticket){pending=null;announce('Não foi possível abrir a conversa. Tente novamente.');}});
   return true;
  }catch{pending=null;announce('Não foi possível abrir a conversa. Tente novamente.');return false;}
 }
 function navigate(direction,kind='navigate'){
  if(!valid()||layerOpen())return false;
  if(pending){announce('A conversa está sendo aberta.');return true;}
  const id=nextInboxConversation(getConversationIds(),getSelectedId(),direction);
  if(id===null){announce(direction<0?'Você está na primeira conversa desta lista.':'Você está na última conversa desta lista.');return true;}
  return select(id,kind);
 }
 function restoreToolsFocus(event){
  if(!valid()||event.defaultPrevented||event.isComposing||event.repeat)return;
  const escape=event.type==='keydown'&&event.key==='Escape';
  const closeButton=event.type==='click'&&event.target.closest?.('[data-close-tools]');
  if(!escape&&!closeButton||escape&&event.target.closest?.('select,[role="combobox"]'))return;
  const panel=[...root.querySelectorAll('#emoji-picker,#attachment-menu')].find(visible);if(!panel)return;
  const id=Number(getSelectedId()),prior=doc.activeElement;
  if(toolsFocusFrame!==null)win.cancelAnimationFrame?.(toolsFocusFrame);
  const afterClose=()=>{
   toolsFocusFrame=null;
   if(!valid()||Number(getSelectedId())!==id||visible(panel)||layerOpen())return;
   const active=doc.activeElement,trigger=active?.matches?.('#toggle-emoji,#toggle-attachments');
   if(active===prior||active===doc.body||trigger)focusComposer();
  };
  if(win.requestAnimationFrame)toolsFocusFrame=win.requestAnimationFrame(afterClose);else later(afterClose);
 }
 function keydown(event){
  if(!valid()){if(help)closeHelp(false);return;}
  if(event.defaultPrevented||event.isComposing||event.keyCode===229||event.repeat||layerOpen())return;
  const search=root.querySelector('#conversation-search');
  if(event.target===search&&!search.disabled&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&search.value.trim()){
   const first=nextInboxConversation(getConversationIds(),null,1);
   if(event.key==='Enter'){
    if(first!==null){event.preventDefault();select(first,'search');}return;
   }
   if(event.key==='ArrowDown'&&first!==null&&focus(row(first))){event.preventDefault();return;}
  }
  if(editing(event.target))return;
  const command=inboxShortcutCommand(event);if(!command)return;
  const handled=command==='search'?focusSearch():command==='composer'?focusComposer():navigate(command==='previous'?-1:1);
  if(handled)event.preventDefault();
 }
 function closeHelp(restore=true){
  if(!help)return;const current=help;help=null;current.restore=restore;
  if(current.dialog.open)current.dialog.close();else current.cleanup();
 }
 function openHelp(){
  if(!valid()||help||layerOpen())return;
  const origin=doc.activeElement,dialog=doc.createElement('dialog');dialog.className='inbox-shortcuts-dialog';dialog.id=helpId;dialog.setAttribute('aria-labelledby',helpId+'-title');
  dialog.innerHTML=`<header><div><small>Conversas</small><h2 id="${helpId}-title">Atalhos do atendimento</h2></div><button type="button" class="inbox-shortcuts-close" data-shortcuts-close aria-label="Fechar atalhos">×</button></header><p>Os comandos com Alt funcionam fora dos campos de edição e respeitam os filtros da lista.</p><dl><div><dt>Pesquisar conversas</dt><dd><kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>K</kbd></dd></div><div><dt>Conversa anterior / próxima</dt><dd><kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd></dd></div><div><dt>Escrever resposta</dt><dd><kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>M</kbd></dd></div><div><dt>Abrir primeiro resultado da pesquisa</dt><dd><kbd>Enter</kbd></dd></div><div><dt>Focar primeiro resultado sem abrir</dt><dd><kbd>↓</kbd> na pesquisa</dd></div><div><dt>Fechar a opção aberta ou sair da conversa</dt><dd><kbd>Esc</kbd></dd></div><div><dt>Enviar / quebrar linha na resposta</dt><dd><kbd>Enter</kbd> / <kbd>Shift</kbd> + <kbd>Enter</kbd></dd></div></dl><p class="inbox-shortcuts-note">Ctrl/Cmd + K continua abrindo a busca geral do Atenva. Estes atalhos não enviam mensagens.</p><div class="inbox-shortcuts-actions"><button type="button" data-shortcut-action="search">Pesquisar conversas</button><button type="button" data-shortcut-action="composer">Escrever resposta</button></div>`;
  const entry={dialog,origin,restore:true,cleanup(){dialog.remove();if(help===entry)help=null;if(entry.restore&&valid()){if(!focus(origin))focus(root.querySelector('[data-inbox-shortcuts]'));}}};help=entry;
  dialog.addEventListener('close',entry.cleanup,{once:true});
  dialog.addEventListener('keydown',event=>{if(event.key==='Escape')event.stopPropagation();else if((event.ctrlKey||event.metaKey)&&String(event.key).toLowerCase()==='k')closeHelp(false);});
  dialog.addEventListener('click',event=>{
   if(event.target===dialog||event.target.closest('[data-shortcuts-close]')){closeHelp();return;}
   const action=event.target.closest('[data-shortcut-action]')?.dataset.shortcutAction;if(!action)return;
   closeHelp(false);later(()=>{if(valid()){if(action==='search')focusSearch();else focusComposer();}});
  });
  doc.body.append(dialog);dialog.showModal();
 }
 function refresh(){
  if(!valid()){if(help)closeHelp(false);return;}
  const heading=root.querySelector('.conversation-tools-heading');
  if(heading&&!heading.querySelector('[data-inbox-shortcuts]')){
   const button=doc.createElement('button');button.type='button';button.className='inbox-shortcuts-button';button.dataset.inboxShortcuts='';button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls',helpId);button.setAttribute('aria-label','Atalhos de Conversas');button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h1m3 0h1m3 0h1m3 0h1M6 12h1m3 0h1m3 0h1m3 0h1M7 15h10"/></svg><span>Atalhos</span>';heading.append(button);
   const status=doc.createElement('span');status.dataset.inboxShortcutStatus='';status.className='inbox-shortcut-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');heading.append(status);
  }
  const search=root.querySelector('#conversation-search');if(search){search.setAttribute('aria-keyshortcuts','Alt+Shift+K');if(!search.hasAttribute('aria-label'))search.setAttribute('aria-label','Pesquisar conversas');}
  const composer=root.querySelector('#message-form textarea');if(composer)composer.setAttribute('aria-keyshortcuts','Alt+Shift+M');
  finishFocus();
 }
 listen(root,'click',event=>{if(event.target.closest('[data-inbox-shortcuts]'))openHelp();});
 listen(doc,'keydown',restoreToolsFocus,true);listen(doc,'click',restoreToolsFocus,true);
 listen(doc,'keydown',keydown);listen(doc,'focusin',()=>{focusRevision++;});listen(doc,'input',()=>{focusRevision++;});
 refresh();
 return{refresh,focusComposer,openHelp,destroy(){if(disposed)return;disposed=true;selectionTicket++;pending=null;if(toolsFocusFrame!==null)win.cancelAnimationFrame?.(toolsFocusFrame);toolsFocusFrame=null;closeHelp(false);for(const off of listeners)off();root.querySelector('[data-inbox-shortcuts]')?.remove();root.querySelector('[data-inbox-shortcut-status]')?.remove();}};
}
