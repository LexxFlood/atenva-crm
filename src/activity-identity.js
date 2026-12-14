import {run} from './db.js';

// Attach the permanent business identity while an activity is created. Older
// records remain untouched; a later numeric ID cannot adopt another history.
export function identifyNewDealActivities(companyId,afterId){
 const metadata="CASE WHEN json_valid(a.metadata) THEN a.metadata ELSE '{}' END";
 return run(`UPDATE activities AS a SET metadata=json_set(${metadata},'$.company_id',:company,
 '$.deal_uuid',(SELECT d.workflow_uuid FROM deals d WHERE d.id=a.deal_id))
 WHERE a.id>:after AND a.deal_id IS NOT NULL AND json_extract(${metadata},'$.deal_uuid') IS NULL
 AND (json_extract(${metadata},'$.company_id') IS NULL OR json_extract(${metadata},'$.company_id')=:company)
 AND EXISTS(SELECT 1 FROM deals d JOIN contacts ct ON ct.id=d.contact_id
 WHERE d.id=a.deal_id AND d.contact_id=a.contact_id AND ct.company_id=:company)`,{company:companyId,after:afterId});
}
