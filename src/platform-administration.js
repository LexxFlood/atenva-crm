import {isPrivateCompany,isPrivateOwner,privateOwnerEmail} from './private-company.js';
import {all,get,run,transaction,now} from './db.js';
const fail=(message,statusCode)=>Object.assign(new Error(message),{statusCode});
const requireMaster=context=>{if(!context?.user?.isMaster)throw fail('Somente a administração global pode configurar este acesso.',403);};
// Team visibility is independent of active_company_id (the company being visited).
export function companyTeam(companyId,includeInactive=false){
 if(isPrivateCompany(get('SELECT slug FROM company_profiles WHERE id=?',[companyId])?.slug))return all(`SELECT u.id,u.name,u.email,'owner' AS role,u.avatar,u.status,u.is_active,0 AS is_master,c.name AS company_name,'owner' AS company_role FROM users u JOIN user_company_memberships m ON m.user_id=u.id JOIN company_profiles c ON c.id=m.company_id WHERE c.id=? AND lower(u.email)=? AND m.is_active=1 AND u.is_active=1`,[companyId,privateOwnerEmail]);
 return all(`SELECT u.id,u.name,u.email,m.role AS role,u.avatar,u.status,
 CASE WHEN u.is_active=1 AND m.is_active=1 THEN 1 ELSE 0 END AS is_active,u.is_master,c.name AS company_name,m.role AS company_role
 FROM users u JOIN user_company_memberships m ON m.user_id=u.id AND m.company_id=?
 JOIN company_profiles c ON c.id=m.company_id
 LEFT JOIN settings visibility ON visibility.key='platform-admin-team:'||u.id
 WHERE (?=1 OR m.is_active=1) AND (u.is_master=0 OR CAST(visibility.value AS INTEGER)=m.company_id)
 ORDER BY u.name`,[companyId,includeInactive?1:0]);
}
export function platformUsers(context){
 requireMaster(context);
 return all(`SELECT u.id,u.name,u.email,u.role,u.avatar,u.status,u.is_active,u.is_master,
 CASE WHEN u.is_master=1 THEN home.name ELSE current.name END AS company_name,
 CASE WHEN u.is_master=1 THEN CAST(visibility.value AS INTEGER) ELSE u.active_company_id END AS team_company_id,
 m.role AS company_role FROM users u
 LEFT JOIN settings visibility ON visibility.key='platform-admin-team:'||u.id
 LEFT JOIN company_profiles home ON home.id=CAST(visibility.value AS INTEGER)
 LEFT JOIN company_profiles current ON current.id=u.active_company_id
 LEFT JOIN user_company_memberships m ON m.user_id=u.id AND m.company_id=CASE WHEN u.is_master=1 THEN home.id ELSE current.id END ORDER BY u.name`);
}
export function updatePlatformUser(context,id,input={}){
 requireMaster(context);
 const user=get('SELECT * FROM users WHERE id=?',[id]);if(!user)throw fail('Acesso não encontrado.',404);
 const name=String(input.name??user.name).trim().slice(0,120),email=String(input.email??user.email).trim().toLowerCase();
 if(name.length<2)throw fail('Informe o nome do usuário.',400);
 if(email!==user.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail('Informe um e-mail válido.',400);
 if(email.length>254||get('SELECT id FROM users WHERE lower(email)=? AND id<>?',[email,id]))throw fail('Este e-mail já está em uso ou é inválido.',409);
 const hasVisibility=Object.hasOwn(input,'team_company_id');let companyId=null;
 if(hasVisibility){
  if(!user.is_master)throw fail('A visibilidade global se aplica somente a administradores globais.',400);
  if(input.team_company_id!==null&&input.team_company_id!==''){
   companyId=Number(input.team_company_id);
   if(!Number.isSafeInteger(companyId)||companyId<1||!get('SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL',[companyId]))throw fail('Equipe inválida.',400);
  }
 }
 transaction(()=>{
  run('UPDATE users SET name=?,email=? WHERE id=?',[name,email,id]);
  if(hasVisibility){
   run(`INSERT INTO settings(key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,[`platform-admin-team:${id}`,String(companyId||0),now()]);
   if(companyId)run(`INSERT INTO user_company_memberships(company_id,user_id,role,is_active,invited_by) VALUES (?,?,'owner',1,?) ON CONFLICT(company_id,user_id) DO UPDATE SET is_active=1,role='owner'`,[companyId,id,context.user.id]);
  }
  if(email!==user.email){run('DELETE FROM sessions WHERE user_id=?',[id]);run('UPDATE user_invitations SET revoked_at=? WHERE lower(email)=? AND accepted_at IS NULL AND revoked_at IS NULL',[now(),user.email.toLowerCase()]);}
  run(`INSERT INTO security_events(user_id,event_type,details) VALUES (?,'platform_user_updated',?)`,[context.user.id,JSON.stringify({target_user_id:id,identity_changed:name!==user.name||email!==user.email,email_changed:email!==user.email,...(hasVisibility?{team_company_id:companyId}:{})})]);
 });
 return platformUsers(context).find(item=>item.id===Number(id));
}

