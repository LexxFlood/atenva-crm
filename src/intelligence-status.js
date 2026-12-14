import {get} from './db.js';
import {conversationSummaryRuntime} from './conversation-summary-jobs.js';
import {channelIntelligenceRuntime} from './channel-intelligence.js';
import {workflowContextRuntimeStatus} from './workflow-context.js';
import {qualificationRuntimeStatus} from './qualification-advancement.js';

// Status is an observation, never a trigger. Each worker supplies only public
// operational facts; inspecting the account must not seed or execute work.
export function platformIntelligenceRuntime(value){
 const companyId=Number(value);
 if(!Number.isSafeInteger(companyId)||companyId<1||!get('SELECT 1 FROM company_profiles WHERE id=? AND deleted_at IS NULL',[companyId]))throw Object.assign(new Error('Empresa não encontrada.'),{statusCode:404});
 return {conversation_summary:conversationSummaryRuntime(companyId),channel_attribution:channelIntelligenceRuntime(companyId),automatic_advancement:workflowContextRuntimeStatus(companyId),qualification:qualificationRuntimeStatus(companyId)};
}
