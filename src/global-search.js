import {all,db} from './db.js';
import {contactNameSql} from './contact-details.js';

const registered=new WeakSet();
const fold=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();
const digits=value=>String(value??'').replace(/\D/g,'');
const phoneText=value=>/^[+\d().\s-]+$/.test(value)&&/\d/.test(value);
function registerSearchFunctions(){
 if(registered.has(db))return;
 db.function('atenva_search_fold',{deterministic:true},fold);
 db.function('atenva_search_digits',{deterministic:true},digits);
 registered.add(db);
}
const textFields=fields=>fields.map(field=>`COALESCE(${field},'')`).join("||' | '||");
const numberFields=fields=>fields.length?"'|'||"+fields.map(field=>`atenva_search_digits(${field})`).join("||'|'||")+"||'|'":"''";
const organizationJoin=(contact='ct',organization='o')=>`LEFT JOIN organizations ${organization} ON ${organization}.id=${contact}.organization_id AND ${organization}.company_id=${contact}.company_id`;
const conversationFor=contact=>`(SELECT cv.id FROM conversations cv WHERE cv.contact_id=${contact}.id ORDER BY cv.id DESC LIMIT 1)`;
const stageName="COALESCE(ps.display_name,s.display_name,s.name)";

function category(company,query,tokens,{type,projection,from,where,fields,phones=[],primary,secondary="''",recent="''"}){
 const matchParams=[],matches=tokens.map(token=>{
  matchParams.push(token.text);
  if(token.phone){matchParams.push(token.phone);return '(instr(_search_text,?)>0 OR instr(_search_phones,?)>0)';}
  return 'instr(_search_text,?)>0';
 });
 const phone=phoneText(query)?digits(query):'';
 const rankingParams=[query,query,phone,`|${phone}|`,query,query,phone,`|${phone}`];
 return all(`WITH records AS MATERIALIZED (
 SELECT ${projection},atenva_search_fold(${primary}) AS _search_title,
 atenva_search_fold(${secondary}) AS _search_secondary,
 atenva_search_fold(${textFields(fields)}) AS _search_text,
 ${numberFields(phones)} AS _search_phones,${recent} AS _search_recent
 FROM ${from} WHERE ${where}
 ) SELECT *,CASE WHEN _search_title=? OR _search_secondary=? THEN 0
 WHEN ?<>'' AND instr(_search_phones,?)>0 THEN 0
 WHEN instr(_search_title,?)=1 THEN 1 WHEN instr(_search_secondary,?)=1 THEN 2
 WHEN ?<>'' AND instr(_search_phones,?)>0 THEN 2 ELSE 3 END AS _search_rank
 FROM records WHERE ${matches.join(' AND ')}
 ORDER BY _search_rank,_search_recent DESC,id DESC LIMIT 8`,[company,...rankingParams,...matchParams]).map(row=>{for(const field of Object.keys(row))if(field.startsWith('_search_'))delete row[field];return {...row,type};});
}

function contactLinks(company,contacts){
 if(!contacts.length)return contacts;
 const links=all(`SELECT d.contact_id,COUNT(*) AS deal_count,
 CASE WHEN COUNT(*)=1 THEN MIN(d.id) END AS deal_id,
 CASE WHEN COUNT(*)=1 THEN MIN(d.title) END AS deal_title,
 CASE WHEN COUNT(*)=1 THEN MIN(s.pipeline_id) END AS pipeline_id,
 CASE WHEN COUNT(*)=1 THEN MIN(d.stage_id) END AS stage_id
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id
 JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id
 JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id
 WHERE ct.company_id=? AND ct.id IN(SELECT value FROM json_each(?)) GROUP BY d.contact_id`,[company,JSON.stringify(contacts.map(contact=>contact.id))]);
 const byContact=new Map(links.map(row=>[row.contact_id,row]));
 return contacts.map(contact=>({...contact,deal_count:0,deal_id:null,deal_title:null,pipeline_id:null,stage_id:null,...byContact.get(contact.id)}));
}

export function searchRecords(companyId,value,{includeKnowledge=true}={}){
 const raw=String(value??'').trim().slice(0,160),query=fold(raw);
 if(query.length<2)return {results:[]};
 registerSearchFunctions();
 const parts=phoneText(query)?[digits(query)]:query.split(' ').slice(0,8),tokens=parts.map(text=>({text,phone:phoneText(text)?digits(text):''}));
 if(!tokens.length||tokens.some(token=>!token.text))return {results:[]};
 const read=options=>category(companyId,query,tokens,options);
 const contacts=contactLinks(companyId,read({type:'contact',
  projection:`ct.id,ct.id AS contact_id,ct.name AS title,${contactNameSql('ct')} AS display_name,ct.phone AS subtitle,ct.phone,ct.whatsapp_id,ct.whatsapp_profile_name,COALESCE(o.name,ct.company) AS company,COALESCE(o.name,ct.company) AS company_name,o.id AS organization_id,${conversationFor('ct')} AS conversation_id`,
  from:`contacts ct ${organizationJoin()}`,where:'ct.company_id=?',primary:'ct.name',secondary:'ct.whatsapp_profile_name',recent:'ct.updated_at',
  fields:['ct.name','ct.whatsapp_profile_name','ct.phone','ct.whatsapp_id','ct.email','ct.company','o.name'],phones:['ct.phone','ct.whatsapp_id']
 }));
 const companies=read({type:'company',projection:"o.id,o.id AS organization_id,o.name AS title,COALESCE(o.website,o.email,'') AS subtitle,o.phone",
  from:'organizations o',where:'o.company_id=?',primary:'o.name',recent:'o.updated_at',fields:['o.name','o.phone','o.email','o.website','o.domain'],phones:['o.phone']});
 const deals=read({type:'deal',
  projection:`d.id,d.id AS deal_id,d.contact_id,d.title,ct.name AS subtitle,ct.name AS contact_name,${contactNameSql('ct')} AS contact_display_name,ct.phone,ct.whatsapp_id,ct.whatsapp_profile_name,COALESCE(o.name,ct.company) AS company,COALESCE(o.name,ct.company) AS company_name,o.id AS organization_id,s.pipeline_id,d.stage_id,p.name AS pipeline_name,${stageName} AS stage_name,owner.name AS owner_name,
   COALESCE((SELECT linked.id FROM workflow_conversation_deals b JOIN conversations linked ON linked.id=b.conversation_id AND linked.contact_id=ct.id WHERE b.company_id=ct.company_id AND b.deal_id=d.id AND b.is_primary=1 ORDER BY linked.id DESC LIMIT 1),${conversationFor('ct')}) AS conversation_id`,
  from:`approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id
   LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id ${organizationJoin()}
   LEFT JOIN users owner ON owner.id=d.owner_id AND EXISTS(SELECT 1 FROM user_company_memberships own WHERE own.user_id=owner.id AND own.company_id=ct.company_id)`,
  where:'ct.company_id=?',primary:'d.title',secondary:'ct.name',recent:'d.updated_at',
  fields:['d.title','ct.name','ct.whatsapp_profile_name','ct.phone','ct.whatsapp_id','ct.company','o.name','p.name',stageName,'owner.name'],phones:['ct.phone','ct.whatsapp_id']});
 const tasks=read({type:'task',
  projection:`t.id,t.id AS task_id,t.title,t.due_at AS subtitle,related.id AS contact_id,d.id AS deal_id,d.title AS deal_title,related.phone,related.whatsapp_id,related.name AS contact_name,${contactNameSql('related')} AS contact_display_name,COALESCE(o.name,related.company) AS company,COALESCE(o.name,related.company) AS company_name,o.id AS organization_id,s.pipeline_id,s.id AS stage_id,p.name AS pipeline_name,${stageName} AS stage_name,owner.name AS owner_name,owner.name AS assigned_name,COALESCE(cv.id,${conversationFor('related')}) AS conversation_id`,
  from:`tasks t LEFT JOIN contacts ct ON ct.id=t.contact_id AND ct.company_id=t.company_id
   LEFT JOIN approved_deals d ON d.id=t.deal_id AND (t.contact_id IS NULL OR d.contact_id=ct.id) AND EXISTS(SELECT 1 FROM contacts owned WHERE owned.id=d.contact_id AND owned.company_id=t.company_id)
   LEFT JOIN conversations cv ON cv.id=t.conversation_id AND EXISTS(SELECT 1 FROM contacts owned WHERE owned.id=cv.contact_id AND owned.company_id=t.company_id) AND(t.contact_id IS NULL OR cv.contact_id=ct.id) AND(t.deal_id IS NULL OR cv.contact_id=d.contact_id)
   LEFT JOIN contacts related ON related.id=COALESCE(ct.id,d.contact_id,cv.contact_id) AND related.company_id=t.company_id
   ${organizationJoin('related')} LEFT JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=t.company_id
   LEFT JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=t.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=t.company_id
   LEFT JOIN users owner ON owner.id=t.assigned_to AND EXISTS(SELECT 1 FROM user_company_memberships own WHERE own.user_id=owner.id AND own.company_id=t.company_id)`,
  where:'t.company_id=?',primary:'t.title',secondary:'related.name',recent:'t.created_at',
  fields:['t.title','related.name','related.whatsapp_profile_name','related.company','related.phone','related.whatsapp_id','o.name','d.title','p.name',stageName,'owner.name'],phones:['related.phone','related.whatsapp_id']});
 const pipelines=read({type:'pipeline',projection:"p.id,p.id AS pipeline_id,p.name AS title,'Funil' AS subtitle",from:'pipelines p',where:'p.company_id=? AND p.archived_at IS NULL',primary:'p.name',fields:['p.name'],recent:'p.created_at'});
 const stages=read({type:'stage',projection:`s.id,s.id AS stage_id,s.pipeline_id,${stageName} AS title,p.name AS subtitle,p.name AS pipeline_name`,
  from:'pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=s.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=s.company_id',
  where:'s.company_id=? AND p.archived_at IS NULL AND COALESCE(ps.is_visible,1)=1',primary:stageName,secondary:'p.name',fields:[stageName,'p.name']});
 const simple=[['form','crm_forms','name','status','updated_at'],...(includeKnowledge?[['knowledge','knowledge_documents','title','category','updated_at']]:[]),['campaign','campaigns','name','status','created_at'],['cadence','relationship_cadences','name','status','updated_at']].flatMap(([type,table,title,subtitle,recent])=>read({type,projection:`id,${title} AS title,${subtitle} AS subtitle${type==='form'?',is_template':''}`,from:table,where:`company_id=?${type==='knowledge'?" AND status='active'":type==='cadence'?" AND status<>'archived'":''}`,primary:title,fields:[title],recent}));
 return {results:[...contacts,...companies,...deals,...tasks,...pipelines,...stages,...simple]};
}
