import {createReadCache} from './read-cache.js';
const cache=createReadCache({ttl:60000,maxEntries:8});let lastScope='';
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function richMessageBody(message,enabled=false){
 if(!enabled)return null;
 const media=message.metadata?.media;
 if(media&&['image','sticker','video','document'].includes(media.type))return `<div class="chat-media" data-chat-media="${escape(message.id)}" data-media-type="${escape(media.type)}"><span role="status">${media.type==='image'?'Carregando imagem…':media.type==='sticker'?'Carregando figurinha…':''}</span>${['video','document'].includes(media.type)?`<button type="button" data-load-media>Abrir ${media.type==='video'?'vídeo':'arquivo'}</button>`:''}</div>${media.caption?`<p>${escape(media.caption)}</p>`:''}`;
 if(message.type==='unsupported'||message.content==='[unsupported]')return '<p class="chat-unavailable">Conteúdo não disponibilizado pelo WhatsApp.</p><small class="chat-media-help">Consulte esta mensagem no aplicativo do celular. A API não enviou o texto ou arquivo.</small>';
 return null;
}
export function bindChatMedia({root,scope,conversationId,api,isCurrent}){
 if(lastScope!==scope){cache.clear();lastScope=scope;}
 let stopped=false,running=0;const queue=[],seen=new WeakSet(),dialogs=new Set();
 const current=()=>!stopped&&isCurrent();
 function drain(){while(current()&&running<2&&queue.length){running++;const job=queue.shift();load(job).finally(()=>{running--;drain();});}}
 function enqueue(node){if(seen.has(node))return;seen.add(node);queue.push(node);drain();}
 async function load(node){
  try{
   const file=await cache.load(`${scope}:${conversationId}:${node.dataset.chatMedia}`,()=>api(`/api/conversations/${conversationId}/messages/${node.dataset.chatMedia}/media`));
   if(!current()||!node.isConnected)return;
   if(!/^data:(?:image\/(?:jpeg|png|webp)|video\/(?:mp4|3gpp)|application\/(?:pdf|zip|vnd\.openxmlformats-officedocument\.[a-z.]+)|text\/plain);base64,[A-Za-z0-9+/=]+$/.test(file.data))throw new Error('Formato de arquivo indisponível.');
   const type=node.dataset.mediaType;node.replaceChildren();
   if(type==='image'||type==='sticker'){
    const button=document.createElement('button'),img=document.createElement('img');button.type='button';button.className='chat-image-button';button.setAttribute('aria-label',type==='sticker'?'Ampliar figurinha':'Ampliar imagem');img.src=file.data;img.alt=type==='sticker'?'Figurinha recebida':'Imagem recebida';img.decoding='async';button.append(img);node.append(button);
    button.addEventListener('click',()=>{if(!current())return;const dialog=document.createElement('dialog');dialog.className='chat-image-viewer';const close=document.createElement('button'),photo=document.createElement('img');close.type='button';close.textContent='×';close.setAttribute('aria-label','Fechar imagem');photo.src=file.data;photo.alt=img.alt;close.onclick=()=>dialog.close();dialog.append(close,photo);dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});dialog.addEventListener('close',()=>{dialogs.delete(dialog);dialog.remove();});document.body.append(dialog);dialogs.add(dialog);dialog.showModal();close.focus();});
   }else if(type==='video'){const video=document.createElement('video');video.src=file.data;video.controls=true;video.preload='none';node.append(video);}
   else {const link=document.createElement('a');link.href=file.data;link.download=file.filename;link.textContent=`Baixar ${file.filename}`;node.append(link);}
  }catch(error){if(!current()||!node.isConnected)return;node.replaceChildren();const text=document.createElement('small'),retry=document.createElement('button');text.textContent=error.message||'Arquivo indisponível. Consulte no WhatsApp.';retry.type='button';retry.textContent='Tentar novamente';retry.onclick=()=>{seen.delete(node);enqueue(node);};node.append(text,retry);}
 }
 const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);enqueue(entry.target);}},{root:root.querySelector('#message-scroll'),rootMargin:'120px'});
 function scan(){for(const node of root.querySelectorAll('[data-chat-media]')){if(node.dataset.mediaType==='image'||node.dataset.mediaType==='sticker')observer.observe(node);else{const button=node.querySelector('[data-load-media]');if(button&&!button.dataset.bound){button.dataset.bound='true';button.addEventListener('click',()=>{button.disabled=true;enqueue(node);});}}}}
 const mutations=new MutationObserver(scan);mutations.observe(root,{childList:true,subtree:true});scan();
 return ()=>{stopped=true;queue.length=0;observer.disconnect();mutations.disconnect();for(const dialog of dialogs)dialog.close();};
}
