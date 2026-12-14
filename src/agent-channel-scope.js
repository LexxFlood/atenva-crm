import {all,get,run,asJson,db,transaction,now} from './db.js';
import {metaConfig} from './integrations.js';
import {whatsappNumberRouting} from './whatsapp-number-routing.js';
import {initializeAgentChannelProfiles} from './agent-channel-schema.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const phoneValue=value=>['string','number'].includes(typeof value)&&/^\d{1,40}$/.test(String(value))&&(typeof value!=='number'||Number.isSafeInteger(value))?String(value):null;
const companyValue=value=>{const id=Number(value);if(!Number.isSafeInteger(id)||id<1)throw fail('Empresa inválida.');return id;};
const aliasValue=value=>{if(!/^[a-z_][a-z0-9_]*$/i.test(value))throw new TypeError('Alias de canal inválido.');return value;};
function phonesFor(companyId){
 const config=metaConfig(companyId),numbers=config.numbers?.length?config.numbers:config.phoneNumberId?[{phoneNumberId:config.phoneNumberId}]:[];
 return [...new Set(numbers.map(number=>phoneValue(number.phoneNumberId)).filter(Boolean))];
}
export function legacyAgentChannel(companyId){companyId=companyValue(companyId);return phoneValue(get('SELECT phone_number_id FROM agent_channel_defaults WHERE company_id=?',[companyId])?.phone_number_id)||null;}
export function isLegacyAgentChannel(companyId,phoneNumberId){return (phoneNumberId||null)===legacyAgentChannel(companyId);}
export function resolveAgentChannel(companyId,requestedPhoneNumberId=undefined){
 companyId=companyValue(companyId);
 if(!get('SELECT id FROM company_profiles WHERE id=?',[companyId]))throw fail('Empresa não encontrada.',404);
 const phones=phonesFor(companyId);
 if(requestedPhoneNumberId!==undefined&&requestedPhoneNumberId!==null&&requestedPhoneNumberId!==''){
  const requested=phoneValue(requestedPhoneNumberId);if(!requested)throw fail('Número de WhatsApp inválido.');
  if(!phones.includes(requested))throw fail('Este número não pertence à empresa ativa.',404);return requested;
 }
 const original=legacyAgentChannel(companyId);
 return phones.includes(original)?original:[...phones].sort()[0]||null;
}
export function agentChannelCatalog(companyId,requestedPhoneNumberId=undefined){
 const selected=resolveAgentChannel(companyId,requestedPhoneNumberId),channels=whatsappNumberRouting(companyId).numbers;
 return {channels,numbers:channels,selected_phone_number_id:selected,legacy_phone_number_id:legacyAgentChannel(companyId)};
}
export function channelSettingKey(base,companyId,phoneNumberId){
 companyId=companyValue(companyId);if(!/^[a-z][a-z0-9:-]*$/i.test(base))throw new TypeError('Configuração de canal inválida.');
 if(phoneNumberId===null||phoneNumberId===undefined||phoneNumberId==='')return `${base}:${companyId}`;
 const phone=phoneValue(phoneNumberId);if(!phone)throw fail('Número de WhatsApp inválido.');return `${base}:${companyId}:phone:${phone}`;
}
export function agentChannelRowSql(companyId,phoneNumberId,alias){
 const a=aliasValue(alias),phone=phoneNumberId==null||phoneNumberId===''?'':phoneValue(phoneNumberId);if(phone===null)throw fail('Número de WhatsApp inválido.');
 if(!phone)return legacyAgentChannel(companyId)?`COALESCE(${a}.phone_number_id,'')='__legacy_instagram__'`:`COALESCE(${a}.phone_number_id,'') IN('','__legacy_instagram__')`;
 return isLegacyAgentChannel(companyId,phone)?`COALESCE(${a}.phone_number_id,'') IN('','${phone}')`:`COALESCE(${a}.phone_number_id,'')='${phone}'`;
}
export function agentChannelStorageId(companyId,phoneNumberId){
 if(phoneNumberId===null||phoneNumberId===undefined||phoneNumberId==='')return legacyAgentChannel(companyId)?'__legacy_instagram__':'';
 const phone=phoneValue(phoneNumberId);if(!phone)throw fail('Número de WhatsApp inválido.');return phone;
}
export function ensureAgentChannels(companyId){companyId=companyValue(companyId);initializeAgentChannelProfiles(db,companyId);return agentChannelCatalog(companyId);}
export function readChannelAgentConfig(companyId,phoneNumberId){
 companyId=companyValue(companyId);const baseline=get('SELECT * FROM company_agent_config WHERE company_id=?',[companyId])||null;
 if(phoneNumberId===null||phoneNumberId===undefined||phoneNumberId==='')return baseline;
 const phone=resolveAgentChannel(companyId,phoneNumberId),row=get('SELECT config_json,updated_at FROM agent_channel_configs WHERE company_id=? AND phone_number_id=?',[companyId,phone]),parsed=asJson(row?.config_json,null),stored=parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:null;
 return baseline||stored?{...baseline,...(!isLegacyAgentChannel(companyId,phone)?{enabled:0}:{}),...stored,...(row?.updated_at?{updated_at:row.updated_at}:{}),company_id:companyId,phone_number_id:phone}:null;
}
export function writeChannelAgentConfig(companyId,phoneNumberId,config){return transaction(()=>{
 if(!config||typeof config!=='object'||Array.isArray(config))throw fail('Configuração do agente inválida.');
 companyId=companyValue(companyId);const phone=resolveAgentChannel(companyId,phoneNumberId);if(phone===null)throw fail('Selecione um número de WhatsApp cadastrado.');
 ensureAgentChannels(companyId);const value={...readChannelAgentConfig(companyId,phone),...config,company_id:companyId,phone_number_id:phone,updated_at:now()};
 run('INSERT INTO agent_channel_configs(company_id,phone_number_id,config_json,updated_at) VALUES(?,?,?,?) ON CONFLICT(company_id,phone_number_id) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at',[companyId,phone,JSON.stringify(value),value.updated_at]);return value;
});}
export function messageAgentPhoneSql(companyId,alias='m'){
 const a=aliasValue(alias),original=legacyAgentChannel(companyId)||'',instagram=agentChannelStorageId(companyId,null);
 const phone=m=>`CASE WHEN json_valid(${m}.metadata) THEN NULLIF(CAST(json_extract(${m}.metadata,'$.phone_number_id') AS TEXT),'') END`;
 const legacy=`CASE WHEN (SELECT COUNT(DISTINCT ${phone('channel_evidence')}) FROM messages channel_evidence WHERE channel_evidence.conversation_id=${a}.conversation_id AND channel_evidence.direction='inbound')<=1 THEN '${original}' END`;
 return `CASE WHEN EXISTS(SELECT 1 FROM instagram_bindings channel_instagram WHERE channel_instagram.conversation_id=${a}.conversation_id) THEN '${instagram}' ELSE COALESCE(${phone(a)},(SELECT ${phone('channel_previous')} FROM messages channel_previous WHERE channel_previous.conversation_id=${a}.conversation_id AND channel_previous.direction='inbound' AND ${phone('channel_previous')} IS NOT NULL AND (julianday(channel_previous.created_at)<julianday(${a}.created_at) OR(julianday(channel_previous.created_at)=julianday(${a}.created_at) AND channel_previous.id<=${a}.id)) ORDER BY julianday(channel_previous.created_at) DESC,channel_previous.id DESC LIMIT 1),NULLIF((SELECT channel_conversation.phone_number_id FROM conversations channel_conversation WHERE channel_conversation.id=${a}.conversation_id),''),${legacy}) END`;
}
export function conversationAgentChannel(companyId,conversationId,messageId=null){
 companyId=companyValue(companyId);
 const conversation=get('SELECT c.id,c.phone_number_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);if(!conversation)throw fail('Conversa não encontrada.',404);
 if(get('SELECT 1 FROM instagram_bindings WHERE conversation_id=?',[conversationId]))return null;
 if(messageId===null&&Number(get("SELECT COUNT(DISTINCT CAST(json_extract(metadata,'$.phone_number_id') AS TEXT)) AS count FROM messages WHERE conversation_id=? AND direction='inbound' AND json_valid(metadata) AND json_extract(metadata,'$.phone_number_id') IS NOT NULL",[conversationId]).count)>1)throw fail('Esta conversa histórica contém mais de um número de WhatsApp.',409);
 const message=messageId!==null?get(`SELECT ${messageAgentPhoneSql(companyId)} AS phone FROM messages m WHERE m.id=? AND m.conversation_id=?`,[messageId,conversationId]):get(`SELECT ${messageAgentPhoneSql(companyId)} AS phone FROM messages m WHERE m.conversation_id=? AND m.direction='inbound' ORDER BY julianday(m.created_at) DESC,m.id DESC LIMIT 1`,[conversationId]);
 if(messageId!==null&&!message)throw fail('Mensagem não encontrada.',404);
 return resolveConversationChannel(conversation,message,()=>legacyAgentChannel(companyId),()=>phonesFor(companyId),phone=>resolveAgentChannel(companyId,phone));
}

function resolveConversationChannel(conversation,message,legacyPhone,registeredPhones,resolve){
 if(message&&message.phone===null)throw fail('Não foi possível identificar o número desta mensagem histórica.',409);
 const selected=message?.phone||conversation.phone_number_id||legacyPhone();
 if(conversation.phone_number_id&&selected&&conversation.phone_number_id!==selected)throw fail('A mensagem não pertence ao número vinculado à conversa.',409);
 if(!selected&&registeredPhones().length>1)throw fail('A conversa ainda não está vinculada a um número de WhatsApp.',409);
 return resolve(selected||undefined);
}

export function conversationAgentChannels(companyId,conversationIds){
 const channels=new Map();
 if(!conversationIds.length)return channels;
 companyId=companyValue(companyId);
 const original=legacyAgentChannel(companyId);
 let phones;
 const registered=()=>phones??=phonesFor(companyId);
 const resolve=phone=>{
  if(phone===undefined)return registered().includes(original)?original:[...registered()].sort()[0]||null;
  const id=phoneValue(phone);
  if(!id||!registered().includes(id))throw fail('Este número não pertence à empresa ativa.',404);
  return id;
 };
 const rows=all(`SELECT c.id,c.phone_number_id,ib.conversation_id AS instagram_id,m.id AS message_id,
   CASE WHEN ib.conversation_id IS NULL AND m.id IS NOT NULL THEN ${messageAgentPhoneSql(companyId)} END AS phone,
   CASE WHEN ib.conversation_id IS NULL THEN (SELECT COUNT(DISTINCT CAST(json_extract(inbound.metadata,'$.phone_number_id') AS TEXT))
    FROM messages inbound WHERE inbound.conversation_id=c.id AND inbound.direction='inbound' AND json_valid(inbound.metadata)
    AND json_extract(inbound.metadata,'$.phone_number_id') IS NOT NULL) END AS phone_count
   FROM conversations c JOIN contacts ct ON ct.id=c.contact_id
   LEFT JOIN instagram_bindings ib ON ib.conversation_id=c.id
   LEFT JOIN messages m ON m.id=(SELECT latest.id FROM messages latest
    WHERE latest.conversation_id=c.id AND latest.direction='inbound' ORDER BY julianday(latest.created_at) DESC,latest.id DESC LIMIT 1)
   WHERE ct.company_id=? AND c.id IN (SELECT value FROM json_each(?))`,[companyId,JSON.stringify(conversationIds)]);
 for(const row of rows){
  if(row.instagram_id){channels.set(row.id,null);continue;}
  if(row.phone_count>1)continue;
  try{
   const message=row.message_id===null?null:{phone:row.phone};
   channels.set(row.id,resolveConversationChannel(row,message,()=>original,registered,resolve));
  }catch(error){if(!error.statusCode)throw error;}
 }
 return channels;
}


export function conversationAgentFieldMap(companyId,conversationIds=[]){
 companyId=companyValue(companyId);
 const ids=[...new Set(conversationIds.map(Number).filter(id=>Number.isSafeInteger(id)&&id>0))],fallback=()=>({agent_available:false,agent_name:'Atenva',agent_phone_number_id:null}),fields=new Map(ids.map(id=>[id,fallback()]));
 if(!ids.length)return fields;
 const company=get(`SELECT p.id,d.phone_number_id AS legacy_phone,a.name AS agent_name,a.enabled,a.autonomy_level
  FROM company_profiles p LEFT JOIN agent_channel_defaults d ON d.company_id=p.id
  LEFT JOIN company_agent_config a ON a.company_id=p.id WHERE p.id=?`,[companyId]);
 if(!company)return fields;
 // All state is copied for this synchronous read. Nothing, including decrypted
 // credentials, survives into the next request or another organization's read.
 const phones=phonesFor(companyId),registered=new Set(phones),original=phoneValue(company.legacy_phone)||null,baseline=company.agent_name===null?null:{name:company.agent_name,enabled:company.enabled,autonomy_level:company.autonomy_level};
 const profiles=new Map(all('SELECT phone_number_id,config_json FROM agent_channel_configs WHERE company_id=?',[companyId]).map(row=>{
  const parsed=asJson(row.config_json,null);return[row.phone_number_id,parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:null];
 })),resolved=new Map();
 const profileFields=phone=>{
  if(!resolved.has(phone)){
   const stored=phone===null?null:profiles.get(phone),config=(baseline||stored)?{...baseline,...(phone!==null&&phone!==original?{enabled:0}:{}),...stored}:{enabled:0,autonomy_level:0,name:'Atenva'};
   resolved.set(phone,{agent_available:config.enabled!==0&&Number(config.autonomy_level)>0,agent_name:config.name||'Atenva',agent_phone_number_id:phone});
  }
  return resolved.get(phone);
 };
 const rawPhone=alias=>`CASE WHEN json_valid(${alias}.metadata) THEN CAST(json_extract(${alias}.metadata,'$.phone_number_id') AS TEXT) END`;
 for(let offset=0;offset<ids.length;offset+=250){
  const batch=ids.slice(offset,offset+250),marks=batch.map(()=>'?').join(',');
  const conversations=all(`SELECT c.id,c.phone_number_id,ib.conversation_id AS instagram_conversation_id,
   incoming.id AS latest_message_id,julianday(incoming.created_at) AS latest_time,NULLIF(${rawPhone('incoming')},'') AS latest_phone
   FROM conversations c JOIN contacts ct ON ct.id=c.contact_id
   LEFT JOIN instagram_bindings ib ON ib.conversation_id=c.id
   LEFT JOIN messages incoming ON incoming.id=(SELECT recent.id FROM messages recent
    WHERE recent.conversation_id=c.id AND recent.direction='inbound' ORDER BY julianday(recent.created_at) DESC,recent.id DESC LIMIT 1)
   WHERE ct.company_id=? AND c.id IN(${marks})`,[companyId,...batch]);
  if(!conversations.length)continue;
  const owned=conversations.map(row=>row.id),ownedMarks=owned.map(()=>'?').join(',');
  const evidence=new Map(all(`SELECT m.conversation_id,MIN(${rawPhone('m')}) AS first_phone,MAX(${rawPhone('m')}) AS last_phone,
   MAX(CASE WHEN julianday(m.created_at) IS NOT NULL THEN NULLIF(${rawPhone('m')},'') END) AS chronological_phone
   FROM messages m WHERE m.conversation_id IN(${ownedMarks}) AND m.direction='inbound'
   GROUP BY m.conversation_id`,owned).map(row=>[row.conversation_id,row]));
  for(const conversation of conversations){
   if(conversation.instagram_conversation_id!==null){fields.set(conversation.id,profileFields(null));continue;}
   const history=evidence.get(conversation.id);
   // Keep the same conservative mixed-history policy as the sending guard.
   // Empty explicit IDs still participate in that guard; malformed JSON does not.
   if(history&&history.first_phone!==history.last_phone)continue;
   let phone=conversation.latest_phone||(conversation.latest_time!==null?history?.chronological_phone:null)||conversation.phone_number_id||original;
   if(conversation.phone_number_id&&phone&&conversation.phone_number_id!==phone)continue;
   if(phone){if(!registered.has(phone))continue;}
   else{if(phones.length>1)continue;phone=phones[0]||null;}
   fields.set(conversation.id,profileFields(phone));
  }
 }
 return fields;
}
