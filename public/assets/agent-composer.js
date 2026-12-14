// Base64 and JSON stay below the Vercel Function request-body limit.
export const MAX_AGENT_AUDIO_BYTES=3*1024*1024;
export const MAX_AGENT_RECORDING_MS=120000;

// Voice becomes an editable draft. Only the ordinary submit path may send it
// to the agent, so recording and transcription cannot apply a new instruction.
export function bindAgentComposer({form,api,isCurrent=()=>true,onDraft=()=>{},onError=()=>{},onSubmit,phoneNumberId=null,sessionId=null,environment=globalThis}){
 const textarea=form?.elements?.content||form?.querySelector?.('textarea[name="content"]');
 if(!form||!textarea)return {dispose(){},setBusy(){},isRecording:()=>false};
 const microphone=form.querySelector('[data-agent-voice]'),fileInput=form.querySelector('[data-agent-audio-file]'),cancelButton=form.querySelector('[data-agent-voice-cancel]'),status=form.querySelector('[data-agent-composer-status]'),send=form.querySelector('[type="submit"]');
 const document=form.ownerDocument||environment.document,phone=phoneNumberId==null?null:String(phoneNumberId),session=typeof sessionId==='function'?sessionId():sessionId;
 const setTimer=environment.setInterval?.bind(environment)||setInterval,clearTimer=environment.clearInterval?.bind(environment)||clearInterval,clock=()=>environment.Date?.now?.()??Date.now();
 let disposed=false,busy=false,composing=false,starting=false,transcribing=false,recorder=null,stream=null,chunks=[],watch=null,started=0,revision=0,request=null,observer=null;
 const current=()=>!disposed&&form.isConnected!==false&&isCurrent();
 const active=()=>starting||transcribing||Boolean(recorder);
 const message=text=>{if(current()&&status)status.textContent=text;};
 const tracks=value=>{for(const track of value?.getTracks?.()||[])try{track.stop();}catch{}};
 function paint(){
  if(!current())return;
  if(send)send.disabled=busy||active()||textarea.disabled||!String(textarea.value||'').trim();
  if(microphone){microphone.disabled=busy||starting||transcribing||Boolean(recorder&&recorder.state==='inactive');microphone.setAttribute?.('aria-pressed',String(Boolean(recorder&&recorder.state!=='inactive')));microphone.setAttribute?.('aria-label',recorder&&recorder.state!=='inactive'?'Concluir gravação e transcrever':'Gravar instrução por áudio');}
  if(fileInput)fileInput.disabled=busy||active();
  if(cancelButton){cancelButton.hidden=!active();cancelButton.disabled=false;}
  form.setAttribute?.('aria-busy',String(busy||transcribing));
 }
 function clearWatch(){if(watch!==null)clearTimer(watch);watch=null;}
 function cancel(){
  revision++;request?.abort();request=null;
  if(recorder){recorder.onstop=null;recorder.ondataavailable=null;recorder.onerror=null;try{if(recorder.state!=='inactive')recorder.stop();}catch{}}
  recorder=null;chunks=[];tracks(stream);stream=null;starting=false;transcribing=false;clearWatch();
  message('');paint();
 }
 function fail(error){if(!current())return;const text=error?.name==='NotAllowedError'?'Autorize o acesso ao microfone no navegador.':error?.message||'Não foi possível transcrever o áudio. Tente novamente.';message(text);onError(text);paint();}
 function sizeDraft(){if(textarea.style&&Number.isFinite(textarea.scrollHeight)){textarea.style.height='auto';textarea.style.height=`${Math.min(180,Math.max(52,textarea.scrollHeight))}px`;}}
 function changed(){sizeDraft();try{onDraft(textarea.value);}catch{}paint();}
 function startWatch(){
  clearWatch();watch=setTimer(()=>{if(!current()){dispose();return;}if(recorder&&recorder.state!=='inactive'){
   const elapsed=clock()-started;if(elapsed>=MAX_AGENT_RECORDING_MS){finish();return;}
   const seconds=Math.floor(elapsed/1000);message(`Gravando ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')} · toque no microfone para transcrever.`);
  }},250);
 }
 async function transcribe(blob,filename,token){
  if(token!==revision||!current())return;
  if(!blob?.size||blob.size>MAX_AGENT_AUDIO_BYTES){fail(new Error('Envie um áudio não vazio de até 3 MB.'));return;}
  if(!/^audio\//i.test(blob.type||'')){fail(new Error('Selecione um arquivo de áudio compatível.'));return;}
  transcribing=true;message('Transcrevendo áudio…');startWatch();paint();
  const Controller=environment.AbortController||globalThis.AbortController;request=typeof Controller==='function'?new Controller():null;
  try{
   const bytes=new Uint8Array(await blob.arrayBuffer());if(token!==revision||!current())return;
   let binary='';for(let offset=0;offset<bytes.length;offset+=32768)binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));
   const encode=environment.btoa?.bind(environment)||globalThis.btoa;const body={audio_base64:encode(binary),mime_type:blob.type,filename:String(filename||'instrucao.webm').split(/[\\/]/).at(-1).slice(0,160)};
   if(phone!==null)body.phone_number_id=phone;if(Number.isSafeInteger(Number(session))&&Number(session)>0)body.session_id=Number(session);
   const result=await api('/api/agent/transcriptions',{method:'POST',body,timeoutMs:60000,...(request?{signal:request.signal}:{})});
   if(token!==revision||!current())return;
   if(phone!==null&&String(result?.phone_number_id)!==phone)throw new Error('O número do áudio mudou. Selecione o canal e tente novamente.');
   const text=String(result?.text||'').trim();if(!text)throw new Error('Não foi possível identificar fala neste áudio. Grave novamente.');
   const draft=String(textarea.value||'');textarea.value=draft?`${draft}${/\s$/.test(draft)?'':'\n'}${text}`:text;changed();
   message('Áudio transcrito. Revise o texto e pressione Enter para enviar.');textarea.focus?.({preventScroll:true});
  }catch(error){if(token===revision&&current()&&error?.name!=='AbortError')fail(error);}
  finally{if(token===revision){request=null;transcribing=false;clearWatch();paint();}}
 }
 function finish(){if(!current()){dispose();return;}if(recorder&&recorder.state!=='inactive')try{recorder.stop();}catch(error){cancel();fail(error);}}
 async function start(){
  if(!current()||busy||starting||transcribing)return;
  if(recorder){finish();return;}
  const token=++revision;starting=true;message('Aguardando acesso ao microfone…');startWatch();paint();
  try{
   const media=environment.navigator?.mediaDevices,Recorder=environment.MediaRecorder;
   if(!media?.getUserMedia||typeof Recorder!=='function')throw new Error('Use um navegador atualizado com HTTPS ou selecione um arquivo de áudio.');
   const acquired=await media.getUserMedia({audio:{channelCount:1,echoCancellation:true}});
   if(token!==revision||!current()){tracks(acquired);return;}
   stream=acquired;const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4','audio/webm'].find(type=>!Recorder.isTypeSupported||Recorder.isTypeSupported(type));
   if(!mime)throw new Error('Este navegador não oferece gravação de áudio compatível.');
   recorder=new Recorder(stream,{mimeType:mime,audioBitsPerSecond:48000});const captured=recorder;chunks=[];started=clock();
   captured.ondataavailable=event=>{if(token===revision&&recorder===captured&&current()&&event.data?.size)chunks.push(event.data);};
   captured.onerror=()=>{if(token!==revision)return;cancel();fail(new Error('A gravação foi interrompida. Grave novamente.'));};
   captured.onstop=()=>{
    if(token!==revision||recorder!==captured)return;
    tracks(stream);stream=null;recorder=null;starting=false;clearWatch();
    if(!current()){chunks=[];dispose();return;}
    const AudioBlob=environment.Blob||globalThis.Blob,blob=new AudioBlob(chunks,{type:captured.mimeType||mime});chunks=[];
    const extension=/ogg/.test(blob.type)?'ogg':/mp4/.test(blob.type)?'m4a':'webm';void transcribe(blob,`instrucao.${extension}`,token);
   };
   starting=false;captured.start(1000);message('Gravando 0:00 · toque no microfone para transcrever.');paint();
  }catch(error){if(token===revision){cancel();fail(error);}}
 }
 const keydown=event=>{
  if(event.key!=='Enter'||event.shiftKey||event.altKey||event.ctrlKey||event.metaKey||event.isComposing||composing||event.keyCode===229)return;
  event.preventDefault();if(event.repeat||!current()||busy||active()||textarea.disabled||!String(textarea.value||'').trim())return;
  if(onSubmit)onSubmit(event);else form.requestSubmit?.();
 };
 const compositionStart=()=>{composing=true;},compositionEnd=()=>{composing=false;};
 const fileChanged=()=>{const file=fileInput?.files?.[0];if(fileInput)fileInput.value='';if(!file||!current()||busy)return;cancel();const token=++revision;void transcribe(file,file.name,token);};
 const cancelClicked=()=>cancel();
 textarea.addEventListener?.('keydown',keydown);textarea.addEventListener?.('compositionstart',compositionStart);textarea.addEventListener?.('compositionend',compositionEnd);textarea.addEventListener?.('input',changed);
 microphone?.addEventListener?.('click',start);fileInput?.addEventListener?.('change',fileChanged);cancelButton?.addEventListener?.('click',cancelClicked);
 const Observer=environment.MutationObserver;if(typeof Observer==='function'&&(document?.documentElement||document?.body)){observer=new Observer(()=>{if(!current())dispose();});observer.observe(document.documentElement||document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});}
 function dispose(){if(disposed)return;cancel();disposed=true;observer?.disconnect();textarea.removeEventListener?.('keydown',keydown);textarea.removeEventListener?.('compositionstart',compositionStart);textarea.removeEventListener?.('compositionend',compositionEnd);textarea.removeEventListener?.('input',changed);microphone?.removeEventListener?.('click',start);fileInput?.removeEventListener?.('change',fileChanged);cancelButton?.removeEventListener?.('click',cancelClicked);}
 sizeDraft();paint();
 return {dispose,setBusy(value){busy=Boolean(value);if(busy&&active())cancel();paint();},isRecording:()=>Boolean(recorder&&recorder.state!=='inactive')};
}
