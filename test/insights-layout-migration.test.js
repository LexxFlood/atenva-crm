import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeInsightsLayout} from '../public/assets/insights-layout-model.js';

const definitions=[{id:'qualification-lead',name:'Lead',kind:'metric',span:15},{id:'funnel-chart',name:'Funil de vendas',kind:'funnel',span:60},{id:'loss-reasons',name:'Motivos de perda',kind:'distribution',span:30},{id:'revenue-summary',name:'Receita',kind:'mixed',span:30,optional:true}];

test('new compact chart defaults use catalog order and sizes without replacing explicit saved dimensions',()=>{
 const blocks=[{id:'metric',kind:'metric',span:15,defaultOrder:0},{id:'funnel-chart',kind:'funnel',span:30,height:430,defaultOrder:1},{id:'old-next',kind:'time',span:30,defaultOrder:3},{id:'monthly',kind:'time',span:30,height:430,defaultOrder:2}];
 const fresh=normalizeInsightsLayout({},blocks);assert.deepEqual(fresh.order,['metric','funnel-chart','monthly','old-next']);assert.equal(fresh.blocks['funnel-chart'].height,430);assert.equal(fresh.blocks['funnel-chart'].span,30);
 const saved=normalizeInsightsLayout({version:4,order:['monthly','funnel-chart'],blocks:{'funnel-chart':{span:60,height:0}}},blocks);assert.equal(saved.blocks['funnel-chart'].span,60);assert.equal(saved.blocks['funnel-chart'].height,0);assert.deepEqual(saved.order.slice(0,2),['monthly','funnel-chart']);
});

test('recognizes untouched old full-width funnel defaults while preserving real custom sizes, titles, order or positions',()=>{
 const blocks=[{id:'qualification-lead',kind:'metric',span:15,defaultOrder:0},{id:'funnel-chart',kind:'funnel',span:30,height:430,defaultOrder:1},{id:'loss-reasons',kind:'distribution',span:30,defaultOrder:2}],raw={version:3,order:['win-rate','funnel-chart','qualification-lead','loss-reasons'],blocks:{'win-rate':{span:60,height:990},'funnel-chart':{span:60,height:0,title:'',subtitle:'',presentation:'default'},'loss-reasons':{span:20,height:300,title:'Perdas'}}};
 const migrated=normalizeInsightsLayout(raw,blocks);assert.equal(migrated.blocks['funnel-chart'].span,30);assert.equal(migrated.blocks['funnel-chart'].height,430);assert.deepEqual(migrated.order,['qualification-lead','funnel-chart','loss-reasons']);assert.equal(migrated.blocks['loss-reasons'].title,'Perdas');assert.equal(migrated.blocks['loss-reasons'].height,300);
 for(const graph of [{span:40,height:0},{span:60,height:500},{span:60,height:0,title:'Meu funil'},{span:60,height:0,presentation:'table'},{span:60,height:0,x:0,y:100}]){const next=normalizeInsightsLayout({...raw,blocks:{...raw.blocks,'funnel-chart':graph}},blocks);assert.equal(next.blocks['funnel-chart'].span,graph.span);assert.equal(next.blocks['funnel-chart'].height,graph.height);assert.equal(next.order[0],'funnel-chart');}
 const customOrder=normalizeInsightsLayout({...raw,order:['loss-reasons','win-rate','funnel-chart','qualification-lead']},blocks);assert.equal(customOrder.blocks['funnel-chart'].span,60);assert.equal(customOrder.blocks['funnel-chart'].height,0);assert.equal(customOrder.order[0],'loss-reasons');
});

test('merges old rate and diagram visibility without inheriting the giant rate size or resetting other preferences',()=>{
 const raw={version:3,order:['win-rate','loss-reasons','funnel-chart','qualification-lead'],blocks:{'win-rate':{hidden:false,height:980,span:60},'funnel-chart':{hidden:true,height:380,span:40,presentation:'table',title:'Meu funil'},'loss-reasons':{hidden:true,height:320,span:20,title:'Por que perdemos',presentation:'pie'},'qualification-lead':{height:150,span:15}}};
 const next=normalizeInsightsLayout(raw,definitions);
 assert.equal(next.version,4);assert.deepEqual(next.order,['funnel-chart','loss-reasons','qualification-lead','revenue-summary']);assert.ok(!('win-rate' in next.blocks));
 assert.deepEqual(next.blocks['funnel-chart'],{span:40,height:380,hidden:false,title:'Meu funil',subtitle:'',presentation:'default'});
 assert.equal(next.blocks['loss-reasons'].presentation,'pie');assert.equal(next.blocks['loss-reasons'].title,'Por que perdemos');assert.equal(next.blocks['loss-reasons'].hidden,true);assert.equal(next.blocks['revenue-summary'].hidden,true);
});

test('keeps a deliberately hidden combined funnel hidden and preserves its selected format on reload',()=>{
 const old=normalizeInsightsLayout({version:3,blocks:{'win-rate':{hidden:true},'funnel-chart':{hidden:true,presentation:'table'}}},definitions);assert.equal(old.blocks['funnel-chart'].hidden,true);
 const current=normalizeInsightsLayout({...old,blocks:{...old.blocks,'funnel-chart':{...old.blocks['funnel-chart'],presentation:'table',hidden:true,x:0,y:180}}},definitions);
 assert.equal(current.blocks['funnel-chart'].hidden,true);assert.equal(current.blocks['funnel-chart'].presentation,'table');assert.equal(current.blocks['funnel-chart'].y,180);
});

test('legacy indexed layouts follow original IDs after removing the standalone rate',()=>{
 const next=normalizeInsightsLayout({version:2,blocks:{0:{height:900,hidden:true},1:{span:30,height:400,hidden:false},2:{span:15,height:180,title:'Entrada'},6:{span:30,height:280,presentation:'pie'}}},definitions);
 assert.equal(next.blocks['funnel-chart'].height,400);assert.equal(next.blocks['funnel-chart'].hidden,false);assert.equal(next.blocks['qualification-lead'].title,'Entrada');assert.equal(next.blocks['loss-reasons'].presentation,'pie');
});

test('validates complete canvas coordinates independently from existing sizes and visibility',()=>{
 const valid=normalizeInsightsLayout({version:4,blocks:{'funnel-chart':{span:30,height:360,x:30,y:20000}}},definitions);assert.equal(valid.blocks['funnel-chart'].x,30);assert.equal(valid.blocks['funnel-chart'].y,20000);
 for(const coordinates of [{x:31,y:0},{x:0,y:20001},{x:-1,y:0},{x:1.5,y:0},{x:0},{y:8}]){const next=normalizeInsightsLayout({version:4,blocks:{'funnel-chart':{span:30,height:360,...coordinates}}},definitions).blocks['funnel-chart'];assert.equal(next.height,360);assert.ok(!('x' in next));assert.ok(!('y' in next));}
});
