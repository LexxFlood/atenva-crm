import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createIntegrationsWorkspace} from '../public/assets/integrations-workspace.js';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const section=app.slice(app.indexOf('let integrationsWorkspace='),app.indexOf('function qualificationPlaybook(')).replace("const loadIntegrationsCode=()=>import('./assets/integrations-workspace.js');",'const loadIntegrationsCode=mockLoad;');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function loader(){
 const code=deferred(),calls=[],renders=[],state={view:'meta',user:{id:1,companyId:1,role:'manager',permissions:{}}};let dependencies,loads=0;
 const context={state,csrfToken:'session-a',navigationToken:1,api:(path,options)=>{calls.push({path,options});return Promise.resolve({meta:{connected:false}});},scopedPreference:key=>`${key}:${state.user?.companyId}:${state.user?.id}`,mockLoad:()=>{loads++;return context.nextLoad?context.nextLoad():code.promise;},escapeHtml:String,icon:()=>'',relativeTime:String};
 for(const name of ['bindViewLinks','navigate','toast','openModal','closeModals','loadHealth','openMetaTutorial','openGuidedSetup'])context[name]=()=>{};
 runInNewContext(section+';this.renderMeta=renderMeta;this.renderChannels=renderChannels;this.load=loadIntegrationsWorkspace;',context);
 const finish=()=>code.resolve({createIntegrationsWorkspace:options=>{dependencies=options;return {renderMeta:options=>renders.push({view:'meta',options}),renderChannels:options=>renders.push({view:'meta-ads',options})};}});
 return {context,state,calls,renders,code,finish,get loads(){return loads;},get dependencies(){return dependencies;}};
}

test('the integration loader shares one import and starts the existing local summary read before code is available',async()=>{
 const subject=loader(),rendering=subject.context.renderMeta({expanded:'meta'});assert.equal(subject.loads,1);assert.equal(subject.calls.length,1);assert.equal(subject.calls[0].path,'/api/integrations/status');assert.equal(subject.calls[0].options.timeoutMs,5000);assert.equal(subject.calls[0].options.suppressSessionExpiry,true);
 const loading=subject.context.load();subject.finish();await rendering;await loading;assert.equal(subject.loads,1);assert.equal(subject.renders.length,1);assert.equal(subject.renders[0].options.expanded,'meta');assert.ok((await subject.renders[0].options.summaryRead).value);
 subject.context.navigationToken=4;assert.equal(subject.dependencies.getNavigationToken(),4);assert.equal(subject.dependencies.state,subject.state);
});

test('late code cannot render after a user, company, permission, session or navigation change',async()=>{
 for(const change of [s=>s.state.user.id++,s=>s.state.user.companyId++,s=>s.state.user.permissions={'deals.edit':false},s=>s.context.csrfToken='session-b',s=>s.context.navigationToken++,s=>s.state.view='contacts']){
  const subject=loader(),pending=subject.context.renderMeta();change(subject);subject.finish();await pending;assert.equal(subject.renders.length,0);
 }
 const channels=loader();channels.state.view='meta-ads';const pending=channels.context.renderChannels();channels.state.user.companyId++;channels.finish();await pending;assert.equal(channels.renders.length,0);assert.deepEqual(channels.calls.map(call=>call.path),['/api/meta/ads/accounts']);
});

test('only the first real Channels render starts its original account read while code loads',async()=>{
 const subject=loader();subject.state.view='meta-ads';const first=subject.context.renderChannels();assert.deepEqual(subject.calls.map(call=>call.path),['/api/meta/ads/accounts']);subject.finish();await first;assert.ok((await subject.renders[0].options.accountsRead).value);
 await subject.context.renderChannels();assert.equal(subject.calls.length,1);assert.equal(subject.renders[1].options.accountsRead,null,'an existing instance may retain its Google tab and must not start another Meta request');
 const warm=loader();const warming=warm.context.load();warm.finish();await warming;assert.equal(warm.calls.length,0,'public code warming never starts provider requests');
});

test('a failed code import is retryable and an early status failure never becomes an unhandled rejection',async()=>{
 const subject=loader();subject.context.api=()=>Promise.reject(Error('Status indisponível'));const first=subject.context.renderMeta();subject.code.reject(Error('Chunk indisponível'));await assert.rejects(first,/Chunk indisponível/);
 subject.context.nextLoad=()=>Promise.resolve({createIntegrationsWorkspace:()=>({renderMeta:async options=>{assert.match((await options.summaryRead).error.message,/Status indisponível/);}})});
 await subject.context.renderMeta();assert.equal(subject.loads,2);
});

function channelDocument(){
 const meta={innerHTML:'',isConnected:true,setAttribute(){},removeAttribute(){},querySelector:()=>null},google={...meta},buttons=['meta','google'].map(provider=>({dataset:{channelProvider:provider},setAttribute(){},focus(){}})),panels={meta:{hidden:false},google:{hidden:true}};
 const root={innerHTML:'',isConnected:true,querySelectorAll:()=>buttons,querySelector:selector=>selector==='#channel-panel-meta'?panels.meta:selector==='#channel-panel-google'?panels.google:selector==='#channels-meta-content'?meta:selector==='#channels-google-content'?google:null};
 return {root,meta,google,buttons,document:{querySelector:selector=>selector==='#view-meta-ads'?root:selector==='#channels-meta-content'?meta:selector==='#channels-google-content'?google:null}};
}

test('the extracted channel factory preserves independent provider tabs and their empty/error states',async()=>{
 const previous=globalThis.document,dom=channelDocument(),calls=[],state={view:'meta-ads',user:{id:1,companyId:1,role:'manager',permissions:{}}};globalThis.document=dom.document;
 const workspace=createIntegrationsWorkspace({state,api:async path=>{calls.push(path);if(path==='/api/meta/ads/accounts')return [];if(path==='/api/integrations/google-ads/status')return {connected:false,accounts:[]};throw Error(path);},escapeHtml:String,icon:()=>'',relativeTime:String,scopedPreference:key=>`${key}:1:1`,getNavigationToken:()=>1,bindViewLinks(){},navigate(){},toast(){},openModal(){},closeModals(){},loadHealth(){},openMetaTutorial(){},openGuidedSetup(){}});
 try{await workspace.renderChannels();assert.match(dom.meta.innerHTML,/Nenhuma conta de anúncio conectada/);assert.deepEqual(calls,['/api/meta/ads/accounts']);await dom.buttons[1].onclick();assert.match(dom.google.innerHTML,/Conecte o Google Ads/);assert.deepEqual(calls,['/api/meta/ads/accounts','/api/integrations/google-ads/status']);assert.equal(dom.root.querySelector('#channel-panel-google').hidden,false);await workspace.renderChannels();assert.equal(dom.root.querySelector('#channel-panel-google').hidden,false);assert.equal(calls.filter(path=>path==='/api/meta/ads/accounts').length,1,'returning to the retained Google tab must not query Meta again');workspace.reset();}
 finally{globalThis.document=previous;}
});

test('completed and failed account handoffs reuse the report cache without repeating provider reads',async()=>{
 const previous=globalThis.document;
 try{for(const result of [{value:[]},{error:Error('Falha de contas')}]){
  const dom=channelDocument();globalThis.document=dom.document;let reads=0;
  const workspace=createIntegrationsWorkspace({state:{view:'meta-ads',user:{id:1,companyId:1}},api:async()=>{reads++;return [];},escapeHtml:String,icon:()=>'',relativeTime:String,scopedPreference:key=>`${key}:1:1`,getNavigationToken:()=>1,bindViewLinks(){},navigate(){},toast(){},openModal(){},closeModals(){},loadHealth(){},openMetaTutorial(){},openGuidedSetup(){}});
  await workspace.renderChannels({accountsRead:Promise.resolve(result)});assert.equal(reads,0);assert.match(dom.meta.innerHTML,result.error?/Falha de contas/:/Nenhuma conta de anúncio conectada/);
  if(!result.error){await workspace.renderChannels();assert.equal(reads,0,'a successful handed-off read retains the existing report TTL');}workspace.reset();
 }}finally{globalThis.document=previous;}
});
