import {taskIconPaths} from '../public/assets/task-policy.js';
import {all,get,run,transaction,db,now} from './db.js';
import {ensureCompanyLossReasons,lossReasonKey} from './loss-reason-schema.js';
import {reportDateSql} from './dashboard-customization.js';
import {commercialDealSql} from './contact-reporting-policy.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
export function lossReasons(companyId){
 ensureCompanyLossReasons(db,companyId);
 return all(`SELECT r.id,r.name,r.icon,r.color,r.position,r.is_active,
 (SELECT count(*) FROM approved_deals d JOIN contacts c ON c.id=d.contact_id WHERE c.company_id=r.company_id AND d.loss_reason_id=r.id AND d.status='lost') AS usage_count
 FROM company_loss_reasons r WHERE r.company_id=? AND r.is_active=1 ORDER BY r.position,r.id`,[companyId]);
}
export function resolveLossReason(companyId,input,{optional=false}={}){
 const id=input?.lost_reason_id,hasId=id!==undefined&&id!==null&&id!=='';
 if(optional&&!hasId&&!lossReasonKey(input?.lost_reason||''))return null;
 ensureCompanyLossReasons(db,companyId);
 const reason=hasId
  ?get('SELECT * FROM company_loss_reasons WHERE company_id=? AND id=? AND is_active=1',[companyId,Number(id)])
  :get('SELECT * FROM company_loss_reasons WHERE company_id=? AND name_key=? AND is_active=1',[companyId,lossReasonKey(input?.lost_reason||'')]);
 if(!reason)throw fail('Selecione um motivo de perda disponível nesta conta.');
 return reason;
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
 if(start){conditions.push(`${reportDateSql('COALESCE(d.closed_at,d.updated_at)')}>=?`);params.push(start);}
 if(end){conditions.push(`${reportDateSql('COALESCE(d.closed_at,d.updated_at)')}<=?`);params.push(end);}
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
