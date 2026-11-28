import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlatformAdministrationWorkspace,platformAdministrationMarkup} from '../public/assets/platform-administration-workspace.js';
import {creationPayload,submitCompanyOnce} from '../public/assets/company-creation.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=()=>'<svg aria-hidden="true"></svg>';
function data(owner=true){return {platform:{title:'Administração Atenva',is_owner:owner,email:{configured:true}},capabilities:{manage_companies:true,create_company:true,direct_access:true,manage_staff:owner},metrics:{companies:2,active_companies:1,trial_companies:0,suspended_companies:1,cancelled_companies:0,users:3,active_users:3,staff:2},companies:[{id:1,name:'Organização Alpha',slug:'alpha',plan:'business',status:'active',max_users:10,member_count:1,pending_invite_count:0,access_url:'https://atenva.test/alpha',can_support:true,can_edit:true,can_delete:true},{id:2,name:'Empresa <Beta>',slug:'beta',plan:'starter',status:'suspended',max_users:3,member_count:0,pending_invite_count:1,access_url:'https://atenva.test/beta',can_support:false,can_edit:true,can_delete:true}],deleted_companies:[],users:[{id:1,name:'Proprietário',email:'owner@fixture.test',is_master:1,is_general_admin:1,is_active:1,can_manage_access:true,can_edit_identity:false},{id:3,name:'Equipe Atenva',email:'staff@fixture.test',is_master:1,is_active:1,can_manage_access:true,can_edit_identity:true},{id:4,name:'Cliente <Pessoa>',email:'pessoa@fixture.test',is_active:1,role:'agent',company_role:'agent',can_manage_access:true,can_edit_identity:true,memberships:[{id:1,name:'Organização Alpha',role:'agent',is_active:1}]}]};}

// A minimal DOM supplies native form/event behavior; all policy, requests and
// markup come from the complete production workspace controller.
function dom(){
 const all=[];
 function match(node,selector){
  if(selector.startsWith('#'))return node.attributes.id===selector.slice(1);
  if(selector.startsWith('.'))return (node.attributes.class||'').split(' ').includes(selector.slice(1));
  const m=selector.match(/^(\w+)?\[([\w-]+)(?:=['"]?([^\]'"]+)['"]?)?\]$/);if(m)return (!m[1]||node.tag===m[1])&&Object.hasOwn(node.attributes,m[2])&&(m[3]===undefined||node.attributes[m[2]]===m[3]);return node.tag===selector;
 }
 function node(tag,attributes={}){
  let html='',explicitValue;const events=new Map(),n={tag,attributes,children:[],isConnected:true,disabled:Object.hasOwn(attributes,'disabled'),hidden:Object.hasOwn(attributes,'hidden'),open:false,textContent:'',focused:false,
   dataset:Object.fromEntries(Object.entries(attributes).filter(([key])=>key.startsWith('data-')).map(([key,value])=>[key.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),value])),
   get value(){if(explicitValue!==undefined)return explicitValue;if(tag==='select'){const choices=this.querySelectorAll('option');return (choices.find(item=>Object.hasOwn(item.attributes,'selected'))||choices[0])?.attributes.value||'';}return attributes.value||'';},set value(value){explicitValue=String(value);},
   get innerHTML(){return html;},set innerHTML(value){this.children.forEach(disconnect);html=String(value);this.children=parse(html);},
   querySelector(selector){return this.querySelectorAll(selector)[0]||null;},querySelectorAll(selector){const descendants=this.children.flatMap(child=>[child,...child.descendants()]);return descendants.filter(child=>match(child,selector));},descendants(){return this.children.flatMap(child=>[child,...child.descendants()]);},
   addEventListener(name,handler){events.set(name,[...(events.get(name)||[]),handler]);},async dispatch(name){const event={target:this,currentTarget:this,preventDefault(){}};for(const handler of events.get(name)||[])await handler(event);return await this['on'+name]?.(event);},
   focus(){this.focused=true;},setSelectionRange(){},reportValidity(){return true;},setAttribute(name,value){this.attributes[name]=String(value);},getAttribute(name){return this.attributes[name];},reset(){for(const field of this.querySelectorAll('input'))field.value='';}};
  n.elements={namedItem:name=>n.descendants().find(child=>child.attributes.name===name)||null};all.push(n);return n;
 }
 function disconnect(n){n.isConnected=false;n.children.forEach(disconnect);}
 function parse(html){const roots=[],stack=[];for(const token of html.matchAll(/<\/?[a-z][^>]*>/gi)){
  const text=token[0],closing=text.startsWith('</'),tag=text.match(/^<\/?([\w-]+)/)[1].toLowerCase();if(closing){while(stack.length){if(stack.pop().tag===tag)break;}continue;}
  const attrs=Object.fromEntries([...text.slice(tag.length+1,-1).matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([,key,value])=>[key,value??''])),n=node(tag,attrs);(stack.at(-1)?.children||roots).push(n);if(!['input','img','br','hr','meta','link'].includes(tag)&&!text.endsWith('/>'))stack.push(n);
 }return roots;}
 const root=node('section',{id:'view-platform-administration'}),modal=node('div',{id:'detail-modal-content'}),document={querySelector(selector){if(selector==='#view-platform-administration')return root;if(selector==='#detail-modal-content')return modal;if(selector==='#detail-modal-content form')return modal.querySelector('form');return root.querySelector(selector)||modal.querySelector(selector);}};
 class FormDataFixture{constructor(form){this.values=form.descendants().filter(n=>['input','select','textarea'].includes(n.tag)&&n.attributes.name&&!n.disabled).map(n=>[n.attributes.name,n.value]);}*[Symbol.iterator](){yield* this.values;}}
 return {root,modal,document,FormDataFixture};
}
function fixture({owner=true,allowed=true,workspace=data(owner),reader}={}){
 workspace={...workspace,email:workspace.email||{configured:true},platform:{...workspace.platform,email:'operator@fixture.test'}};
 const view=dom(),requests=[],toasts=[],activations=[],copies=[],state={view:'platform-administration',user:{id:9,companyId:null,isPlatformAdmin:allowed,isPlatformOwner:owner,isMaster:allowed,isGeneralAdmin:owner}},scope={csrf:'session-one',navigation:1,key:'platform:user9'};
 let mutation;
 const runtime={state,document:view.document,escapeHtml,icon,scopedPreference:()=>scope.key,openModal(){},closeModals(){view.modal.children.forEach(n=>n.isConnected=false);},FormData:view.FormDataFixture,clipboard:{writeText:async value=>copies.push(value)},creationPayload:(form,body)=>creationPayload(form,body,()=> 'synthetic-onboarding-id'),submitCompanyOnce,activateCompany:async id=>activations.push(id),
  captureContext:key=>{const captured={...scope},userId=state.user.id;const current=()=>state.view===key&&scope.csrf===captured.csrf&&scope.navigation===captured.navigation&&scope.key===captured.key&&state.user.id===userId;return {isCurrent:current,toast:(...args)=>{if(current())toasts.push(args);},api:async(path,options={})=>{if(!current())throw Object.assign(Error('stale'),{staleRequest:true});requests.push({path,options});const result=await(reader?reader(path,options):options.method?mutation?mutation(path,options):{}:workspace);if(!current())throw Object.assign(Error('stale'),{staleRequest:true});return result;}};}};
 const controller=createPlatformAdministrationWorkspace(runtime);return {view,state,scope,runtime,controller,requests,toasts,activations,copies,mutation:callback=>{mutation=callback;},click:async selector=>{const n=view.document.querySelector(selector);assert.ok(n,selector);await n.dispatch('click');return n;},form:()=>view.modal.querySelector('form'),fill(name,value){const n=view.modal.querySelector('form').elements.namedItem(name);assert.ok(n,name);n.value=value;}};
}

test('a platform user without a company loads only the global workspace and keeps neutral branding and company1 actions',async()=>{
 const f=fixture();await f.controller.render();assert.deepEqual(f.requests.map(r=>r.path),['/api/platform/workspace']);assert.equal(f.requests[0].options.headers,undefined);assert.equal(f.state.user.companyId,null);assert.match(f.view.root.innerHTML,/Atenva · plataforma/);assert.match(f.view.root.innerHTML,/Gestão da plataforma/);assert.doesNotMatch(f.view.root.innerHTML,/Perfil principal|Mais Tração|company-customization/);assert.ok(f.view.root.querySelector('[data-platform-delete-company="1"]'));assert.match(f.view.root.innerHTML,/Empresa &lt;Beta&gt;/);
 await f.click('[data-platform-open-company="1"]');assert.deepEqual(f.activations,[1]);await f.click('[data-platform-open-company="2"]');assert.deepEqual(f.activations,[1]);
});

test('local tenant administrators cannot render the page and global operators cannot create, edit or delete staff even with permissive row flags',async()=>{
 const denied=fixture({allowed:false});await assert.rejects(()=>denied.controller.render(),/exclusivo/);assert.equal(denied.requests.length,0);
 const f=fixture({owner:false});await f.controller.render();await f.click('#platform-tab-staff');assert.match(f.view.root.innerHTML,/Equipe Atenva/);assert.equal(f.view.root.querySelector('[data-platform-create-staff]'),null);assert.equal(f.view.root.querySelector('[data-platform-edit-user="3"]'),null);assert.equal(f.view.root.querySelector('[data-platform-delete-user="3"]'),null);assert.equal(f.view.root.querySelector('[data-platform-delete-user="1"]'),null);
});

test('owner staff creation sends an explicit global role with null company while customer access requires its organization',async()=>{
 const f=fixture();await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-create-staff]');assert.equal(f.form().elements.namedItem('company_id'),null);f.fill('name','Atenva Support');f.fill('email','support@fixture.test');f.fill('password','SyntheticSafe123!');await f.form().dispatch('submit');
 assert.deepEqual(f.requests.find(r=>r.options.method==='POST').options.body,{users:[{name:'Atenva Support',email:'support@fixture.test',password:'SyntheticSafe123!',role:'master',company_id:null}]});assert.equal(f.view.modal.querySelector('input[type="password"]').value,'');
 await f.click('#platform-tab-access');await f.click('[data-platform-direct]');f.fill('name','Cliente novo');f.fill('email','new@fixture.test');f.fill('password','SyntheticSafe123!');f.fill('company_id','1');f.fill('role','agent');await f.form().dispatch('submit');assert.deepEqual(f.requests.filter(r=>r.options.method==='POST').at(-1).options.body.users[0],{name:'Cliente novo',email:'new@fixture.test',company_id:1,role:'agent',password:'SyntheticSafe123!'});
});

test('organization provisioning preserves first-admin invite or password flow and reports the returned access link',async()=>{
 const f=fixture();f.mutation((path,options)=>{assert.equal(path,'/api/clients');assert.equal(options.body.creation_request_id,'synthetic-onboarding-id');assert.equal(options.body.status,'trial');assert.equal(options.body.admin_password,undefined);return {company:{id:8,name:'Novo cliente',access_url:'https://atenva.test/novo'},invitation:{invite_url:'https://atenva.test/?invite=synthetic-token'}};});await f.controller.render();await f.click('[data-platform-create-company]');for(const [name,value]of Object.entries({name:'Novo cliente',plan:'business',max_users:'10',status:'trial',admin_name:'Administrador novo',admin_email:'admin@fixture.test',access_mode:'invitation'}))f.fill(name,value);await f.form().dispatch('submit');assert.match(f.view.root.querySelector('[data-platform-result]').innerHTML,/data-platform-copy-result/);assert.match(f.view.root.querySelector('[data-platform-result]').innerHTML,/https:\/\/atenva.test\/novo/);assert.equal(f.activations.length,0,'Creating an organization does not switch the operator into it');
 await f.click('[data-platform-copy-result="invitation"]');assert.deepEqual(f.copies,['https://atenva.test/?invite=synthetic-token']);
});

test('organization deletion requires exact confirmation and leaves drafts usable on failure',async()=>{
 const f=fixture();await f.controller.render();await f.click('[data-platform-delete-company="1"]');f.fill('confirmation','errado');await f.form().dispatch('submit');assert.equal(f.requests.filter(r=>r.options.method).length,0);assert.equal(f.form().querySelector('[data-platform-form-error]').hidden,false);assert.equal(f.form().querySelector('[type="submit"]').disabled,false);
 f.fill('confirmation','Organização Alpha');await f.form().dispatch('submit');assert.deepEqual(f.requests.find(r=>r.options.method==='DELETE'),{path:'/api/companies/1',options:{method:'DELETE',timeoutMs:90000,body:{confirmation:'Organização Alpha'}}});
});

test('late responses and open form handlers cannot update or mutate after user, navigation, session, permission or scope changes',async()=>{
 for(const invalidate of [f=>f.scope.csrf='session-two',f=>f.scope.navigation++,f=>f.scope.key='platform:user10',f=>f.state.user.id=10,f=>f.state.user.isPlatformAdmin=false,f=>f.state.view='overview']){
  const pending=Promise.withResolvers(),f=fixture({reader:()=>pending.promise}),rendering=f.controller.render();invalidate(f);const before=f.view.root.innerHTML;pending.resolve(data());await rendering;assert.equal(f.view.root.innerHTML,before);assert.equal(f.toasts.length,0);
  const formFixture=fixture();await formFixture.controller.render();await formFixture.click('[data-platform-create-company]');invalidate(formFixture);await formFixture.form().dispatch('submit');assert.equal(formFixture.requests.filter(r=>r.options.method).length,0);
 }
});

test('read errors never fabricate metrics and retry uses a fresh global request',async()=>{
 let failed=true;const f=fixture({reader:()=>{if(failed)throw Error('Sem dados <offline>');return data();}});await f.controller.render();assert.match(f.view.root.innerHTML,/Sem dados &lt;offline&gt;/);assert.doesNotMatch(f.view.root.innerHTML,/platform-admin-metric/);failed=false;await f.click('[data-platform-retry]');assert.equal(f.requests.length,2);assert.equal(f.requests[1].options.fresh,true);assert.match(f.view.root.innerHTML,/platform-admin-metrics/);
 const malformed=fixture({workspace:{companies:[],users:[],metrics:{},capabilities:{}}});await malformed.controller.render();assert.match(malformed.view.root.innerHTML,/Administração Atenva indisponível/);
});

test('organization search/status filter and bounded rows operate locally without changing platform totals',async()=>{
 const f=fixture();await f.controller.render();const search=f.view.root.querySelector('#platform-company-search');search.value='organizacao alpha';await search.dispatch('input');assert.match(f.view.root.innerHTML,/Organização Alpha/);assert.doesNotMatch(f.view.root.innerHTML,/Empresa &lt;Beta&gt;/);assert.equal(f.requests.length,1);assert.match(f.view.root.innerHTML,/>2<\/strong>/);
 const many=data();many.companies=Array.from({length:75},(_,i)=>({...many.companies[0],id:i+1,name:'Empresa '+i}));const markup=platformAdministrationMarkup(many,{escapeHtml,icon});assert.equal((markup.match(/data-platform-open-company=/g)||[]).length,50);assert.match(markup,/Carregar mais organizações/);
});

test('a pending mutation is submitted once and destroying the controller prevents a late success from repainting',async()=>{
 const pending=Promise.withResolvers(),f=fixture();await f.controller.render();await f.click('#platform-tab-access');await f.click('[data-platform-direct]');for(const [key,value]of Object.entries({name:'Cliente',email:'customer@fixture.test',company_id:'1',role:'admin',password:'SyntheticSafe123!'}))f.fill(key,value);f.mutation(()=>pending.promise);const form=f.form(),sending=form.dispatch('submit');await form.dispatch('submit');assert.equal(f.requests.filter(r=>r.options.method).length,1);f.controller.destroy();const before=f.view.root.innerHTML;pending.resolve({id:10});await sending;assert.equal(f.view.root.innerHTML,before);assert.equal(f.toasts.length,0);
});

test('platform invitation and history use only global endpoints with explicit organization and protected staff controls',async()=>{
 const invites=[{id:7,email:'invited@fixture.test',role:'agent',company_name:'Organização Alpha',expires_at:'2099-01-01T00:00:00Z'},{id:8,email:'global@fixture.test',role:'master',expires_at:'2099-01-01T00:00:00Z'}],f=fixture({owner:false,reader:(path,options)=>path==='/api/platform/invitations'&&!options.method?invites:options.method?{invite_url:'https://atenva.test/?invite=synthetic'}:{...data(false),email:{configured:true}}});
 await f.controller.render();await f.click('#platform-tab-access');assert.equal(f.requests.length,1);const history=f.view.root.querySelector('#platform-invitation-history');history.open=true;await history.dispatch('toggle');assert.equal(f.requests.at(-1).path,'/api/platform/invitations');assert.ok(f.view.root.querySelector('[data-platform-resend-invite="7"]'));assert.equal(f.view.root.querySelector('[data-platform-resend-invite="8"]'),null);assert.equal(f.view.root.querySelector('[data-platform-revoke-invite="8"]'),null);
 await f.click('[data-platform-invite]');for(const [name,value]of Object.entries({name:'Convidada',email:'invited@fixture.test',company_id:'1',role:'agent'}))f.fill(name,value);await f.form().dispatch('submit');const posted=f.requests.find(r=>r.options.method==='POST');assert.equal(posted.path,'/api/platform/invitations');assert.equal(posted.options.body.company_id,1);assert.ok(!f.requests.some(r=>r.path==='/api/invitations'));
});

test('company edits send name, status, plan, numeric capacity and an explicit trial date without activating a tenant',async()=>{
 const f=fixture();await f.controller.render();await f.click('[data-platform-edit-company="1"]');for(const [name,value]of Object.entries({name:'Organização renomeada',plan:'scale',max_users:'30',status:'trial',trial_end:'2027-01-10'}))f.fill(name,value);await f.form().dispatch('submit');const patch=f.requests.find(r=>r.options.method==='PATCH');assert.equal(patch.path,'/api/companies/1');assert.deepEqual(patch.options.body,{name:'Organização renomeada',plan:'scale',max_users:30,status:'trial',trial_ends_at:'2027-01-11T02:59:59.000Z'});assert.equal(f.activations.length,0);
});

test('email-unconfigured organizations use an honest direct first-admin flow and system links render only supplied trusted URLs',async()=>{
 const unavailable=data();unavailable.email={configured:false};const f=fixture({workspace:unavailable});await f.controller.render();await f.click('#platform-tab-access');assert.equal(f.view.root.querySelector('[data-platform-invite]').disabled,true);await f.click('[data-platform-invite]');assert.equal(f.form(),null);await f.click('[data-platform-create-company]');assert.equal(f.form().elements.namedItem('access_mode').value,'password');assert.equal(f.form().elements.namedItem('admin_password').disabled,false);assert.doesNotMatch(f.view.modal.innerHTML,/value="invitation"/);
 const available=data();available.email={configured:true};Object.assign(available.platform,{version:'v1 <safe>',source_url:'https://github.com/atenvacrm/atenva-crm',deployment_url:'javascript:alert(1)'});const html=platformAdministrationMarkup(available,{escapeHtml,icon,tab:'system'});assert.match(html,/v1 &lt;safe&gt;/);assert.match(html,/https:\/\/github.com\/atenvacrm\/atenva-crm/);assert.doesNotMatch(html,/javascript:|alert\(1\)/);assert.match(html,/Operação e atualizações/);assert.doesNotMatch(html,/textarea|Executar código|script>/);
});
