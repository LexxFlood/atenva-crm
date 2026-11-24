import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeFunnelLayout} from '../public/assets/insights-layout.js';
import {resolveBlockLayout,resizeBlockRect,blocksIntersect} from '../public/assets/block-layout-geometry.js';

const definitions=[{id:'funnel-chart',kind:'funnel',span:30,height:0},{id:'monthly',kind:'time',span:30,height:430}];
test('the native funnel starts at automatic height while other report defaults stay unchanged',()=>{
 const next=normalizeFunnelLayout({},definitions);assert.equal(next.blocks['funnel-chart'].height,0);assert.equal(next.blocks.monthly.height,430);assert.equal(next.funnelSizing,1);
});
test('legacy native 430px migrates to auto without changing width, coordinates, title, visibility, order or other cards',()=>{
 const raw={version:4,order:['monthly','funnel-chart'],blocks:{'funnel-chart':{height:430,span:40,x:10,y:120,title:'Meu funil',subtitle:'Minha descrição',hidden:false,presentation:'default'},monthly:{height:300,span:20,x:0,y:120,title:'Vendas',presentation:'line'}}};
 const next=normalizeFunnelLayout(raw,definitions);assert.deepEqual(next.order,raw.order);assert.deepEqual(next.blocks['funnel-chart'],{...raw.blocks['funnel-chart'],height:0});assert.equal(next.blocks.monthly.height,300);assert.equal(next.blocks.monthly.title,'Vendas');assert.equal(raw.blocks['funnel-chart'].height,430,'Normalization never mutates stored input');
});
test('custom heights and alternate formats retain their geometry; a new explicit 430px resize survives reload',()=>{
 for(const height of [220,500,800])assert.equal(normalizeFunnelLayout({version:4,blocks:{'funnel-chart':{height}}},definitions).blocks['funnel-chart'].height,height);
 for(const presentation of ['table','bars'])assert.equal(normalizeFunnelLayout({version:4,blocks:{'funnel-chart':{height:430,presentation}}},definitions).blocks['funnel-chart'].height,430);
 const next=normalizeFunnelLayout({version:4,funnelSizing:1,blocks:{'funnel-chart':{height:430,span:50}}},definitions);assert.equal(next.blocks['funnel-chart'].height,430);assert.equal(normalizeFunnelLayout(next,definitions).blocks['funnel-chart'].height,430);
});
test('natural auto height above 1000 reserves its complete canvas space; explicit sizes and resize stay capped',()=>{
 const items=resolveBlockLayout([{id:'funnel',span:60,height:1740,autoHeight:true,autoPosition:true},{id:'next',span:60,height:220,autoPosition:true}]);
 assert.equal(items[0].height,1740);assert.equal(items[1].y,1756);assert.equal(blocksIntersect(items[0],items[1]),false);
 assert.equal(resolveBlockLayout([{id:'manual',span:60,height:1740}])[0].height,1000);
 for(const direction of ['n','ne','e','se','s','sw','w','nw']){const next=resizeBlockRect(items[0],direction,20,20,10);assert.ok(next.height<=1000);assert.equal(next.autoHeight,false);}
 assert.equal(resolveBlockLayout([{id:'invalid',span:60,height:Infinity,autoHeight:true}])[0].height,220);
});
