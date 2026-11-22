import {all,get,run,now} from './db.js';
import {checkWorkflowVersion,workflowEtag,workflowIdempotent} from './pipeline-workflow.js';
import {requirePermission} from './role-permissions.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const cleanVersion=value=>String(value||'').replace(/^"|"$/g,'');
const requestHeader=(request,name)=>request?.headers?.[name]??request?.headers?.get?.(name)??request?.headers?.[name.split('-').map(part=>part[0].toUpperCase()+part.slice(1)).join('-')];

function ownedDeal(companyId,dealId,context){
 if(!context?.user||Number(context.user.companyId)!==Number(companyId))throw fail('Selecione a empresa correta antes de abrir o negócio.',403);
 if(!Number.isSafeInteger(Number(dealId))||Number(dealId)<1)throw fail('Negócio inválido.');
 const deal=get(`SELECT d.id,d.contact_id,d.workflow_uuid,d.workflow_version FROM deals d
   JOIN contacts ct ON ct.id=d.contact_id
   JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id
   JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id
   WHERE d.id=? AND ct.company_id=?`,[Number(dealId),Number(companyId)]);
 if(!deal)throw fail('Negócio não encontrado nesta empresa.',404);
 return deal;
}

const safeMetadata="CASE WHEN json_valid(a.metadata) THEN a.metadata ELSE '{}' END";
const noteProjection=`SELECT a.id,a.description AS text,a.actor_id AS author_id,
 COALESCE(json_extract(${safeMetadata},'$.author_name'),u.name,'Usuário removido') AS author_name,a.created_at
 FROM activities a LEFT JOIN users u ON u.id=a.actor_id`;

function readNotes(companyId,dealId,input,context){
 const deal=ownedDeal(companyId,dealId,context),limit=Number(input?.limit??100),before=input?.before_id==null||input.before_id===''?null:Number(input.before_id);
 if(!Number.isSafeInteger(limit)||limit<1||limit>200||before!==null&&(!Number.isSafeInteger(before)||before<1))throw fail('Use um limite e uma posição de anotações válidos.');
 if(input?.expected_deal_uuid!==undefined&&input.expected_deal_uuid!==deal.workflow_uuid)throw fail('O negócio mudou. Reabra os dados antes de continuar.',409);
 // Contact and UUID are both required: deleted/reused numeric business ids
 // must never include another opportunity's history, even for the same person.
 const rows=all(`${noteProjection} WHERE a.contact_id=? AND a.deal_id=? AND a.action='deal_note'
  AND json_extract(${safeMetadata},'$.company_id')=?
  AND json_extract(${safeMetadata},'$.deal_uuid')=? ${before===null?'':'AND a.id<?'}
  ORDER BY a.id DESC LIMIT ?`,[deal.contact_id,deal.id,Number(companyId),deal.workflow_uuid,...(before===null?[]:[before]),limit+1]);
 const notes=rows.slice(0,limit).reverse().map(note=>({...note})),hasMore=rows.length>limit;
 return {deal_id:deal.id,deal_uuid:deal.workflow_uuid,etag:workflowEtag(deal),notes,has_more:hasMore,next_before_id:hasMore?notes[0]?.id||null:null};
}

function addNote(companyId,dealId,input,context,request){
 requirePermission(context,'deals.edit');
 if(!input||typeof input!=='object'||Array.isArray(input))throw fail('Informe uma anotação válida.');
 if(typeof input.text!=='string'||!input.text.trim()||input.text.trim().length>10000||/\u0000/.test(input.text))throw fail('Escreva uma anotação de até 10.000 caracteres.');
 const deal=ownedDeal(companyId,dealId,context);
 if(typeof input.expected_deal_uuid!=='string'||!input.expected_deal_uuid)throw fail('Atualize o negócio antes de adicionar uma anotação.');
 if(input.expected_deal_uuid!==deal.workflow_uuid)throw fail('O negócio mudou. Reabra os dados antes de continuar.',409);
 if(typeof input.expected_version!=='string'||!input.expected_version)throw fail('Atualize a versão do negócio antes de adicionar uma anotação.');
 const headerKey=requestHeader(request,'idempotency-key'),key=input.client_request_id||headerKey;
 if(headerKey&&input.client_request_id&&headerKey!==input.client_request_id)throw fail('A chave da anotação difere da chave da requisição.');
 const version=cleanVersion(input.expected_version),ifMatch=requestHeader(request,'if-match');
 if(ifMatch&&cleanVersion(ifMatch)!==version)throw fail('A versão da anotação difere da versão da requisição.');
 const text=input.text.trim(),payload={text,expected_deal_uuid:deal.workflow_uuid,expected_version:version};
 return workflowIdempotent(Number(companyId),`deal-notes:${deal.workflow_uuid}:author:${context.user.id}`,key,payload,deal.contact_id,()=>{
  // Revalidate inside the same write transaction. A saved idempotent response
  // can be replayed after a later stage change without creating a second note.
  const current=ownedDeal(companyId,dealId,context);checkWorkflowVersion(current,version);
  const createdAt=now(),author=get('SELECT name FROM users WHERE id=?',[context.user.id]);
  const metadata={company_id:Number(companyId),deal_uuid:current.workflow_uuid,author_name:author?.name||'Usuário',client_request_id:key};
  const id=Number(run(`INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description,metadata,created_at)
   VALUES(?,?,'human',?,'deal_note',?,?,?)`,[current.contact_id,current.id,context.user.id,text,JSON.stringify(metadata),createdAt]).lastInsertRowid);
  return {deal_id:current.id,deal_uuid:current.workflow_uuid,etag:workflowEtag(current),note:{...get(`${noteProjection} WHERE a.id=?`,[id])}};
 });
}

export function handleDealNotes(method,companyId,dealId,input,context,request={}){
 if(method==='GET')return readNotes(companyId,dealId,input,context);
 if(method==='POST')return addNote(companyId,dealId,input,context,request);
 throw fail('Método não permitido para anotações.',405);
}
