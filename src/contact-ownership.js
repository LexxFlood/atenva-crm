import {all,get,run,now,transaction} from './db.js';
import {requirePermission} from './role-permissions.js';
import {privateCompanyAllowed} from './private-company.js';
import {companyTeam} from './platform-administration.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
function positive(value,label){if(!['number','string'].includes(typeof value)||!/^[1-9]\d*$/.test(String(value))||!Number.isSafeInteger(Number(value)))throw fail(`${label} inválido.`);return Number(value);}
function actor(context,permission){
 if(!context?.user)throw fail('Inicie sessão para continuar.',401);
 const user=get('SELECT id,email,role,is_master FROM users WHERE id=? AND is_active=1',[context.user.id]),companyId=positive(context.user.companyId,'Empresa');
 const company=get(`SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))`,[companyId]);
 if(!user||!company||!privateCompanyAllowed(companyId,user))throw fail('Acesso indisponível nesta empresa.',403);
 const membership=get('SELECT role FROM user_company_memberships WHERE company_id=? AND user_id=? AND is_active=1',[companyId,user.id]);if(!membership&&!user.is_master)throw fail('Você não possui acesso a esta empresa.',403);
 if(permission)requirePermission({user:{id:user.id,companyId,role:membership?.role==='owner'?'admin':membership?.role||user.role,companyRole:membership?.role,isMaster:Boolean(user.is_master)}},permission);
 return {companyId,userId:user.id};
}
export function contactOwnerCandidates(companyId){return companyTeam(companyId).filter(person=>person.is_active===1&&['owner','admin','manager','agent'].includes(person.role)).map(person=>({id:person.id,name:person.name,role:person.role==='owner'?'admin':person.role}));}
export function conversationTransferOptions(context,conversationId){
 const {companyId}=actor(context),conversation=get('SELECT c.id,c.contact_id,c.assigned_to FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[positive(conversationId,'Conversa'),companyId]);if(!conversation)throw fail('Conversa não encontrada.',404);
 return {conversation_id:conversation.id,contact_id:conversation.contact_id,owner_id:conversation.assigned_to,owners:contactOwnerCandidates(companyId)};
}

// Ownership is operational metadata. Move all current assignments together,
// preserving closed outcomes, message authorship and completed/cancelled tasks.
export function transferContactOwner(context,{contactId,ownerId,conversationId=null,dealId=null,permission='conversations.edit'}={}){return transaction(()=>{
 if(!['conversations.edit','deals.edit'].includes(permission))throw fail('Ação de transferência inválida.');
 const {companyId,userId}=actor(context,permission);contactId=positive(contactId,'Contato');
 if(!get('SELECT 1 FROM contacts WHERE id=? AND company_id=?',[contactId,companyId]))throw fail('Contato não encontrado.',404);
 if(conversationId!==null&&!get('SELECT 1 FROM conversations WHERE id=? AND contact_id=?',[positive(conversationId,'Conversa'),contactId]))throw fail('Conversa não encontrada.',404);
 if(dealId!==null&&!get('SELECT 1 FROM deals WHERE id=? AND contact_id=?',[positive(dealId,'Negócio'),contactId]))throw fail('Negócio não encontrado.',404);
 const owner=ownerId===null||ownerId===''?null:contactOwnerCandidates(companyId).find(person=>person.id===positive(ownerId,'Responsável'));if(owner===undefined)throw fail('Selecione um responsável ativo desta empresa.');
 ownerId=owner?.id??null;
 const conversations=all('SELECT id,assigned_to FROM conversations WHERE contact_id=? ORDER BY id',[contactId]);
 const deals=all(`SELECT d.id,d.owner_id FROM deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id WHERE ct.id=? AND ct.company_id=? AND (d.id=? OR(d.status='open' AND EXISTS(SELECT 1 FROM approved_deals eligible WHERE eligible.id=d.id))) ORDER BY d.id`,[contactId,companyId,dealId]);
 const relationDeals=all(`SELECT d.id FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=? JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=? WHERE d.contact_id=?`,[companyId,companyId,contactId]).map(row=>row.id),conversationIds=conversations.map(row=>row.id);
 const relatedDeals=JSON.stringify(relationDeals),relatedConversations=JSON.stringify(conversationIds);
 const tasks=all(`SELECT id,assigned_to FROM tasks WHERE company_id=? AND status='pending'
  AND(contact_id=? OR deal_id IN(SELECT value FROM json_each(?)) OR conversation_id IN(SELECT value FROM json_each(?)))
  AND(contact_id IS NULL OR contact_id=?) AND(deal_id IS NULL OR deal_id IN(SELECT value FROM json_each(?)))
  AND(conversation_id IS NULL OR conversation_id IN(SELECT value FROM json_each(?))) ORDER BY id`,[companyId,contactId,relatedDeals,relatedConversations,contactId,relatedDeals,relatedConversations]);
 const changedConversations=conversations.filter(row=>row.assigned_to!==ownerId).map(row=>row.id),changedDeals=deals.filter(row=>row.owner_id!==ownerId).map(row=>row.id),changedTasks=tasks.filter(row=>row.assigned_to!==ownerId).map(row=>row.id),changed=Boolean(changedConversations.length||changedDeals.length||changedTasks.length),stamp=now();
 if(changedConversations.length)run('UPDATE conversations SET assigned_to=?,updated_at=? WHERE contact_id=? AND id IN(SELECT value FROM json_each(?))',[ownerId,stamp,contactId,JSON.stringify(changedConversations)]);
 if(changedDeals.length)run('UPDATE deals SET owner_id=?,updated_at=?,workflow_version=workflow_version+1 WHERE contact_id=? AND id IN(SELECT value FROM json_each(?))',[ownerId,stamp,contactId,JSON.stringify(changedDeals)]);
 if(changedTasks.length)run("UPDATE tasks SET assigned_to=? WHERE company_id=? AND status='pending' AND id IN(SELECT value FROM json_each(?))",[ownerId,companyId,JSON.stringify(changedTasks)]);
 if(changed){
  run('UPDATE contacts SET updated_at=? WHERE id=? AND company_id=?',[stamp,contactId,companyId]);
  run("INSERT INTO activities(contact_id,deal_id,conversation_id,actor_type,actor_id,action,description,metadata) VALUES(?,?,?,'human',?,'contact_transferred',?,?)",[contactId,dealId,conversationId,userId,owner?`Contato e atendimentos transferidos para ${owner.name}.`:'Responsável do contato e dos atendimentos removido.',JSON.stringify({company_id:companyId,owner_id:ownerId,conversation_ids:changedConversations,deal_ids:changedDeals,task_ids:changedTasks})]);
 }
 return {contact_id:contactId,owner_id:ownerId,owner_name:owner?.name||null,conversation_ids:conversationIds,deal_ids:deals.map(row=>row.id),task_ids:tasks.map(row=>row.id),changed};
});}
