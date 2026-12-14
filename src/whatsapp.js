import {conversationAgentChannel} from './agent-channel-scope.js';
import {inboxBlocked} from './inbox-actions.js';
import {validateMediaRange,mediaError} from './media-stream.js';
import {assertVoiceNoteFormat} from './voice-note-format.js';
import {createHash} from 'node:crypto';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { acceptsMetaVerifyToken, companyForMetaIdentifiers, companyForMetaWebhook, metaConfig, metaIsConfigured } from './integrations.js';
import { get } from './db.js';

export function whatsappDeliveryStatus(companyId=1,phoneNumberId=undefined) {
  const cfg=config(companyId,{phoneNumberId});
  const official=metaIsConfigured(companyId,phoneNumberId||'');
  const simulated=process.env.WHATSAPP_SIMULATE==='true' && process.env.NODE_ENV!=='production';
  return {configured:official,provider:official?'meta':simulated?'simulation':null,simulated,
    credentials_present:Boolean(cfg.token&&cfg.phoneNumberId)};
}

function simulationOrThrow(companyId) {
  if(whatsappDeliveryStatus(companyId).simulated)return {simulated:true,id:`simulation-${randomUUID()}`,status:'queued'};
  throw Object.assign(new Error('WhatsApp desconectado. Conecte e valide um número antes de enviar mensagens.'),{statusCode:503,code:'WHATSAPP_NOT_CONNECTED',retryable:false});
}

export function customerWindowIsOpen(value,at=Date.now()) {
  if(!value)return false;
  const timestamp=String(value).trim();
  const milliseconds=Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(timestamp)?timestamp:timestamp.replace(' ','T')+'Z');
  return Number.isFinite(milliseconds)&&milliseconds>at;
}

function validateRecipient(to,companyId,{template=false,conversationId,phoneNumberId}={}) {
  if(!/^\d{10,15}$/.test(String(to)))throw Object.assign(new Error('Telefone de destino inválido.'),{statusCode:400,retryable:false});
  const contact=get(`SELECT * FROM contacts WHERE company_id=? AND (whatsapp_id=? OR replace(replace(replace(replace(replace(phone,'+',''),' ',''),'-',''),'(',''),')','')=?)`,[companyId,String(to),String(to)]);
  if(contact&&inboxBlocked(companyId,contact.id))throw Object.assign(new Error('Envios para este contato estão bloqueados no Atenva.'),{statusCode:409,retryable:false});
  if(contact?.consent_status==='revoked')throw Object.assign(new Error('Contato recusou o recebimento de mensagens.'),{statusCode:400,retryable:false});
  if(!template && config(companyId,{conversationId,phoneNumberId}).connected){
    const conversation=contact && (conversationId ? get('SELECT customer_window_until FROM conversations WHERE id=? AND contact_id=?',[conversationId,contact.id]) : get('SELECT customer_window_until FROM conversations WHERE contact_id=? ORDER BY id DESC LIMIT 1',[contact.id]));
    if(!customerWindowIsOpen(conversation?.customer_window_until))
      throw Object.assign(new Error('Janela de atendimento encerrada. Use um modelo aprovado pela Meta para retomar o contato.'),{statusCode:400,code:'WHATSAPP_WINDOW_CLOSED',retryable:false});
  }
}

async function providerRequest(url,options) {
  let response;
  try{response=await fetch(url,{...options,signal:AbortSignal.timeout(20_000)});}
  catch(error){throw Object.assign(new Error('Não foi possível confirmar o envio. Confira o histórico do WhatsApp antes de reenviar.'),{cause:error,code:'DELIVERY_UNKNOWN',retryable:false});}
  let result;
  try{result=await response.json();}catch{throw Object.assign(new Error('O provedor não confirmou o resultado do envio.'),{code:'DELIVERY_UNKNOWN',retryable:false});}
  if(!response.ok){
    const metaError=result?.error||{};
    const recipientNotAllowed=Number(metaError.code)===131030;
    const message=recipientNotAllowed
      ? 'Este destinatário ainda não está autorizado no ambiente de teste da Meta. Adicione o número à lista de destinatários permitidos ou conecte um número de produção.'
      : metaError.message||'Falha ao enviar mensagem pelo WhatsApp';
    throw Object.assign(new Error(message),{
      upstreamStatus:response.status,
      upstreamCode:metaError.code||null,
      code:recipientNotAllowed?'WHATSAPP_RECIPIENT_NOT_ALLOWED':'WHATSAPP_PROVIDER_ERROR',
      retryable:recipientNotAllowed?false:response.status===429||response.status>=500
    });
  }
  if(!result.messages?.[0]?.id)throw Object.assign(new Error('O provedor não retornou o identificador da mensagem.'),{code:'DELIVERY_UNKNOWN',retryable:false});
  return {simulated:false,id:result.messages[0].id,status:'sent',raw:result};
}

export function metaTestRecipient(to, cfg) {
  // Meta's test allowlist expects the dialable Brazilian mobile number, while
  // inbound wa_id may omit the ninth digit. Never rewrite production recipients.
  const sandbox = cfg.verifiedName === 'Test Number'
    && /^1555\d{7}$/.test(String(cfg.displayPhoneNumber || '').replace(/\D/g, ''));
  return sandbox && /^55[1-9]\d[6-9]\d{7}$/.test(String(to))
    ? String(to).slice(0, 4) + '9' + String(to).slice(4) : to;
}

function config(companyId=1, {conversationId,phoneNumberId} = {}) {
  let replyPhone=phoneNumberId||'';
  if(conversationId){
    const actual=conversationAgentChannel(companyId,conversationId);
    if(actual&&replyPhone&&String(actual)!==String(replyPhone))throw Object.assign(new Error('O número de origem desta conversa mudou. Atualize antes de enviar.'),{statusCode:409,code:'WHATSAPP_CHANNEL_CHANGED',retryable:false});
    replyPhone=actual||replyPhone;
  }
  const saved = metaConfig(companyId,replyPhone);
  return {
    token: saved.accessToken,
    verifiedName: saved.verifiedName,
    displayPhoneNumber: saved.displayPhoneNumber,
    phoneNumberId: saved.phoneNumberId,
    verifyToken: saved.verifyToken || 'troque-este-token',
    appSecret: saved.appSecret,
    connected:metaIsConfigured(companyId,replyPhone),
    apiVersion: saved.apiVersion
  };
}

export function verifyChallenge(query) {
  if (query['hub.mode'] === 'subscribe' && acceptsMetaVerifyToken(query['hub.verify_token'])) {
    return query['hub.challenge'];
  }
  return null;
}

export function verifySignature(rawBody, signatureHeader) {
  let payload={};try{payload=JSON.parse(Buffer.isBuffer(rawBody)?rawBody.toString('utf8'):String(rawBody||''));}catch{}
  const secrets=[];
  for(const entry of payload.entry||[])for(const change of entry.changes||[]){
    const companyId=companyForMetaWebhook({entry:[{id:entry.id,changes:[change]}]});
    if(companyId){const secret=config(companyId,{phoneNumberId:change.value?.metadata?.phone_number_id}).appSecret;if(secret)secrets.push(secret);}
  }
  if(!secrets.length&&config(1).appSecret)secrets.push(config(1).appSecret);
  if (!secrets.length) return process.env.ALLOW_INSECURE_WEBHOOKS === 'true' && process.env.NODE_ENV !== 'production';
  if (!signatureHeader?.startsWith('sha256=')) return false;
  const received = Buffer.from(signatureHeader.slice(7), 'hex');
  return [...new Set(secrets)].every(secret=>{const expected=createHmac('sha256',secret).update(rawBody).digest();return received.length===expected.length&&timingSafeEqual(received,expected);});
}

export function prepareWhatsAppTextDelivery(to, body, companyId = 1, options = {}) {
  if(String(to||'').startsWith('instagram:'))throw Object.assign(new Error('Este destinatário pertence ao Instagram; use a conversa do Direct.'),{statusCode:409});
  validateRecipient(to,companyId,options);
  if(!String(body||'').trim())throw Object.assign(new Error('Mensagem vazia.'),{statusCode:400,retryable:false});
  const cfg = config(companyId,options);
  if (!cfg.token || !cfg.phoneNumberId) {
    const result=simulationOrThrow(companyId);return async()=>result;
  }
  if(!cfg.connected){const result=simulationOrThrow(companyId);return async()=>result;}

  return ()=>providerRequest(
    `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: metaTestRecipient(to, cfg),
        type: 'text',
        text: { preview_url: false, body },
        ...(options.replyTo?{context:{message_id:options.replyTo}}:{})
      })
    }
  );

}

export async function sendWhatsAppText(to,body,companyId=1,options={}){return prepareWhatsAppTextDelivery(to,body,companyId,options)();}

// Prepare while the conversation is freshly authorized; the returned function
// only uses the copied provider payload and performs no database operations.
export function prepareWhatsAppListDelivery(to,list,companyId,options={}){
  const invalid=message=>{throw Object.assign(new Error(message),{statusCode:400,code:'WHATSAPP_INVALID_LIST',retryable:false});};
  if(String(to||'').startsWith('instagram:'))invalid('Listas de opções disponíveis em conversas do WhatsApp.');
  const field=(value,maximum,label)=>{
    if(typeof value!=='string'||!value.trim()||value.length>maximum||value.includes('\0'))invalid(`${label} inválido.`);
    return value.trim();
  };
  const text=field(list?.text,1024,'Texto da lista'),button=field(list?.button??'Ver opções',20,'Botão da lista');
  if(!Array.isArray(list?.options)||list.options.length<1||list.options.length>10)invalid('A lista deve ter de uma a dez opções.');
  const identifiers=new Set(),rows=list.options.map(item=>{
    const id=field(item?.id,200,'Identificador da opção'),title=field(item?.label??item?.title,24,'Nome da opção');
    if(identifiers.has(id))invalid('As opções devem ter identificadores diferentes.');identifiers.add(id);
    const description=item?.description===undefined||item.description===''?undefined:field(item.description,72,'Descrição da opção');
    return {id,title,...(description?{description}:{})};
  });
  validateRecipient(to,companyId,options);
  const cfg={...config(companyId,options)};
  if(!cfg.connected){const result=simulationOrThrow(companyId);return async()=>({...result});}
  const payload=JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:metaTestRecipient(to,cfg),type:'interactive',interactive:{type:'list',body:{text},action:{button,sections:[{rows}]}}});
  return ()=>providerRequest(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`,{method:'POST',headers:{Authorization:`Bearer ${cfg.token}`,'Content-Type':'application/json'},body:payload});
}

export async function sendWhatsAppReaction(to,messageId,emoji,companyId,options={}){
 validateRecipient(to,companyId,options);const cfg=config(companyId,options);if(!cfg.connected)return simulationOrThrow(companyId);
 return providerRequest(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`,{method:'POST',headers:{Authorization:`Bearer ${cfg.token}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:metaTestRecipient(to,cfg),type:'reaction',reaction:{message_id:messageId,emoji}})});
}

export function prepareWhatsAppMediaDelivery(to,media,companyId,options={}){
 if(String(to||'').startsWith('instagram:'))throw Object.assign(new Error('Anexos disponíveis em conversas do WhatsApp.'),{statusCode:409});
 validateRecipient(to,companyId,options);const cfg=config(companyId,options),recipient=metaTestRecipient(to,cfg);
 if(!cfg.connected){const result=simulationOrThrow(companyId);return async()=>result;}
 // Everything needed by the provider is copied while SQLite is reserved.
 return async()=>{
 const form=new FormData();form.set('messaging_product','whatsapp');form.set('type',media.mime);form.set('file',new Blob([media.bytes],{type:media.mime}),media.filename);
 const upload=await fetch(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/media`,{method:'POST',headers:{Authorization:`Bearer ${cfg.token}`},body:form,signal:AbortSignal.timeout(20000)});
 const uploaded=await upload.json();if(!upload.ok||!uploaded.id)throw new Error(uploaded?.error?.message||'O WhatsApp não confirmou o arquivo.');
 const payload={id:uploaded.id,...(media.caption?{caption:media.caption}:{}),...(media.type==='document'?{filename:media.filename}:{})};
 return providerRequest(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`,{method:'POST',headers:{Authorization:`Bearer ${cfg.token}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:recipient,type:media.type,[media.type]:payload})});
 };
}
export async function sendWhatsAppMedia(to,media,companyId,options={}){return prepareWhatsAppMediaDelivery(to,media,companyId,options)();}

export function prepareWhatsAppAudioDelivery(to,companyId=1,options={}){
  if(String(to||'').startsWith('instagram:'))throw Object.assign(new Error('Este destinatário pertence ao Instagram; use a conversa do Direct.'),{statusCode:409});
  validateRecipient(to,companyId,options);
  const cfg={...config(companyId,options)},recipient=metaTestRecipient(to,cfg),simulation=cfg.connected?null:simulationOrThrow(companyId);
  return async(audioBase64,mimeType='audio/ogg')=>{
  if(options.voiceNote===true)assertVoiceNoteFormat(Buffer.from(String(audioBase64||'').replace(/^data:[^,]+;base64,/,''),'base64'),mimeType);
  if(simulation)return {...simulation};
  const mediaType=String(mimeType).split(';')[0];
  const extensions={'audio/ogg':'ogg','audio/mp4':'m4a','audio/aac':'aac','audio/mpeg':'mp3','audio/amr':'amr'};
  if(!extensions[mediaType])throw Object.assign(new Error('Formato de áudio não suportado pelo WhatsApp. Use OGG, M4A, AAC, MP3 ou AMR.'),{statusCode:400});
  const raw=String(audioBase64||'').replace(/^data:[^;]+;base64,/,'');const bytes=Buffer.from(raw,'base64');if(!bytes.length)throw Object.assign(new Error('Áudio vazio.'),{statusCode:400});
  const form=new FormData();form.set('messaging_product','whatsapp');form.set('type',mediaType);form.set('file',new Blob([bytes],{type:mediaType}),`audio.${extensions[mediaType]}`);
  const upload=await fetch(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/media`,{method:'POST',headers:{Authorization:`Bearer ${cfg.token}`},body:form,signal:AbortSignal.timeout(20000)});const uploaded=await upload.json();if(!upload.ok||!uploaded.id)throw new Error(uploaded?.error?.message||'Falha ao enviar o áudio para a Meta.');
  const inspection=await fetch(`https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(uploaded.id)}`,{headers:{Authorization:`Bearer ${cfg.token}`},signal:AbortSignal.timeout(20000)});
  const media=await inspection.json();
  const canonical=value=>String(value||'').split(';')[0].trim().toLowerCase().replace('audio/mp3','audio/mpeg');
  if(!inspection.ok||canonical(media.mime_type)!==canonical(mediaType)||Number(media.file_size)!==bytes.length)throw Object.assign(new Error('O WhatsApp não confirmou o arquivo de áudio corretamente. O envio foi interrompido antes de gerar uma mensagem.'),{statusCode:502,code:'AUDIO_UPLOAD_MISMATCH'});
  if(media.sha256){const hex=createHash('sha256').update(bytes).digest('hex'),base64=createHash('sha256').update(bytes).digest('base64');if(media.sha256!==hex&&media.sha256!==base64)throw Object.assign(new Error('O arquivo recebido pelo WhatsApp diverge da gravação. Grave e envie novamente.'),{statusCode:502,code:'AUDIO_UPLOAD_MISMATCH'});}
  const sent=await providerRequest(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`,{method:'POST',headers:{Authorization:`Bearer ${cfg.token}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:recipient,type:'audio',audio:{id:uploaded.id,...(options.voiceNote===true?{voice:true}:{})}})});
  return {...sent,provider:'meta_cloud_api',provider_media_id:String(uploaded.id),provider_phone_number_id:cfg.phoneNumberId};
  };
}
export async function sendWhatsAppAudio(to,audioBase64,companyId=1,mimeType='audio/ogg',options={}){return prepareWhatsAppAudioDelivery(to,companyId,options)(audioBase64,mimeType);}

export function prepareWhatsAppTemplateDelivery(to, template, companyId = 1, options = {}) {
  if(String(to||'').startsWith('instagram:'))throw Object.assign(new Error('Este destinatário pertence ao Instagram; use a conversa do Direct.'),{statusCode:409});
  validateRecipient(to,companyId,{...options,template:true});
  const cfg = config(companyId,options);
  if (!cfg.token || !cfg.phoneNumberId) {
    {const simulated=simulationOrThrow(companyId);return async()=>simulated;}
  }
  if(!cfg.connected){const simulated=simulationOrThrow(companyId);return async()=>simulated;}
  const variables = Array.isArray(template.variables) ? template.variables.filter(value => value !== undefined && value !== null).map(value => String(value)) : [];
  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: metaTestRecipient(to, cfg),
    type: 'template',
    template: { name: template.name, language: { code: template.language || 'pt_BR' } }
  };
  if (variables.length) payload.template.components = [{ type: 'body', parameters: variables.map(text => ({ type: 'text', text })) }];
  return ()=>providerRequest(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export async function sendWhatsAppTemplate(to,template,companyId=1,options={}){return prepareWhatsAppTemplateDelivery(to,template,companyId,options)();}

export async function downloadWhatsAppMedia(mediaId, companyId=1, phoneNumberId='') {
  return prepareMetaMedia(mediaId,companyId,phoneNumberId)();
}

export function prepareMetaMedia(mediaId, companyId, phoneNumberId, { maxBytes = 16 * 1024 * 1024 } = {}) {
  const limitMessage = 'O arquivo excede o limite de visualização. Abra no WhatsApp.';
  const open = prepareMetaMediaSource(mediaId, companyId, phoneNumberId, {
    maxBytes,
    downloadTimeout: 12_000,
    limitMessage
  });
  return async () => {
    const { file, mimeType } = await open();
    if (!file.ok || !file.body) {
      await file.body?.cancel();
      throw mediaError('Não foi possível baixar o arquivo.');
    }
    if (Number(file.headers.get('content-length')) > maxBytes) {
      await file.body.cancel();
      throw mediaError(limitMessage, 413);
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of file.body) {
      size += chunk.length;
      if (size > maxBytes) throw mediaError(limitMessage, 413);
      chunks.push(Buffer.from(chunk));
    }
    return {
      base64: Buffer.concat(chunks).toString('base64'),
      mimeType: file.headers.get('content-type') || mimeType || 'application/octet-stream',
      fileSize: size
    };
  };
}

const mediaLocations = new Map();

function prepareMetaMediaSource(mediaId, companyId, phoneNumberId, { maxBytes, downloadTimeout, limitMessage }) {
  if (!phoneNumberId || companyForMetaIdentifiers({ phoneNumberId }) !== Number(companyId)) {
    throw mediaError('Mídia de outra empresa ou número inválido.', 404);
  }
  const { token, apiVersion } = config(companyId, { phoneNumberId });
  const id = String(mediaId || '');
  if (!token || !/^\d+$/.test(id)) throw mediaError('Mídia WhatsApp indisponível.', 404);

  const key = createHash('sha256').update(JSON.stringify([Number(companyId), String(phoneNumberId), id, apiVersion, token])).digest('hex');
  const headers = { Authorization: `Bearer ${token}` };
  const metadataUrl = `https://graph.facebook.com/${apiVersion}/${id}?phone_number_id=${encodeURIComponent(phoneNumberId)}`;

  function locate() {
    const cached = mediaLocations.get(key);
    if (cached && cached.until > Date.now()) return cached;
    const entry = { until: Date.now() + 120_000 };
    entry.ready = (async () => {
      const response = await fetch(metadataUrl, { headers, redirect: 'error', signal: AbortSignal.timeout(12_000) });
      if (!response.ok) {
        await response.body?.cancel();
        throw mediaError('Não foi possível localizar a mídia na Meta.');
      }
      const metadata = await response.json().catch(() => null);
      if (!metadata?.url) throw mediaError('Não foi possível localizar a mídia na Meta.');
      let url;
      try { url = new URL(metadata.url); } catch {}
      if (!url || url.protocol !== 'https:' || url.hostname !== 'lookaside.fbsbx.com' || url.username || url.password || url.port) {
        throw mediaError('Endereço de mídia WhatsApp inválido.');
      }
      return { url: url.href, size: Number(metadata.file_size) || 0, mimeType: metadata.mime_type };
    })().catch(error => {
      if (mediaLocations.get(key) === entry) mediaLocations.delete(key);
      throw error;
    });
    mediaLocations.delete(key);
    mediaLocations.set(key, entry);
    while (mediaLocations.size > 128) mediaLocations.delete(mediaLocations.keys().next().value);
    return entry;
  }

  return async ({ range = '', signal } = {}) => {
    validateMediaRange(range);
    signal?.throwIfAborted();
    const open = async entry => {
      const location = await entry.ready;
      signal?.throwIfAborted();
      if (location.size > maxBytes) throw mediaError(limitMessage, 413);
      const timeout = AbortSignal.timeout(downloadTimeout);
      const file = await fetch(location.url, {
        headers: range ? { ...headers, Range: range } : headers,
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout
      });
      return { file, mimeType: location.mimeType };
    };
    const entry = locate();
    const result = await open(entry);
    if (![401, 403, 404].includes(result.file.status)) return result;

    await result.file.body?.cancel();
    signal?.throwIfAborted();
    if (mediaLocations.get(key) === entry) mediaLocations.delete(key);
    return open(locate());
  };
}

export function prepareMetaMediaStream(mediaId, companyId, phoneNumberId, { maxBytes = Infinity } = {}) {
  const open = prepareMetaMediaSource(mediaId, companyId, phoneNumberId, {
    maxBytes,
    downloadTimeout: 90_000,
    limitMessage: 'Arquivo maior que o limite de reprodução.'
  });
  return async options => (await open(options)).file;
}

export function contactProfilePicture(contact = {}) {
  // Standard Cloud API contacts do not include personal photos. Preserve images
  // if an authorized connector supplies one; never guess a lookup endpoint.
  const image = contact.profile_picture_url || contact.profilePictureUrl || contact.profile?.profile_picture_url || contact.profile?.profilePictureUrl || contact.profile?.picture_url || contact.profile?.picture;
  if (typeof image !== 'string' || image.length > 1000) return null;
  try { const url = new URL(image); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}

export function extractWebhookEvents(payload) {
  const events = [];
  const replyId=value=>typeof value==='string'&&value.length>0&&value.length<=1024&&!/[\u0000-\u001f\u007f]/.test(value)?value:null;
  const replyTitle=value=>typeof value==='string'?value.slice(0,1024):'';
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      if (change.field === 'smb_message_echoes') {
        for (const message of value.message_echoes || []) {
          // The company is the sender; the contact is the recipient of an echo.
          if (!message.id || !/^\d{7,15}$/.test(String(message.to || ''))) continue;
          if (['edit','revoke'].includes(message.type)) continue;
          const type = message.type || 'text';
          events.push({kind:'echo',externalId:message.id,to:message.to,type,
            content:message.text?.body || message[type]?.caption || `[${type}]`,
            timestamp:message.timestamp ? new Date(Number(message.timestamp)*1000).toISOString() : new Date().toISOString(),
            raw:message,businessAccountId:entry.id,phoneNumberId:value.metadata?.phone_number_id});
        }
        continue;
      }
      if (change.field === 'smb_app_state_sync') {
        for (const item of value.state_sync || []) {
          if (item.type !== 'contact' || !item.contact?.phone_number) continue;
          const contact = item.contact;
          events.push({kind:'contact',from:contact.phone_number,
            contactName:contact.full_name || contact.first_name || '',
            profilePictureUrl:contactProfilePicture(contact),action:item.action,
            businessAccountId:entry.id,phoneNumberId:value.metadata?.phone_number_id});
        }
      }
      for (const message of value.messages || []) {
        const contact = (value.contacts || []).find(item => item.wa_id === message.from) || (value.contacts?.length === 1 ? value.contacts[0] : {});
        let content = '',interactiveReply=null;
        if (message.type === 'text') content = message.text?.body || '';
        else if (message.type === 'button') {
          content=replyTitle(message.button?.text);
          interactiveReply={type:'button_reply',id:replyId(message.button?.payload),title:content};
        }
        else if (message.type === 'interactive') {
          const interactive=message.interactive||{},button=interactive.button_reply,list=interactive.list_reply;
          const type=button&&!list&&(!interactive.type||interactive.type==='button_reply')?'button_reply':list&&!button&&(!interactive.type||interactive.type==='list_reply')?'list_reply':'unsupported';
          const selected=type==='button_reply'?button:type==='list_reply'?list:null;
          content=replyTitle(selected?.title);
          // Retain the reply marker even for malformed IDs. The bot must reject
          // that callback, rather than interpret its display title as free text.
          interactiveReply={type,id:replyId(selected?.id),title:content};
        } else content = `[${message.type || 'mensagem'}]`;

        events.push({
          kind: 'message',
          externalId: message.id,
          from: message.from,
          contactName: contact?.profile?.name || 'Novo contato',
          profilePictureUrl: contactProfilePicture(contact),
          type: message.type || 'text',
          content,
          timestamp: message.timestamp ? new Date(Number(message.timestamp) * 1000).toISOString() : new Date().toISOString(),
          raw: message,
          ...(interactiveReply?{interactiveReply}:{}),
          ...(replyId(message.context?.id)?{replyTo:replyId(message.context.id)}:{}),
          businessAccountId:entry.id,
          phoneNumberId:value.metadata?.phone_number_id,
          mediaId:message.audio?.id||message.image?.id||message.video?.id||message.document?.id||message.sticker?.id||null
        });
      }
      for (const status of value.statuses || []) {
        events.push({
          kind: 'status',
          externalId: status.id,
          status: status.status,
          timestamp: status.timestamp ? new Date(Number(status.timestamp) * 1000).toISOString() : new Date().toISOString(),
          raw: status,
          businessAccountId:entry.id,
          phoneNumberId:value.metadata?.phone_number_id
        });
      }
    }
  }
  return events;
}



