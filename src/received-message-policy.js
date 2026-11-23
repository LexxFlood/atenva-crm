const prefix=alias=>{if(alias&&!/^[a-z_][a-z0-9_]*$/i.test(alias))throw new TypeError('Alias de mensagem inválido.');return alias?alias+'.':'';};
export function receivedMessageSql(alias='m'){
 const p=prefix(alias);
 return `${p}direction='inbound' AND ${p}sender_type='contact' AND ${p}status NOT IN('queued','failed') AND COALESCE(${p}type,'text') NOT IN('reaction','status','system','edit','revoke') AND julianday(${p}created_at) IS NOT NULL`;
}
export const receivedSortMsSql=(received,created)=>`CAST(ROUND((COALESCE(julianday(${received}),julianday(${created}),2440587.5)-2440587.5)*86400000) AS INTEGER)`;
export const compareReceivedOrder=(a,b)=>Number(b.inbound_sort_ms||0)-Number(a.inbound_sort_ms||0)||Number(b.last_inbound_id||0)-Number(a.last_inbound_id||0)||Number(b.id||0)-Number(a.id||0)||Number(b.deleted_archive_id||0)-Number(a.deleted_archive_id||0);
