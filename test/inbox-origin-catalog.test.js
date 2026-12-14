import test from 'node:test';
import assert from 'node:assert/strict';
import {createOriginCatalog,originFilterOptions,inboxBusinessPill} from '../public/assets/inbox-business.js';
import {leadSourceOptions,temperatureOptions} from '../public/assets/deal-lead-fields.js';

test('origin filters include every active company catalog entry, including unused origins, in configured order',()=>{
 const sources=[{id:3,name:'Site sem conversas',is_active:1,position:3},{id:2,name:'Origem excluída',is_active:0,position:2},{id:1,name:'Google Ads',is_active:1,position:1}];
 const options=originFilterOptions(sources);assert.ok(options.includes('Site sem conversas'));assert.ok(options.includes('Google Ads'));assert.ok(options.indexOf('Google Ads')<options.indexOf('Site sem conversas'));assert.ok(!options.includes('Origem excluída'));
 assert.ok(originFilterOptions(sources,'2').includes('Origem excluída (excluída)'));
 assert.ok(leadSourceOptions(sources,2).includes('value="2" selected>Origem excluída (excluído)'));
 assert.ok(temperatureOptions(null).startsWith('<option value="">- Selecione -</option>'));
 assert.doesNotMatch(originFilterOptions([{id:5,name:'<img onerror="unsafe">',is_active:1}]),/<img/);
});

test('the catalog is cached per company/user scope and invalidation exposes newly configured origins immediately',async()=>{
 let clock=0,calls=0;const catalog=createOriginCatalog({maxAge:15000,now:()=>clock});let sources=[{id:1,name:'Empresa A',is_active:1}];const load=async()=>{calls++;return sources;};
 await catalog.read('company-a:user-1',load);await catalog.read('company-a:user-1',load);assert.equal(calls,1);assert.equal(catalog.isFresh('company-a:user-1'),true);
 await catalog.read('company-b:user-1',async()=>[{id:2,name:'Empresa B',is_active:1}]);assert.equal(catalog.peek('company-b:user-1')[0].name,'Empresa B');assert.equal(catalog.peek('company-a:user-1')[0].name,'Empresa A');assert.deepEqual(catalog.peek('company-c:user-1'),[]);
 sources=[...sources,{id:3,name:'Nova origem sem negócios',is_active:1}];catalog.invalidate('company-a:user-1');await catalog.read('company-a:user-1',load);assert.equal(calls,2);assert.equal(catalog.peek('company-a:user-1').length,2);
 clock=15001;assert.equal(catalog.isFresh('company-a:user-1'),false);await catalog.read('company-a:user-1',load);assert.equal(calls,3);
});

test('a response from before a settings change cannot overwrite the refreshed catalog',async()=>{
 const catalog=createOriginCatalog();let resolveOld;const old=catalog.read('company-a:user-1',()=>new Promise(resolve=>{resolveOld=resolve;})).catch(error=>error);await Promise.resolve();catalog.invalidate('company-a:user-1');await catalog.read('company-a:user-1',async()=>[{id:2,name:'Origem atual',is_active:1}]);resolveOld([{id:1,name:'Catálogo antigo',is_active:1}]);assert.equal((await old).staleRequest,true);assert.equal(catalog.peek('company-a:user-1')[0].name,'Origem atual');
});

test('overlapping catalog reads share a single request and intention buttons announce their current state',async()=>{
 const catalog=createOriginCatalog();let resolve,calls=0;const load=()=>{calls++;return new Promise(done=>{resolve=done;});};const first=catalog.read('company-a:user-1',load),second=catalog.read('company-a:user-1',load);assert.equal(first,second);await Promise.resolve();assert.equal(calls,1);resolve([]);await first;
 const markup=inboxBusinessPill({id:1,name:'Marina',business_deal_id:7,lead_temperature:'hot'});assert.match(markup,/aria-label="Intenção do negócio de Marina: Alta\. Alterar intenção"/);
});
