import {all,get} from './db.js';
import {privateCompanySlug,privateOwnerEmail} from './private-company.js';

// Operational assignment is based on explicit tenant membership, independently
// of platform administration, team-management visibility and the visited tenant.
const ownerProjection=`SELECT u.id,u.name,m.role,u.avatar,u.status,
 CASE WHEN m.is_active=1 AND u.is_active=1 THEN 1 ELSE 0 END AS is_active,
 m.company_id,m.role AS company_role FROM user_company_memberships m
 JOIN users u ON u.id=m.user_id JOIN company_profiles c ON c.id=m.company_id
 WHERE m.company_id=?
 AND m.role IN('owner','admin','manager','agent')
 AND(c.slug<>? OR lower(u.email)=?)`;
const params=companyId=>[companyId,privateCompanySlug,privateOwnerEmail];
export function companyOwnerCandidates(companyId){return all(`${ownerProjection} AND m.is_active=1 AND u.is_active=1 ORDER BY u.name COLLATE NOCASE,u.id`,params(companyId));}
export function companyOwnerMembership(companyId,userId){return get(`${ownerProjection} AND u.id=?`,[...params(companyId),userId]);}
export function companyOwnerCandidate(companyId,userId){return get(`${ownerProjection} AND m.is_active=1 AND u.is_active=1 AND u.id=?`,[...params(companyId),userId]);}
export function assertCompanyOwner(companyId,value){
 if(value===null||value==='')return null;
 if(!['number','string'].includes(typeof value)||!/^[1-9]\d*$/.test(String(value))||!Number.isSafeInteger(Number(value)))throw Object.assign(new Error('Responsável inválido.'),{statusCode:400});
 const owner=companyOwnerCandidate(companyId,Number(value));
 if(!owner)throw Object.assign(new Error('Selecione um responsável ativo desta empresa.'),{statusCode:400});
 return owner;
}
