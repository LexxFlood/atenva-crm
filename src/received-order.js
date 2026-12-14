import {all} from './db.js';
import {receivedMessageSql,receivedSortMsSql,compareReceivedOrder} from './received-message-policy.js';

// One scoped batch finds the latest received message per contact. Each thread
// contributes only its indexed winner, so long histories are never re-sorted.
export function withContactReceivedOrder(companyId,rows,{sort=true}={}){
 if(!rows.length)return rows;
 const requested=JSON.stringify(rows.map((row,key)=>({key,contact_id:row.contact_id,created_at:row.created_at||null})));
 const values=all(`WITH requested AS(SELECT json_extract(value,'$.key') AS row_key,json_extract(value,'$.contact_id') AS contact_id,json_extract(value,'$.created_at') AS created_at FROM json_each(?)),
 contact_received AS MATERIALIZED(SELECT ct.id,(SELECT winner.id FROM conversations incoming_thread
 JOIN messages winner ON winner.id=(SELECT m.id FROM messages m WHERE m.conversation_id=incoming_thread.id AND ${receivedMessageSql()} ORDER BY julianday(m.created_at) DESC,m.id DESC LIMIT 1)
 WHERE incoming_thread.contact_id=ct.id ORDER BY julianday(winner.created_at) DESC,winner.id DESC LIMIT 1) AS last_inbound_id
 FROM contacts ct WHERE ct.company_id=? AND ct.id IN(SELECT contact_id FROM requested))
 SELECT requested.row_key,last_received.id AS last_inbound_id,last_received.created_at AS last_inbound_at,${receivedSortMsSql('last_received.created_at','requested.created_at')} AS inbound_sort_ms
 FROM requested LEFT JOIN contact_received ON contact_received.id=requested.contact_id LEFT JOIN messages last_received ON last_received.id=contact_received.last_inbound_id`,[requested,companyId]);
 const byRow=new Map(values.map(({row_key,...value})=>[row_key,value])),result=rows.map((row,key)=>({...row,...byRow.get(key)}));
 return sort?result.sort(compareReceivedOrder):result;
}
