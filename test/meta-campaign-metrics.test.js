import test from 'node:test';import assert from 'node:assert/strict';
import {campaignProfile,metaRowMetrics,campaignMetricCards,rankCampaignAds,aggregateMetaRows} from '../public/assets/meta-campaign-metrics.js';
import {metaReportMarkup} from '../public/assets/meta-report-view.js';
const campaign=(objective,goal='',destination='')=>({id:'1',name:'Texto arbitrário',objective,adsets:{data:goal||destination?[{optimization_goal:goal,destination_type:destination}]:[]}});
test('objectives and performance goals automatically select relevant KPIs without guessing from campaign names',()=>{
 for(const [objective,goal,destination,type,metric] of [['OUTCOME_TRAFFIC','VISIT_INSTAGRAM_PROFILE','INSTAGRAM_PROFILE','profile','profile_visits'],['OUTCOME_LEADS','LEAD_GENERATION','ON_AD','leads','cpl'],['OUTCOME_ENGAGEMENT','CONVERSATIONS','WHATSAPP','messages','cost_per_conversation'],['OUTCOME_SALES','OFFSITE_CONVERSIONS','WEBSITE','sales','roas'],['OUTCOME_TRAFFIC','LANDING_PAGE_VIEWS','WEBSITE','traffic','landing_page_views'],['OUTCOME_AWARENESS','REACH','','awareness','frequency'],['OUTCOME_ENGAGEMENT','POST_ENGAGEMENT','','engagement','cost_per_engagement'],['OUTCOME_ENGAGEMENT','THRUPLAY','','video','cost_per_video_view'],['OUTCOME_APP_PROMOTION','APP_INSTALLS','','apps','cost_per_install'],['OUTCOME_SALES','VALUE','WHATSAPP','sales','roas']]){
  const profile=campaignProfile([campaign(objective,goal,destination)],[],'1');assert.equal(profile.type,type);assert.ok(profile.cards.includes(metric));
 }
 assert.equal(campaignProfile([{id:'1',name:'VENDA WHATSAPP LEADS'}],[],'1').type,'unknown');
 const mixed=campaignProfile([campaign('OUTCOME_LEADS'),{...campaign('OUTCOME_SALES'),id:'2'}]);assert.equal(mixed.type,'mixed');assert.equal(mixed.primary,null);
 assert.equal(campaignProfile([campaign('OUTCOME_LEADS'),{...campaign('OUTCOME_SALES'),id:'2'}],[],'2').type,'sales');
});
test('costs, return and aliases are computed once; no denominator and unavailable reach display as missing',()=>{
 const metrics=metaRowMetrics({impressions:'1000',reach:'500',inline_link_clicks:'10',spend:'100',actions:[{action_type:'omni_purchase',value:'2'},{action_type:'purchase',value:'2'},{action_type:'onsite_conversion.messaging_conversation_started_7d',value:'5'}],action_values:[{action_type:'omni_purchase',value:'400'}]});
 assert.equal(metrics.purchases,2);assert.equal(metrics.roas,4);assert.equal(metrics.cost_per_purchase,50);assert.equal(metrics.cost_per_conversation,20);assert.equal(metrics.frequency,2);
 const empty=metaRowMetrics({spend:10});assert.equal(empty.cpl,null);assert.equal(empty.reach,null);
 assert.equal(campaignMetricCards(campaignProfile([]),empty).find(([key])=>key==='cpl')[2],'—');
 const fallback=aggregateMetaRows([metrics,metrics]);assert.equal(fallback.reach,null);assert.equal(fallback.purchases,4);assert.equal(fallback.purchase_value,800);assert.equal(fallback.roas,4);
});
test('best ad follows the selected campaign goal instead of favoring sales for every campaign',()=>{
 const ads=[{id:1,spend:100,conversations:4,purchases:20},{id:2,spend:40,conversations:10,purchases:0}];assert.equal(rankCampaignAds(ads,campaignProfile([campaign('MESSAGES')],[],'1'))[0].id,2);
});
test('metric preferences are isolated by account, campaign and recognized type; report text is escaped',()=>{
 const accounts=[{id:'act_1',name:'<script>bad</script>',currency:'BRL',business:{name:'Own BM'}}],base={campaigns:[campaign('MESSAGES')],accounts,selected:'act_1',selectedCampaign:'1',start:'2026-11-01',end:'2026-11-02',getPreference:()=>null,escapeHtml:value=>String(value??'').replaceAll('<','&lt;').replaceAll('>','&gt;'),icon:()=>''};
 const report={totals:metaRowMetrics({}),daily:[],ads:[],leads:[],best_ad:null};const first=metaReportMarkup({...base,report});assert.match(first.preferenceKey,/act_1:1:messages/);assert.ok(first.html.includes('Custo por conversa'));assert.ok(!first.html.includes('<script>'));assert.ok(!first.visible.includes('cpl'));
 const next=metaReportMarkup({...base,campaigns:[campaign('OUTCOME_SALES')],report});assert.notEqual(first.preferenceKey,next.preferenceKey);assert.ok(next.visible.includes('roas'));
});

test('Instagram profile visits use the official field and never substitute link clicks',()=>{const value=metaRowMetrics({spend:50,inline_link_clicks:100,instagram_profile_visits:'25',instagram_profile_follow:'4'});assert.equal(value.profile_visits,25);assert.equal(value.cost_per_profile_visit,2);assert.equal(value.profile_follows,4);assert.equal(metaRowMetrics({inline_link_clicks:100}).profile_visits,null);});

test('unsupported profile columns keep the report usable and leave profile results unavailable',async()=>{
 const {metaAdsInsights}=await import('../src/integrations.js');const previous=globalThis.fetch;let fallbacks=0;
 globalThis.fetch=async url=>{const u=new URL(url);if(u.pathname.endsWith('/campaigns'))return Response.json({data:[{id:'profile-fixture',objective:'OUTCOME_TRAFFIC',adsets:{data:[{optimization_goal:'VISIT_INSTAGRAM_PROFILE',destination_type:'INSTAGRAM_PROFILE'}]}}]});if(u.searchParams.get('fields').includes('instagram_profile_visits')){fallbacks++;return Response.json({error:{code:100,message:'Invalid field instagram_profile_visits'}},{status:400});}return Response.json({data:[{impressions:'100',spend:'10',inline_link_clicks:'20'}]});};
 try{const report=await metaAdsInsights(1,'77','2026-11-01','2026-11-02','profile-fixture',{config:{accessToken:'fixture-profile-only',apiVersion:'v26.0',selectedBusinessId:'',adSnapshots:[]},detached:true,leads:[]});assert.equal(fallbacks,3);assert.equal(report.campaign_profile.type,'profile');assert.equal(report.totals.profile_visits,null);assert.equal(report.totals.link_clicks,20);}finally{globalThis.fetch=previous;}
});
