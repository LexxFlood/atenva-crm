import {all,get} from './db.js';
import {privateCompanySlug,privateOwnerEmail} from './private-company.js';
import {primaryAdminEmail} from './access-levels.js';

// Platform access is not an operational organization membership. The only
// shared-workspace exception is the protected platform owner in Mais Tração;
// the existing private workspace remains exclusive to its real private owner.
// Both exceptions still require an explicit active organization membership.
export function operationalOwnerScope({user='u',membership='m',company='c'}={}){
 for(const alias of [user,membership,company])if(!/^[a-z][a-z0-9_]*$/i.test(alias))throw new TypeError('Alias de responsável inválido.');
 const principal=primaryAdminEmail(),exceptionSql=`((${company}.slug='mais-tracao' AND ?<>'' AND lower(trim(${user}.email))=?) OR(${company}.slug=? AND lower(trim(${user}.email))=?))`,exceptionParams=[principal,principal,privateCompanySlug,privateOwnerEmail];
 const staff=`(COALESCE(${user}.is_master,0)=1 OR ${user}.role='master' OR EXISTS(SELECT 1 FROM settings staff WHERE staff.key='platform-staff-disabled:'||${user}.id AND staff.value='1'))`;
 return {exceptionSql,exceptionParams,sql:`(NOT ${staff} OR(${exceptionSql} AND ${membership}.is_active=1 AND ${user}.is_active=1))`,params:exceptionParams};
}
const ownerProjection=`SELECT u.id,u.name,m.role,u.avatar,u.status,
 CASE WHEN m.is_active=1 AND u.is_active=1 THEN 1 ELSE 0 END AS is_active,
 m.company_id,m.role AS company_role FROM user_company_memberships m
 JOIN users u ON u.id=m.user_id JOIN company_profiles c ON c.id=m.company_id
 WHERE m.company_id=?
 AND m.role IN('owner','admin','manager','agent')
 AND(c.slug<>? OR lower(u.email)=?)`;
const params=companyId=>[companyId,privateCompanySlug,privateOwnerEmail];
export function companyOwnerCandidates(companyId){const projection=operationalProjection(companyId);return all(`${projection.sql} ORDER BY u.name COLLATE NOCASE,u.id`,projection.params);}
export function companyOwnerMembership(companyId,userId){return get(`${ownerProjection} AND u.id=?`,[...params(companyId),userId]);}
function operationalProjection(companyId){const scope=operationalOwnerScope();return {sql:ownerProjection.replace('SELECT u.id,',`SELECT 1 AS owner_assignment_allowed,CASE WHEN ${scope.exceptionSql} THEN 1 ELSE 0 END AS operational_assignment_exception,u.id,`)+` AND ${scope.sql} AND m.is_active=1 AND u.is_active=1`,params:[...scope.exceptionParams,...params(companyId),...scope.params]};}
export function companyOwnerCandidate(companyId,userId){const projection=operationalProjection(companyId);return get(`${projection.sql} AND u.id=?`,[...projection.params,userId]);}
export function assertCompanyOwner(companyId,value){
 if(value===null||value==='')return null;
 if(!['number','string'].includes(typeof value)||!/^[1-9]\d*$/.test(String(value))||!Number.isSafeInteger(Number(value)))throw Object.assign(new Error('Responsável inválido.'),{statusCode:400});
 const owner=companyOwnerCandidate(companyId,Number(value));
 if(!owner)throw Object.assign(new Error('Selecione um responsável ativo desta empresa.'),{statusCode:400});
 return owner;
}
