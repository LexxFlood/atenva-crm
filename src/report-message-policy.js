import {receivedMessageSql} from './received-message-policy.js';

// A delivered customer-facing message is activity; delivery receipts, reactions,
// failed attempts and internal events cannot answer a customer or inflate volume.
export function reportMessageSql(alias='m') {
 if(alias&&!/^[a-z_][a-z0-9_]*$/i.test(alias))throw new TypeError('Alias de mensagem inválido.');
 const p=alias?`${alias}.`:'';
 return `((${receivedMessageSql(alias)}) OR (${p}direction='outbound' AND ${p}sender_type IN('human','ai','system') AND ${p}status IN('sent','delivered','read') AND COALESCE(${p}type,'text') NOT IN('reaction','status','system','edit','revoke') AND julianday(${p}created_at) IS NOT NULL))`;
}
