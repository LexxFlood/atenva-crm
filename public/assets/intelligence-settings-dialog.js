let sequence=0;
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

// Native dialogs provide keyboard focus containment and Escape handling. A
// context change closes the view before another organization can reuse it.
export function openIntelligenceDialog({title,description='',document=globalThis.document,isCurrent=()=>true,onClose=()=>{},className=''}={}){
 if(!isCurrent())return null;
 const previous=document.activeElement,dialog=document.createElement('dialog'),id=`intelligence-dialog-${++sequence}`;
 dialog.className=`intelligence-settings-dialog ${className}`.trim();dialog.setAttribute('aria-labelledby',id);
 dialog.innerHTML=`<header class="intelligence-dialog-heading"><div><h2 id="${id}" tabindex="-1">${esc(title)}</h2>${description?`<p>${esc(description)}</p>`:''}</div><button type="button" class="ghost-button" data-intelligence-dialog-close aria-label="Fechar configurações">×</button></header><div class="intelligence-dialog-content" data-intelligence-dialog-content></div>`;
 const content=dialog.querySelector('[data-intelligence-dialog-content]');let closed=false;
 const close=()=>{if(closed)return;if(dialog.open&&typeof dialog.close==='function')dialog.close();else finish();};
 const finish=()=>{if(closed)return;closed=true;clearInterval(timer);dialog.remove();if(isCurrent()&&previous?.isConnected)previous.focus({preventScroll:true});try{onClose();}catch{}};
 dialog.querySelector('[data-intelligence-dialog-close]').onclick=close;
 dialog.addEventListener('close',finish,{once:true});
 const timer=setInterval(()=>{if(!dialog.isConnected||!isCurrent())close();},300);timer.unref?.();
 document.body.append(dialog);dialog.showModal();dialog.querySelector('h2')?.focus({preventScroll:true});
 return {dialog,content,current:()=>!closed&&dialog.open&&dialog.isConnected&&isCurrent(),close,setBusy(value){if(!closed)dialog.setAttribute('aria-busy',String(Boolean(value)));},destroy:close};
}
