// A task inherits intention only from its explicitly linked business. Contact
// history may contain several businesses, so it is never used as a fallback.
export function taskIntentSql(alias='t'){
 if(!/^[a-z][a-z0-9_]*$/i.test(alias))throw Error('Alias de tarefa inválido.');
 return `(SELECT task_intent_deal.lead_temperature FROM deals task_intent_deal
 JOIN contacts task_intent_contact ON task_intent_contact.id=task_intent_deal.contact_id
 WHERE task_intent_deal.id=${alias}.deal_id AND task_intent_contact.company_id=${alias}.company_id
 AND (${alias}.contact_id IS NULL OR ${alias}.contact_id=task_intent_deal.contact_id))`;
}
