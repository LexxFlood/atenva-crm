import test from 'node:test';
import assert from 'node:assert/strict';
import {renderPresentation} from '../public/assets/chart-presentation.js';
import {nearestLineIndex} from '../public/assets/chart-hover.js';

const metadata=html=>JSON.parse(html.match(/data-line-chart="([^"]+)"/)[1].replace(/&(amp|quot|lt|gt|#39);/g,(_,entity)=>({amp:'&',quot:'"',lt:'<',gt:'>','#39':"'"}[entity])));

test('daily lookup preserves exact zero, unknown and peak values with civil dates and safely escaped labels',()=>{
 const html=renderPresentation({title:'Leads',series:[{label:'Novos <leads> "por dia"'}],rows:[{label:'2026-11-01',values:[0]},{label:'2026-11-02',values:[null]},{label:'2026-11-03',values:[26]}]},'line',{singleView:true});
 const data=metadata(html);assert.deepEqual(data.points.map(row=>row.values[0].text),['0','—','26']);assert.equal(data.points[0].label,'1 de novembro de 2026');assert.equal(data.points[0].values[0].label,'Novos <leads> "por dia"');assert.ok(Number.isFinite(data.points[0].values[0].y));assert.equal(data.points[1].values[0].y,null);assert.ok(data.points[2].values[0].y<data.points[0].values[0].y);
 assert.doesNotMatch(html,/<leads>|<details/);assert.match(html,/data-line-hit/);assert.match(html,/role="slider"/);assert.match(html,/aria-valuemax="2"/);
});

test('nearest-day lookup follows the displayed chart width and includes zero-value days and both edge days',()=>{
 const points=[{x:60},{x:360},{x:660}];
 assert.equal(nearestLineIndex(points,80,{left:20,width:720},720),0);
 assert.equal(nearestLineIndex(points,370,{left:20,width:720},720),1);
 assert.equal(nearestLineIndex(points,600,{left:20,width:720},720),2);
 assert.equal(nearestLineIndex(points,180,{left:0,width:360},720),1);
 assert.equal(nearestLineIndex(points,-100,{left:0,width:360},720),0);
 assert.equal(nearestLineIndex(points,900,{left:0,width:360},720),2);
 assert.equal(nearestLineIndex([{x:360}],5,{left:0,width:360},720),0);
 assert.equal(nearestLineIndex([] ,5,{left:0,width:360},720),-1);
 assert.equal(nearestLineIndex(points,5,{left:0,width:0},720),-1);
});
