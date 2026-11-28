import test from 'node:test';import assert from 'node:assert/strict';
import {restoredWorkspaceView,workspaceRoutes} from '../public/assets/workspace-navigation.js';
import {funnelStageShape} from '../public/assets/funnel-shape.js';
test('refresh restores the URL view before a saved preference and accepts only known views',()=>{
 assert.equal(restoredWorkspaceView('#insights','overview'),'qualification');assert.equal(restoredWorkspaceView('#conversas','tasks'),'inbox');assert.equal(restoredWorkspaceView('','tasks'),'tasks');assert.equal(restoredWorkspaceView('#unknown','bogus'),'overview');assert.equal(restoredWorkspaceView('#%','pipeline'),'pipeline');for(const [view,route] of Object.entries(workspaceRoutes))assert.equal(restoredWorkspaceView('#'+route,'',true,{canPlatform:true,hasCompany:true}),view);
});
test('administration cannot be restored without an administrative role',()=>{
 assert.equal(restoredWorkspaceView('#administracao','administration',false),'overview');assert.equal(restoredWorkspaceView('#administracao','overview',true),'administration');
});
test('the platform route requires explicit global authority and a neutral portal cannot restore tenant pages',()=>{
 assert.equal(restoredWorkspaceView('#administracao-atenva','',true,{canPlatform:false,hasCompany:true}),'overview');assert.equal(restoredWorkspaceView('#funis','administration',false,{canPlatform:true,hasCompany:false}),'platform-administration');
});
test('funnel shape narrows strictly by stage order including zero-count stages',()=>{
 const stages=Array.from({length:5},(_,i)=>funnelStageShape(i,5));assert.equal(stages[0].width,100);assert.equal(stages[4].width,72);for(let i=1;i<stages.length;i++){assert.ok(stages[i].width<stages[i-1].width);assert.ok(stages[i].mobileWidth<stages[i-1].mobileWidth);}assert.equal(funnelStageShape(0,1).width,100);assert.equal(stages[0].text,'#10271a');assert.equal(stages[4].text,'#ffffff');
});

