import {all,get} from './db.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const labels={deal_note:'Anotação adicionada',deal_note_edited:'Anotação editada',deal_note_deleted:'Anotação excluída',deal_person_added:'Pessoa vinculada',deal_person_updated:'Dados da pessoa atualizados',deal_person_removed:'Pessoa desvinculada',deal_company_updated:'Dados da empresa atualizados',deal_updated:'Negócio atualizado',deal_edited:'Negócio atualizado',deal_won:'Negócio ganho',deal_lost:'Negócio perdido',deal_owner_changed:'Responsável atualizado',contact_owner_transferred:'Responsável transferido',email_sent:'E-mail enviado',email_draft_saved:'Rascunho de e-mail salvo'};
const safe=column=>`CASE WHEN json_valid(${column}) THEN ${column} ELSE '{}' END`;

// This timeline uses immutable business identities for historical facts. A
// contact-wide event or a stale/recycled business id is never sufficient.
export function dealActivity(companyId,dealId,input={}){
 if(!Number.isSafeInteger(Number(companyId))||Number(companyId)<1||!Number.isSafeInteger(Number(dealId))||Number(dealId)<1)throw fail('Negócio inválido.');
 const deal=get(`SELECT d.id,d.contact_id,d.workflow_uuid,d.created_at FROM deals d JOIN contacts ct ON ct.id=d.contact_id
 JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id
 WHERE d.id=? AND ct.company_id=?`,[Number(dealId),Number(companyId)]);
 if(!deal)throw fail('Negócio não encontrado nesta organização.',404);
 if(typeof input.expected_deal_uuid!=='string'||input.expected_deal_uuid!==deal.workflow_uuid)throw fail('O negócio mudou. Atualize a página antes de abrir o histórico.',409);
 const limit=Number(input.limit??100);if(!Number.isSafeInteger(limit)||limit<1||limit>200)throw fail('Limite de histórico inválido.');
 let cursor=null;
 if(input.before){try{cursor=JSON.parse(Buffer.from(String(input.before),'base64url').toString());if(typeof cursor.at!=='string'||!Number.isFinite(Date.parse(cursor.at))||typeof cursor.key!=='string'||!/^[a-z_]+:\d{20}$/.test(cursor.key)||cursor.uuid!==deal.workflow_uuid)throw Error();}catch{throw fail('Posição do histórico inválida.');}}
 const a=safe('a.metadata'),e=safe('e.details'),params={company:Number(companyId),id:deal.id,contact:deal.contact_id,uuid:deal.workflow_uuid,created:deal.created_at,limit:limit+1,...(cursor?{before:cursor.at,key:cursor.key}:{})};
 const rows=all(`WITH timeline AS (
 SELECT 'activity:'||printf('%020d',a.id) AS key,'activity' AS kind,a.action AS action,a.description AS description,a.created_at AS created_at,
 COALESCE(json_extract(${a},'$.author_name'),u.name,'Equipe') AS actor_name,NULL AS from_name,NULL AS to_name
 FROM activities a LEFT JOIN users u ON u.id=a.actor_id AND EXISTS(SELECT 1 FROM user_company_memberships m WHERE m.company_id=:company AND m.user_id=u.id)
 WHERE a.deal_id=:id AND a.contact_id=:contact AND (json_extract(${a},'$.company_id') IS NULL OR json_extract(${a},'$.company_id')=:company) AND (json_extract(${a},'$.deal_uuid')=:uuid OR (json_extract(${a},'$.deal_uuid') IS NULL AND julianday(a.created_at)>=julianday(:created)))
 UNION ALL
 SELECT 'stage:'||printf('%020d',h.id),'stage','stage_changed',h.reason,h.occurred_at,COALESCE(u.name,'Sistema'),h.from_name,h.to_name
 FROM workflow_stage_history h LEFT JOIN users u ON u.id=h.initiated_by_id AND EXISTS(SELECT 1 FROM user_company_memberships m WHERE m.company_id=:company AND m.user_id=u.id)
 WHERE h.company_id=:company AND h.deal_uuid=:uuid AND h.contact_id=:contact AND h.original_deal_id=:id
 UNION ALL
 SELECT 'audit:'||printf('%020d',e.id),'audit',e.event_type,'',COALESCE(json_extract(${e},'$.at'),e.created_at),COALESCE(u.name,'Equipe'),NULL,NULL
 FROM security_events e LEFT JOIN users u ON u.id=e.user_id AND EXISTS(SELECT 1 FROM user_company_memberships m WHERE m.company_id=:company AND m.user_id=u.id)
 WHERE json_extract(${e},'$.company_id')=:company AND json_extract(${e},'$.deal_uuid')=:uuid AND json_extract(${e},'$.deal_id')=:id
 UNION ALL
 SELECT 'event:'||printf('%020d',w.id),'event',w.event_type,'Evento de automação registrado.',w.occurred_at,COALESCE(u.name,'Sistema'),NULL,NULL
 FROM workflow_events w LEFT JOIN users u ON u.id=w.actor_id AND EXISTS(SELECT 1 FROM user_company_memberships m WHERE m.company_id=:company AND m.user_id=u.id)
 WHERE w.company_id=:company AND w.deal_id=:id AND w.deal_uuid=:uuid AND w.contact_id=:contact
 UNION ALL
 SELECT 'task_created:'||printf('%020d',t.id),'task','task_created',t.title,t.created_at,COALESCE(u.name,'Sem responsável'),NULL,NULL
 FROM tasks t LEFT JOIN users u ON u.id=t.assigned_to AND EXISTS(SELECT 1 FROM user_company_memberships m WHERE m.company_id=:company AND m.user_id=u.id)
 WHERE t.company_id=:company AND t.deal_id=:id AND (t.contact_id IS NULL OR t.contact_id=:contact)
 UNION ALL
 SELECT 'task_completed:'||printf('%020d',t.id),'task','task_completed',t.title,t.completed_at,COALESCE(u.name,'Sem responsável'),NULL,NULL
 FROM tasks t LEFT JOIN users u ON u.id=t.assigned_to AND EXISTS(SELECT 1 FROM user_company_memberships m WHERE m.company_id=:company AND m.user_id=u.id)
 WHERE t.company_id=:company AND t.deal_id=:id AND (t.contact_id IS NULL OR t.contact_id=:contact) AND t.status='completed' AND t.completed_at IS NOT NULL
 ) SELECT * FROM timeline WHERE julianday(created_at) IS NOT NULL ${cursor?"AND (julianday(created_at)<julianday(:before) OR (julianday(created_at)=julianday(:before) AND key<:key))":''}
 ORDER BY julianday(created_at) DESC,key DESC LIMIT :limit`,params);
 const selected=rows.slice(0,limit),last=selected.at(-1),hasMore=rows.length>limit;
 const entries=selected.map(row=>({id:row.key,kind:row.kind,title:row.kind==='stage'?(row.from_name?`${row.from_name} → ${row.to_name||'Etapa removida'}`:`Entrada em ${row.to_name||'etapa'}`):labels[row.action]||({task_created:'Tarefa criada',task_completed:'Tarefa concluída'}[row.action])||(row.kind==='event'?'Evento de automação':'Atividade registrada'),description:row.description,created_at:row.created_at,actor_name:row.actor_name}));
 return {deal_id:deal.id,deal_uuid:deal.workflow_uuid,entries,has_more:hasMore,next_before:hasMore&&last?Buffer.from(JSON.stringify({at:last.created_at,key:last.key,uuid:deal.workflow_uuid})).toString('base64url'):null,note:'Movimentações, anotações, tarefas e alterações registradas neste negócio.'};
}
