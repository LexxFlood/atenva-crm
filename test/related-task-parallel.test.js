import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {openRelatedTaskPanel} from '../public/assets/related-tasks.js';
import {defaultTaskTypes} from '../public/assets/task-policy.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const catalog=source.split('\n').find(line=>line.startsWith('async function ensureTaskTypes()'));
const action=source.slice(source.indexOf('async function openContextTasks('),source.indexOf('\nasync function openTaskModal(',source.indexOf('async function openContextTasks(')));
const deferred=()=>{let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const task={id:41,deal_id:17,title:'Atividade vinculada',type:'custom',source:'internal',status:'pending',assigned_name:'Atendente',deal_title:'Negócio exato',due_at:null};
const types=[{id:'custom',name:'Ligação personalizada',icon:'phone',color:'#112233'}];

function host(){
 let html='',owner='',buttons=[],error={textContent:''};const writes=[];
 const node={isConnected:true,writes,get innerHTML(){return html;},set innerHTML(value){html=String(value);writes.push(html);owner=html.match(/data-related-owner="([^"]+)"/)?.[1]||'';buttons=[...html.matchAll(/<button\b([^>]*)>/g)].map(([,attributes])=>{const dataset=Object.fromEntries([...attributes.matchAll(/data-([\w-]+)(?:="([^"]*)")?/g)].map(([,key,value])=>[key.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase()),value||'']));return {dataset,disabled:false,listeners:[],hasAttribute:name=>attributes.includes(name),addEventListener(_event,fn){this.listeners.push(fn);},click(){this.onclick?.();for(const fn of this.listeners)fn();}};});error={textContent:''};},querySelector(selector){if(selector==='[data-related-owner]')return owner?{dataset:{relatedOwner:owner}}:null;if(selector==='[data-related-error]')return error;return this.querySelectorAll(selector)[0]||null;},querySelectorAll(selector){if(selector==='button')return buttons;const names=selector.split(',').map(part=>part.trim().match(/^\[([^\]]+)\]$/)?.[1]).filter(Boolean);return buttons.filter(button=>names.some(name=>button.hasAttribute(name)));}};
 return node;
}
function fixture(){
 const panel=host(),modal={hidden:true},reads=[],context={scope:'company1:user3',csrfToken:'session-one',state:{view:'pipeline'},taskCatalog:{scope:'',items:defaultTaskTypes,at:0,pending:null},defaultTaskTypes,Date,Promise,openRelatedTaskPanel,
  scopedPreference:()=>context.scope,companyRequestHeaders:()=>({'X-Atenva-Company':context.scope}),document:{querySelector:selector=>selector==='#detail-modal-content'?panel:modal},closeModals:()=>{modal.hidden=true;},openModal:()=>{modal.hidden=false;},contactDisplayName:c=>c.name,openTaskModal:()=>{},refreshTaskSurfaces:async()=>{},scheduleTaskPaint:()=>{},
  api:(path,options={})=>{const pending=deferred();reads.push({path,options,pending});return pending.promise;}};
 const open=runInNewContext(catalog+'\n'+action+'\nopenContextTasks',context);
 const pendingReads=()=>({catalog:reads.filter(read=>read.path==='/api/task-types?include_inactive=1'),tasks:reads.filter(read=>read.path.startsWith('/api/tasks?'))});
 return {context,panel,modal,reads,open,pendingReads};
}

test('the real context handler starts task and catalog reads together and waits for both',async()=>{
 for(const catalogFirst of [false,true]){
  const f=fixture(),pending=f.open({deal:{id:17,title:'Negócio exato'}});await tick();const reads=f.pendingReads();
  assert.equal(reads.catalog.length,1);assert.equal(reads.tasks.length,1,'Task data starts before catalog completion');
  assert.equal(new URL('http://local'+reads.tasks[0].path).searchParams.get('deal_id'),'17');
  assert.equal(reads.tasks[0].options.headers['X-Atenva-Company'],'company1:user3');assert.equal(reads.tasks[0].options.headers['X-CSRF-Token'],'session-one');
  if(catalogFirst)reads.catalog[0].pending.resolve(types);else reads.tasks[0].pending.resolve([task]);await tick();
  assert.match(f.panel.innerHTML,/Carregando atividades/);assert.doesNotMatch(f.panel.innerHTML,/Nenhuma tarefa/);
  if(catalogFirst)reads.tasks[0].pending.resolve([task]);else reads.catalog[0].pending.resolve(types);await pending;
  assert.match(f.panel.innerHTML,/Atividade vinculada/);assert.match(f.panel.innerHTML,/color:#112233/);assert.doesNotMatch(f.panel.innerHTML,/Carregando atividades/);
 }
});

test('catalog and task failures expose retry and retry starts fresh scoped reads',async()=>{
 for(const failed of ['catalog','tasks']){
  const f=fixture(),pending=f.open({conversation:{id:23,name:'Contato exato'}});await tick();const first=f.pendingReads();first[failed][0].pending.reject(new Error('Conexão indisponível'));
  await pending;assert.match(f.panel.innerHTML,/Conexão indisponível/);assert.doesNotMatch(f.panel.innerHTML,/Nenhuma tarefa/);
  first[failed==='catalog'?'tasks':'catalog'][0].pending.resolve(failed==='catalog'?[]:types);await tick();
  // A failed catalog is retried; a successfully resolved catalog keeps its normal cache.
  f.panel.querySelector('[data-related-retry]').click();await tick();const second=f.pendingReads();assert.equal(second.tasks.length,2);assert.equal(new URL('http://local'+second.tasks[1].path).searchParams.get('conversation_id'),'23');
  if(second.catalog.length===2)second.catalog[1].pending.resolve(types);second.tasks[1].pending.resolve([task]);await tick();
  assert.match(f.panel.innerHTML,/Atividade vinculada/);assert.doesNotMatch(f.panel.innerHTML,/Conexão indisponível/);
 }
});

test('a late success or failure cannot repaint after company, session or dialog changes',async()=>{
 for(const invalidate of [f=>f.context.scope='company2:user3',f=>f.context.scope='company1:user4',f=>f.context.csrfToken='session-two',f=>{f.modal.hidden=true;}]){
  for(const reject of [false,true]){
   const f=fixture(),pending=f.open({deal:{id:17,title:'Negócio exato'}});await tick();const before=f.panel.writes.length,reads=f.pendingReads();invalidate(f);
   reads.catalog[0].pending.resolve(types);if(reject)reads.tasks[0].pending.reject(new Error('Falha antiga'));else reads.tasks[0].pending.resolve([task]);await pending;
   assert.equal(f.panel.writes.length,before);assert.equal(f.panel.querySelector('[data-related-retry]'),null);
  }
 }
});

test('an obsolete request cannot attach its retry handler to a replacement panel',async()=>{
 const f=fixture(),pending=f.open({deal:{id:17,title:'Antigo'}});await tick();const reads=f.pendingReads();
 f.panel.innerHTML='<h2 data-related-owner="replacement">Outro painel</h2><button data-related-retry>Tentar novamente</button>';
 reads.catalog[0].pending.resolve(types);reads.tasks[0].pending.reject(new Error('Falha antiga'));await pending;
 assert.match(f.panel.innerHTML,/Outro painel/);assert.equal(f.panel.querySelector('[data-related-retry]').listeners.length,0);
});

test('mutations retain authorization failures and refresh task data without reloading cached types',async()=>{
 for(const forbidden of [false,true]){
  const f=fixture(),pending=f.open({deal:{id:17,title:'Negócio exato'}});await tick();const initial=f.pendingReads();initial.catalog[0].pending.resolve(types);initial.tasks[0].pending.resolve([task]);await pending;
  f.panel.querySelector('[data-related-complete]').click();await tick();const mutation=f.reads.find(read=>read.path==='/api/tasks/41');
  assert.equal(mutation.options.method,'PATCH');assert.equal(mutation.options.headers['X-Atenva-Company'],'company1:user3');
  if(forbidden){mutation.pending.reject(new Error('Sem permissão'));await tick();assert.equal(f.panel.querySelector('[data-related-error]').textContent,'Sem permissão');assert.equal(f.pendingReads().tasks.length,1);}
  else{mutation.pending.resolve({...task,status:'completed'});await tick();const next=f.pendingReads();assert.equal(next.catalog.length,1);assert.equal(next.tasks.length,2);next.tasks[1].pending.resolve([{...task,status:'completed'}]);await tick();assert.doesNotMatch(f.panel.innerHTML,/data-related-complete/);}
 }
});
