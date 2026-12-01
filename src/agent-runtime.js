import {createHash} from 'node:crypto';
import { all, asJson, get, run } from './db.js';
import {workflowAgentPolicy} from './pipeline-workflow.js';
import {conversationHasChatbot,conversationChatbotVersion} from './chatbots.js';
import {agentOperatingBehaviorConfigured,readAgentBehavior,agentResponseDelay,agentTimingSignature} from './agent-behavior.js';
import {nextAgentOperatingTime,agentHumanIntervention,agentTimingKey} from './agent-operating-policy.js';
import {resolveAgentChannel,conversationAgentChannel,channelSettingKey,agentChannelRowSql,readChannelAgentConfig} from './agent-channel-scope.js';

// Compare actual prompt inputs, including edits made within the same timestamp.
// No cached configuration or cross-company generation state is retained.
export function agentBehaviorVersion(companyId,phoneNumberId=undefined){
 const channel=phoneNumberId===null?null:resolveAgentChannel(companyId,phoneNumberId),config=readChannelAgentConfig(companyId,channel);
 const rules=all(`SELECT id,instruction,applies_to,example_question,corrected_response,source_type,updated_at FROM agent_learning_rules r WHERE company_id=? AND status='approved' AND ${agentChannelRowSql(companyId,channel,'r')} ORDER BY updated_at DESC,id DESC`,[companyId]);
 const knowledge=all(`SELECT id,title,category,content,priority,is_authoritative,updated_at FROM knowledge_documents d WHERE company_id=? AND status='active' AND ${agentChannelRowSql(companyId,channel,'d')} ORDER BY id`,[companyId]);
 const learned=all(`SELECT id,document_id,status FROM conversation_learning_jobs j WHERE company_id=? AND status='completed' AND ${agentChannelRowSql(companyId,channel,'j')} ORDER BY id`,[companyId]);
 return createHash('sha256').update(JSON.stringify([channel,config,rules,knowledge,learned,readAgentBehavior(companyId,channel)])).digest('hex');
}

// Persisted in the existing tenant settings so no destructive schema migration
// is needed. A frequent worker is still required to honor sub-minute timings.
export function inboundAgentTiming(companyId = 1,phoneNumberId=undefined) {
  const channel=phoneNumberId===null?null:resolveAgentChannel(companyId,phoneNumberId);
  const settings = asJson(get('SELECT value FROM settings WHERE key=?', [channelSettingKey('agent-runtime',companyId,channel)])?.value, {});
  const bounded = (value, fallback, min, max) => Number.isFinite(Number(value)) && value !== '' && value != null
    ? Math.min(max, Math.max(min, Number(value))) : fallback;
  const behavior=agentOperatingBehaviorConfigured(companyId,channel)?readAgentBehavior(companyId,channel):null;
  return {
    // Em produção o webhook registra uma tarefa de segundo plano no runtime.
    // Fora da Vercel, os testes e os executores locais preservam envio imediato.
    debounceMs: behavior?behavior.grouping_seconds*1000:bounded(settings.debounce_ms ?? process.env.AI_INBOUND_DEBOUNCE_MS, process.env.VERCEL ? 7_000 : 0, 0, 60_000),
    maxWaitMs: bounded(settings.max_wait_ms ?? process.env.AI_INBOUND_MAX_WAIT_MS, 60_000, 1_000, 60_000)
  };
}

export function inboundBackgroundDelay(jobs,at=Date.now()){
  const deadlines=jobs.map(job=>Date.parse(job.nextAttemptAt||'')).filter(Number.isFinite);
  // Database preparation and snapshot persistence already consumed part of the
  // configured batching window. Wait only for its remaining duration.
  return deadlines.length?Math.max(0,Math.min(60_000,Math.min(...deadlines)-at)):7_000;
}

export function queueAgentInbound(conversationId, messageId) {
  const message = get(`SELECT m.id,ct.company_id FROM messages m
    JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id
    WHERE m.id=? AND m.conversation_id=? AND m.direction='inbound' AND m.sender_type='contact'`, [messageId, conversationId]);
  if (!message) return false;
  let phoneNumberId;try{phoneNumberId=conversationAgentChannel(message.company_id,conversationId,messageId);}catch{return false;}
  const inserted = run('INSERT OR IGNORE INTO inbound_agent_jobs(message_id,conversation_id) VALUES (?,?)', [messageId, conversationId]);
  // Duplicate webhook delivery must not keep extending the same batch.
  if (!inserted.changes) return false;
  const { debounceMs, maxWaitMs } = inboundAgentTiming(message.company_id,phoneNumberId);
  const oldest = get(`SELECT MIN(unixepoch(m.created_at)) AS started_at FROM inbound_agent_jobs j
    JOIN messages m ON m.id=j.message_id WHERE j.conversation_id=? AND j.status='pending'`, [conversationId]);
  const startedAt = oldest?.started_at == null ? NaN : Number(oldest.started_at) * 1_000;
  const behavior=agentOperatingBehaviorConfigured(message.company_id,phoneNumberId)?readAgentBehavior(message.company_id,phoneNumberId):null,human=behavior?agentHumanIntervention(message.company_id,conversationId,{messageId}):null;
  const batched=Math.min(Date.now()+debounceMs,(Number.isFinite(startedAt)?startedAt:Date.now())+maxWaitMs),due=Math.max(batched+(behavior?agentResponseDelay(behavior,`${conversationId}:${messageId}`):0),Date.parse(human?.deferredUntil||'')||0);
  const dueAt=behavior?nextAgentOperatingTime(behavior,due):new Date(due).toISOString();
  if(behavior)run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[agentTimingKey(message.company_id,conversationId),JSON.stringify({message_id:messageId,signature:agentTimingSignature(message.company_id,phoneNumberId)})]);
  run("UPDATE inbound_agent_jobs SET next_attempt_at=?,updated_at=CURRENT_TIMESTAMP WHERE conversation_id=? AND status='pending' AND attempts=0", [dueAt, conversationId]);
  return true;
}

export function generationBlockReason(conversationId, triggerMessageId, { allowHandoff = false, expectedMode = null,analysisOnly=false,expectedBehaviorVersion=null,expectedChatbotVersion=undefined } = {}) {
  const current = get(`SELECT c.mode,c.status,ct.company_id,ct.consent_status FROM conversations c
    JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=?`, [conversationId]);
  if (!current || current.status === 'closed') return 'conversation_closed';
  let phoneNumberId;try{phoneNumberId=conversationAgentChannel(current.company_id,conversationId);}catch{return 'agent_channel_unavailable';}
  const config=readChannelAgentConfig(current.company_id,phoneNumberId);
  if (config?.enabled === 0) return 'agent_disabled';
  const owner=get('SELECT ct.company_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=?',[conversationId]);
  if(!analysisOnly&&owner&&agentOperatingBehaviorConfigured(owner.company_id,phoneNumberId)&&Date.parse(nextAgentOperatingTime(readAgentBehavior(owner.company_id,phoneNumberId),Date.now()))>Date.now())return 'outside_operating_hours';
  if (current.consent_status === 'revoked') return 'opted_out';
  const contact=get('SELECT c.contact_id,ct.company_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=?',[conversationId]),workflow=workflowAgentPolicy(contact.company_id,contact.contact_id,conversationId);
  if(conversationHasChatbot(contact.company_id,conversationId))return 'chatbot_active';
  if(expectedChatbotVersion!==undefined&&conversationChatbotVersion(contact.company_id,conversationId)!==expectedChatbotVersion)return 'chatbot_changed';
  if(workflow.enabled&&(!workflow.policy.ai_enabled||(!analysisOnly&&!allowHandoff&&!workflow.policy.ai_can_reply)))return 'stage_ai_disabled';
  if (current.mode === 'human' && !allowHandoff) return 'human_takeover';
  if (expectedMode && config?.autonomy_level === 0) return 'agent_disabled';
  if (expectedMode && current.mode !== expectedMode && !(allowHandoff && current.mode === 'human')) return 'mode_changed';
  if(expectedBehaviorVersion&&agentBehaviorVersion(contact.company_id,phoneNumberId)!==expectedBehaviorVersion)return 'agent_config_changed';
  if (get(`SELECT id FROM messages WHERE conversation_id=? AND id>? AND
    ((direction='inbound' AND sender_type='contact') OR (direction='outbound' AND sender_type='human')) LIMIT 1`, [conversationId, triggerMessageId])) return 'newer_message';
  return null;
}

export function cancelAgentFollowups(conversationId, reason) {
  run(`UPDATE scheduled_messages SET status='cancelled',payload=json_set(payload,'$.cancel_reason',?)
    WHERE conversation_id=? AND status='scheduled' AND json_extract(payload,'$.automatic')=1`, [reason, conversationId]);
}
