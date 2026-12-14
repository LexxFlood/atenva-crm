import test from 'node:test';
import assert from 'node:assert/strict';
import {revenueSettingsPayload} from '../public/assets/revenue-settings-controller.js';
import {revenueSettingsMarkup} from '../public/assets/revenue-settings-ui.js';
import {readFileSync} from 'node:fs';

test('the combined tracking form keeps all provider, attribution, stage, privacy and external-integration capabilities',()=>{
 const config={revision:7,attribution_model:'first_touch',retention_days:180,legal_basis:'consent',purpose:'Medição',stages:[{id:3,pipeline_name:'Vendas',name:'Proposta'}],stage_events:{3:'proposal'},meta:{enabled:false,has_token:true,event_map:{sale:'Purchase'}},google:{enabled:false,has_token:true,event_map:{}}};
 const html=revenueSettingsMarkup(config);for(const marker of ['name="attribution_model"','name="stage_3"','name="meta_enabled"','name="google_enabled"','name="retention_days"','name="legal_basis"','name="purpose"','data-create-integration','data-google-authorize','data-integration-list'])assert.ok(html.includes(marker),marker);
 const fields={retention_days:'180',attribution_model:'first_touch',legal_basis:'consent',purpose:'Medição',stage_3:'proposal',meta_access_token:'',meta_dataset_id:'dataset',meta_event_sale:'Purchase',google_account_id:'account',google_event_schedule:'schedule'};
 class Form{constructor(){return Object.entries(fields);}}
 const payload=revenueSettingsPayload({elements:{meta_enabled:{checked:false},google_enabled:{checked:true}}},config,Form);
 assert.equal(payload.revision,7);assert.deepEqual(payload.stage_events,{'3':'proposal'});assert.equal(payload.meta.enabled,false);assert.equal(payload.meta.access_token,'');assert.equal(payload.meta.dataset_id,'dataset');assert.equal(payload.google.enabled,true);assert.deepEqual(payload.google.event_map,{schedule:'schedule'});assert.equal(payload.retention_days,180);
});

test('account settings and global search expose one channel-attribution entry rather than a second revenue preference',()=>{
 const account=readFileSync(new URL('../public/assets/administration-workspace.js',import.meta.url),'utf8'),search=readFileSync(new URL('../public/assets/global-search-actions.js',import.meta.url),'utf8');
 assert.doesNotMatch(account,/id="company-revenue-preferences"/);assert.doesNotMatch(search,/'admin:revenue'/);assert.match(account,/canManageRevenue:.*revenue\.manage/);assert.match(search,/administration:channel-intelligence/);
});
