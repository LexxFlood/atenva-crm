import {decorateDealScores} from './lead-scoring.js';
import {attachDealPeople,contactRelatedBusinesses,attachContactBusinessLinks,contactBusinessIdSql} from './deal-people.js';
import {contactCompanyRecord,attachContactCompanies} from './company-records.js';
import {taskSourceSql} from './task-origin.js';
import {decorateDealSources} from './lead-sources.js';
import { all, get } from './db.js';
import {withContactReceivedOrder} from './received-order.js';
import {attachDealTaskActivity} from './task-relations.js';
import {contactNameSql,dealRecordVersionSql,withDealRecordVersion} from './contact-details.js';
import {contactSortOptions,sortContactRecords} from '../public/assets/contact-sort.js';
export {searchRecords} from './global-search.js';

const acquisitionChannel="CASE ct.source WHEN 'whatsapp' THEN 'WhatsApp' WHEN 'instagram' THEN 'Instagram' WHEN 'facebook' THEN 'Facebook' WHEN 'meta_ads' THEN 'Meta Ads' WHEN 'google_ads' THEN 'Google Ads' WHEN 'indicacao' THEN 'Indicação' WHEN 'organico' THEN 'Orgânico' WHEN 'outro' THEN 'Outro' ELSE 'Cadastro manual' END";
const projection = `SELECT ct.id,ct.company_id,ct.whatsapp_id,ct.phone,ct.name,ct.whatsapp_profile_name,ct.social,ct.address,ct.job_title,${contactNameSql('ct')} AS display_name,ct.commercial_type,ct.email,ct.segment,ct.location,ct.profile_picture_url,ct.source,ct.lifecycle,ct.qualification,ct.consent_status,ct.notes,ct.custom_fields,ct.created_at,ct.updated_at,ct.last_seen_at, COALESCE(o.name,ct.company) AS company, o.id AS organization_id, o.phone AS company_phone,o.email AS company_email,o.socials AS company_socials,o.website AS company_website,o.segment AS company_segment,GROUP_CONCAT(t.tag) AS tags,
      ${acquisitionChannel} AS acquisition_channel,
      d.id AS deal_id,d.contact_id AS score_contact_id,d.lead_temperature,d.value_cents, d.score, d.status AS deal_status, d.lost_reason, COALESCE(ps.display_name,s.display_name,s.name) AS stage_name,p.id AS pipeline_id,p.name AS pipeline_name
      FROM contacts ct LEFT JOIN contact_tags t ON t.contact_id=ct.id
      LEFT JOIN organizations o ON o.id=ct.organization_id AND o.company_id=ct.company_id
      LEFT JOIN deals d ON d.id=${contactBusinessIdSql('ct')}
      LEFT JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id LEFT JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id WHERE ct.company_id=? GROUP BY ct.id`;

const sources = ['WhatsApp','Instagram','Facebook','Meta Ads','Google Ads','Indicação','Orgânico','Outro','Cadastro manual'];
export function contactBrowser(companyId, url) {
  const query = url.searchParams;
  const sort=query.get('sort');
  if(sort!==null&&!contactSortOptions.some(([key])=>key===sort))throw Object.assign(Error('Ordenação de contatos inválida.'),{statusCode:400});
  const filters = [], params = [companyId];
  const text = String(query.get('q') || '').trim().slice(0,160).toLowerCase();
  if(text) {
    const scope = query.get('scope');
    const column = scope === 'name' ? "COALESCE(name,'')" : scope === 'company' ? "COALESCE(company,'')" : "COALESCE(name,'')||' '||COALESCE(company,'')";
    filters.push(`instr(lower(${column}),?)>0`);params.push(text);
  }
  for(const [key,column] of [['company','organization_id'],['pipeline','pipeline_id'],['stage','stage_name'],['acquisition','acquisition_channel'],['qualification','qualification'],['lifecycle','lifecycle']]) {
    const value = query.get(key);
    if(value) { filters.push(`${column}=?`);params.push(value.slice(0,160)); }
  }
  const where=filters.length?' WHERE '+filters.join(' AND '):'';
  // Filter and select ids before loading tags, notes and the complete contact projection.
  const dealFilter=Boolean(query.get('pipeline')||query.get('stage'));
  const filterRows=`SELECT ct.id,ct.created_at,ct.updated_at,ct.name,COALESCE(o.name,ct.company) AS company,o.id AS organization_id,ct.lifecycle,ct.qualification,${acquisitionChannel} AS acquisition_channel${dealFilter?',p.id AS pipeline_id,COALESCE(ps.display_name,s.display_name,s.name) AS stage_name':''}
   FROM contacts ct LEFT JOIN organizations o ON o.id=ct.organization_id AND o.company_id=ct.company_id
   ${dealFilter?`LEFT JOIN deals d ON d.id=${contactBusinessIdSql('ct')} LEFT JOIN pipeline_stages s ON s.id=d.stage_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id LEFT JOIN pipelines p ON p.id=s.pipeline_id`:''}
   WHERE ct.company_id=?`;
  const cte=`WITH records AS (${filterRows}) `;
  const total=Number(get('SELECT COUNT(*) AS n FROM contacts WHERE company_id=?',[companyId]).n);
  const matched=filters.length?Number(get(cte+'SELECT COUNT(*) AS n FROM records'+where,params).n):total;
  const pageSize=50,pages=Math.max(1,Math.ceil(matched/pageSize));
  const requested=Number(query.get('page')||1);
  if(!Number.isSafeInteger(requested)||requested<1)throw Object.assign(Error('Página inválida.'),{statusCode:400});
  const page=Math.min(requested,pages);
  const source=filters.length?cte+'SELECT id,name FROM records'+where:'SELECT id,name FROM contacts WHERE company_id=?',sourceParams=filters.length?params:[companyId];
  const ids=sort?.startsWith('name_')
   ?sortContactRecords(all(source,sourceParams),sort).slice((page-1)*pageSize,page*pageSize).map(row=>row.id)
   :all((filters.length?cte+'SELECT id FROM records'+where:'SELECT id FROM contacts WHERE company_id=?')+` ORDER BY ${sort===null?'updated_at DESC,id DESC':`julianday(created_at) ${sort==='created_asc'?'ASC':'DESC'},id ${sort==='created_asc'?'ASC':'DESC'}`} LIMIT ? OFFSET ?`,[...sourceParams,pageSize,(page-1)*pageSize]).map(row=>row.id);
  const records=ids.length?all(projection.replace('GROUP BY ct.id',`AND ct.id IN (${ids.map(()=>'?').join(',')}) GROUP BY ct.id`),[companyId,...ids]):[];
  const scored=decorateDealScores(companyId,records,{contactIdKey:'score_contact_id'}).map(({score_contact_id,...row})=>row);
  const byId=new Map(scored.map(row=>[row.id,row])),items=attachContactBusinessLinks(companyId,attachContactCompanies(companyId,ids.map(id=>byId.get(id))));
  const options={
    pipelines:all('SELECT id,name FROM pipelines WHERE company_id=? AND archived_at IS NULL ORDER BY name',[companyId]),
    stages:all(`SELECT DISTINCT COALESCE(s.display_name,s.name) AS name FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=s.company_id WHERE s.company_id=? AND p.archived_at IS NULL ORDER BY name`,[companyId]).map(x=>x.name),
    acquisition:sources
  };
  return {items,total,matched,page,pages,page_size:pageSize,options};
}
export function contactRecord(companyId,id) {
 // Keep eligibility in the scalar lookup and fetch the chosen row by primary
 // key. Joining approved_deals a second time materializes every tenant's deals.
 const record=get(projection.replace('GROUP BY ct.id','AND ct.id=? GROUP BY ct.id'),[companyId,id]);
 if(!record)throw Object.assign(Error('Contato não encontrado.'),{statusCode:404});
 const links=get(`SELECT COUNT(d.id) AS deal_count,(SELECT cv.id FROM conversations cv WHERE cv.contact_id=? ORDER BY cv.id DESC LIMIT 1) AS conversation_id
  FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=? JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=? WHERE d.contact_id=?`,[id,companyId,companyId,id]);
 const related=contactRelatedBusinesses(companyId,id);Object.assign(record,links,{related_deal_ids:related.map(row=>row.id),related_businesses:related,company_record:contactCompanyRecord(companyId,id)});
 return decorateDealScores(companyId,[record],{contactIdKey:'score_contact_id'}).map(({score_contact_id,...row})=>row)[0];
}
// Mutation responses use the same scoped projection as a fresh business read.
// Optional UUIDs keep idempotent replays from reading a recycled numeric ID.
export function dealRecords(companyId,identities) {
 if(!identities.length)return [];
 const records=all(`SELECT d.*,${dealRecordVersionSql()} AS record_version,ct.name AS contact_name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS contact_display_name,ct.commercial_type,ct.lifecycle,ct.qualification,ct.custom_fields,ct.location,COALESCE(o.name,ct.company) AS company,ct.phone,ct.whatsapp_id,ct.profile_picture_url,ct.email,ct.source,ct.segment,ct.notes AS sdr_notes,o.id AS organization_id,
   COALESCE(ps.display_name,s.display_name,s.name) AS stage_name,s.pipeline_id,p.name AS pipeline_name,p.archived_at AS pipeline_archived_at,p.kind AS pipeline_kind,u.name AS owner_name,u.avatar AS owner_avatar,
   cv.id AS conversation_id,cv.summary AS ai_summary,cv.next_action
   FROM json_each(?) requested JOIN deals d ON d.id=json_extract(requested.value,'$.id') AND (json_extract(requested.value,'$.workflow_uuid') IS NULL OR d.workflow_uuid=json_extract(requested.value,'$.workflow_uuid'))
   JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id
   JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id LEFT JOIN users u ON u.id=d.owner_id AND EXISTS(SELECT 1 FROM user_company_memberships owner_scope WHERE owner_scope.user_id=u.id AND owner_scope.company_id=ct.company_id)
   LEFT JOIN organizations o ON o.id=COALESCE(d.organization_id,ct.organization_id) AND o.company_id=ct.company_id
   LEFT JOIN conversations cv ON cv.id=COALESCE((SELECT b.conversation_id FROM workflow_conversation_deals b JOIN conversations linked ON linked.id=b.conversation_id AND linked.contact_id=ct.id WHERE b.company_id=ct.company_id AND b.deal_id=d.id AND b.is_primary=1 ORDER BY linked.id DESC LIMIT 1),(SELECT id FROM conversations WHERE contact_id=ct.id ORDER BY id DESC LIMIT 1))
   WHERE ct.company_id=? ORDER BY CAST(requested.key AS INTEGER)`,[JSON.stringify(identities),companyId]);
 if(!records.length)return [];
 return attachDealPeople(companyId,attachDealTaskActivity(companyId,withContactReceivedOrder(companyId,decorateDealSources(companyId,decorateDealScores(companyId,records).map(withDealRecordVersion)),{sort:false})));
}
export function dealRecord(companyId,id) {
 const [record]=dealRecords(companyId,[{id}]);
 if(!record)throw Object.assign(Error('Negócio não encontrado.'),{statusCode:404});
 return record;
}
export function taskRecord(companyId,id) {
 const record=get(`SELECT t.*,${taskSourceSql()} AS source
   FROM tasks t WHERE company_id=? AND id=?`,[companyId,id]);
 if(!record)throw Object.assign(Error('Tarefa não encontrada.'),{statusCode:404});
 return record;
}
