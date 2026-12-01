import {taskIconPaths} from '../public/assets/task-policy.js';
import {all,get,run,transaction,db,now} from './db.js';
import {ensureCompanyLossReasons,lossReasonKey} from './loss-reason-schema.js';
import {reportDateSql} from './dashboard-customization.js';
import {commercialDealSql} from './contact-reporting-policy.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
export const lossReasonRequiresDetails=reason=>/^outros?(?:$|[\s:()\-–—])/u.test(lossReasonKey(reason?.name||''));
export function lossReasons(companyId){
 ensureCompanyLossReasons(db,companyId);
 return all(`SELECT r.id,r.name,r.icon,r.color,r.position,r.is_active,
 (SELECT count(*) FROM approved_deals d JOIN contacts c ON c.id=d.contact_id WHERE c.company_id=r.company_id AND d.loss_reason_id=r.id AND d.status='lost') AS usage_count
 FROM company_loss_reasons r WHERE r.company_id=? AND r.is_active=1 ORDER BY r.position,r.id`,[companyId]).map(reason=>({...reason,requires_details:lossReasonRequiresDetails(reason)}));
}
export function resolveLossReason(companyId,input){
 const id=input?.lost_reason_id,hasId=id!==undefined&&id!==null&&id!=='';
 if(hasId&&(!['number','string'].includes(typeof id)||!/^\d+$/.test(String(id))||!Number.isSafeInteger(Number(id))||Number(id)<1))throw fail('Selecione um motivo de perda disponível nesta conta.');
 ensureCompanyLossReasons(db,companyId);
 const reason=hasId
  ?get('SELECT * FROM company_loss_reasons WHERE company_id=? AND id=? AND is_active=1',[companyId,Number(id)])
  :get('SELECT * FROM company_loss_reasons WHERE company_id=? AND name_key=? AND is_active=1',[companyId,lossReasonKey(input?.lost_reason||'')]);
 if(!reason)throw fail('Selecione um motivo de perda disponível nesta conta.');
 const raw=input?.lost_reason_details;if(raw!==undefined&&(typeof raw!=='string'||raw.length>4000||raw.includes('\u0000')))throw fail('Descreva o motivo de perda com até 4.000 caracteres.');
 const details=String(raw||'').trim(),requires_details=lossReasonRequiresDetails(reason);if(requires_details&&!details)throw fail('Descreva o motivo de perda ao selecionar Outros.');
 return {...reason,requires_details,details};
}
// Loss notes share the normal note history and preserve the original author.
// A transition version is unique for this business UUID, including reopen/loss
// cycles; retries therefore cannot append a second note for the same loss.
export function recordLossNote(companyId,deal,reason,actorId,{actorType='human'}={}){
 if(!deal?.workflow_uuid||!reason?.id)throw fail('O negócio e o motivo precisam estar disponíveis para registrar a perda.',409);
 const transitionKey=`${deal.workflow_uuid}:${Number(deal.workflow_version)||1}`,saved=get("SELECT id FROM activities WHERE deal_id=? AND contact_id=? AND action='deal_note' AND json_extract(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.company_id')=? AND json_extract(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.loss_transition_key')=? LIMIT 1",[deal.id,deal.contact_id,companyId,transitionKey]);if(saved)return saved.id;
 const author=actorId?get('SELECT name FROM users WHERE id=?',[actorId]):null,details=reason.details||'',metadata={company_id:Number(companyId),deal_uuid:deal.workflow_uuid,author_name:author?.name||(actorType==='human'?'Usuário':'Automação Atenva'),loss_transition_key:transitionKey,loss_reason_id:reason.id,loss_reason_name:reason.name,loss_reason_details:details};
 const text=`Negócio marcado como perdido.\nMotivo: ${reason.name}${details?`\nDetalhes: ${details}`:''}`;
 return Number(run("INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description,metadata,created_at) VALUES(?,?,?,?,'deal_note',?,?,?)",[deal.contact_id,deal.id,actorType==='human'?'human':'system',actorId||null,text,JSON.stringify(metadata),now()]).lastInsertRowid);
}
export function editLossReasons(companyId,method,id,input={}){
 input=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
 ensureCompanyLossReasons(db,companyId);
 if(id==='order'){
  const current=lossReasons(companyId).map(reason=>reason.id),ids=Array.isArray(input.ids)?input.ids:[];
  if(ids.length!==current.length||new Set(ids).size!==ids.length||ids.some(value=>!Number.isSafeInteger(value)||!current.includes(value)))throw fail('A lista mudou. Atualize os motivos antes de ordenar.');
  transaction(()=>ids.forEach((value,index)=>run('UPDATE company_loss_reasons SET position=?,updated_at=? WHERE id=? AND company_id=?',[index+1,now(),value,companyId])));
  return lossReasons(companyId);
 }
 const existing=id?get('SELECT * FROM company_loss_reasons WHERE id=? AND company_id=? AND is_active=1',[id,companyId]):null;
 if(id&&!existing)throw fail('Motivo de perda não encontrado.',404);
 if(method==='DELETE'){
  run('UPDATE company_loss_reasons SET is_active=0,updated_at=? WHERE id=? AND company_id=?',[now(),id,companyId]);
  return {deleted:true,history_preserved:true};
 }
 const name=String(input.name??existing?.name??'').normalize('NFKC').trim().replace(/\s+/g,' ');
 const color=String(input.color??existing?.color??'#B65353'),icon=input.icon??existing?.icon??'flag';
 if(!Object.hasOwn(taskIconPaths,icon))throw fail('Escolha um ícone válido.');
 if(name.length<2||name.length>100)throw fail('O motivo precisa ter entre 2 e 100 caracteres.');
 if(!/^#[\da-f]{6}$/i.test(color))throw fail('Escolha uma cor válida.');
 const duplicate=get('SELECT * FROM company_loss_reasons WHERE company_id=? AND name_key=?',[companyId,lossReasonKey(name)]);
 if(duplicate?.is_active&&duplicate.id!==existing?.id)throw fail('Já existe um motivo com esse nome nesta conta.',409);
 if(!existing&&lossReasons(companyId).length>=100)throw fail('Use até 100 motivos de perda por conta.');
 if(existing&&duplicate&&duplicate.id!==existing.id)throw fail('Esse nome pertence a um motivo excluído. Crie-o novamente para recuperar o histórico.',409);
 const resultId=transaction(()=>{
  if(existing){
   run('UPDATE company_loss_reasons SET name=?,name_key=?,color=?,icon=?,updated_at=? WHERE id=? AND company_id=?',[name,lossReasonKey(name),color,icon,now(),id,companyId]);
   run('UPDATE deals SET lost_reason=? WHERE loss_reason_id=? AND contact_id IN (SELECT id FROM contacts WHERE company_id=?)',[name,id,companyId]);
   return id;
  }
  const position=Number(get('SELECT COALESCE(MAX(position),0)+1 AS value FROM company_loss_reasons WHERE company_id=?',[companyId]).value);
  if(duplicate){run('UPDATE company_loss_reasons SET name=?,color=?,icon=?,position=?,is_active=1,updated_at=? WHERE id=? AND company_id=?',[name,color,icon,position,now(),duplicate.id,companyId]);return duplicate.id;}
  return Number(run('INSERT INTO company_loss_reasons(company_id,name,name_key,color,icon,position) VALUES (?,?,?,?,?,?)',[companyId,name,lossReasonKey(name),color,icon,position]).lastInsertRowid);
 });
 return lossReasons(companyId).find(reason=>reason.id===resultId);
}
export function lossReasonMetrics(companyId,{start=null,end=null,owner=null,pipelineId=null}={}){
 const conditions=["c.company_id=?","d.status='lost'",commercialDealSql('d','c')],params=[companyId];
 // Period reports share the same closing-date basis as closed business totals.
 // A later edit is not a new loss. Legacy losses without a closing date remain
 // available in lifetime reports, rather than receiving an invented close day.
 if(start){conditions.push(`${reportDateSql('d.closed_at')}>=?`);params.push(start);}
 if(end){conditions.push(`${reportDateSql('d.closed_at')}<=?`);params.push(end);}
 if(owner!==null){conditions.push('d.owner_id=?');params.push(owner);}
 if(pipelineId!==null){conditions.push('s.pipeline_id=?');params.push(pipelineId);}
 const rows=all(`SELECT r.id,COALESCE(r.name,NULLIF(trim(d.lost_reason),''),'Não informado') AS label,
 COALESCE(r.icon,'flag') AS icon,COALESCE(r.color,'#B65353') AS color,COALESCE(r.is_active,0) AS is_active,COUNT(*) AS value,
 COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS amount_cents
 FROM approved_deals d JOIN contacts c ON c.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id
 LEFT JOIN company_loss_reasons r ON r.company_id=c.company_id AND (r.id=d.loss_reason_id OR (d.loss_reason_id IS NULL AND r.name=trim(d.lost_reason) COLLATE NOCASE))
 WHERE ${conditions.join(' AND ')} GROUP BY COALESCE(CAST(r.id AS TEXT),'legacy:'||COALESCE(NULLIF(trim(d.lost_reason),''),'Não informado')) ORDER BY value DESC,label`,params);
 const total=rows.reduce((sum,row)=>sum+row.value,0);
 return rows.map(row=>({...row,percentage:total?row.value/total*100:0}));
}
