import {commercialContactSql} from './contact-lifecycle-policy.js';

// Commercial reports reflect the current selected contact type. Durable deals
// and financial events remain stored when a contact is reclassified.
export function salesPipelineSql(deal='d',contact='ct'){
 if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(deal)||!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(contact))throw new TypeError('Invalid SQL alias');
 return `EXISTS(SELECT 1 FROM pipeline_stages report_stage JOIN pipelines report_pipeline ON report_pipeline.id=report_stage.pipeline_id WHERE report_stage.id=${deal}.stage_id AND report_stage.company_id=${contact}.company_id AND report_pipeline.company_id=${contact}.company_id AND report_pipeline.kind<>'customers')`;
}
export function dealReportingOwnershipSql(deal='d',contact='ct'){
 if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(deal)||!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(contact))throw new TypeError('Invalid SQL alias');
 return `EXISTS(SELECT 1 FROM pipeline_stages report_owned_stage JOIN pipelines report_owned_pipeline ON report_owned_pipeline.id=report_owned_stage.pipeline_id WHERE report_owned_stage.id=${deal}.stage_id AND report_owned_stage.company_id=${contact}.company_id AND report_owned_pipeline.company_id=${contact}.company_id)`;
}
export const commercialDealSql=(deal='d',contact='ct')=>`(${commercialContactSql(contact)} AND ${salesPipelineSql(deal,contact)})`;
export const historicalSalesSql=(deal='d',contact='ct')=>`(${commercialDealSql(deal,contact)} AND ${deal}.admission_status='approved' AND ${dealReportingOwnershipSql(deal,contact)} AND ((${deal}.status='won' AND ${deal}.historical_commercial_won=1) OR (${deal}.status<>'won' AND EXISTS(SELECT 1 FROM approved_deals report_eligible WHERE report_eligible.id=${deal}.id))))`;
// Prefer the event's original owned stage over a deal's later location. When
// deletion clears both references, retain the durable financial snapshot.
export function financialEventSql(event='e'){
 if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(event))throw new TypeError('Invalid SQL alias');
 return `(${event}.financial_eligible=1 AND EXISTS(SELECT 1 FROM contacts report_event_contact WHERE report_event_contact.id=${event}.contact_id AND report_event_contact.company_id=${event}.company_id AND ${commercialContactSql('report_event_contact')}) AND CASE WHEN ${event}.stage_id IS NOT NULL THEN EXISTS(SELECT 1 FROM pipeline_stages report_event_stage JOIN pipelines report_event_pipeline ON report_event_pipeline.id=report_event_stage.pipeline_id WHERE report_event_stage.id=${event}.stage_id AND report_event_stage.company_id=${event}.company_id AND report_event_pipeline.company_id=${event}.company_id AND report_event_pipeline.kind<>'customers') WHEN ${event}.deal_id IS NOT NULL THEN EXISTS(SELECT 1 FROM deals report_event_deal JOIN contacts report_event_owner ON report_event_owner.id=report_event_deal.contact_id WHERE report_event_deal.id=${event}.deal_id AND report_event_owner.id=${event}.contact_id AND report_event_owner.company_id=${event}.company_id AND ${commercialDealSql('report_event_deal','report_event_owner')}) ELSE 1 END)`;
}
