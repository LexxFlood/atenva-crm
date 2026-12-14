import {correctRevenueAttribution} from './revenue-ledger.js';
import {attachDealAttribution} from './deal-attribution.js';
import {randomBytes} from 'node:crypto';
import {db,all,get,run,transaction} from './db.js';import {ensureLeadSources} from './lead-source-schema.js';import {taskIconPaths} from '../public/assets/task-policy.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});const normalize=value=>String(value||'').normalize('NFKC').trim().replace(/\s+/g,' ');
export function leadSources(companyId,{includeInactive=false}={}){ensureLeadSources(db,companyId);return all(`SELECT s.*,(SELECT COUNT(*) FROM deals d JOIN contacts c ON c.id=d.contact_id WHERE c.company_id=s.company_id AND d.lead_source_id=s.id) AS usage_count FROM company_lead_sources s WHERE s.company_id=? ${includeInactive?'':'AND s.is_active=1'} ORDER BY s.position,s.id`,[companyId]);}
export function sourceByCode(companyId,code){ensureLeadSources(db,companyId);return get('SELECT * FROM company_lead_sources WHERE company_id=? AND code=? AND is_active=1',[companyId,code]);}
export function editLeadSources(companyId,method,id,input={}){ensureLeadSources(db,companyId);return transaction(()=>{
 if(id==='order'){const current=leadSources(companyId).map(s=>s.id),ids=input?.ids;if(!Array.isArray(ids)||ids.length!==current.length||new Set(ids).size!==ids.length||ids.some(id=>!current.includes(id)))throw fail('A lista mudou. Reabra as origens para ordenar.');ids.forEach((id,i)=>run('UPDATE company_lead_sources SET position=? WHERE company_id=? AND id=?',[i,companyId,id]));return {updated:true};}
 const existing=id?get('SELECT * FROM company_lead_sources WHERE id=? AND company_id=? AND is_active=1',[id,companyId]):null;if(id&&!existing)throw fail('Origem não encontrada nesta empresa.',404);
 if(method==='DELETE'){run('UPDATE company_lead_sources SET is_active=0 WHERE id=? AND company_id=?',[id,companyId]);return {deleted:true,history_preserved:true};}
 const name=normalize(input?.name??existing?.name),color=input?.color??existing?.color??'#598176',icon=input?.icon??existing?.icon??'file';if(name.length<2||name.length>80||!/^#[\da-f]{6}$/i.test(color)||!Object.hasOwn(taskIconPaths,icon))throw fail('Informe nome, ícone e cor válidos.');
 const nameKey=name.toLocaleLowerCase('pt-BR'),duplicate=get('SELECT * FROM company_lead_sources WHERE company_id=? AND name_key=?',[companyId,nameKey]);if(duplicate&&duplicate.id!==existing?.id&&duplicate.is_active)throw fail('Já existe uma origem com esse nome.',409);
 if(existing){if(duplicate&&duplicate.id!==existing.id)throw fail('Recrie a origem excluída para recuperar seu histórico.',409);run('UPDATE company_lead_sources SET name=?,name_key=?,color=?,icon=? WHERE id=? AND company_id=?',[name,nameKey,color,icon,id,companyId]);}
 else if(duplicate){run('UPDATE company_lead_sources SET is_active=1,color=?,icon=? WHERE id=? AND company_id=?',[color,icon,duplicate.id,companyId]);id=duplicate.id;}
 else{if(leadSources(companyId).length>=100)throw fail('Use até 100 origens.');id=Number(run('INSERT INTO company_lead_sources(company_id,code,name,name_key,icon,color,position) VALUES(?,?,?,?,?,?,?)',[companyId,`custom_${randomBytes(8).toString('hex')}`,name,nameKey,icon,color,Number(get('SELECT COALESCE(MAX(position),0)+1 AS n FROM company_lead_sources WHERE company_id=?',[companyId]).n)]).lastInsertRowid);}
 return get('SELECT * FROM company_lead_sources WHERE id=? AND company_id=?',[id,companyId]);
});}
export function validateDealLeadFields(companyId,input={}, {existingSourceId=null}={}) {
 const fields={};
 if(input.lead_source_id!==undefined){
  const empty=input.lead_source_id===null||input.lead_source_id==='';
  const source=empty?null:leadSources(companyId,{includeInactive:Number(existingSourceId)===Number(input.lead_source_id)}).find(s=>s.id===Number(input.lead_source_id));
  if(!empty&&!source)throw fail('Selecione uma origem disponível nesta empresa.');
  fields.lead_source_id=source?.id||null;
 }
 if(input.lead_temperature!==undefined){
  if(input.lead_temperature!==null&&!['cold','warm','hot'].includes(input.lead_temperature))throw fail('Selecione uma intenção: Alta, Média ou Baixa.');
  fields.lead_temperature=input.lead_temperature;
 }
 return fields;
}
export function setDealLeadFields(companyId,dealId,input,{manual=true}={}){
 if(input.lead_source_id===undefined&&input.lead_temperature===undefined)return {};
 const deal=get('SELECT d.id,d.contact_id,d.lead_source_id,d.lead_source_manual FROM deals d JOIN contacts c ON c.id=d.contact_id WHERE d.id=? AND c.company_id=?',[dealId,companyId]);if(!deal)throw fail('Negócio não encontrado.',404);
 const fields=validateDealLeadFields(companyId,input,{existingSourceId:deal.lead_source_id});
 if(manual&&Object.hasOwn(fields,'lead_source_id')&&fields.lead_source_id!==deal.lead_source_id)correctRevenueAttribution(companyId,deal.contact_id,input.attribution_actor_id||null,{source_id:fields.lead_source_id,reason:input.attribution_reason||'Origem atualizada manualmente no negócio.'});
 if(Object.hasOwn(fields,'lead_source_id'))run('UPDATE deals SET lead_source_id=?,lead_source_manual=? WHERE id=?',[fields.lead_source_id,manual&&(deal.lead_source_manual||fields.lead_source_id!==deal.lead_source_id)?1:0,dealId]);
 if(Object.hasOwn(fields,'lead_temperature'))run('UPDATE deals SET lead_temperature=? WHERE id=?',[fields.lead_temperature,dealId]);
 return get('SELECT lead_source_id,lead_temperature FROM deals WHERE id=?',[dealId]);
}
export function decorateDealSources(companyId,deals,sources=leadSources(companyId,{includeInactive:true})){const byId=new Map(sources.map(source=>[source.id,source]));return attachDealAttribution(companyId,deals).map(deal=>({...deal,lead_source:byId.get(deal.lead_source_id)||null}));}
