import {createChatMediaQueue} from './chat-media-queue.js';
import {linkifyMessageText} from './message-links.js';
import {voicePlayerHtml,bindVoicePlayers,disposeVoicePlayers} from './voice-player.js?v=20261112.7';
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function richMessageBody(message,enabled=false){
 if(!enabled)return null;
 const media=message.metadata?.media;
 if(message.type==='audio'){
  const metadata=message.metadata||{};
  const transcript=metadata.transcript||(metadata.transcribed&&!String(message.content).startsWith('[')?message.content:'');
  const data=String(metadata.audio_data||'');
  const player=/^data:audio\/[a-z0-9.+-]+(?:;codecs=[a-z0-9., -]+)?;base64,[A-Za-z0-9+/=]+$/i.test(data)?voicePlayerHtml(data,{duration:metadata.duration_seconds,waveform:metadata.waveform||[]}):`<div class="chat-media" data-chat-media="${escape(message.id)}" data-media-type="audio" data-duration="${Number(metadata.duration_seconds)||0}">${voicePlayerHtml('',{duration:metadata.duration_seconds,remote:true})}</div>`;
  const wrapped=metadata.audio_data?`<div class="chat-media" data-chat-media="${escape(message.id)}" data-media-type="audio" data-duration="${Number(metadata.duration_seconds)||0}">${player}</div>`:player;
  return `<div class="chat-voice" aria-label="Mensagem de voz">${wrapped}<div data-transcript-id="${escape(message.id)}">${transcript?`<details class="chat-transcript"><summary>Transcrição</summary><p>${linkifyMessageText(transcript)}</p></details>`:'<button type="button" data-transcribe>Transcrever</button>'}</div></div>`;
 }
 if(media&&['image','sticker','video','document'].includes(media.type))return `<div class="chat-media" data-chat-media="${escape(message.id)}" data-media-type="${escape(media.type)}" data-media-id="${escape(media.id||'')}" data-filename="${escape(media.filename||'arquivo')}"><span role="status">${media.type==='image'?'Carregando imagem…':media.type==='sticker'?'Carregando figurinha…':''}</span>${['video','document'].includes(media.type)?`<button type="button" data-load-media>Abrir ${media.type==='video'?'vídeo':'arquivo'}</button>`:''}</div>${media.caption?`<p>${linkifyMessageText(media.caption)}</p>`:''}`;
 if(message.type==='unsupported'||message.content==='[unsupported]')return '<p class="chat-unavailable">Conteúdo não disponibilizado pelo WhatsApp.</p><small class="chat-media-help">Consulte esta mensagem no aplicativo do celular. A API não enviou o texto ou arquivo.</small>';
 return null;
}
export function bindChatMedia({root,scope,conversationId,api,mediaUrl,imagePreviews,imageScope=scope,isCurrent}){
 let stopped=false;const seen=new WeakSet(),dialogs=new Set(),voiceCleanup=[],pendingImages=new Map();
 const current=()=>!stopped&&isCurrent();
 function priority(node){if(node.dataset.playRequested==='true')return -Infinity;const view=root.querySelector('#message-scroll')?.getBoundingClientRect(),box=node.getBoundingClientRect();if(!view)return 0;if(box.bottom>=view.top&&box.top<=view.bottom)return 0;return Math.min(Math.abs(box.top-view.bottom),Math.abs(box.bottom-view.top))+1;}
 const jobs=createChatMediaQueue({load,priority,isCurrent:current});
 function imageSource(node){return mediaUrl(conversationId,node.dataset.chatMedia);}
 function isImage(node){return ['image','sticker'].includes(node.dataset.mediaType);}
 function imageKey(node,source){return JSON.stringify([imageScope,source,node.dataset.mediaId||'']);}
 function mountImage(node,source,img){
  const sticker=node.dataset.mediaType==='sticker';
  const button=document.createElement('button');
  button.type='button';
  button.className='chat-image-button';
  button.setAttribute('aria-label',sticker?'Ampliar figurinha':'Ampliar imagem');
  img.alt=sticker?'Figurinha recebida':'Imagem recebida';
  img.decoding='async';
  button.append(img);
  node.replaceChildren(button);
  button.addEventListener('click',()=>{
   if(!current())return;
   const dialog=document.createElement('dialog');dialog.className='chat-image-viewer';
   const close=document.createElement('button'),photo=document.createElement('img');
   close.type='button';close.textContent='×';close.setAttribute('aria-label','Fechar imagem');
   photo.src=source;photo.alt=img.alt;close.onclick=()=>dialog.close();
   dialog.append(close,photo);
   dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
   dialog.addEventListener('close',()=>{dialogs.delete(dialog);dialog.remove();});
   document.body.append(dialog);dialogs.add(dialog);dialog.showModal();close.focus();
  });
  return button;
 }
 function enqueue(node,{play=false}={}){
  if(play)node.dataset.playRequested='true';
  if(seen.has(node)){if(play)jobs.drain();return;}
  seen.add(node);
  if(isImage(node)&&imagePreviews&&current()&&root.contains(node)){
   const source=imageSource(node),cached=imagePreviews.get(imageKey(node,source));
   if(cached&&!cached.isConnected&&cached.complete&&cached.naturalWidth){
    const pinned=atBottom();
    mountImage(node,source,cached);
    node.classList.add('is-loaded');
    if(pinned)scrollRoot.scrollTop=scrollRoot.scrollHeight;
    return;
   }
  }
  jobs.enqueue(node);
 }
 const scrollRoot=root.querySelector('#message-scroll');
 function atBottom(){return scrollRoot&&scrollRoot.scrollHeight-scrollRoot.clientHeight-scrollRoot.scrollTop<120;}
 const reprioritize=()=>jobs.drain();scrollRoot?.addEventListener('scroll',reprioritize,{passive:true});
 async function load(node){
  if(!current()||!root.contains(node))return;
  node.setAttribute('aria-busy','true');
  const type=node.dataset.mediaType,pinned=atBottom(),visible=priority(node)===0;
  const settle=()=>{node.removeAttribute('aria-busy');if(pinned&&current()&&root.contains(node))scrollRoot.scrollTop=scrollRoot.scrollHeight;};
  try{
   const source=mediaUrl(conversationId,node.dataset.chatMedia,{playback:node.dataset.playbackFallback==='true'});
   disposeVoicePlayers(node);node.replaceChildren();
   if(isImage(node)){
    const cacheKey=imageKey(node,source),img=document.createElement('img');
    img.fetchPriority=visible?'high':'low';
    const button=mountImage(node,source,img);button.disabled=true;
    await new Promise(resolve=>{
     let timer;
     const finish=()=>{clearTimeout(timer);pendingImages.delete(node);img.onload=img.onerror=null;resolve();};
     const cancel=()=>{img.removeAttribute('src');finish();};
     pendingImages.set(node,cancel);
     img.onload=()=>{if(current()&&root.contains(node)){imagePreviews?.put(cacheKey,img);node.classList.add('is-loaded');button.disabled=false;}finish();};
     img.onerror=()=>{showError(node);finish();};
     timer=setTimeout(()=>{showError(node);cancel();},30000);
     img.src=source;
    });
   }else if(type==='audio'){
    node.innerHTML=voicePlayerHtml(source,{duration:Number(node.dataset.duration)||0});voiceCleanup.push(bindVoicePlayers(node));if(node.dataset.playRequested==='true'){delete node.dataset.playRequested;node.querySelector('[data-voice-play]')?.click();}
   }else if(type==='video'){
    const video=document.createElement('video');video.controls=true;video.preload=navigator.connection?.saveData||priority(node)>0?'none':'metadata';video.playsInline=true;video.setAttribute('aria-label','Vídeo da conversa');video.addEventListener('loadedmetadata',settle,{once:true});video.addEventListener('error',()=>showError(node),{once:true});video.src=source;node.append(video);
   }else {const link=document.createElement('a');link.href=source;link.download=node.dataset.filename||'arquivo';link.className='chat-file-link';link.textContent=`Baixar ${node.dataset.filename||'arquivo'}`;node.append(link);}
  }catch{showError(node);}
  finally{settle();}
 }
 function showError(node){if(!current()||!node.isConnected)return;disposeVoicePlayers(node);node.replaceChildren();node.classList.add('media-error');const text=document.createElement('small'),retry=document.createElement('button');text.textContent='Não foi possível carregar a mídia.';retry.type='button';retry.textContent='Tentar novamente';retry.onclick=()=>{node.classList.remove('media-error');seen.delete(node);enqueue(node);};node.append(text,retry);node.removeAttribute('aria-busy');}
 const recoverPlayback=event=>{const node=event.target.closest('[data-chat-media][data-media-type=audio]');if(!node||node.dataset.playbackFallback==='true'||!current())return;node.dataset.playbackFallback='true';seen.delete(node);enqueue(node,{play:true});};root.addEventListener('voice-playback-error',recoverPlayback);
 const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);enqueue(entry.target);}},{root:root.querySelector('#message-scroll'),rootMargin:'200px'});
 const observed=new WeakSet();
 function scan(host=root){const mediaNodes=[...(host.matches?.('[data-chat-media]')?[host]:[]),...host.querySelectorAll('[data-chat-media]')];for(const node of mediaNodes){if(observed.has(node))continue;observed.add(node);const loadButton=node.querySelector('[data-load-media]');if(loadButton&&!loadButton.dataset.bound){loadButton.dataset.bound='true';loadButton.addEventListener('click',()=>enqueue(node,{play:true}));}if(['image','sticker'].includes(node.dataset.mediaType)&&priority(node)===0)enqueue(node);else if(['image','sticker','video'].includes(node.dataset.mediaType))observer.observe(node);else{const button=node.querySelector('[data-load-media]');if(button&&!button.dataset.bound){button.dataset.bound='true';button.addEventListener('click',()=>{button.disabled=true;enqueue(node,{play:node.dataset.mediaType==='audio'});});}if(node.dataset.mediaType==='audio'&&button&&!seen.has(node))observer.observe(node);}}
  for(const button of [...(host.matches?.('[data-transcribe]')?[host]:[]),...host.querySelectorAll('[data-transcribe]')]){if(button.dataset.bound)continue;button.dataset.bound='true';button.addEventListener('click',async()=>{
   const node=button.closest('[data-transcript-id]');button.disabled=true;button.textContent='Transcrevendo…';
   try{const result=await api(`/api/conversations/${conversationId}/messages/${node.dataset.transcriptId}/transcription`,{method:'POST',body:{},timeoutMs:60000});if(!current()||!node.isConnected)return;
    const details=document.createElement('details'),summary=document.createElement('summary'),paragraph=document.createElement('p');details.className='chat-transcript';details.open=true;summary.textContent='Transcrição';paragraph.textContent=result.transcript;details.append(summary,paragraph);node.replaceChildren(details);
   }catch(error){if(!current()||!node.isConnected)return;button.disabled=false;button.textContent='Tentar transcrição novamente';let status=node.querySelector('[role=status]');if(!status){status=document.createElement('small');status.setAttribute('role','status');node.append(status);}status.textContent=error.message||'Não foi possível transcrever.';}
  });}
 }
 const mutations=new MutationObserver(records=>{
  for(const [node,cancel] of pendingImages)if(!root.contains(node))cancel();
  for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1&&root.contains(node))scan(node);
 });mutations.observe(root,{childList:true,subtree:true});scan();
 return ()=>{stopped=true;root.removeEventListener('voice-playback-error',recoverPlayback);jobs.stop();scrollRoot?.removeEventListener('scroll',reprioritize);observer.disconnect();mutations.disconnect();for(const cancel of pendingImages.values())cancel();for(const cleanup of voiceCleanup)cleanup();for(const dialog of dialogs)dialog.close();for(const node of root.querySelectorAll('[data-chat-media] video,[data-chat-media] audio')){node.pause();node.removeAttribute('src');node.load();}};
}



