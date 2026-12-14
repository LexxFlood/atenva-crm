import {inboxBlocked} from './inbox-actions.js';
import {clientMetaApp,clientMetaAppSetup} from './meta-client-app.js';
import {persistDatabaseSnapshot} from './remote-snapshot.js';
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {all,get,run,now,transaction,ensureCompanyPipelines,db,databasePath} from './db.js';
import {metaPages,metaMarketingConfig,metaOauthStatus} from './integrations.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const key=()=>createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY||process.env.SESSION_SECRET||'atenva-local-integration-key').digest();
function seal(value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return [iv,cipher.getAuthTag(),data].map(b=>b.toString('base64url')).join('.');}
function unseal(value){const [iv,tag,data]=value.split('.').map(x=>Buffer.from(x,'base64url'));const decipher=createDecipheriv('aes-256-gcm',key(),iv);decipher.setAuthTag(tag);return Buffer.concat([decipher.update(data),decipher.final()]).toString('utf8');}
const appSecret=(companyId=null)=>clientMetaApp(companyId)?.appSecret||String(process.env.META_APP_SECRET||process.env.WHATSAPP_APP_SECRET||'').trim();
const apiVersion=()=>String(process.env.META_API_VERSION||process.env.WHATSAPP_API_VERSION||'v26.0');
export const instagramVerifyToken=()=>createHmac('sha256',key()).update('atenva:instagram:webhook:v1').digest('hex');
export function instagramChallenge(params){const token=String(params['hub.verify_token']||'');const expected=instagramVerifyToken();return params['hub.mode']==='subscribe'&&/^[a-f0-9]{64}$/.test(token)&&timingSafeEqual(Buffer.from(token),Buffer.from(expected))?String(params['hub.challenge']||''):null;}
export function verifyInstagramSignature(raw,signature){if(!appSecret()||!/^sha256=[a-f0-9]{64}$/.test(String(signature||'')))return false;const expected='sha256='+createHmac('sha256',appSecret()).update(raw).digest('hex');return timingSafeEqual(Buffer.from(expected),Buffer.from(signature));}
async function graph(path,token,options={},readOptions={}){
 const remaining=readOptions.deadline===undefined?12000:Math.floor(readOptions.deadline-(readOptions.clock||Date.now)());
 if(remaining<=0)throw fail('O Instagram demorou para listar as contas. Tente novamente.',504);
 const response=await (readOptions.fetchImpl||fetch)(`https://graph.facebook.com/${readOptions.version||apiVersion()}${path}`,{...options,signal:AbortSignal.timeout(Math.min(12000,remaining)),headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',...(options.headers||{})}});
 const payload=await response.json().catch(()=>{if(readOptions.deadline!==undefined)throw fail('A Meta retornou uma resposta inválida ao listar as contas.',502);return {};});
 if(!response.ok||payload.error)throw fail(payload.error?.message||'A Meta não respondeu à solicitação do Instagram.',response.status===401||response.status===403?403:502);
 return payload;
}
export function instagramStatus(companyId){
 const row=get(`SELECT instagram_id,page_id,username,connected_at,last_webhook_at,
  COALESCE(last_webhook_received_at,last_webhook_at) AS last_webhook_received_at,
  last_webhook_at AS last_message_imported_at FROM instagram_connections WHERE company_id=?`,[companyId]);
 return {authorized:Boolean(get('SELECT value FROM settings WHERE key=?',[`integration:instagram-oauth:${companyId}`])?.value),webhook_configured:Boolean(get('SELECT value FROM settings WHERE key=?',[clientMetaApp(companyId)?`integration:instagram-webhook:${companyId}`:'integration:instagram-webhook'])?.value),configured:metaOauthStatus(companyId).configured,connected:Boolean(row),account:row||null,channel:'instagram',capabilities:{receive:true,reply_text:true,automated_replies:false},waiting_for_first_message:Boolean(row&&!row.last_webhook_at)};
}
const authorizationKey=company=>`integration:instagram-oauth:${company}`;
function authorization(company){const value=get('SELECT value FROM settings WHERE key=?',[authorizationKey(company)])?.value;return value?JSON.parse(unseal(value)):null;}
export async function completeInstagramAuthorization(code,user,state){
 const hash=createHash('sha256').update(String(state.nonce||'')).digest('hex');
 const pending=get('SELECT * FROM instagram_oauth_states WHERE nonce_hash=? AND company_id=? AND user_id=? AND expires_at>?',[hash,user.companyId,user.id,Date.now()]);
 if(!pending||!code)throw fail('Autorização do Instagram expirada ou já utilizada. Inicie a conexão novamente.');
 run('DELETE FROM instagram_oauth_states WHERE nonce_hash=?',[hash]);await persistDatabaseSnapshot(databasePath,db);
 const cfg=metaOauthStatus(user.companyId);const token=await graph('/oauth/access_token',`${cfg.app_id}|${appSecret(user.companyId)}`,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:cfg.app_id,client_secret:appSecret(user.companyId),redirect_uri:state.redirectUri,code})});
 if(!token.access_token)throw fail('A Meta não devolveu a autorização do Instagram.');
 run('INSERT INTO settings(key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[authorizationKey(user.companyId),seal(JSON.stringify({token:token.access_token,mode:'unified',connected_at:now()})),now()]);
 return {...instagramStatus(user.companyId),kind:'instagram',authorized:true,initial_sync:{synced:true,accounts:0}};
}
async function assignedAccounts(auth,readOptions={}){
 const accounts=[];let after='',pages=0;const cursors=new Set();
 do{
  if(readOptions.maxPages&&pages++>=readOptions.maxPages)throw fail('A lista de contas do Instagram excedeu o limite de páginas. Tente novamente.',502);
  const params=new URLSearchParams({fields:'id,username,name',limit:'100',...(after?{after}:{})});const page=await graph(`/me/assigned_instagram_accounts?${params}`,auth.token,{},readOptions);
  for(const item of page.data||[])if(/^\d{1,40}$/.test(String(item.id))&&!accounts.some(a=>a.id===String(item.id)))accounts.push({id:String(item.id),page_id:String(item.id),page_name:'Instagram',name:item.name,username:item.username});
  after=(page.data||[]).length?String(page.paging?.cursors?.after||''):'';
  if(after&&cursors.has(after))throw fail('A Meta repetiu a paginação das contas. Tente novamente.');if(after)cursors.add(after);
 }while(after);
 return accounts;
}
export async function instagramAccounts(companyId){
 const auth=authorization(companyId);if(auth?.mode==='unified')return assignedAccounts(auth);
 return (await metaPages(companyId)).filter(p=>p.instagram?.id).map(p=>({page_id:p.id,page_name:p.name,id:p.instagram.id,username:p.instagram.username,name:p.instagram.name}));
}
export function prepareInstagramAccountsRead(companyId,{deadline=Date.now()+30000,clock=Date.now,fetchImpl=fetch}={}){
 const capture=()=>{const raw=get('SELECT value FROM settings WHERE key=?',[authorizationKey(companyId)])?.value||'',config=structuredClone(metaMarketingConfig(companyId)),version=apiVersion(),connection=get('SELECT instagram_id,page_id,token_cipher,connected_at FROM instagram_connections WHERE company_id=?',[companyId]);return {raw,config,version,fingerprint:createHash('sha256').update(JSON.stringify([raw,config.accessToken,config.apiVersion,config.selectedBusinessId,version,connection])).digest('hex')};};
 const prepared=capture(),auth=prepared.raw?JSON.parse(unseal(prepared.raw)):null;
 const readOptions={deadline,clock,fetchImpl,version:prepared.version,maxPages:20};
 return {companyId,fingerprint:prepared.fingerprint,validate:()=>{if(capture().fingerprint!==prepared.fingerprint)throw fail('A conexão do Instagram foi alterada. Atualize esta tela.',409);},execute:async()=>{
  if(auth?.mode==='unified')return assignedAccounts(auth,readOptions);
  const config=prepared.config;if(!config.accessToken)return [];
  const options={...readOptions,version:config.apiVersion},business=String(config.selectedBusinessId||'');let owned=null;
  if(business){
   if(!/^\d+$/.test(business))throw fail('Selecione a BM desta empresa nas Integrações.',409);
   owned=new Set();let after='',completed=false;
   for(let page=0;page<20;page++){
    const params=new URLSearchParams({fields:'id',limit:'100',...(after?{after}:{})}),value=await graph(`/${business}/owned_pages?${params}`,config.accessToken,{redirect:'error'},options);
    for(const item of value.data||[])if(item.id)owned.add(String(item.id));
    if(!value.paging?.next){completed=true;break;}const next=String(value.paging.cursors?.after||'');if(!next||next===after||next.length>2048)throw fail('Paginação dos ativos da BM inválida.',502);after=next;
   }
   if(!completed)throw fail('A lista de ativos da BM excede o limite de sincronização.',502);
  }
  const value=await graph('/me/accounts?fields=id,name,category,access_token,instagram_business_account{id,username,name,profile_picture_url}&limit=100',config.accessToken,{redirect:'error'},options);
  return (value.data||[]).filter(page=>(!owned||owned.has(String(page.id)))&&page.instagram_business_account?.id).map(page=>({page_id:page.id,page_name:page.name,id:page.instagram_business_account.id,username:page.instagram_business_account.username,name:page.instagram_business_account.name}));
 }};
}
export async function connectInstagram(companyId,selectedId){
 if(!/^\d{1,40}$/.test(String(selectedId)))throw fail('Escolha uma conta autorizada.');
 const auth=authorization(companyId);let id,endpoint,username,token,mode='facebook';
 if(auth?.mode==='unified'){
  const cfg=metaOauthStatus(companyId);const debug=await graph(`/debug_token?input_token=${encodeURIComponent(auth.token)}`,`${cfg.app_id}|${appSecret(companyId)}`);
  if(!debug.data?.is_valid||String(debug.data.app_id)!==String(cfg.app_id))throw fail('A autorização do Instagram expirou. Conecte novamente.',403);
  const missing=['instagram_basic','instagram_manage_messages'].filter(scope=>!debug.data.scopes?.includes(scope));if(missing.length)throw fail('Autorize as permissões de mensagens do Instagram: '+missing.join(', '),403);
  const account=(await assignedAccounts(auth)).find(a=>a.id===String(selectedId));if(!account)throw fail('A conta selecionada não foi compartilhada com este cliente.',403);
  id=account.id;endpoint=id;username=account.username||account.name||id;token=auth.token;mode='unified';
 }else{
  const cfg=metaMarketingConfig(companyId);if(!cfg.accessToken)throw fail('Autorize o Instagram antes de escolher uma conta.',409);
  const permissions=await graph('/me/permissions',cfg.accessToken);const granted=new Set((permissions.data||[]).filter(p=>p.status==='granted').map(p=>p.permission));
  const missing=['instagram_basic','instagram_manage_messages','pages_show_list','pages_manage_metadata'].filter(p=>!granted.has(p));if(missing.length)throw fail('Autorize as permissões do Instagram: '+missing.join(', '),403);
  const page=(await metaPages(companyId,true)).find(p=>String(p.id)===String(selectedId));if(!page?.instagram?.id||!page.access_token)throw fail('A página escolhida não possui uma conta profissional do Instagram autorizada.',403);
  id=String(page.instagram.id);endpoint=String(page.id);username=page.instagram.username||page.instagram.name||page.name;token=page.access_token;
 }
 const occupied=get('SELECT company_id FROM instagram_connections WHERE instagram_id=?',[id]);if(occupied&&Number(occupied.company_id)!==Number(companyId))throw fail('Esta conta do Instagram já está vinculada a outro cliente.',409);
 if(!instagramStatus(companyId).webhook_configured)await configureInstagramWebhook(String(process.env.PUBLIC_URL||'https://atenva.com.br'),companyId);
 const subscribed=await graph(`/${encodeURIComponent(endpoint)}/subscribed_apps`,token,{method:'POST',body:JSON.stringify({subscribed_fields:['messages']})});if(subscribed.success!==true)throw fail('A Meta não confirmou a assinatura de mensagens.');
 run(`INSERT INTO instagram_connections(company_id,instagram_id,page_id,login_mode,username,token_cipher,connected_at) VALUES (?,?,?,?,?,?,?)
 ON CONFLICT(company_id) DO UPDATE SET instagram_id=excluded.instagram_id,page_id=excluded.page_id,login_mode=excluded.login_mode,username=excluded.username,token_cipher=excluded.token_cipher,connected_at=excluded.connected_at,last_webhook_at=NULL,last_webhook_received_at=NULL`,[companyId,id,endpoint,mode,String(username),seal(token),now()]);
 return instagramStatus(companyId);
}
export function disconnectInstagram(companyId){run('DELETE FROM instagram_connections WHERE company_id=?',[companyId]);run('DELETE FROM settings WHERE key=?',[authorizationKey(companyId)]);return instagramStatus(companyId);}
export function instagramBinding(conversationId,companyId){return get(`SELECT b.* FROM instagram_bindings b JOIN conversations c ON c.id=b.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE b.conversation_id=? AND b.company_id=? AND ct.company_id=?`,[conversationId,companyId,companyId]);}
export function prepareInstagramTextDelivery(companyId,conversationId,text){
 const contact=get('SELECT contact_id FROM conversations WHERE id=?',[conversationId]);if(contact&&inboxBlocked(companyId,contact.contact_id))throw fail('Envios para este contato estão bloqueados no Atenva.',409);
 const binding=instagramBinding(conversationId,companyId);if(!binding)throw fail('Conversa do Instagram não encontrada.',404);
 const account=get('SELECT * FROM instagram_connections WHERE company_id=? AND instagram_id=?',[companyId,binding.instagram_id]);if(!account)throw fail('Reconecte a conta original do Instagram para responder a esta conversa.',409);
 const message=String(text||'').trim();if(!message||message.length>1000)throw fail('A resposta do Instagram deve ter entre 1 e 1.000 caracteres.');
 const last=Date.parse(binding.last_inbound_at);if(!Number.isFinite(last)||Date.now()-last>=86400000||last>Date.now()+300000)throw fail('A janela de 24 horas do Instagram terminou. Aguarde uma nova mensagem do contato.',409);
 const token=unseal(account.token_cipher);
 return async()=>{
 const sent=await graph(`/${encodeURIComponent(account.page_id)}/messages`,token,{method:'POST',body:JSON.stringify({recipient:{id:binding.sender_id},message:{text:message}})});
 if(!sent.message_id)throw fail('A Meta não confirmou o envio.');
 return {id:`instagram:${account.instagram_id}:${sent.message_id}`,status:'sent',simulated:false,provider:'instagram'};
 };
}
export async function sendInstagramText(companyId,conversationId,text){return prepareInstagramTextDelivery(companyId,conversationId,text)();}
export async function configureInstagramWebhook(publicUrl,companyId=null){
 const cfg=metaOauthStatus(companyId);if(!cfg.configured)throw fail('Configure o aplicativo Meta no servidor.',503);
 const own=companyId?clientMetaAppSetup(companyId,publicUrl):null;const callback=new URL(own?.configured?own.webhooks.instagram:'/api/webhooks/instagram',publicUrl);if(callback.protocol!=='https:')throw fail('O webhook precisa de HTTPS.');
 const result=await graph(`/${cfg.app_id}/subscriptions`,`${cfg.app_id}|${appSecret(companyId)}`,{method:'POST',body:JSON.stringify({object:'instagram',callback_url:callback.href,verify_token:own?.configured?own.verify_token:instagramVerifyToken(),fields:['messages','messaging_seen','messaging_postbacks']})});
 if(result.success!==true)throw fail('A Meta não confirmou o webhook.');run('INSERT INTO settings(key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[own?.configured?`integration:instagram-webhook:${companyId}`:'integration:instagram-webhook',JSON.stringify({url:callback.href,at:now()}),now()]);return {configured:true,url:callback.href};
}
export async function processInstagramWebhook(body,{expectedCompanyId=null}={}){
 const outcomes=[], discarded={};
 const discard=reason=>{discarded[reason]=(discarded[reason]||0)+1;};
 const logDiscards=()=>{
  if(Object.keys(discarded).length)console.warn('instagram_webhook_discarded',{companyId:expectedCompanyId,discarded});
 };
 if(body?.object!=='instagram'||!Array.isArray(body.entry)){
  discard('invalid_envelope');logDiscards();return outcomes;
 }
 const entries=[];
 for(const entry of body.entry){
  const id=String(entry?.id??'');
  // Check ownership of known legacy bindings before enforcing numeric IDs.
  const matches=id.length>0&&id.length<=40?all('SELECT * FROM instagram_connections WHERE instagram_id=? OR page_id=? LIMIT 2',[id,id]):[];
  if(expectedCompanyId!==null&&matches.some(account=>Number(account.company_id)!==Number(expectedCompanyId))){
   discard('wrong_company');logDiscards();throw fail('A conta Instagram não pertence a este webhook.',403);
  }
  if(!/^\d{1,40}$/.test(id)||matches.length!==1){discard(matches.length?'ambiguous_account':'unknown_account');continue;}
  const [account]=matches;
  entries.push({entry,account});
 }
 for(const {entry,account} of entries){
  const company=get('SELECT status,trial_ends_at FROM company_profiles WHERE id=?',[account.company_id]);
  if(!company||!['active','trial'].includes(company.status)||(company.status==='trial'&&company.trial_ends_at&&Date.parse(company.trial_ends_at)<Date.now())){discard('inactive_company');continue;}
  run('UPDATE instagram_connections SET last_webhook_received_at=? WHERE company_id=? AND instagram_id=?',[now(),account.company_id,account.instagram_id]);
  const accountIds=new Set([account.instagram_id,account.page_id]);
  for(const event of Array.isArray(entry.messaging)?entry.messaging:[]){
   const message=event?.message;
   if(!message||message.is_deleted)continue;
   if(typeof message.mid!=='string'||!message.mid.trim()||message.mid.length>1500){discard('invalid_message_id');continue;}
   const echo=message.is_echo===true;
   const sender=String((echo?event.recipient?.id:event.sender?.id)??'');
   const recipient=String((echo?event.sender?.id:event.recipient?.id)??'');
   if(!accountIds.has(recipient)||!/^\d{1,40}$/.test(sender)||accountIds.has(sender)){discard('participant_mismatch');continue;}
   const stamp=Number(event.timestamp);
   if(!Number.isSafeInteger(stamp)||stamp<1262304000000||stamp>Date.now()+300000){discard('invalid_timestamp');continue;}
   const providerId=`instagram:${account.instagram_id}:${message.mid}`;
   if(get('SELECT id FROM messages WHERE whatsapp_message_id=?',[providerId]))continue;
   let binding=get('SELECT * FROM instagram_bindings WHERE company_id=? AND instagram_id=? AND sender_id=?',[account.company_id,account.instagram_id,sender]);
   if(echo&&!binding)continue;
   let profile=null;
   if(!binding){try{profile=await graph(`/${sender}?fields=name,username,profile_pic`,unseal(account.token_cipher));}catch{}}
   const attachment=message.attachments?.[0];const text=typeof message.text==='string'?message.text:`[${{image:'Imagem',audio:'Áudio',video:'Vídeo',file:'Arquivo',share:'Publicação'}[attachment?.type]||'Conteúdo'} recebido no Instagram]`;
   const receivedAt=new Date(Math.min(stamp,Date.now())).toISOString();
   transaction(()=>{
    const current=get('SELECT instagram_id,page_id,token_cipher FROM instagram_connections WHERE company_id=?',[account.company_id]);
    if(current?.instagram_id!==account.instagram_id||current.page_id!==account.page_id||current.token_cipher!==account.token_cipher){discard('connection_changed');return;}
    if(get('SELECT id FROM messages WHERE whatsapp_message_id=?',[providerId]))return;
    binding=get('SELECT * FROM instagram_bindings WHERE company_id=? AND instagram_id=? AND sender_id=?',[account.company_id,account.instagram_id,sender]);
    if(echo&&!binding)return;
    if(!binding){
     ensureCompanyPipelines(account.company_id);
     const name=String(profile?.name||profile?.username||`Instagram · ${sender.slice(-6)}`).slice(0,160);
     const photo=typeof profile?.profile_pic==='string'&&profile.profile_pic.startsWith('https://')?profile.profile_pic:null;
     const contact=run("INSERT INTO contacts(company_id,phone,name,source,profile_picture_url,custom_fields) VALUES (?,?,?,'instagram',?,?)",[account.company_id,`instagram:${account.instagram_id}:${sender}`,name,photo,JSON.stringify({instagram_id:sender,instagram_account_id:account.instagram_id,instagram_username:profile?.username||null})]);
     const contactId=Number(contact.lastInsertRowid);const conversation=run("INSERT INTO conversations(contact_id,mode,status) VALUES (?,'human','open')",[contactId]);
     const conversationId=Number(conversation.lastInsertRowid);
     run('INSERT INTO instagram_bindings(conversation_id,company_id,instagram_id,sender_id,last_inbound_at) VALUES (?,?,?,?,?)',[conversationId,account.company_id,account.instagram_id,sender,receivedAt]);
     const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.archived_at IS NULL AND p.kind='sales' AND s.is_closed=0 ORDER BY s.local_position,s.position LIMIT 1",[account.company_id]);
     if(stage)run('INSERT INTO deals(contact_id,stage_id,title) VALUES (?,?,?)',[contactId,stage.id,`Instagram · ${name}`]);
     run("INSERT INTO activities(contact_id,conversation_id,actor_type,action,description) VALUES (?,?,'system','instagram_lead','Lead recebido pelo Direct do Instagram.')",[contactId,conversationId]);
     binding={conversation_id:conversationId,last_inbound_at:receivedAt};
    }
    run("INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,type,content,status,metadata,created_at) VALUES (?,?,?,?,'text',?,?,?,?)",[binding.conversation_id,providerId,echo?'outbound':'inbound',echo?'human':'contact',String(text).slice(0,10000),echo?'sent':'received',JSON.stringify({provider:'instagram',attachments:message.attachments||[],external_echo:echo}),receivedAt]);
    if(!echo){
     const latest=!binding.last_inbound_at||Date.parse(receivedAt)>Date.parse(binding.last_inbound_at)?receivedAt:binding.last_inbound_at;
     run('UPDATE instagram_bindings SET last_inbound_at=? WHERE conversation_id=?',[latest,binding.conversation_id]);
     run("UPDATE conversations SET unread_count=unread_count+1,mode='human',status='open',customer_window_until=?,last_message_at=MAX(last_message_at,?),updated_at=? WHERE id=?",[new Date(Date.parse(latest)+86400000).toISOString(),receivedAt,now(),binding.conversation_id]);
    }else run('UPDATE conversations SET last_message_at=MAX(last_message_at,?),updated_at=? WHERE id=?',[receivedAt,now(),binding.conversation_id]);
    run('UPDATE instagram_connections SET last_webhook_at=? WHERE company_id=?',[now(),account.company_id]);
    outcomes.push({conversation_id:binding.conversation_id,channel:'instagram'});
   });
  }
 }
 logDiscards();
 return outcomes;
}


export function instagramPublishingClient(companyId, accountId) {
  const account = get('SELECT token_cipher FROM instagram_connections WHERE company_id=? AND instagram_id=?', [companyId,accountId]);
  if (!account || !/^\d+$/.test(accountId)) return null;
  const token = unseal(account.token_cipher);
  return (path, body) => graph(path, token, body ? { method:'POST', body:JSON.stringify(body), redirect:'error' } : { redirect:'error' });
}

export async function assertInstagramPublishingAccess(companyId, accountId) {
  const account = get('SELECT token_cipher FROM instagram_connections WHERE company_id=? AND instagram_id=?', [companyId,accountId]);
  const cfg = metaOauthStatus(companyId);
  const secret = appSecret(companyId);
  if (!account || !cfg.app_id || !secret) throw fail('Configure o Instagram profissional em Integrações.',409);
  let result;
  try {
    result = await graph(`/debug_token?input_token=${encodeURIComponent(unseal(account.token_cipher))}`,`${cfg.app_id}|${secret}`,{redirect:'error'});
  } catch {
    throw fail('A Meta não confirmou a autorização. Reconecte o Instagram em Integrações.',409);
  }
  if (!result.data?.is_valid || String(result.data.app_id)!==String(cfg.app_id) || !result.data.scopes?.includes('instagram_content_publish')) {
    throw fail('Autorize instagram_content_publish na Meta e reconecte a conta antes de ativar.',409);
  }
}
