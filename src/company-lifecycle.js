import {get,run,transaction,now} from './db.js';
const fail=(message,statusCode)=>Object.assign(new Error(message),{statusCode});
function requireMaster(context){if(!context?.user?.isMaster)throw fail('Somente o Onboarding Manager pode excluir ou restaurar perfis.',403);}
export function deleteCompanyProfile(context,id,{confirmation}={}){
 requireMaster(context);const company=get('SELECT * FROM company_profiles WHERE id=?',[id]);
 if(!company||company.deleted_at)throw fail('Perfil não encontrado.',404);
 if(Number(id)===1)throw fail('O perfil principal da Atenva não pode ser excluído.',409);
 if(Number(id)===Number(context.user.companyId))throw fail('Troque para outro perfil antes de excluir este ambiente.',409);
 if(String(confirmation||'').trim()!==company.name)throw fail('Digite o nome exato do perfil para confirmar.',400);
 return transaction(()=>{
  run("UPDATE company_profiles SET deleted_at=?,deleted_status=status,status='cancelled',updated_at=? WHERE id=?",[now(),now(),id]);
  run('UPDATE users SET active_company_id=1 WHERE active_company_id=?',[id]);
  run("UPDATE conversations SET mode='human',updated_at=? WHERE contact_id IN (SELECT id FROM contacts WHERE company_id=?)",[now(),id]);
  run('UPDATE company_agent_config SET autonomy_level=0,updated_at=? WHERE company_id=?',[now(),id]);
  run("UPDATE scheduled_messages SET status='cancelled' WHERE status='scheduled' AND conversation_id IN (SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=?)",[id]);
  run("UPDATE inbound_agent_jobs SET status='failed',error='company_profile_deleted',updated_at=? WHERE status IN ('pending','processing') AND conversation_id IN (SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=?)",[now(),id]);
  run("UPDATE campaigns SET status='cancelled' WHERE company_id=? AND status IN ('draft','ready','running','paused')",[id]);
  run("UPDATE relationship_cadence_enrollments SET status='stopped',stop_reason='company_profile_deleted',updated_at=? WHERE status='active' AND contact_id IN (SELECT id FROM contacts WHERE company_id=?)",[now(),id]);
  run("INSERT INTO security_events(user_id,event_type,details) VALUES (?,'company_profile_deleted',?)",[context.user.id,JSON.stringify({company_id:Number(id)})]);
  return {deleted:true,id:Number(id),recoverable:true};
 });
}
export function restoreCompanyProfile(context,id){
 requireMaster(context);const company=get('SELECT * FROM company_profiles WHERE id=? AND deleted_at IS NOT NULL',[id]);if(!company)throw fail('Perfil excluído não encontrado.',404);
 return transaction(()=>{run("UPDATE company_profiles SET status=COALESCE(deleted_status,'active'),deleted_at=NULL,deleted_status=NULL,updated_at=? WHERE id=?",[now(),id]);run("INSERT INTO security_events(user_id,event_type,details) VALUES (?,'company_profile_restored',?)",[context.user.id,JSON.stringify({company_id:Number(id)})]);return {restored:true,id:Number(id)};});
}
