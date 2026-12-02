import {all,get,run,now,transaction} from './db.js';
import {resolveAgentChannel,agentChannelRowSql,agentChannelStorageId} from './agent-channel-scope.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const id=value=>{const parsed=Number(value);if(!Number.isSafeInteger(parsed)||parsed<1)throw fail('Documento inválido.');return parsed;};
const scope=(companyId,phoneNumberId)=>phoneNumberId===null?null:resolveAgentChannel(companyId,phoneNumberId);
function fields(input={}){
 const title=String(input.title??'').trim(),content=String(input.content??'').trim();
 if(!title||!content)throw fail('Título e conteúdo são obrigatórios.');
 if(title.length>160)throw fail('O título pode ter até 160 caracteres.');
 if(content.length>100000)throw fail('O conteúdo ultrapassa 100.000 caracteres. Divida-o em fontes menores.');
 const priority=input.priority==null||input.priority===''?50:Number(input.priority);
 if(!Number.isFinite(priority))throw fail('Prioridade inválida.');
 return {title,content,category:String(input.category||'Geral').trim().slice(0,60)||'Geral',priority:Math.max(0,Math.min(100,priority)),is_authoritative:input.is_authoritative?1:0};
}

export function knowledgeDocuments(companyId,phoneNumberId){
 const phone=scope(companyId,phoneNumberId);
 return all(`SELECT d.*,(SELECT COUNT(*) FROM knowledge_documents x WHERE x.company_id=d.company_id AND ${agentChannelRowSql(companyId,phone,'x')} AND x.id<>d.id AND x.status='active' AND lower(x.category)=lower(d.category) AND lower(x.title)=lower(d.title) AND x.content<>d.content) AS conflict_count
 FROM knowledge_documents d WHERE d.company_id=? AND ${agentChannelRowSql(companyId,phone,'d')}
 ORDER BY d.is_authoritative DESC,d.priority DESC,d.updated_at DESC,d.id DESC`,[companyId]);
}
export function knowledgeDocument(companyId,documentId,phoneNumberId){
 const phone=scope(companyId,phoneNumberId),row=get(`SELECT d.* FROM knowledge_documents d WHERE d.company_id=? AND d.id=? AND ${agentChannelRowSql(companyId,phone,'d')}`,[companyId,id(documentId)]);
 if(!row)throw fail('Documento não encontrado neste número de WhatsApp.',404);
 return row;
}
export function createKnowledgeDocument(companyId,userId,input,phoneNumberId){return transaction(()=>{
 const phone=scope(companyId,phoneNumberId),value=fields(input),result=run(`INSERT INTO knowledge_documents(company_id,phone_number_id,title,category,content,priority,is_authoritative,updated_by) VALUES(?,?,?,?,?,?,?,?)`,[companyId,agentChannelStorageId(companyId,phone),value.title,value.category,value.content,value.priority,value.is_authoritative,userId]);
 return knowledgeDocument(companyId,Number(result.lastInsertRowid),phone);
});}
export function updateKnowledgeDocument(companyId,userId,documentId,input,phoneNumberId){return transaction(()=>{
 const phone=scope(companyId,phoneNumberId),document=knowledgeDocument(companyId,documentId,phone),value=fields(input);
 run(`UPDATE knowledge_documents SET title=?,category=?,content=?,priority=?,is_authoritative=?,version=version+1,updated_by=?,updated_at=? WHERE company_id=? AND id=?`,[value.title,value.category,value.content,value.priority,value.is_authoritative,userId,now(),companyId,document.id]);
 return knowledgeDocument(companyId,document.id,phone);
});}
export function archiveKnowledgeDocument(companyId,documentId,phoneNumberId){return transaction(()=>{
 const phone=scope(companyId,phoneNumberId),document=knowledgeDocument(companyId,documentId,phone);
 run("UPDATE knowledge_documents SET status='archived',version=version+1,updated_at=? WHERE company_id=? AND id=?",[now(),companyId,document.id]);
 return {archived:true,phone_number_id:phone};
});}
