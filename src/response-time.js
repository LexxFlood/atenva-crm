// Response waits are customer turns, not individual messages in the same burst.
// A successful reply closes the wait; failed sends and internal automation do not.
import {commercialContactSql} from './contact-lifecycle-policy.js';
import {receivedMessageSql} from './received-message-policy.js';
const incoming = receivedMessageSql('m');
const replies = humanOnly => `m.direction='outbound' AND m.sender_type ${humanOnly ? "='human'" : "IN('human','ai')"} AND m.status IN('sent','delivered','read') AND COALESCE(m.type,'text') NOT IN('reaction','status','system','edit','revoke') AND julianday(m.created_at) IS NOT NULL`;

export function responseTurnsCte({humanOnly=false,conversationCohort=false,firstTurnOnly=false,numberTurns=true,conversationEligibilitySql=null}={}) {
 const reply=replies(humanOnly),eligible=`((${incoming}) OR (${reply})) AND COALESCE(m.type,'text')<>'reaction' AND julianday(m.created_at) IS NOT NULL`;
 const fields="m.id,m.conversation_id,cv.assigned_to,m.direction,julianday(m.created_at) AS received_at";
 const scope=conversationCohort
  ? "CASE WHEN length(cv.created_at)=10 THEN date(cv.created_at) ELSE date(cv.created_at,'-3 hours') END BETWEEN :start AND :end"
  : `EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=cv.id AND ${incoming} AND COALESCE(m.type,'text')<>'reaction' AND julianday(m.created_at)>=b.starts_at AND julianday(m.created_at)<b.ends_at)`;
 const conversations=`response_bounds AS(SELECT julianday(:start||'T00:00:00-03:00') AS starts_at,julianday(:end||'T00:00:00-03:00')+1 AS ends_at),
 response_conversations AS MATERIALIZED(SELECT cv.id,cv.assigned_to FROM conversations cv JOIN contacts ct ON ct.id=cv.contact_id CROSS JOIN response_bounds b WHERE ct.company_id=:companyId AND ${conversationEligibilitySql||commercialContactSql('ct')} AND ${scope})`;
 if(firstTurnOnly&&conversationCohort)return `${conversations},
 response_first_inbound AS MATERIALIZED(SELECT ${fields} FROM response_conversations cv JOIN messages m ON m.id=(
  SELECT m.id FROM messages m WHERE m.conversation_id=cv.id AND ${incoming} AND COALESCE(m.type,'text')<>'reaction' AND julianday(m.created_at) IS NOT NULL ORDER BY julianday(m.created_at),m.id LIMIT 1)),
 response_first_replies AS(SELECT first_turn.*,(SELECT julianday(m.created_at) FROM messages m WHERE m.conversation_id=first_turn.conversation_id AND ${reply} AND COALESCE(m.type,'text')<>'reaction'
  AND julianday(m.created_at)>=first_turn.received_at AND (julianday(m.created_at)>first_turn.received_at OR m.id>first_turn.id) ORDER BY julianday(m.created_at),m.id LIMIT 1) AS replied_at FROM response_first_inbound first_turn),
 response_turns AS(SELECT *,date(received_at,'-3 hours') AS day,ROUND((replied_at-received_at)*86400000)/1000.0 AS seconds,1 AS turn_number FROM response_first_replies)`;
 const source=conversationCohort
  ? `SELECT ${fields} FROM response_conversations cv JOIN messages m ON m.conversation_id=cv.id WHERE ${eligible}`
  : `SELECT ${fields} FROM response_bounds b CROSS JOIN response_conversations cv CROSS JOIN messages m ON m.conversation_id=cv.id WHERE ${eligible} AND julianday(m.created_at)>=b.starts_at AND julianday(m.created_at)<b.ends_at
     UNION ALL
     SELECT ${fields} FROM response_conversations cv CROSS JOIN response_bounds b JOIN messages m ON m.id=(SELECT m.id FROM messages m WHERE m.conversation_id=cv.id AND ${eligible} AND julianday(m.created_at)<b.starts_at ORDER BY julianday(m.created_at) DESC,m.id DESC LIMIT 1)
     UNION ALL
     SELECT ${fields} FROM response_conversations cv CROSS JOIN response_bounds b JOIN messages m ON m.id=(SELECT m.id FROM messages m WHERE m.conversation_id=cv.id AND ${reply} AND COALESCE(m.type,'text')<>'reaction' AND julianday(m.created_at)>=b.ends_at ORDER BY julianday(m.created_at),m.id LIMIT 1)`;
 // Walk newest to oldest so SQLite can carry the nearest reply forward in a
 // cumulative minimum. LEAD still points to the previous chronological message.
 return `${conversations},
 response_eligible AS(${source}),
 response_ordered AS(SELECT *,LEAD(direction) OVER(PARTITION BY conversation_id ORDER BY received_at DESC,id DESC) AS previous_direction,
  MIN(CASE WHEN direction='outbound' THEN received_at END) OVER(PARTITION BY conversation_id ORDER BY received_at DESC,id DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS replied_at FROM response_eligible),
 response_turns AS(SELECT *,date(received_at,'-3 hours') AS day,ROUND((replied_at-received_at)*86400000)/1000.0 AS seconds
  ${numberTurns ? ',ROW_NUMBER() OVER(PARTITION BY conversation_id ORDER BY received_at,id) AS turn_number' : ''}
  FROM response_ordered WHERE direction='inbound' AND(previous_direction IS NULL OR previous_direction='outbound'))`;
}
