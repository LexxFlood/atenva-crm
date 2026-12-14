// Imported calendar events have no CRM relationship. A CRM automation/reminder
// remains an internal activity after Google synchronization adds an event ID.
export const isInternalTask=task=>!(task.google_event_id&&task.created_by==='system'&&!task.contact_id&&!task.deal_id&&!task.conversation_id);
export function internalTaskSql(alias=''){const p=alias?alias+'.':'';return `(${p}google_event_id IS NULL OR ${p}created_by!='system' OR ${p}contact_id IS NOT NULL OR ${p}deal_id IS NOT NULL OR ${p}conversation_id IS NOT NULL)`;}
export const taskSourceSql=(alias='')=>`CASE WHEN ${internalTaskSql(alias)} THEN 'internal' ELSE 'google' END`;
