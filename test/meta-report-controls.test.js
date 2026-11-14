import test from 'node:test';
import assert from 'node:assert/strict';
import {createReportReads,formatMetric} from '../public/assets/meta-report-controls.js';
import {metaReportMarkup} from '../public/assets/meta-report-view.js';
import {systemTourSteps} from '../public/assets/product-tour.js';

test('campaign reads reuse pending/results, expire, retry errors and isolate company/user scopes',async()=>{
 let time=0,calls=0,resolve;const read=createReportReads({ttl:20,now:()=>time});
 const loader=()=>{calls++;return new Promise(done=>resolve=done);};
 const first=read('company-a:user-a','/report?campaign=1',loader),second=read('company-a:user-a','/report?campaign=1',loader);
 assert.equal(first,second);await Promise.resolve();assert.equal(calls,1);resolve({spend:10});await first;
 assert.deepEqual(await read('company-a:user-a','/report?campaign=1',()=>{throw Error('cached');}),{spend:10});
 assert.equal(await read('company-b:user-a','/report?campaign=1',()=>20),20);
 assert.equal(await read('company-b:user-b','/report?campaign=1',()=>30),30);
 time=21;assert.equal(await read('company-b:user-b','/report?campaign=1',()=>40),40);
 await assert.rejects(read('company-b:user-b','/report?campaign=2',()=>{throw Error('offline');}),/offline/);
 assert.equal(await read('company-b:user-b','/report?campaign=2',()=>50),50);
});
test('metric cards preserve the saved drag order, exact numeric targets and missing values',()=>{
 const data={report:{totals:{spend:1234.5,reach:null,conversations:217},daily:[],ads:[],leads:[],campaign_profile:{type:'messages',label:'Mensagens',cards:['spend','conversations'],funnel:[]}},campaigns:[],accounts:[{id:'act_1',name:'Own account',currency:'BRL'}],selected:'act_1',selectedCampaign:'1',start:'2026-11-01',end:'2026-11-02',getPreference:()=>JSON.stringify(['conversations','spend','reach','conversations','bad']),escapeHtml:value=>String(value??'').replaceAll('"','&quot;'),icon:name=>`<svg data-icon="${name}"></svg>`};
 const result=metaReportMarkup(data);
 assert.deepEqual(result.visible,['conversations','spend','reach']);
 assert.ok(result.html.indexOf('data-metric-card="conversations"')<result.html.indexOf('data-metric-card="spend"'));
 assert.match(result.html,/data-metric-value="1234.5"/);assert.match(result.html,/data-metric-drag/);assert.match(result.html,/data-icon="message"/);
 assert.match(result.html,/Alcance: —/);assert.equal(formatMetric(null,'reach'),'—');assert.equal(formatMetric(217,'conversations'),'217');assert.match(formatMetric(1234.5,'spend'),/1\.234,50/);
});
test('the customer journey covers setup, daily work and campaign-specific analysis without required writes',()=>{
 assert.equal(systemTourSteps[0].view,'overview');assert.equal(systemTourSteps[1].view,'meta');
 for(const view of ['inbox','contacts','pipeline','tasks','email','forms','meta-ads','knowledge','agent'])assert.ok(systemTourSteps.some(step=>step.view===view),view);
 assert.ok(systemTourSteps.every(step=>step.title&&step.text&&step.instruction&&step.selector&&!step.required));
 assert.ok(systemTourSteps.some(step=>step.text.includes('Arraste os cards')));
 assert.ok(systemTourSteps.some(step=>step.text.includes('objetivo e à otimização')));
});
