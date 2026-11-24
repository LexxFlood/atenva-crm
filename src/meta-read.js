import {assertBusinessAccount} from './meta-business-scope.js';
import {createHash} from 'node:crypto';
import {all} from './db.js';
import {metaMarketingConfig,metaAdAccounts,metaAdCampaigns,metaAdsInsights,metaBusinesses,metaPages,metaLeadForms} from './integrations.js';
import {createReadCache} from '../public/assets/read-cache.js';
import {prepareInstagramAccountsRead} from './instagram.js';
export const metaReadPaths=new Set(['/api/meta/ads/accounts','/api/meta/ads/campaigns','/api/meta/ads/insights','/api/meta/businesses','/api/meta/pages','/api/meta/lead-forms','/api/integrations/instagram/accounts']);
const providerCache=createReadCache({ttl:20000,maxEntries:32});
const identity=config=>createHash('sha256').update(JSON.stringify([config.accessToken,config.apiVersion,config.selectedBusinessId])).digest('hex');
export function prepareMetaRead(companyId,url){
 if(url.pathname==='/api/integrations/instagram/accounts')return prepareInstagramAccountsRead(companyId);
 const config=structuredClone(metaMarketingConfig(companyId)),fingerprint=identity(config),path=url.pathname;
 if(!metaReadPaths.has(path))throw Object.assign(new Error('Consulta Meta inválida.'),{statusCode:404});
 const account=url.searchParams.get('account_id')||'',campaign=url.searchParams.get('campaign_id')||'';
 const includeCampaigns=path.endsWith('/insights')&&url.searchParams.get('include_campaigns')==='1';
 const end=url.searchParams.get('end')||new Date().toISOString().slice(0,10),date=new Date(`${end}T12:00:00Z`);if(Number.isNaN(date.getTime()))throw Object.assign(new Error('Período inválido.'),{statusCode:400});date.setUTCDate(date.getUTCDate()-29);const start=url.searchParams.get('start')||date.toISOString().slice(0,10);
 if(path.endsWith('/insights')&&(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||start>end))throw Object.assign(new Error('Período inválido.'),{statusCode:400});
 const leads=path.endsWith('/insights')?all("SELECT id,name,phone,email,company,created_at,custom_fields FROM contacts WHERE company_id=? AND source='meta_ads' ORDER BY created_at DESC LIMIT 200",[companyId]).map(item=>{let fields={};try{fields=JSON.parse(item.custom_fields||'{}');}catch{}return {id:item.id,name:item.name,phone:item.phone,email:item.email,company:item.company,created_at:item.created_at,campaign_id:fields.meta_campaign_id||null,campaign_name:fields.meta_campaign_name||null,ad_id:fields.meta_ad_id||null,ad_name:fields.meta_ad_name||null,form_id:fields.meta_form_id||null};}).filter(item=>includeCampaigns||!campaign||String(item.campaign_id)===campaign):[];
 const key=JSON.stringify([companyId,fingerprint,path,account,campaign,start,end,url.searchParams.get('page_id')||'',includeCampaigns]);
 const options={config,detached:true,leads:[],includeCampaigns};
 const query=()=>path.endsWith('/accounts')?metaAdAccounts(companyId,options):path.endsWith('/campaigns')?metaAdCampaigns(companyId,account,options):path.endsWith('/insights')?metaAdsInsights(companyId,account,start,end,campaign,options):path.endsWith('/businesses')?metaBusinesses(companyId,options):path.endsWith('/pages')?metaPages(companyId,false,options):metaLeadForms(companyId,url.searchParams.get('page_id'),options);
 return {companyId,fingerprint,execute:async()=>{if(path.endsWith('/campaigns')||path.endsWith('/insights'))await assertBusinessAccount(companyId,config,account);const result=structuredClone(await providerCache.load(key,query));return path.endsWith('/insights')?{...result,leads:leads.filter(lead=>(!result.campaign_id||String(lead.campaign_id)===String(result.campaign_id))&&result.authorized_campaign_ids?.includes(String(lead.campaign_id)))}:result;}};
}
export function validateMetaRead(prepared){if(prepared.validate)return prepared.validate();if(identity(metaMarketingConfig(prepared.companyId))!==prepared.fingerprint)throw Object.assign(new Error('A conexão Meta foi alterada. Atualize esta tela.'),{statusCode:409});}
