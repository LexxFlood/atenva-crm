export function bindVoiceRecorder({root,conversationId,api,isCurrent,onSent,onError}){
 const button=root?.querySelector('#record-audio'),composer=root?.querySelector('#message-form');if(!button||!composer)return ()=>{};
 let recorder=null,stream=null,chunks=[],timer=null,url=null,blob=null,disposed=false,starting=false,started=0,elapsed=0;
 const panel=document.createElement('div');panel.className='voice-recording-panel';panel.hidden=true;panel.innerHTML='<span role="status" aria-live="polite" class="voice-recording-label"></span><audio controls hidden></audio><button type="button" data-voice-pause>Pausar</button><button type="button" data-voice-stop>Concluir gravação</button><button type="button" data-voice-send hidden>Enviar áudio</button><button type="button" data-voice-cancel>Descartar</button>';
 composer.querySelector('.composer-box').before(panel);const label=panel.querySelector('.voice-recording-label'),audio=panel.querySelector('audio'),pause=panel.querySelector('[data-voice-pause]'),stop=panel.querySelector('[data-voice-stop]'),send=panel.querySelector('[data-voice-send]');
 const current=()=>!disposed&&root.isConnected&&isCurrent();
 const stopTracks=()=>{stream?.getTracks().forEach(track=>track.stop());stream=null;};
 const clear=()=>{if(timer)clearInterval(timer);timer=null;if(recorder&&recorder.state!=='inactive'){recorder.onstop=null;recorder.stop();}stopTracks();recorder=null;chunks=[];blob=null;if(url)URL.revokeObjectURL(url);url=null;audio.removeAttribute('src');panel.hidden=true;button.disabled=false;button.classList.remove('recording');button.setAttribute('aria-label','Gravar áudio');};
 function review(){if(timer)clearInterval(timer);timer=null;stopTracks();button.classList.remove('recording');if(!current())return clear();blob=new Blob(chunks,{type:recorder.mimeType||chunks[0]?.type||'audio/webm'});if(!blob.size||blob.size>1900000){clear();onError('Gravação vazia ou maior que 1,8 MB. Grave novamente.');return;}url=URL.createObjectURL(blob);audio.src=url;audio.hidden=false;pause.hidden=true;stop.hidden=true;send.hidden=false;send.disabled=false;button.disabled=true;label.textContent='Ouça o áudio antes de enviar';}
 async function start(){
  if(starting)return;if(recorder&&recorder.state!=='inactive'){recorder.stop();return;}
  starting=true;
  try{
   if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined')throw new Error('Este navegador não permite gravação. Abra o Atenva em HTTPS e autorize o microfone.');
   stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
   if(!current()){stopTracks();return;}
   const mimeType=['audio/ogg;codecs=opus','audio/webm;codecs=opus','audio/mp4','audio/webm'].find(type=>MediaRecorder.isTypeSupported(type));
   if(!mimeType)throw new Error('Este navegador não oferece gravação de áudio compatível.');
   chunks=[];elapsed=0;started=Date.now();recorder=new MediaRecorder(stream,{mimeType,audioBitsPerSecond:32000});recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};recorder.onstop=review;recorder.onerror=()=>{clear();if(current())onError('A gravação foi interrompida. Grave o áudio novamente.');};
   panel.hidden=false;audio.hidden=true;pause.hidden=false;pause.textContent='Pausar';stop.hidden=false;send.hidden=true;label.textContent='Gravando · 0:00 · até 5 min';button.classList.add('recording');button.setAttribute('aria-label','Concluir gravação');
   recorder.start(1000);timer=setInterval(()=>{if(!current())return clear();const seconds=Math.floor((elapsed+(recorder.state==='recording'?Date.now()-started:0))/1000);label.textContent=`${recorder.state==='paused'?'Pausado':'Gravando'} · ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')} · até 5 min`;if(seconds>=300&&recorder.state!=='inactive')recorder.stop();},500);
  }catch(error){clear();if(current())onError(error.name==='NotAllowedError'?'Autorize o microfone no navegador para gravar.':error.message||'Não foi possível iniciar a gravação.');}finally{starting=false;}
 }
 button.addEventListener('click',start);
 pause.onclick=()=>{if(recorder?.state==='recording'){elapsed+=Date.now()-started;recorder.pause();pause.textContent='Continuar';}else if(recorder?.state==='paused'){started=Date.now();recorder.resume();pause.textContent='Pausar';}};
 stop.onclick=()=>{if(recorder&&recorder.state!=='inactive')recorder.stop();};panel.querySelector('[data-voice-cancel]').onclick=clear;
 send.onclick=async()=>{if(!blob||!current())return;send.disabled=true;panel.querySelector('[data-voice-cancel]').disabled=true;label.textContent='Preparando e enviando áudio…';try{const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));if(!current())return;await api(`/api/conversations/${conversationId}/audio`,{method:'POST',body:{data_base64:btoa(binary),mime_type:blob.type},timeoutMs:90000});if(current()){clear();onSent();}}catch(error){if(current()){label.textContent='Confira o histórico antes de tentar enviar novamente.';send.disabled=false;onError(error.message||'O provedor não confirmou o envio.');}}finally{panel.querySelector('[data-voice-cancel]').disabled=false;}};
 return ()=>{disposed=true;clear();panel.remove();button.removeEventListener('click',start);};
}
