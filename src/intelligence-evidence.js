import {all,get,run,transaction} from './db.js';
import {registerBeforeSnapshot} from './persistence-hooks.js';
import {queueConversationSummary} from './conversation-summary-jobs.js';
import {queueChannelIntelligence} from './channel-intelligence.js';

let qualificationRefresh=null;
export function registerIntelligenceQualificationRefresh(handler){qualificationRefresh=typeof handler==='function'?handler:null;}

// SQL records evidence in the same transaction as the message. Turning that
// evidence into jobs is synchronous; inference always runs after the commit.
// Keep a failed marker durable so a subsequent request or cron can recover it.
export function flushIntelligenceEvidence({companyId=null,conversationId=null,limit=100}={}){
 if(companyId!==null&&(!Number.isSafeInteger(Number(companyId))||Number(companyId)<1)||conversationId!==null&&(!Number.isSafeInteger(Number(conversationId))||Number(conversationId)<1))return {processed:0,failed:0};
 const conditions=[],params=[];
 if(companyId!==null){conditions.push('e.company_id=?');params.push(Number(companyId));}
 if(conversationId!==null){conditions.push('e.conversation_id=?');params.push(Number(conversationId));}
 params.push(Math.max(1,Math.min(500,Number(limit)||100)));
 const rows=all(`SELECT e.* FROM intelligence_evidence_outbox e JOIN conversations c ON c.id=e.conversation_id JOIN contacts ct ON ct.id=c.contact_id AND ct.company_id=e.company_id JOIN company_profiles cp ON cp.id=e.company_id WHERE cp.deleted_at IS NULL AND(cp.status='active' OR(cp.status='trial' AND(cp.trial_ends_at IS NULL OR julianday(cp.trial_ends_at)>julianday('now')))) ${conditions.length?'AND '+conditions.join(' AND '):''} ORDER BY e.updated_at,e.conversation_id LIMIT ?`,params);
 const result={processed:0,failed:0};
 for(const row of rows){
  try{transaction(()=>{
   if(row.channel_pending&&qualificationRefresh)qualificationRefresh(row.company_id,row.conversation_id);
   // Factual profile collection can update the contact's context in this same
   // transaction. Coalesce that revision before creating the inference job.
   const current=get('SELECT * FROM intelligence_evidence_outbox WHERE conversation_id=? AND company_id=?',[row.conversation_id,row.company_id]);
   if(!current)return;
   if(current.summary_pending)queueConversationSummary(current.company_id,current.conversation_id,{force:Boolean(current.reset_summary)});
   if(current.channel_pending)queueChannelIntelligence(current.company_id,current.conversation_id,{force:Boolean(current.reset_channel)});
   run('DELETE FROM intelligence_evidence_outbox WHERE conversation_id=? AND company_id=? AND revision=?',[current.conversation_id,current.company_id,current.revision]);
  });result.processed++;}
  catch{result.failed++;}
 }
 return result;
}

registerBeforeSnapshot(()=>flushIntelligenceEvidence({limit:100}));
