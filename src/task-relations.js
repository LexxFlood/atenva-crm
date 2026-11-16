import {internalTaskSql} from './task-origin.js';
import {all,get} from './db.js';
const fail=(message,statusCode=404)=>{throw Object.assign(new Error(message),{statusCode});};
export function taskRelationFilter(companyId,{dealId=null,conversationId=null,contactId=null}={}){
 let contact=contactId;
 if(dealId){const deal=get('SELECT d.contact_id FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.id=? AND ct.company_id=?',[dealId,companyId]);if(!deal)fail('Negócio não encontrado nesta empresa.');if(contact&&contact!==deal.contact_id)fail('O contato não pertence a este negócio.',400);contact=deal.contact_id;}
 if(conversationId){const conversation=get('SELECT c.contact_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);if(!conversation)fail('Conversa não encontrada nesta empresa.');if(contact&&contact!==conversation.contact_id)fail('A conversa não pertence a este contato.',400);contact=conversation.contact_id;}
 if(contact&&!get('SELECT 1 FROM contacts WHERE id=? AND company_id=?',[contact,companyId]))fail('Contato não encontrado nesta empresa.');
 if(dealId)return {where:`t.id IN (SELECT id FROM tasks INDEXED BY idx_tasks_company_deal_contact WHERE company_id=? AND deal_id=? UNION ALL SELECT id FROM tasks INDEXED BY idx_tasks_company_deal_contact WHERE company_id=? AND deal_id IS NULL AND contact_id=? UNION ALL SELECT id FROM tasks INDEXED BY idx_tasks_company_deal_contact WHERE company_id=? AND deal_id IS NULL AND contact_id IS NULL AND conversation_id IN (SELECT id FROM conversations WHERE contact_id=?))`,params:[companyId,dealId,companyId,contact,companyId,contact]};
 if(contact)return {where:`t.id IN (SELECT id FROM tasks INDEXED BY idx_tasks_company_contact WHERE company_id=? AND contact_id=? UNION SELECT id FROM tasks INDEXED BY idx_tasks_conversation WHERE company_id=? AND contact_id IS NULL AND conversation_id IN (SELECT id FROM conversations WHERE contact_id=?) UNION SELECT id FROM tasks INDEXED BY idx_tasks_company_deal_contact WHERE company_id=? AND deal_id IN (SELECT id FROM deals WHERE contact_id=?))`,params:[companyId,contact,companyId,contact,companyId,contact]};
 return {where:'1=1',params:[]};
}
export function relatedTasks(companyId,relation){
 const filter=taskRelationFilter(companyId,relation);
 // The ID set already uses tenant indexes. NOT INDEXED keeps the outer lookup
 // on the INTEGER PRIMARY KEY instead of scanning every task in the company.
 return all(`SELECT t.*,u.name AS assigned_name,ct.name AS contact_name,d.title AS deal_title FROM tasks t${filter.where==='1=1'?'':' NOT INDEXED'} LEFT JOIN users u ON u.id=t.assigned_to LEFT JOIN contacts ct ON ct.id=t.contact_id LEFT JOIN deals d ON d.id=t.deal_id AND d.contact_id IN (SELECT id FROM contacts WHERE company_id=?) WHERE t.company_id=? AND ${internalTaskSql('t')} AND ${filter.where} ORDER BY CASE t.status WHEN 'pending' THEN 0 ELSE 1 END,t.due_at,t.id`,[companyId,companyId,...filter.params]);
}
export function attachDealTaskActivity(companyId,deals,now=new Date()){
 if(!deals.length)return deals;
 // Indexed batches only touch visible deals and their contacts. Union arms are disjoint.
 const ids=JSON.stringify([...new Set(deals.map(deal=>Number(deal.id)))]),contacts=JSON.stringify([...new Set(deals.map(deal=>Number(deal.contact_id)))]);
 const groups=all(`WITH relevant AS (
 SELECT * FROM tasks INDEXED BY idx_tasks_company_deal_contact WHERE company_id=? AND deal_id IN (SELECT value FROM json_each(?))
 UNION ALL SELECT * FROM tasks INDEXED BY idx_tasks_company_deal_contact WHERE company_id=? AND deal_id IS NULL AND contact_id IN (SELECT value FROM json_each(?))
 UNION ALL SELECT * FROM tasks INDEXED BY idx_tasks_company_deal_contact WHERE company_id=? AND deal_id IS NULL AND contact_id IS NULL AND conversation_id IN (SELECT id FROM conversations WHERE contact_id IN (SELECT value FROM json_each(?)))
 ) SELECT t.deal_id,COALESCE(t.contact_id,c.contact_id) AS contact_id,COUNT(*) AS total,SUM(t.status='pending') AS pending,SUM(t.status='completed') AS completed,SUM(t.status='pending' AND julianday(t.due_at)<julianday(?)) AS overdue,MIN(CASE WHEN t.status='pending' AND julianday(t.due_at) IS NOT NULL THEN julianday(t.due_at) END) AS next_due_julian FROM relevant t LEFT JOIN conversations c ON c.id=t.conversation_id AND c.contact_id IN (SELECT id FROM contacts WHERE company_id=?) WHERE t.company_id=? AND t.status IN ('pending','completed') AND ${internalTaskSql('t')} GROUP BY t.deal_id,CASE WHEN t.deal_id IS NULL THEN COALESCE(t.contact_id,c.contact_id) ELSE NULL END`,[companyId,ids,companyId,contacts,companyId,contacts,now.toISOString(),companyId,companyId]);
 const byDeal=new Map(),byContact=new Map();for(const group of groups){if(group.deal_id)byDeal.set(group.deal_id,group);else byContact.set(group.contact_id,group);}
 return deals.map(deal=>{const relevant=[byDeal.get(deal.id),byContact.get(deal.contact_id)].filter(Boolean),summary={total:0,pending:0,completed:0,overdue:0,next_due_at:null};for(const group of relevant){for(const key of ['total','pending','completed','overdue'])summary[key]+=Number(group[key])||0;if(group.next_due_julian!=null){const date=new Date(Math.round((group.next_due_julian-2440587.5)*86400000)).toISOString();if(!summary.next_due_at||date<summary.next_due_at)summary.next_due_at=date;}}return {...deal,task_activity:summary};});
}
