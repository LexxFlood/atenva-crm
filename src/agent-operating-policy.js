import {all,get,run,asJson,now} from './db.js';
import {agentOperatingBehaviorConfigured,readAgentBehavior,agentResponseDelay,agentTimingSignature} from './agent-behavior.js';
import {conversationHasChatbot} from './chatbots.js';
import {conversationAgentChannel,readChannelAgentConfig} from './agent-channel-scope.js';

const pauseKey=(companyId,conversationId)=>`agent-human-pause:${companyId}:${conversationId}`;
export const agentTimingKey=(companyId,conversationId)=>`agent-inbound-timing:${companyId}:${conversationId}`;
export function clearAgentInboundTiming(companyId,conversationId,messageId){const saved=asJson(get('SELECT value FROM settings WHERE key=?',[agentTimingKey(companyId,conversationId)])?.value,null);if(saved?.message_id===messageId)run('DELETE FROM settings WHERE key=?',[agentTimingKey(companyId,conversationId)]);}
const instant=value=>{const text=String(value||'');return Date.parse(text.length===10?text+'T03:00:00Z':/[zZ]|[+-]\d{2}:?\d{2}$/.test(text)?text:text.replace(' ','T')+'Z');};
export function nextAgentOperatingTime(behavior,at=Date.now()){
 const hours=behavior.operating_hours;if(hours.mode==='always')return new Date(at).toISOString();
 const formatter=new Intl.DateTimeFormat('en-US',{timeZone:hours.timezone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
 const inside=value=>{const parts=Object.fromEntries(formatter.formatToParts(value).map(part=>[part.type,part.value])),clock=`${parts.hour}:${parts.minute}`;return hours.weekdays.includes(days.indexOf(parts.weekday))&&hours.intervals.some(interval=>clock>=interval.start&&clock<interval.end);};
 if(inside(new Date(at)))return new Date(at).toISOString();const candidate=new Date(Math.ceil(at/60_000)*60_000);
 for(let minute=0;minute<=8*24*60;minute++){if(inside(candidate))return candidate.toISOString();candidate.setTime(candidate.getTime()+60_000);}
 throw Object.assign(new Error('Não foi possível encontrar o próximo período de atendimento.'),{code:'AGENT_HOURS_INVALID'});
}
export function clearAgentHumanIntervention(companyId,conversationId){run('DELETE FROM settings WHERE key=?',[pauseKey(companyId,conversationId)]);}
// Called within the same writer that records the human action. Returning the
// mode lets manual sends respect an explicitly disabled automatic pause.
export function recordAgentHumanIntervention(companyId,conversationId,{explicit=false,at=Date.now()}={}){
 const conversation=get('SELECT c.id,c.contact_id,c.created_at,c.mode FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);if(!conversation)return 'human';
 let phoneNumberId;try{phoneNumberId=conversationAgentChannel(companyId,conversationId);}catch{return 'human';}
 if(!agentOperatingBehaviorConfigured(companyId,phoneNumberId))return 'human';const behavior=readAgentBehavior(companyId,phoneNumberId),policy=behavior.human_intervention;
 if(!explicit&&!policy.auto_pause)return conversation.mode;
 const previous=asJson(get('SELECT value FROM settings WHERE key=?',[pauseKey(companyId,conversationId)])?.value,null),mode=['autopilot','copilot'].includes(conversation.mode)?conversation.mode:previous?.contact_id===conversation.contact_id&&previous?.created_at===conversation.created_at?previous.previous_mode:null;
 const value={company_id:companyId,phone_number_id:phoneNumberId,conversation_id:conversationId,contact_id:conversation.contact_id,created_at:conversation.created_at,previous_mode:mode,started_at:new Date(at).toISOString(),until:new Date(at+policy.pause_minutes*60_000).toISOString()};
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[pauseKey(companyId,conversationId),JSON.stringify(value),now()]);
 if(policy.reactivation==='after_pause')run("UPDATE inbound_agent_jobs SET next_attempt_at=?,updated_at=? WHERE conversation_id=? AND status='pending' AND datetime(next_attempt_at)<datetime(?)",[value.until,now(),conversationId,value.until]);
 return 'human';
}
export function agentHumanIntervention(companyId,conversationId,{messageId=null,at=Date.now(),resume=false}={}){
 let phoneNumberId;try{phoneNumberId=conversationAgentChannel(companyId,conversationId,messageId);}catch{return {blocked:true};}
 if(!agentOperatingBehaviorConfigured(companyId,phoneNumberId))return null;const marker=asJson(get('SELECT value FROM settings WHERE key=?',[pauseKey(companyId,conversationId)])?.value,null);if(!marker)return null;
 const conversation=get('SELECT c.mode,c.status,c.contact_id,c.created_at,ct.consent_status FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);
 const config=readChannelAgentConfig(companyId,phoneNumberId);
 if(Object.hasOwn(marker,'phone_number_id')&&marker.phone_number_id!==phoneNumberId)return {blocked:true};
 if(!conversation||conversation.contact_id!==marker.contact_id||conversation.created_at!==marker.created_at||!['autopilot','copilot'].includes(marker.previous_mode))return {blocked:true};
 if(conversation.mode!=='human')return null;
 const policy=readAgentBehavior(companyId,phoneNumberId).human_intervention,until=Date.parse(marker.until);
 if(conversation.status==='closed'||conversation.consent_status==='revoked'||config?.enabled===0||config?.autonomy_level===0||policy.reactivation==='manual'||!Number.isFinite(until)||conversationHasChatbot(companyId,conversationId))return {blocked:true};
 if(at<until)return policy.reactivation==='after_pause'?{deferredUntil:new Date(until).toISOString()}:{blocked:true};
 if(policy.reactivation==='new_message'){
  const message=get("SELECT created_at FROM messages WHERE id=? AND conversation_id=? AND direction='inbound' AND sender_type='contact'",[messageId,conversationId]);if(!message||instant(message.created_at)<=until)return {blocked:true};
 }
 if(resume){run('UPDATE conversations SET mode=?,next_action=?,updated_at=? WHERE id=?',[marker.previous_mode,'Agente reativado conforme a configuração da organização.',now(),conversationId]);clearAgentHumanIntervention(companyId,conversationId);run("INSERT INTO activities(contact_id,conversation_id,actor_type,action,description) VALUES(?,?,'ai','agent_reactivated','Agente reativado conforme as condições de intervenção humana configuradas.')",[conversation.contact_id,conversationId]);}
 return {resumed:true,mode:marker.previous_mode};
}
// The existing automation worker also restores the visible conversation mode
// after an idle pause. It never manufactures an incoming message or a reply.
export function resumeDueAgentConversations(companyId=null,{at=Date.now(),limit=100}={}){
 const amount=Number.isSafeInteger(limit)?Math.max(1,Math.min(100,limit)):100;
 const channelSql=`CASE WHEN EXISTS(SELECT 1 FROM instagram_bindings ib WHERE ib.conversation_id=c.id) THEN NULL ELSE COALESCE(NULLIF(c.phone_number_id,''),NULLIF(json_extract(s.value,'$.phone_number_id'),''),(SELECT defaults.phone_number_id FROM agent_channel_defaults defaults WHERE defaults.company_id=json_extract(s.value,'$.company_id'))) END`;
 const candidates=all(`SELECT s.value FROM settings s JOIN conversations c ON c.id=CASE WHEN json_valid(s.value) THEN json_extract(s.value,'$.conversation_id') END
 JOIN settings b ON b.key='agent-behavior:'||json_extract(s.value,'$.company_id')||CASE WHEN (${channelSql}) IS NULL THEN '' ELSE ':phone:'||(${channelSql}) END
 WHERE s.key GLOB 'agent-human-pause:*' AND json_valid(s.value) AND json_valid(b.value)
 AND (? IS NULL OR json_extract(s.value,'$.company_id')=?) AND json_extract(b.value,'$.human_intervention.reactivation')='after_pause'
 AND julianday(json_extract(s.value,'$.until'))<=julianday(?) ORDER BY s.updated_at LIMIT ?`,[companyId,companyId,new Date(at).toISOString(),amount]);let resumed=0;
 for(const row of candidates){const marker=asJson(row.value,{});if(!Number.isSafeInteger(marker.company_id)||!Number.isSafeInteger(marker.conversation_id))continue;let channel;try{channel=conversationAgentChannel(marker.company_id,marker.conversation_id);}catch{continue;}const behavior=readAgentBehavior(marker.company_id,channel);if(Date.parse(nextAgentOperatingTime(behavior,at))>at)continue;const state=agentHumanIntervention(marker.company_id,marker.conversation_id,{at,resume:true});if(state?.resumed)resumed++;}
 return resumed;
}
export function agentDispatchPolicy(companyId,conversationId,messageId,{at=Date.now(),resume=false}={}){
 let phoneNumberId;try{phoneNumberId=conversationAgentChannel(companyId,conversationId,messageId);}catch{return {blocked:true,reason:'agent_channel_unavailable'};}
 if(!agentOperatingBehaviorConfigured(companyId,phoneNumberId))return null;
 const behavior=readAgentBehavior(companyId,phoneNumberId),human=agentHumanIntervention(companyId,conversationId,{messageId,at,resume:false}),conversation=get('SELECT c.mode FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);if(human?.blocked||conversation?.mode==='human'&&!human)return {blocked:true,reason:'human_takeover'};
 const message=get('SELECT created_at FROM messages WHERE id=? AND conversation_id=?',[messageId,conversationId]),created=instant(message?.created_at),job=get('SELECT next_attempt_at FROM inbound_agent_jobs WHERE message_id=? AND conversation_id=?',[messageId,conversationId]);
 const responseAt=(Number.isFinite(created)?created:at)+behavior.grouping_seconds*1000+agentResponseDelay(behavior,`${conversationId}:${messageId}`);
 const timing=asJson(get('SELECT value FROM settings WHERE key=?',[agentTimingKey(companyId,conversationId)])?.value,null),samePolicy=job&&timing?.message_id===messageId&&timing.signature===agentTimingSignature(companyId,phoneNumberId);
 const ready=Math.max(at,instant(job?.next_attempt_at)||0,samePolicy?0:responseAt,Date.parse(human?.deferredUntil||'')||0),operating=nextAgentOperatingTime(behavior,ready);
 if(Date.parse(operating)>at)return {deferred:true,reason:human?.deferredUntil?'human_pause':'response_schedule',nextAttemptAt:operating};
 if(resume&&human?.resumed)agentHumanIntervention(companyId,conversationId,{messageId,at,resume:true});return {ready:true,...(human?.resumed?{mode:human.mode}:{})};
}
