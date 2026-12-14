import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {contactTypes,contactType,contactTypeLabel,contactTypeOptions,setContactTypes,resetContactTypes,defaultContactTypes} from '../public/assets/contact-type-policy.js';
import {canUse} from '../public/assets/role-permission-policy.js';
import {hasActiveCompany,isPlatformOperator} from '../public/assets/account-access-policy.js';
import {isAgentKnowledgeView,canAccessAgentKnowledge} from '../public/assets/agent-knowledge-access-policy.js';
import {inboxBusinessPayload,inboxBusinessPill} from '../public/assets/inbox-business.js';

const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const between=(start,end)=>{const first=app.indexOf(start);assert.ok(first>=0,start);const last=app.indexOf(end,first);assert.ok(last>first,end);return app.slice(first,last);};
const helpers=between('let companyContactTypes=','\nlet taskCatalog=').replace("await import('./assets/contact-types-editor.js')",'await loadContactTypesEditor()');
const lazy=app.split('\n').find(line=>line.startsWith('function lazyWorkspaceContext('));
const renderGuard=app.split('\n').find(line=>line.startsWith("renderers.deal=async payload=>"));
const warm=between('function warmWorkspace(view){',"\ndocument.querySelectorAll('.nav-item').forEach(button=>{");
const controls=between('function dealContactTypeControl(deal){','\nfunction bindDealClassificationControls(');
const rows=between('function contactRows(items) {','\nfunction bindContactRows(');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const escape=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const catalog=(label='Lead',custom='custom_one')=>[{key:'lead',label},{key:'customer',label:'Cliente'},{key:custom,label:'Tipo '+custom}];
afterEach(()=>resetContactTypes());
function fixture(){
 resetContactTypes();const reads=[],renders=[],editors=[],invalidations=[],state={user:{id:7,companyId:1,role:'admin',companyRole:'admin',isPlatformAdmin:false,permissions:{}},view:'administration',selectedContacts:new Set()};let moduleRead=null;
 const runtime={state,csrfToken:'session-one',navigationToken:1,contactTypes,contactType,contactTypeLabel,contactTypeOptions,setContactTypes,resetContactTypes,hasActiveCompany,isPlatformOperator,isAgentKnowledgeView,canAccessAgentKnowledge,escapeHtml:escape,
  scopedPreference:key=>`${key}:${state.user?.companyId}:${state.user?.id}`,canUse,contactAvatar:()=>'',money:String,
  api:(path,options={})=>{if(path!=='/api/contact-types')return Promise.resolve({});const pending=deferred();reads.push({path,options,pending});return pending.promise;},toast(){},invalidateViewData:path=>invalidations.push(path),
  loadContactTypesEditor:()=>moduleRead?.promise||Promise.resolve({openContactTypes:options=>{editors.push(options);return options;}}),
  renderers:Object.fromEntries(['inbox','pipeline','contacts','deal','administration'].map(view=>[view,async options=>renders.push({view,options,types:contactTypes.map(item=>[...item])})])),
  document:{hidden:false},navigator:{},workspaceWarmCount:0,workspaceWarmJobs:new Map(),workspaceWarmReads:{},padockWarmReads:{},workspaceWarmReadOptions:()=>({}),warmWorkspaceCode:()=>Promise.resolve(),
  contactReadQuery:()=>({initialQuery:'page=1',contactScope:'contacts',browserPrefs:{view:'people'},activeFilters:{}}),URLSearchParams};
 runtime.renderDealPage=runtime.renderers.deal;
 const api=runInNewContext(helpers+'\n'+lazy+'\n'+renderGuard+'\n'+warm+'\n'+controls+'\n'+rows+'\n({ensureContactTypes,resetCompanyContactTypes,manageContactTypes,warmWorkspace,dealContactTypeControl,contactRows,cache:()=>companyContactTypes,expire:()=>{companyContactTypes.at=0;}})',runtime);
 return {runtime,state,reads,renders,editors,invalidations,...api,blockModule(){moduleRead=deferred();return moduleRead;}};
}

test('warm reads and real guarded renderers share the catalog and render only after organization labels arrive',async()=>{
 const f=fixture(),warming=f.warmWorkspace('contacts');assert.equal(f.reads.length,1);f.state.view='deal';const render=f.runtime.renderers.deal({dealId:2});assert.equal(f.renders.length,0);assert.equal(f.reads.length,1);
 f.reads[0].pending.resolve(catalog('Oportunidade atual'));await Promise.all([warming,render]);assert.equal(f.renders.length,1);assert.equal(f.renders[0].types[0][1],'Oportunidade atual');assert.equal(f.reads[0].options.fresh,true);await f.ensureContactTypes();assert.equal(f.reads.length,1);
});
test('Administration can open while a contact type catalog requested by another menu is pending', async () => {
 const f = fixture();
 const pending = f.ensureContactTypes();
 await f.runtime.renderers.administration();
 assert.deepEqual(f.renders.map(item => item.view), ['administration']);
 assert.equal(f.reads.length, 1);
 f.reads[0].pending.resolve(catalog());
 await pending;
});
test('an organization switch immediately restores defaults and ignores late catalog results from the prior organization',async()=>{
 const f=fixture(),first=f.ensureContactTypes();f.reads[0].pending.resolve(catalog('Empresa um','custom_company_one'));await first;
 f.expire();const old=f.ensureContactTypes();f.state.user={...f.state.user,companyId:2};f.runtime.navigationToken++;f.resetCompanyContactTypes();assert.deepEqual(contactTypes,defaultContactTypes.map(item=>[...item]));const next=f.ensureContactTypes();f.reads.at(-1).pending.resolve(catalog('Empresa dois','custom_company_two'));await next;
 f.reads[1].pending.resolve(catalog('Resposta antiga','custom_company_one'));await assert.rejects(old,error=>error.staleRequest===true);assert.equal(contactTypes.some(([key])=>key==='custom_company_one'),false);assert.equal(contactTypes[0][1],'Empresa dois');
});
test('session, user, permission and authority changes invalidate an in-flight catalog before it can update shared options',async()=>{
 const changes=[f=>f.runtime.csrfToken='session-two',f=>f.state.user={...f.state.user,id:8},f=>f.state.user.permissions={...f.state.user.permissions,'deals.edit':false},f=>f.state.user.role='agent',f=>f.state.user.companyRole='agent',...['isMaster','isGeneralAdmin','isPlatformAdmin','isPlatformOwner'].map(key=>f=>{f.state.user[key]=true;})];
 for(const change of changes){const f=fixture(),pending=f.ensureContactTypes();change(f);f.reads[0].pending.resolve(catalog('Obsolete','custom_obsolete'));await assert.rejects(pending,error=>error.staleRequest===true);assert.equal(contactTypes.some(([key])=>key==='custom_obsolete'),false);}
});
test('invalid catalog data never replaces protected defaults, and a failed read can be retried',async()=>{
 const f=fixture(),bad=f.ensureContactTypes();f.reads[0].pending.resolve([{key:'custom_bad',label:'Incomplete'}]);await assert.rejects(bad,/Catálogo/);assert.deepEqual(contactTypes,defaultContactTypes.map(item=>[...item]));const retry=f.ensureContactTypes();assert.equal(f.reads.length,2);f.reads[1].pending.resolve(catalog());await retry;assert.equal(contactTypes[0][0],'lead');
});
test('the real editor entry uses granular tenant grants, read-only mode and current context for saved catalog changes',async()=>{
 const all={create:true,edit:true,delete:true,reorder:true},none={create:false,edit:false,delete:false,reorder:false};
 const cases=[
  {role:'admin',expected:all},{role:'owner',expected:all},
  {role:'manager',expected:none},{role:'agent',expected:none},
  {role:'agent',platform:true,master:true,expected:none},
  {role:'agent',permissions:{'contact_types.create':true,'contact_types.reorder':true},expected:{create:true,edit:false,delete:false,reorder:true}},
  {role:'manager',permissions:{'contact_types.edit':true},expected:{create:false,edit:true,delete:false,reorder:false}},
  {role:'agent',readOnly:true,permissions:{'contact_types.create':true,'contact_types.edit':true,'contact_types.delete':true,'contact_types.reorder':true},expected:none},
  {role:'admin',readOnly:true,expected:none}
 ];
 for(const {role,platform=false,master=false,readOnly=false,permissions={},expected} of cases){
  const f=fixture();Object.assign(f.state.user,{role,companyRole:role,isPlatformAdmin:platform,isMaster:master,permissions});await f.manageContactTypes({readOnly});assert.equal(f.editors.length,1);const editor=f.editors[0];assert.deepEqual({...editor.permissions},expected);
  editor.onChange(catalog('Nome salvo','custom_saved'));assert.equal(contactTypes[0][1],'Nome salvo');assert.equal(f.cache().items[0].label,'Nome salvo');assert.deepEqual(f.invalidations,['/api/contact-types']);
  f.state.user={...f.state.user,companyId:2};editor.onChange(catalog('Resposta antiga','custom_stale'));assert.equal(contactTypes.some(([key])=>key==='custom_stale'),false);await assert.rejects(()=>editor.api('/api/contact-types'),error=>error.staleRequest===true);
 }
 const f=fixture(),module=f.blockModule(),opening=f.manageContactTypes();f.state.user.companyRole='agent';module.resolve({openContactTypes:options=>f.editors.push(options)});await opening;assert.equal(f.editors.length,0);
 const grant=fixture();grant.state.user={...grant.state.user,role:'agent',companyRole:'agent',permissions:{'contact_types.create':true}};const deferredModule=grant.blockModule(),pending=grant.manageContactTypes();grant.state.user.permissions['contact_types.create']=false;deferredModule.resolve({openContactTypes:options=>grant.editors.push(options)});await pending;assert.equal(grant.editors.length,0,'A revoked grant cannot open a delayed editor.');
});
test('the real selectors escape organization labels and preserve an unknown current type instead of presenting Lead',()=>{
 const f=fixture();setContactTypes([{key:'lead',label:'Lead <script>'},{key:'customer',label:'Cliente'},{key:'custom_known',label:'<img src=x onerror=alert(1)>'}]);
 const known=f.dealContactTypeControl({id:1,contact_id:3,title:'Name',commercial_type:'custom_known',status:'open'});assert.match(known,/&lt;img src=x onerror=alert\(1\)&gt;/);assert.doesNotMatch(known,/<img/);assert.match(known,/value="custom_known" selected/);
 const contact={id:9,name:'Person',commercial_type:'custom_new"<value>',phone:'123'},unknown=f.dealContactTypeControl({...contact,contact_id:9,title:'Name',status:'open'});assert.match(unknown,/value="custom_new&quot;&lt;value&gt;" selected/);assert.equal(contactTypeLabel(contact),contact.commercial_type);assert.equal(contactTypes.some(([key])=>key===contact.commercial_type),false,'a contact-specific option cannot contaminate the company catalog');
 const row=f.contactRows([contact]);assert.match(row,/data-contact-type="custom_new&quot;&lt;value&gt;">custom_new&quot;&lt;value&gt;/);const pill=inboxBusinessPill(contact);assert.match(pill,/custom_new&quot;&lt;value&gt;/);const payload=inboxBusinessPayload({contact,deals:[]},{commercial_type:contact.commercial_type});assert.equal(payload.commercial_type,contact.commercial_type);assert.equal(payload.expected_contact_type,contact.commercial_type);
});


test('retired labels stay visible only for the current contact while active selector order follows the organization catalog',()=>{
 const f=fixture();setContactTypes([{key:'customer',label:'Cliente anterior'},{key:'custom_first',label:'Primeiro ativo'},{key:'lead',label:'Lead anterior'},{key:'custom_retired',label:'Fornecedor <retirado>',is_active:false,retired:true}]);
 const active=f.dealContactTypeControl({id:10,contact_id:1,title:'Ativo',commercial_type:'lead',status:'open'});assert.ok(active.indexOf('value="customer"')<active.indexOf('value="custom_first"'));assert.ok(active.indexOf('value="custom_first"')<active.indexOf('value="lead"'));assert.doesNotMatch(active,/value="custom_retired"/);
 const contact={id:11,phone:'123',commercial_type:'custom_retired'},current=f.dealContactTypeControl({...contact,contact_id:11,title:'Histórico',status:'open'});assert.match(current,/value="custom_retired" selected/);assert.match(current,/Fornecedor &lt;retirado&gt;/);assert.equal(contactTypeLabel(contact),'Fornecedor <retirado>');assert.equal(contactTypes.some(([key])=>key==='custom_retired'),false);assert.match(f.contactRows([contact]),/Fornecedor &lt;retirado&gt;/);
});

test('Contatos inicia a leitura da página enquanto o catálogo ainda carrega', async () => {
  const catalog = deferred(), page = deferred(), calls = [];
  const runtime = {
    contactRenderVersion: 0, refreshVisibleContactPage: null, navigationToken: 1,
    state: { view: 'contacts' }, setLoading() {},
    contactReadQuery: () => ({ contactScope: 'company-one', browserPrefs: {}, initialQuery: 'page=1', activeFilters: {} }),
    scopedPreference: () => 'company-one',
    api(path) { calls.push(path); return page.promise; },
    ensureContactTypes() { calls.push('/api/contact-types'); return catalog.promise; }
  };
  const source = between('async function renderContacts() {', '\nfunction contactPage(');
  const render = runInNewContext(`(${source.trim()})`, runtime);
  const loading = render();
  assert.deepEqual(calls, ['/api/contacts/page?page=1', '/api/contact-types']);
  runtime.navigationToken += 1;
  page.resolve({});
  catalog.resolve([]);
  await loading;
});
