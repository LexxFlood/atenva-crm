import {all,asJson} from './db.js';
import {openRevenue} from './revenue-privacy.js';

export const originEvidenceSql=alias=>`json_extract(CASE WHEN json_valid(${alias}.metadata) THEN ${alias}.metadata ELSE '{}' END,'$.evidence') IN('tracked_link','whatsapp_referral','meta_lead_form','google_lead_form')`;
const displayedEvidenceSql=alias=>`(${originEvidenceSql(alias)} OR json_extract(CASE WHEN json_valid(${alias}.metadata) THEN ${alias}.metadata ELSE '{}' END,'$.evidence')='ai_conversation')`;

// A contact may have several businesses. Its first touch is not proof of the
// acquisition of every subsequent business, so read evidence linked to this deal.
export function attachDealAttribution(companyId,deals){
 const ids=[...new Set(deals.map(deal=>deal.id).filter(Number.isSafeInteger))],byDeal=new Map();
 for(let offset=0;offset<ids.length;offset+=500){
  const batch=ids.slice(offset,offset+500),metadata="CASE WHEN json_valid(e.metadata) THEN e.metadata ELSE '{}' END";
  const rows=all(`SELECT e.deal_id,e.id AS evidence_id,a.id AS attribution_id,e.source,s.name AS source_name,
   COALESCE(a.medium,e.medium) AS medium,COALESCE(a.campaign,e.campaign) AS campaign,
   COALESCE(a.campaign_id,json_extract(${metadata},'$.campaign_id'),json_extract(${metadata},'$.google_campaign_id')) AS campaign_id,
   COALESCE(a.adset_id,json_extract(${metadata},'$.adset_id')) AS adset_id,
   COALESCE(a.ad_id,json_extract(${metadata},'$.ad_id')) AS ad_id,
   COALESCE(a.keyword,json_extract(${metadata},'$.utm_term')) AS keyword,
   COALESCE(a.matched_by,CASE json_extract(${metadata},'$.evidence') WHEN 'tracked_link' THEN 'TOKEN' WHEN 'google_lead_form' THEN 'GOOGLE_LEAD_FORM' WHEN 'meta_lead_form' THEN 'META_LEAD_FORM' WHEN 'ai_conversation' THEN 'AI_CONVERSATION' ELSE 'META_REFERRAL' END) AS matched_by,
   COALESCE(a.confidence,json_extract(${metadata},'$.confidence'),1) AS confidence,e.occurred_at AS captured_at,e.metadata AS evidence_metadata
   FROM contact_attribution_events e JOIN deals d ON d.id=e.deal_id AND d.contact_id=e.contact_id
   JOIN contacts c ON c.id=e.contact_id AND c.company_id=e.company_id
   LEFT JOIN revenue_attributions a ON a.company_id=e.company_id AND a.contact_id=e.contact_id AND a.id=COALESCE(CASE WHEN json_extract(${metadata},'$.inherited')=1 THEN json_extract(${metadata},'$.inherited_attribution_id') END,(SELECT original.id FROM revenue_attributions original WHERE original.company_id=e.company_id AND original.contact_id=e.contact_id AND original.dedup_key='legacy:'||e.id))
   LEFT JOIN company_lead_sources s ON s.company_id=e.company_id AND s.code=e.source
   WHERE e.company_id=? AND e.deal_id IN(${batch.map(()=>'?').join(',')}) AND ${displayedEvidenceSql('e')}
   AND e.id=(SELECT first.id FROM contact_attribution_events first WHERE first.company_id=e.company_id AND first.deal_id=e.deal_id AND first.contact_id=e.contact_id AND ${displayedEvidenceSql('first')} ORDER BY CASE WHEN ${originEvidenceSql('first')} THEN 0 ELSE 1 END,CASE WHEN ${originEvidenceSql('first')} THEN first.id ELSE -first.id END LIMIT 1)
   ORDER BY e.id`,[companyId,...batch]);
  for(const row of rows)if(!byDeal.has(row.deal_id)){const {deal_id,evidence_metadata,...origin}=row;const evidence=asJson(evidence_metadata,{}),identifiers={...evidence,...openRevenue(companyId,'legacy-identifiers',evidence.secure_identifiers)};for(const [field,keys] of Object.entries({campaign_id:['campaign_id','google_campaign_id'],adset_id:['adset_id'],ad_id:['ad_id'],keyword:['utm_term']}))if(!origin[field])origin[field]=keys.map(key=>identifiers[key]).find(Boolean)||null;byDeal.set(deal_id,origin);}
 }
 return deals.map(deal=>({...deal,origin_attribution:byDeal.get(deal.id)||null}));
}
