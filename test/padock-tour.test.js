import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createContext,runInContext} from 'node:vm';
import {padockTour,companyProductTour} from '../public/assets/padock-tour.js';
import {systemTourSteps,productTourVersion} from '../public/assets/product-tour.js';
import {workspaceRoutes} from '../public/assets/workspace-navigation.js';
import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
test('Padock onboarding uses available workspaces and leaves shared onboarding untouched',()=>{
 const shared={version:productTourVersion,steps:systemTourSteps};assert.equal(companyProductTour('other-company',shared),shared);assert.equal(companyProductTour('padock-camiseteria',shared),padockTour);assert.notEqual(padockTour.version,shared.version);
 const removed=new Set(['meta-ads','email','pipeline','qualification','forms','automations','tasks','contacts']);
 for(const step of padockTour.steps){assert.ok(Object.hasOwn(workspaceRoutes,step.view));assert.ok(!removed.has(step.view),step.view);assert.ok(step.selector);}
});
test('guided tour traverses Padock screens, saves scoped progress and resumes independently',async()=>{
 const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),source=app.slice(app.indexOf('let systemTourIndex='),app.indexOf("let activeInviteToken = '';"));
 const storage=new Map(),elements=new Map();
 const node=()=>({hidden:true,textContent:'',style:{},disabled:false,offsetWidth:390,offsetHeight:260,classList:{add(){},remove(){}},addEventListener(){},removeEventListener(){},getBoundingClientRect:()=>({left:100,top:160,right:1000,bottom:400}),scrollIntoView(){}});
 const state={user:{companySlug:'padock-camiseteria',companyId:7,id:3,role:'admin',companyRole:'owner'},view:'overview'},views=[];
 const context=createContext({canAccessAgentKnowledge,isAgentKnowledgeView,state,companyProductTour,systemTourSteps,productTourVersion,document:{documentElement:{clientWidth:1440,clientHeight:900},querySelector:s=>{if(!elements.has(s))elements.set(s,node());return elements.get(s);},querySelectorAll:()=>[]},scopedPreference:key=>`${state.user.companyId}:${state.user.id}:${key}`,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},requestAnimationFrame:cb=>cb(),matchMedia:()=>({matches:false}),addEventListener(){},toast(){},navigate:async view=>{views.push(view);state.view=view;}});
 runInContext(source,context);
 for(let i=0;i<padockTour.steps.length;i++){
  await runInContext(`systemTourIndex=${i};renderSystemTour()`,context);assert.equal(state.view,padockTour.steps[i].view);assert.equal(elements.get('#product-tour-count').textContent,`PASSO ${i+1} DE ${padockTour.steps.length}`);
 }
 runInContext('stopSystemTour(true)',context);assert.equal(elements.get('#product-tour').hidden,true);assert.equal(storage.get(`7:3:product-tour:${padockTour.version}:complete`),'1');assert.ok(![...storage.keys()].some(k=>k.includes(productTourVersion)));
 state.user={...state.user,companySlug:'other-company',companyId:1};runInContext('startSystemTour()',context);await new Promise(resolve=>setImmediate(resolve));assert.equal(elements.get('#product-tour-title').textContent,systemTourSteps[0].title);assert.ok(views.every(v=>Object.hasOwn(workspaceRoutes,v)));
});
