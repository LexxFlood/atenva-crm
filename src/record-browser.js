import { all, get } from './db.js';

const projection = `SELECT ct.id,ct.company_id,ct.whatsapp_id,ct.phone,ct.name,ct.email,ct.segment,ct.location,ct.profile_picture_url,ct.source,ct.lifecycle,ct.qualification,ct.consent_status,ct.notes,ct.custom_fields,ct.created_at,ct.updated_at,ct.last_seen_at, COALESCE(o.name,ct.company) AS company, o.id AS organization_id, o.phone AS company_phone,o.email AS company_email,o.socials AS company_socials,o.website AS company_website,o.segment AS company_segment,GROUP_CONCAT(t.tag) AS tags,
      CASE ct.source WHEN 'whatsapp' THEN 'WhatsApp' WHEN 'instagram' THEN 'Instagram' WHEN 'facebook' THEN 'Facebook' WHEN 'meta_ads' THEN 'Meta Ads' WHEN 'google_ads' THEN 'Google Ads' WHEN 'indicacao' THEN 'Indicação' WHEN 'organico' THEN 'Orgânico' WHEN 'outro' THEN 'Outro' ELSE 'Cadastro manual' END AS acquisition_channel,
      d.value_cents, d.score, d.status AS deal_status, d.lost_reason, COALESCE(s.display_name,s.name) AS stage_name,p.id AS pipeline_id,p.name AS pipeline_name
      FROM contacts ct LEFT JOIN contact_tags t ON t.contact_id=ct.id
      LEFT JOIN organizations o ON o.id=ct.organization_id
      LEFT JOIN deals d ON d.id=(SELECT id FROM deals WHERE contact_id=ct.id ORDER BY id DESC LIMIT 1)
      LEFT JOIN pipeline_stages s ON s.id=d.stage_id LEFT JOIN pipelines p ON p.id=s.pipeline_id WHERE ct.company_id=? GROUP BY ct.id`;

const sources = ['WhatsApp','Instagram','Facebook','Meta Ads','Google Ads','Indicação','Orgânico','Outro','Cadastro manual'];
export function contactBrowser(companyId, url) {
  const query = url.searchParams;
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
  const cte=`WITH records AS (${projection}) `;
  const total=Number(get('SELECT COUNT(*) AS n FROM contacts WHERE company_id=?',[companyId]).n);
  const matched=Number(get(cte+'SELECT COUNT(*) AS n FROM records'+where,params).n);
  const pageSize=50,pages=Math.max(1,Math.ceil(matched/pageSize));
  const requested=Number(query.get('page')||1);
  if(!Number.isSafeInteger(requested)||requested<1)throw Object.assign(Error('Página inválida.'),{statusCode:400});
  const page=Math.min(requested,pages);
  const items=all(cte+'SELECT * FROM records'+where+' ORDER BY updated_at DESC,id DESC LIMIT ? OFFSET ?',[...params,pageSize,(page-1)*pageSize]);
  const options={
    pipelines:all('SELECT id,name FROM pipelines WHERE company_id=? ORDER BY name',[companyId]),
    stages:all(`SELECT DISTINCT COALESCE(display_name,name) AS name FROM pipeline_stages WHERE company_id=? ORDER BY name`,[companyId]).map(x=>x.name),
    acquisition:sources
  };
  return {items,total,matched,page,pages,page_size:pageSize,options};
}
export function contactRecord(companyId,id) {
 const record=get(`WITH records AS (${projection}) SELECT * FROM records WHERE id=?`,[companyId,id]);
 if(!record)throw Object.assign(Error('Contato não encontrado.'),{statusCode:404});
 return record;
}
export function searchRecords(companyId, query) {
 const text=String(query||'').trim().toLowerCase().slice(0,160);
 if(text.length<2)return {results:[]};
 const match="%"+text.replace(/[\\%_]/g,x=>'\\'+x)+"%";
 const contacts=all(`SELECT id,name AS title,phone AS subtitle FROM contacts WHERE company_id=? AND (lower(name) LIKE ? ESCAPE '\\' OR lower(COALESCE(email,'')) LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\') ORDER BY updated_at DESC,id DESC LIMIT 8`,[companyId,match,match,match]).map(x=>({...x,type:'contact'}));
 const companies=all(`SELECT id,name AS title,COALESCE(website,email,'') AS subtitle FROM organizations WHERE company_id=? AND lower(name) LIKE ? ESCAPE '\\' ORDER BY name LIMIT 8`,[companyId,match]).map(x=>({...x,type:'company'}));
 const deals=all(`SELECT d.id,d.title,ct.name AS subtitle,s.pipeline_id FROM deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE ct.company_id=? AND (lower(d.title) LIKE ? ESCAPE '\\' OR lower(ct.name) LIKE ? ESCAPE '\\') ORDER BY d.updated_at DESC,d.id DESC LIMIT 8`,[companyId,match,match]).map(x=>({...x,type:'deal'}));
 const tasks=all(`SELECT id,title,due_at AS subtitle FROM tasks WHERE company_id=? AND lower(title) LIKE ? ESCAPE '\\' ORDER BY due_at DESC,id DESC LIMIT 8`,[companyId,match]).map(x=>({...x,type:'task'}));
 return {results:[...contacts,...companies,...deals,...tasks]};
}

export function dealRecord(companyId,id) {
 const record=get(`SELECT d.*,ct.name AS contact_name,COALESCE(o.name,ct.company) AS company,ct.phone,ct.email,ct.source,ct.segment,ct.notes AS sdr_notes,ct.organization_id,
   COALESCE(s.display_name,s.name) AS stage_name,s.pipeline_id,
   cv.id AS conversation_id,cv.summary AS ai_summary,cv.next_action
   FROM deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id
   LEFT JOIN organizations o ON o.id=ct.organization_id
   LEFT JOIN conversations cv ON cv.id=(SELECT id FROM conversations WHERE contact_id=ct.id ORDER BY id DESC LIMIT 1)
   WHERE ct.company_id=? AND d.id=?`,[companyId,id]);
 if(!record)throw Object.assign(Error('Negócio não encontrado.'),{statusCode:404});
 return record;
}
export function taskRecord(companyId,id) {
 const record=get(`SELECT t.*,CASE WHEN google_event_id IS NOT NULL AND created_by='system' THEN 'google' ELSE 'internal' END AS source
   FROM tasks t WHERE company_id=? AND id=?`,[companyId,id]);
 if(!record)throw Object.assign(Error('Tarefa não encontrada.'),{statusCode:404});
 return record;
}
