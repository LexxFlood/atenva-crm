import {MAX_CHAT_UPLOAD_BYTES,CHAT_UPLOAD_LIMIT_LABEL} from './chat-upload-policy.js';
import {linkifyMessageText} from './message-links.js';
// Local emoji catalog: Emojibase 18.0.0 (Portuguese), MIT; see emojis-LICENSE.txt.
let emojiData;
const groups=['Carinhas e emoções','Pessoas e corpo','Tons de pele','Animais e natureza','Comidas e bebidas','Viagens e lugares','Atividades','Objetos','Símbolos','Bandeiras'];
const attachmentIcons={document:'<path d="M6 2h9l5 5v15H6z" fill="currentColor"/><path d="M14 2v6h6M9 12h7M9 16h7" fill="none" stroke="white" stroke-width="2"/>',visual:'<rect x="4" y="3" width="19" height="18" rx="2" fill="currentColor"/><path d="m6 18 5-6 4 4 3-3 4 5" fill="white"/><circle cx="17" cy="8" r="2" fill="white"/>',camera:'<path d="M3 6h5l2-3h6l2 3h3v15H3z" fill="currentColor"/><circle cx="12" cy="13" r="4" fill="none" stroke="white" stroke-width="2"/>',audio:'<path d="M3 13V11a9 9 0 0 1 18 0v2M3 12v8h4v-8zm18 0v8h-4v-8z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>'};
const symbols=['😀','👋','🏽','🐻','🍎','🚗','⚽','💡','❤️','🏁'];
const normalize=text=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const escape=text=>String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function chatToolsHtml(){return `<section id="emoji-picker" class="chat-popover emoji-catalog" aria-label="Emojis" hidden><header><strong>Emojis</strong><button type="button" data-close-tools aria-label="Fechar emojis">×</button></header><input type="search" placeholder="Pesquisar emojis" aria-label="Pesquisar emojis"><nav aria-label="Categorias de emojis">${groups.map((name,i)=>`<button type="button" data-emoji-group="${i}" title="${name}" aria-label="${name}">${symbols[i]}</button>`).join('')}</nav><label class="emoji-tone">Tom de pele <select aria-label="Tom de pele"><option value="all">Todos</option><option value="0">Padrão</option>${[1,2,3,4,5].map((n)=>`<option value="${n}">${['🏻','🏼','🏽','🏾','🏿'][n-1]}</option>`).join('')}</select></label><div class="emoji-grid" role="group" aria-label="Lista de emojis"></div><small class="emoji-count" role="status"></small></section><section id="attachment-menu" class="chat-popover attachment-menu" aria-label="Anexos" hidden><header><strong>Anexar</strong><button type="button" data-close-tools aria-label="Fechar anexos">×</button></header>${[['document','Documento','📄'],['visual','Fotos e vídeos','🖼️'],['camera','Câmera','📷'],['audio','Áudio','🎧']].map(([kind,label,icon])=>`<button type="button" data-attachment="${kind}"><span class="attachment-icon ${kind}">${`<svg viewBox="0 0 26 26" aria-hidden="true">${attachmentIcons[kind]}</svg>`}</span>${label}</button>`).join('')}<small>Até ${CHAT_UPLOAD_LIMIT_LABEL} por arquivo</small></section><input id="chat-file" type="file" hidden>`;}
export function attachmentMessageHtml(message){
 const a=message.metadata?.attachment;if(!a)return null;
 if(!/^data:(?:image\/(?:jpeg|png)|video\/(?:mp4|3gpp)|application\/(?:pdf|vnd\.openxmlformats-officedocument\.[a-z.]+)|text\/plain);base64,[A-Za-z0-9+/=]+$/.test(a.data))return null;
 const source=escape(a.data);let body;
 if(a.type==='image')body=`<a href="${source}" download="${escape(a.filename)}"><img class="attachment-photo" src="${source}" alt="${escape(a.caption||a.filename)}" loading="lazy"></a>`;
 else if(a.type==='video')body=`<video class="attachment-photo" src="${source}" controls preload="metadata"></video>`;
 else body=`<a class="attachment-document" href="${source}" download="${escape(a.filename)}">📄 ${escape(a.filename)} ↓</a>`;
 return body+(a.caption?`<p>${linkifyMessageText(a.caption)}</p>`:'');
}
export function bindChatTools({root,api,conversationId,isCurrent,onSent,onError,onReconcile,whatsapp=true}){
 const controller=new AbortController(),signal=controller.signal;const on=(el,event,fn)=>el?.addEventListener(event,fn,{signal});
 const emoji=root.querySelector('#emoji-picker'),menu=root.querySelector('#attachment-menu'),text=root.querySelector('#message-form textarea'),emojiButton=root.querySelector('#toggle-emoji'),clip=root.querySelector('#toggle-attachments'),fileInput=root.querySelector('#chat-file');
 if(!emoji||!text)return ()=>controller.abort();
 let category=null,dialog=null,stream=null,busy=false,disposed=false,selection=[text.value.length,text.value.length];
 on(emoji,'keydown',event=>{if(event.key==='Enter'&&event.target.matches('input,select'))event.preventDefault();});
 const close=()=>{emoji.hidden=menu.hidden=true;emojiButton.setAttribute('aria-expanded','false');clip.setAttribute('aria-expanded','false');};
 const toggle=(panel,button)=>{const open=panel.hidden;close();if(open){panel.hidden=false;button.setAttribute('aria-expanded','true');panel.querySelector('input,button')?.focus();}};
 on(text,'select',()=>{selection=[text.selectionStart,text.selectionEnd];});on(text,'keyup',()=>{selection=[text.selectionStart,text.selectionEnd];});on(text,'click',()=>{selection=[text.selectionStart,text.selectionEnd];});
 const draw=()=>{
  if(!emojiData||disposed)return;const query=normalize(emoji.querySelector('input').value),tone=emoji.querySelector('select').value;
  const filtered=emojiData.filter(e=>(category===null||e.group===category)&&(tone==='all'||e.tone===0||String(e.tone)===tone)&&(!query||normalize(e.label+' '+e.tags.join(' ')).includes(query)));
  emoji.querySelector('.emoji-grid').innerHTML=filtered.map(e=>`<button type="button" data-emoji="${e.emoji}" title="${escape(e.label)}" aria-label="${escape(e.label)}">${e.emoji}</button>`).join('');
  emoji.querySelector('.emoji-count').textContent=`${filtered.length} emojis`;
 };
 on(emojiButton,'click',async()=>{selection=[text.selectionStart,text.selectionEnd];toggle(emoji,emojiButton);if(emoji.hidden)return;if(!emojiData){emoji.querySelector('.emoji-count').textContent='Carregando emojis…';try{const response=await fetch('/assets/emojis-pt.json');if(!response.ok)throw Error();emojiData=await response.json();}catch{if(!disposed)emoji.querySelector('.emoji-count').textContent='Não foi possível carregar. Feche e tente novamente.';return;}}draw();});
 on(emoji.querySelector('input'),'input',()=>{category=null;emoji.querySelectorAll('[data-emoji-group]').forEach(b=>b.classList.remove('active'));draw();});on(emoji.querySelector('select'),'change',draw);
 on(emoji,'click',event=>{const group=event.target.closest('[data-emoji-group]');if(group){category=Number(group.dataset.emojiGroup);emoji.querySelector('input').value='';emoji.querySelectorAll('[data-emoji-group]').forEach(b=>b.classList.toggle('active',b===group));draw();return;}const chosen=event.target.closest('[data-emoji]');if(chosen){const [start,end]=selection;const value=chosen.dataset.emoji;text.setRangeText(value,start,end,'end');selection=[text.selectionStart,text.selectionEnd];text.dispatchEvent(new Event('input',{bubbles:true}));text.focus();}});
 on(clip,'click',()=>toggle(menu,clip));if(!whatsapp){clip.hidden=true;menu.hidden=true;}
 root.querySelectorAll('[data-close-tools]').forEach(b=>on(b,'click',()=>{close();emojiButton.focus();}));
 on(document,'pointerdown',event=>{if(!event.target.closest('.chat-popover,#toggle-emoji,#toggle-attachments'))close();});on(document,'keydown',event=>{if(event.key==='Escape'){close();if(dialog)dialog.close();}});
 const releaseCamera=()=>{stream?.getTracks().forEach(track=>track.stop());stream=null;};
 const removeDialog=()=>{releaseCamera();dialog?.close();dialog?.remove();dialog=null;};
 function createDialog(title){removeDialog();const d=document.createElement('dialog');d.className='chat-attachment-dialog';d.innerHTML=`<header><strong>${title}</strong><button type="button" data-cancel aria-label="Fechar">×</button></header><div class="attachment-preview"></div><form><label>Legenda <textarea maxlength="1024" placeholder="Adicionar legenda (opcional)"></textarea></label><div class="attachment-dialog-actions"><button type="button" data-cancel>Cancelar</button><button type="submit" class="primary">Enviar</button></div><p role="status"></p></form>`;document.body.append(d);dialog=d;on(d,'close',()=>{releaseCamera();d.remove();if(dialog===d)dialog=null;});d.querySelectorAll('[data-cancel]').forEach(b=>on(b,'click',()=>d.close()));d.showModal();return d;}
 async function preview(file){
  if(disposed||!isCurrent())return;close();
  if(!file.size||file.size>MAX_CHAT_UPLOAD_BYTES){onError(`Escolha um arquivo de até ${CHAT_UPLOAD_LIMIT_LABEL}.`);return;}
  const extension=file.name.split('.').pop().toLowerCase();const fallback={pdf:'application/pdf',txt:'text/plain',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',ogg:'audio/ogg',amr:'audio/amr',mp4:'video/mp4',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png','3gp':'video/3gpp'};
  const mime=file.type||fallback[extension];if(!mime){onError('Este formato não é suportado.');return;}
  const reader=new FileReader();const data=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);}).catch(()=>null);
  if(!data||disposed||!isCurrent())return;const d=createDialog('Prévia do anexo');const area=d.querySelector('.attachment-preview');const label=document.createElement('p');label.textContent=file.name;area.append(label);
  const tag=mime.startsWith('image/')?'img':mime.startsWith('video/')?'video':mime.startsWith('audio/')?'audio':null;
  if(tag){const media=document.createElement(tag);media.src=data;if(tag!=='img')media.controls=true;area.append(media);}
  const requestId=crypto.randomUUID(),audio=mime.startsWith('audio/');let providerAccepted=false;d.querySelector('form label').hidden=audio;
  on(d.querySelector('form'),'submit',async event=>{event.preventDefault();if(busy||disposed||!d.isConnected||!isCurrent())return;if(providerAccepted){d.close();if(isCurrent())onReconcile?.();return;}busy=true;const button=d.querySelector('[type=submit]'),status=d.querySelector('[role=status]');button.disabled=true;button.textContent='Enviando…';status.textContent='';
   try{const delivery=await api(`/api/conversations/${conversationId}/${audio?'audio':'attachments'}`,{method:'POST',body:{data_base64:data.split(',')[1],mime_type:mime,filename:file.name,...(audio?{voice_note:false,client_request_id:requestId}:{}),caption:d.querySelector('textarea').value},timeoutMs:90000,...(!audio?{headers:{Accept:'application/x-ndjson'},onProviderAccepted:()=>{providerAccepted=true;if(!disposed&&isCurrent()&&d.isConnected){button.textContent='Enviado';status.textContent='Arquivo aceito pelo WhatsApp. Salvando histórico…';}}}:{})});d.close();if(!disposed&&isCurrent())onSent(delivery);}
   catch(error){if(!disposed&&isCurrent()&&d.isConnected){status.textContent=providerAccepted?'O WhatsApp aceitou o arquivo, mas a confirmação no histórico está pendente. Verifique a conversa antes de enviar outro arquivo.':error.message+' Confira o histórico antes de tentar novamente.';button.disabled=false;button.textContent=providerAccepted?'Ver histórico':'Tentar novamente';}}finally{busy=false;}
  });
 }
 async function camera(){
  const d=createDialog('Câmera');d.querySelector('form').hidden=true;const area=d.querySelector('.attachment-preview');area.textContent='Abrindo câmera…';
  try{const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});if(disposed||dialog!==d||!isCurrent()){acquired.getTracks().forEach(t=>t.stop());return;}stream=acquired;const video=document.createElement('video');video.autoplay=true;video.muted=true;video.playsInline=true;video.srcObject=stream;const take=document.createElement('button');take.type='button';take.className='primary';take.textContent='Tirar foto';area.replaceChildren(video,take);on(take,'click',()=>{if(!video.videoWidth)return;const canvas=document.createElement('canvas');const scale=Math.min(1,1280/video.videoWidth);canvas.width=video.videoWidth*scale;canvas.height=video.videoHeight*scale;canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);canvas.toBlob(blob=>{if(!blob||disposed||dialog!==d)return;removeDialog();preview(new File([blob],'foto.jpg',{type:'image/jpeg'}));},'image/jpeg',.85);});}
  catch{releaseCamera();if(dialog===d){area.textContent='Não foi possível acessar a câmera. Verifique a permissão do navegador ou escolha uma foto.';const choose=document.createElement('button');choose.type='button';choose.textContent='Escolher foto';on(choose,'click',()=>{fileInput.accept='image/jpeg,image/png';fileInput.click();});area.append(choose);}}
 }
 on(menu,'click',event=>{const button=event.target.closest('[data-attachment]');if(!button)return;close();const kind=button.dataset.attachment;if(kind==='camera')return void camera();fileInput.accept=kind==='visual'?'image/jpeg,image/png,video/mp4,video/3gpp':kind==='audio'?'audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/amr,audio/webm':'.pdf,.txt,.docx,.xlsx,.pptx';fileInput.value='';fileInput.click();});
 on(fileInput,'change',()=>{if(fileInput.files[0])preview(fileInput.files[0]);});
 return ()=>{disposed=true;controller.abort();removeDialog();};
}
