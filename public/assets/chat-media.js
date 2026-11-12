import {createReadCache} from './read-cache.js';
import {voicePlayerHtml,bindVoicePlayers,disposeVoicePlayers} from './voice-player.js?v=20261112.7';
const cache=createReadCache({ttl:300000,maxEntries:12});let lastScope='';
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
  return `<div class="chat-voice" aria-label="Mensagem de voz">${wrapped}<div data-transcript-id="${escape(message.id)}">${transcript?`<details class="chat-transcript"><summary>Transcrição</summary><p>${escape(transcript)}</p></details>`:'<button type="button" data-transcribe>Transcrever</button>'}</div></div>`;
 }
 if(media&&['image','sticker','video','document'].includes(media.type))return `<div class="chat-media" data-chat-media="${escape(message.id)}" data-media-type="${escape(media.type)}"><span role="status">${media.type==='image'?'Carregando imagem…':media.type==='sticker'?'Carregando figurinha…':''}</span>${['video','document'].includes(media.type)?`<button type="button" data-load-media>Abrir ${media.type==='video'?'vídeo':'arquivo'}</button>`:''}</div>${media.caption?`<p>${escape(media.caption)}</p>`:''}`;
 if(message.type==='unsupported'||message.content==='[unsupported]')return '<p class="chat-unavailable">Conteúdo não disponibilizado pelo WhatsApp.</p><small class="chat-media-help">Consulte esta mensagem no aplicativo do celular. A API não enviou o texto ou arquivo.</small>';
 return null;
}
export function bindChatMedia({root,scope,conversationId,api,isCurrent}){
 if(lastScope!==scope){cache.clear();lastScope=scope;}
 let stopped=false,running=0;const queue=[],seen=new WeakSet(),dialogs=new Set(),voiceCleanup=[];
 const current=()=>!stopped&&isCurrent();
 function drain(){while(current()&&running<2&&queue.length){running++;const job=queue.shift();load(job).finally(()=>{running--;drain();});}}
 function enqueue(node,{play=false}={}){if(play)node.dataset.playRequested='true';if(seen.has(node)){if(play){const index=queue.indexOf(node);if(index>0){queue.splice(index,1);queue.unshift(node);}}return;}seen.add(node);if(play)queue.unshift(node);else queue.push(node);drain();}
 async function load(node){
  node.setAttribute('aria-busy','true');
  const loading=node.querySelector('.voice-player-status');if(loading)loading.textContent='Carregando…';
  try{
   const file=await cache.load(`${scope}:${conversationId}:${node.dataset.chatMedia}:${node.dataset.playbackFallback||'original'}`,()=>api(`/api/conversations/${conversationId}/messages/${node.dataset.chatMedia}/media${node.dataset.playbackFallback==='true'?'?playback=1':''}`));
   if(!current()||!node.isConnected)return;
   if(!/^data:(?:audio\/(?:ogg|mp4|aac|mpeg|amr|webm|wav)|image\/(?:jpeg|png|webp)|video\/(?:mp4|3gpp)|application\/(?:pdf|zip|vnd\.openxmlformats-officedocument\.[a-z.]+)|text\/plain);base64,[A-Za-z0-9+/=]+$/.test(file.data))throw new Error('Formato de arquivo indisponível.');
   const type=node.dataset.mediaType;disposeVoicePlayers(node);node.replaceChildren();
   if(type==='image'||type==='sticker'){
    const button=document.createElement('button'),img=document.createElement('img');button.type='button';button.className='chat-image-button';button.setAttribute('aria-label',type==='sticker'?'Ampliar figurinha':'Ampliar imagem');img.src=file.data;img.alt=type==='sticker'?'Figurinha recebida':'Imagem recebida';img.decoding='async';button.append(img);node.append(button);
    button.addEventListener('click',()=>{if(!current())return;const dialog=document.createElement('dialog');dialog.className='chat-image-viewer';const close=document.createElement('button'),photo=document.createElement('img');close.type='button';close.textContent='×';close.setAttribute('aria-label','Fechar imagem');photo.src=file.data;photo.alt=img.alt;close.onclick=()=>dialog.close();dialog.append(close,photo);dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});dialog.addEventListener('close',()=>{dialogs.delete(dialog);dialog.remove();});document.body.append(dialog);dialogs.add(dialog);dialog.showModal();close.focus();});
   }else if(type==='audio'){node.innerHTML=voicePlayerHtml(file.data,{duration:Number(node.dataset.duration)||0});voiceCleanup.push(bindVoicePlayers(node));if(node.dataset.playRequested==='true'){delete node.dataset.playRequested;node.querySelector('[data-voice-play]')?.click();}}
   else if(type==='video'){const video=document.createElement('video');video.src=file.data;video.controls=true;video.preload='none';node.append(video);}
   else {const link=document.createElement('a');link.href=file.data;link.download=file.filename;link.textContent=`Baixar ${file.filename}`;node.append(link);}
  }catch(error){if(!current()||!node.isConnected)return;disposeVoicePlayers(node);node.replaceChildren();const text=document.createElement('small'),retry=document.createElement('button');text.textContent=error.message||'Arquivo indisponível. Consulte no WhatsApp.';retry.type='button';retry.textContent='Tentar novamente';retry.onclick=()=>{seen.delete(node);enqueue(node);};node.append(text,retry);}
  finally{node.removeAttribute('aria-busy');}
 }
 const recoverPlayback=event=>{const node=event.target.closest('[data-chat-media][data-media-type=audio]');if(!node||node.dataset.playbackFallback==='true'||!current())return;node.dataset.playbackFallback='true';seen.delete(node);enqueue(node,{play:true});};root.addEventListener('voice-playback-error',recoverPlayback);
 const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);enqueue(entry.target);}},{root:root.querySelector('#message-scroll'),rootMargin:'120px'});
 function scan(){for(const node of root.querySelectorAll('[data-chat-media]')){if(node.dataset.mediaType==='image'||node.dataset.mediaType==='sticker')observer.observe(node);else{const button=node.querySelector('[data-load-media]');if(button&&!button.dataset.bound){button.dataset.bound='true';button.addEventListener('click',()=>{button.disabled=true;enqueue(node,{play:node.dataset.mediaType==='audio'});});}if(node.dataset.mediaType==='audio'&&button&&!seen.has(node))observer.observe(node);}}
  for(const button of root.querySelectorAll('[data-transcribe]')){if(button.dataset.bound)continue;button.dataset.bound='true';button.addEventListener('click',async()=>{
   const node=button.closest('[data-transcript-id]');button.disabled=true;button.textContent='Transcrevendo…';
   try{const result=await api(`/api/conversations/${conversationId}/messages/${node.dataset.transcriptId}/transcription`,{method:'POST',body:{},timeoutMs:60000});if(!current()||!node.isConnected)return;
    const details=document.createElement('details'),summary=document.createElement('summary'),paragraph=document.createElement('p');details.className='chat-transcript';details.open=true;summary.textContent='Transcrição';paragraph.textContent=result.transcript;details.append(summary,paragraph);node.replaceChildren(details);
   }catch(error){if(!current()||!node.isConnected)return;button.disabled=false;button.textContent='Tentar transcrição novamente';let status=node.querySelector('[role=status]');if(!status){status=document.createElement('small');status.setAttribute('role','status');node.append(status);}status.textContent=error.message||'Não foi possível transcrever.';}
  });}
 }
 const mutations=new MutationObserver(scan);mutations.observe(root,{childList:true,subtree:true});scan();
 return ()=>{stopped=true;root.removeEventListener('voice-playback-error',recoverPlayback);queue.length=0;observer.disconnect();mutations.disconnect();for(const cleanup of voiceCleanup)cleanup();for(const dialog of dialogs)dialog.close();};
}

