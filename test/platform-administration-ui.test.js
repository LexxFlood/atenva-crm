import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlatformAdministrationWorkspace,platformAdministrationMarkup,platformMetricDetails,platformMetricDetailMarkup} from '../public/assets/platform-administration-workspace.js';
import {creationPayload,submitCompanyOnce} from '../public/assets/company-creation.js';
import {createPlatformSupportWorkspace} from '../public/assets/platform-support.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=()=>'<svg aria-hidden="true"></svg>';
function data(owner=true){return {platform:{title:'Administração Atenva',is_owner:owner,email:{configured:true}},capabilities:{manage_companies:true,create_company:true,direct_access:true,manage_staff:owner},metrics:{companies:2,active_companies:1,trial_companies:0,suspended_companies:1,cancelled_companies:0,users:3,active_users:3,staff:2},companies:[{id:1,name:'Organização Alpha',slug:'alpha',plan:'business',status:'active',max_users:10,member_count:1,pending_invite_count:0,access_url:'https://atenva.test/alpha',can_support:true,can_edit:true,can_delete:true},{id:2,name:'Empresa <Beta>',slug:'beta',plan:'starter',status:'suspended',max_users:3,member_count:0,pending_invite_count:1,access_url:'https://atenva.test/beta',can_support:false,can_edit:true,can_delete:true}],deleted_companies:[],users:[{id:1,name:'Proprietário',email:'owner@fixture.test',is_master:1,is_general_admin:1,is_active:1,can_manage_access:true,can_edit_identity:false},{id:3,name:'Equipe Atenva',email:'staff@fixture.test',is_master:1,is_active:1,can_manage_access:true,can_edit_identity:true},{id:4,name:'Cliente <Pessoa>',email:'pessoa@fixture.test',is_active:1,role:'agent',company_role:'agent',can_manage_access:true,can_edit_identity:true,memberships:[{id:1,name:'Organização Alpha',role:'agent',is_active:1}]}]};}

// A minimal DOM supplies native form/event behavior; all policy, requests and
// markup come from the complete production workspace controller.
function dom(){
 const all=[];
 function match(node,selector){
  if(selector.includes(','))return selector.split(',').some(part=>match(node,part.trim()));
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
   addEventListener(name,handler){events.set(name,[...(events.get(name)||[]),handler]);},async dispatch(name,properties={}){const event={target:this,currentTarget:this,preventDefault(){},...properties};for(const handler of events.get(name)||[])await handler(event);return await this['on'+name]?.(event);},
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
 const view=dom(),requests=[],toasts=[],activations=[],copies=[],ownAccessChanges=[],state={view:'platform-administration',user:{id:9,companyId:null,isPlatformAdmin:allowed,isPlatformOwner:owner,isMaster:allowed,isGeneralAdmin:owner}},scope={csrf:'session-one',navigation:1,key:'platform:user9'};
 let mutation;
 const runtime={state,document:view.document,escapeHtml,icon,scopedPreference:()=>scope.key,openModal(){},closeModals(){view.modal.children.forEach(n=>n.isConnected=false);},FormData:view.FormDataFixture,clipboard:{writeText:async value=>copies.push(value)},creationPayload:(form,body)=>creationPayload(form,body,()=> 'synthetic-onboarding-id'),submitCompanyOnce,activateCompany:async id=>activations.push(id),onOwnAccessChanged:async change=>{ownAccessChanges.push(change);scope.csrf='reauthentication-required';runtime.closeModals();},
  captureContext:key=>{const captured={...scope},userId=state.user.id;const current=()=>state.view===key&&scope.csrf===captured.csrf&&scope.navigation===captured.navigation&&scope.key===captured.key&&state.user.id===userId;return {isCurrent:current,toast:(...args)=>{if(current())toasts.push(args);},api:async(path,options={})=>{if(!current())throw Object.assign(Error('stale'),{staleRequest:true});requests.push({path,options});const result=await(reader?reader(path,options):options.method?mutation?mutation(path,options):{}:workspace);if(!current())throw Object.assign(Error('stale'),{staleRequest:true});return result;}};}};
 const controller=createPlatformAdministrationWorkspace(runtime);return {view,state,scope,runtime,controller,requests,toasts,activations,copies,ownAccessChanges,mutation:callback=>{mutation=callback;},click:async selector=>{const n=view.document.querySelector(selector);assert.ok(n,selector);await n.dispatch('click');return n;},form:()=>view.modal.querySelector('form'),fill(name,value){const n=view.modal.querySelector('form').elements.namedItem(name);assert.ok(n,name);n.value=value;}};
}

test('a platform user without a company loads only the global workspace and keeps neutral branding and company1 actions',async()=>{
 const f=fixture();await f.controller.render();assert.deepEqual(f.requests.map(r=>r.path),['/api/platform/workspace']);assert.equal(f.requests[0].options.headers,undefined);assert.equal(f.state.user.companyId,null);assert.match(f.view.root.innerHTML,/Atenva · plataforma/);assert.match(f.view.root.innerHTML,/Gestão da plataforma/);assert.doesNotMatch(f.view.root.innerHTML,/Perfil principal|Mais Tração|company-customization/);assert.ok(f.view.root.querySelector('[data-platform-delete-company="1"]'));assert.match(f.view.root.innerHTML,/Empresa &lt;Beta&gt;/);
 await f.click('[data-platform-open-company="1"]');assert.deepEqual(f.activations,[1]);await f.click('[data-platform-open-company="2"]');assert.deepEqual(f.activations,[1]);
});

test('local tenant administrators cannot render the page and global operators cannot create, edit or delete staff even with permissive row flags',async()=>{
 const denied=fixture({allowed:false});await assert.rejects(()=>denied.controller.render(),/exclusivo/);assert.equal(denied.requests.length,0);
 const f=fixture({owner:false});await f.controller.render();await f.click('#platform-tab-staff');assert.match(f.view.root.innerHTML,/Equipe Atenva/);assert.equal(f.view.root.querySelector('[data-platform-create-staff]'),null);assert.equal(f.view.root.querySelector('[data-platform-edit-user="3"]'),null);assert.equal(f.view.root.querySelector('[data-platform-delete-user="3"]'),null);assert.equal(f.view.root.querySelector('[data-platform-delete-user="1"]'),null);
});

test('owner staff creation uses its dedicated endpoint while customer access requires its organization',async()=>{
 const f=fixture();await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-create-staff]');assert.equal(f.form().elements.namedItem('company_id'),null);f.fill('name','Atenva Support');f.fill('email','support@fixture.test');f.fill('password','SyntheticSafe123!');await f.form().dispatch('submit');
 assert.deepEqual(f.requests.find(r=>r.options.method==='POST'),{path:'/api/platform/staff',options:{method:'POST',timeoutMs:90000,body:{name:'Atenva Support',email:'support@fixture.test',password:'SyntheticSafe123!'}}});assert.equal(f.view.modal.querySelector('input[type="password"]').value,'');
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

test('inline organization plans preserve the current value, save only plan, guard duplicate changes and retain capacity',async()=>{
 const pending=Promise.withResolvers(),workspace=data(),f=fixture({workspace});f.mutation(()=>pending.promise);await f.controller.render();const select=f.view.root.querySelector('[data-platform-plan="1"]');assert.equal(select.value,'business');select.value='scale';const saving=select.dispatch('change');assert.equal(select.disabled,true);assert.equal(f.view.root.querySelector('[data-platform-plan-status="1"]').textContent,'Salvando plano…');await select.dispatch('change');assert.equal(f.requests.filter(r=>r.options.method).length,1);assert.deepEqual(f.requests.at(-1),{path:'/api/companies/1',options:{method:'PATCH',timeoutMs:90000,body:{plan:'scale'}}});pending.resolve({plan:'scale',max_users:10});await saving;assert.equal(select.value,'scale');assert.equal(select.disabled,false);assert.equal(workspace.companies[0].max_users,10);assert.equal(f.view.root.querySelector('[data-platform-plan-status="1"]').textContent,'Plano salvo.');assert.equal(f.requests.length,2,'No workspace GET is needed after the plan PATCH');
});

test('inline plan failures restore selection and keep a visible error even after local repaint; stale responses do not touch the view',async()=>{
 const f=fixture();f.mutation(()=>{throw Error('Limite indisponível');});await f.controller.render();const select=f.view.root.querySelector('[data-platform-plan="1"]');select.value='starter';await select.dispatch('change');assert.equal(select.value,'business');assert.equal(select.disabled,false);assert.equal(f.view.root.querySelector('[data-platform-plan-status="1"]').textContent,'Limite indisponível');const search=f.view.root.querySelector('#platform-company-search');search.value='Alpha';await search.dispatch('input');assert.match(f.view.root.innerHTML,/Limite indisponível/);assert.doesNotMatch(f.view.root.innerHTML,/Plano salvo\./);
 for(const invalidate of [g=>g.scope.csrf='changed',g=>g.scope.navigation++,g=>g.state.user.id++,g=>g.state.user.isPlatformAdmin=false,g=>g.controller.destroy()]){
  const pending=Promise.withResolvers(),g=fixture();g.mutation(()=>pending.promise);await g.controller.render();const control=g.view.root.querySelector('[data-platform-plan="1"]');control.value='scale';const saving=control.dispatch('change'),feedback=g.view.root.querySelector('[data-platform-plan-status="1"]');invalidate(g);pending.resolve({plan:'scale'});await saving;assert.equal(feedback.textContent,'Salvando plano…');assert.equal(g.toasts.length,0);
 }
});

test('organization access filters use every real membership, never a support active-company pointer, and keep membership roles',async()=>{
 const workspace=data();workspace.users.push({id:5,name:'Multi organização',email:'multi@fixture.test',is_active:1,company_id:99,company_role:'admin',memberships:[{id:1,name:'Organização Alpha',role:'agent',is_active:1},{id:2,name:'Empresa Beta',role:'manager',is_active:0}]},{id:6,name:'Só ponteiro',email:'pointer@fixture.test',is_active:1,company_id:2,company_name:'Empresa Beta',memberships:[{id:1,name:'Organização Alpha',role:'agent',is_active:1}]});const f=fixture({workspace});await f.controller.render();await f.click('#platform-tab-access');assert.match(f.view.root.innerHTML,/Multi organização/);const mode=f.view.root.querySelector('#platform-access-mode');mode.value='organizations';await mode.dispatch('change');assert.match(f.view.root.innerHTML,/Selecione uma organização para consultar/);const company=f.view.root.querySelector('#platform-access-company');company.value='2';await company.dispatch('change');assert.match(f.view.root.innerHTML,/Multi organização/);assert.doesNotMatch(f.view.root.innerHTML,/Só ponteiro|pessoa@fixture.test/);assert.match(f.view.root.innerHTML,/Gestor · vínculo inativo/);assert.doesNotMatch(f.view.root.innerHTML,/Organização Alpha<small>/);assert.equal(f.requests.length,1);const back=f.view.root.querySelector('#platform-access-mode');back.value='people';await back.dispatch('change');assert.match(f.view.root.innerHTML,/Só ponteiro/);
});

test('existing accounts require a separate explicit staff promotion with fresh permissions and no password overwrite',async()=>{
 const workspace=data(),existing={id:4,name:'Cliente existente',email:'existing@fixture.test',is_active:1,can_promote_to_platform:true,memberships:[{id:1,name:'Alpha',role:'agent',is_active:1}]},f=fixture({reader:(path,options)=>{if(path==='/api/platform/staff')throw Object.assign(Error('E-mail já cadastrado'),{statusCode:409});if(path==='/api/platform/users')return [existing];if(options.method)return {id:4,is_master:1};return workspace;}});await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-create-staff]');for(const [key,value]of Object.entries({name:'Nome digitado',email:'EXISTING@fixture.test',password:'DoNotOverwrite123!'}))f.fill(key,value);await f.form().dispatch('submit');assert.match(f.view.modal.innerHTML,/Confirmar acesso à equipe Atenva|senha e os vínculos/);assert.equal(f.form().elements.namedItem('password'),null);assert.equal(f.requests.filter(r=>r.path.includes('/promote')).length,0);f.fill('confirmation','wrong@fixture.test');await f.form().dispatch('submit');assert.equal(f.requests.filter(r=>r.path.includes('/promote')).length,0);f.fill('confirmation','existing@fixture.test');await f.form().dispatch('submit');assert.deepEqual(f.requests.find(r=>r.path.includes('/promote')),{path:'/api/platform/staff/4/promote',options:{method:'POST',timeoutMs:90000,body:{email:'existing@fixture.test'}}});assert.equal(f.requests.find(r=>r.path==='/api/platform/users').options.fresh,true);
});

test('staff conflicts do not promote existing global accounts or rows lacking fresh promotion permission',async()=>{
 for(const existing of [{id:3,name:'Staff',email:'existing@fixture.test',is_master:1},{id:4,name:'Local',email:'existing@fixture.test',can_promote_to_platform:false}]){
  const f=fixture({reader:(path,options)=>{if(path==='/api/platform/staff')throw Object.assign(Error('E-mail já cadastrado'),{statusCode:409});if(path==='/api/platform/users')return [existing];return data();}});await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-create-staff]');for(const [key,value]of Object.entries({name:'Nome',email:'existing@fixture.test',password:'SyntheticSafe123!'}))f.fill(key,value);await f.form().dispatch('submit');assert.equal(f.form().querySelector('[data-platform-form-error]').hidden,false);assert.equal(f.requests.some(r=>r.path.includes('/promote')),false);assert.ok(f.form().elements.namedItem('password'));
 }
});

test('support follows System and stays unloaded until selected; leaving discards late support reads',async()=>{
 const pending=Promise.withResolvers(),f=fixture({reader:(path)=>path.startsWith('/api/platform/support/tickets')?pending.promise:data()});await f.controller.render();assert.equal(f.requests.length,1);assert.ok(f.view.root.innerHTML.indexOf('platform-tab-system')<f.view.root.innerHTML.indexOf('platform-tab-support'));await f.click('#platform-tab-support');await tick();await tick();assert.equal(f.requests.at(-1).path,'/api/platform/support/tickets?limit=100&status=open');await f.click('#platform-tab-organizations');const before=f.view.root.innerHTML;pending.resolve([]);await tick();assert.equal(f.view.root.innerHTML,before);
});

const supportTicket=()=>({id:11,ticket_uuid:'fixture-ticket-uuid',company_id:2,company_name:'Empresa <Beta>',description:'Campo quebrou\nPreciso de ajuda <script>',creator_name:'Pessoa',status:'open',created_at:'2026-11-29T12:00:00Z',attachments:[{id:9,name:'print.png',mime_type:'image/png',size:3}]});
function supportFixture(api){const view=dom(),requests=[],toasts=[],revoked=[],created=[];let active=true;const controller=createPlatformSupportWorkspace({root:view.root,api:async(path,options)=>{requests.push({path,options});return api(path,options);},isCurrent:()=>active,escapeHtml,icon,toast:(...args)=>toasts.push(args),createObjectURL:blob=>{created.push(blob);return 'blob:fixture/'+created.length;},revokeObjectURL:url=>revoked.push(url)});return {view,controller,requests,toasts,created,revoked,invalidate:()=>{active=false;}};}

test('support renders organization and escaped description, completes once and consumes the shared authoritative status',async()=>{
 const ticket=supportTicket(),pending=Promise.withResolvers();let saved=ticket;const f=supportFixture((path,options)=>options?.method?pending.promise.then(updated=>saved=updated):[saved]);await f.controller.render();assert.match(f.view.root.innerHTML,/Empresa &lt;Beta&gt;|&lt;script&gt;/);const button=f.view.root.querySelector('[data-support-complete="11"]');const saving=button.dispatch('click');await button.dispatch('click');assert.equal(f.requests.length,2);assert.deepEqual(f.requests[1],{path:'/api/platform/support/tickets/11',options:{method:'PATCH',body:{status:'completed'}}});pending.resolve({...ticket,status:'completed',completed_at:'2026-11-29T13:00:00Z',completed_by_name:'Suporte Atenva'});await saving;assert.equal(f.view.root.querySelector('[data-support-complete="11"]'),null);const status=f.view.root.querySelector('[data-support-status]');status.value='completed';await status.dispatch('change');assert.match(f.view.root.innerHTML,/Suporte Atenva/);assert.equal(f.toasts.length,1);assert.match(f.requests.at(-1).path,/status=completed/);
});

test('support errors retain the action, reject mismatched ticket identities and ignore stale status ACKs',async()=>{
 const ticket=supportTicket();for(const response of [()=>{throw Error('Sem conexão');},()=>({...ticket,ticket_uuid:'recycled',status:'completed'})]){const f=supportFixture((path,options)=>options?.method?response():[ticket]);await f.controller.render();await f.view.root.querySelector('[data-support-complete="11"]').dispatch('click');assert.equal(f.view.root.querySelector('[data-support-error="11"]').hidden,false);assert.equal(f.view.root.querySelector('[data-support-complete="11"]').disabled,false);assert.equal(f.toasts.length,0);}
 const pending=Promise.withResolvers(),f=supportFixture((path,options)=>options?.method?pending.promise:[ticket]);await f.controller.render();const saving=f.view.root.querySelector('[data-support-complete="11"]').dispatch('click');f.invalidate();const before=f.view.root.innerHTML;pending.resolve({...ticket,status:'completed'});await saving;assert.equal(f.view.root.innerHTML,before);assert.equal(f.toasts.length,0);
});

test('support prints load only through authenticated local routes and revoke private blob URLs when closed or destroyed',async()=>{
 const ticket=supportTicket();ticket.attachments[0].url='https://untrusted.invalid/secret';const f=supportFixture(path=>path.includes('/attachments/')?{id:9,name:'<print>.png',mime_type:'image/png',size:3,data_base64:'AQID'}:[ticket]);await f.controller.render();assert.equal(f.requests.length,1);await f.view.root.querySelector('[data-support-prints="11"]').dispatch('click');assert.equal(f.requests[1].path,'/api/platform/support/tickets/11/attachments/9');assert.equal(f.created.length,1);assert.equal(f.created[0].size,3);const gallery=f.view.root.querySelector('[data-support-gallery="11"]');assert.match(gallery.innerHTML,/blob:fixture\/1|&lt;print&gt;/);assert.doesNotMatch(gallery.innerHTML,/untrusted/);await gallery.querySelector('[data-support-close-prints]').dispatch('click');assert.deepEqual(f.revoked,['blob:fixture/1']);await f.view.root.querySelector('[data-support-prints="11"]').dispatch('click');f.controller.destroy();assert.deepEqual(f.revoked,['blob:fixture/1','blob:fixture/2']);
});

test('support filters status on the server so newer completed tickets cannot hide pending requests and older pages remain reachable',async()=>{
 const dataset=[...Array.from({length:100},(_,i)=>({...supportTicket(),id:i+1,ticket_uuid:'completed-'+i,status:'completed'})),...Array.from({length:101},(_,i)=>({...supportTicket(),id:1000+i,ticket_uuid:'open-'+i,description:i===100?'Solicitação antiga pendente':'Pendente '+i}))];const f=supportFixture(path=>{const query=new URL(path,'https://fixture.test').searchParams,requested=query.get('status'),offset=Number(query.get('offset')||0);return dataset.filter(row=>!requested||row.status===requested).slice(offset,offset+100);});await f.controller.render();assert.ok(f.view.root.querySelector('[data-support-complete="1000"]'));assert.match(f.requests[0].path,/status=open/);assert.doesNotMatch(f.view.root.innerHTML,/Solicitação antiga pendente/);await f.view.root.querySelector('[data-support-next-page]').dispatch('click');assert.match(f.requests.at(-1).path,/offset=100&status=open/);assert.match(f.view.root.innerHTML,/Solicitação antiga pendente/);assert.equal(f.view.root.querySelector('[data-support-next-page]'),null);const filter=f.view.root.querySelector('[data-support-status]');filter.value='completed';await filter.dispatch('change');assert.match(f.requests.at(-1).path,/status=completed/);assert.equal(f.view.root.querySelector('[data-support-complete="1000"]'),null);assert.ok(f.view.root.querySelector('[data-support-ticket="1"]'));
});

function staffWorkspace(){
 const workspace=data();Object.assign(workspace.users[0],{id:9,name:'Proprietário Atenva',is_platform_staff:true,can_edit_identity:true,can_set_password:true,can_edit_email:false,can_edit_role:false,can_manage_access:false,can_delete:false,password_hash:'must-never-be-rendered',password:'must-never-be-echoed'});
 Object.assign(workspace.users[1],{can_set_password:true,can_edit_email:true,can_edit_role:false,can_delete:true,is_platform_staff:true});
 workspace.users.push({id:5,name:'Daniel sintético',email:'daniel@fixture.test',is_master:1,is_platform_staff:true,is_active:1,platform_access_disabled:false,can_edit_identity:true,can_set_password:true,can_edit_email:false,can_edit_role:false,can_manage_access:true,can_delete:true,memberships:[]});return workspace;
}

test('the platform owner can edit their own name and password without email, level, deactivate or delete controls',async()=>{
 const f=fixture({workspace:staffWorkspace()});await f.controller.render();await f.click('#platform-tab-staff');assert.ok(f.view.root.querySelector('[data-platform-edit-user="9"]'));assert.equal(f.view.root.querySelector('[data-platform-toggle-user="9"]'),null);assert.equal(f.view.root.querySelector('[data-platform-delete-user="9"]'),null);await f.click('[data-platform-edit-user="9"]');assert.equal(f.form().elements.namedItem('is_active'),null);assert.equal(f.form().elements.namedItem('role'),null);assert.equal(f.form().elements.namedItem('company_id'),null);assert.ok(Object.hasOwn(f.form().elements.namedItem('email').attributes,'readonly'));const password=f.form().elements.namedItem('password');assert.equal(password.value,'');assert.equal(password.attributes.value,undefined);assert.doesNotMatch(f.view.modal.innerHTML,/must-never-be-rendered|must-never-be-echoed/);assert.match(f.view.modal.innerHTML,/Você precisará entrar novamente/);f.fill('name','Proprietário atualizado');f.fill('email','tampered@fixture.test');f.fill('password','NovaSenhaSegura123!');await f.form().dispatch('submit');assert.deepEqual(f.requests.find(request=>request.options.method==='PATCH'),{path:'/api/platform/users/9',options:{method:'PATCH',timeoutMs:90000,body:{name:'Proprietário atualizado',password:'NovaSenhaSegura123!'}}});assert.equal(password.value,'');
});

test('staff access editing includes optional passwords, preserves a blank password and rejects weak new passwords before PATCH',async()=>{
 const f=fixture({workspace:staffWorkspace()});await f.controller.render();await f.click('#platform-tab-staff');for(const id of [3,5]){assert.ok(f.view.root.querySelector(`[data-platform-edit-user="${id}"]`));assert.ok(f.view.root.querySelector(`[data-platform-toggle-user="${id}"]`));assert.ok(f.view.root.querySelector(`[data-platform-delete-user="${id}"]`));}
 await f.click('[data-platform-edit-user="5"]');assert.equal(f.form().elements.namedItem('role'),null);assert.ok(Object.hasOwn(f.form().elements.namedItem('email').attributes,'readonly'));assert.equal(f.form().elements.namedItem('password').value,'');f.fill('password','apenasminusculas');await f.form().dispatch('submit');assert.equal(f.requests.some(request=>request.options.method==='PATCH'),false);assert.match(f.form().querySelector('[data-platform-form-error]').textContent,/maiúscula, minúscula e número/);assert.equal(f.form().querySelector('[type=submit]').disabled,false);f.fill('name','Daniel atualizado');f.fill('email','not-permitted@fixture.test');f.fill('password','');await f.form().dispatch('submit');assert.deepEqual(f.requests.find(request=>request.options.method==='PATCH').options.body,{name:'Daniel atualizado',is_active:true});
 await f.click('[data-platform-edit-user="3"]');f.fill('password','SenhaNovaDoMembro456!');await f.form().dispatch('submit');assert.equal(f.requests.filter(request=>request.options.method==='PATCH').at(-1).options.body.password,'SenhaNovaDoMembro456!');
});

test('visually disabled platform staff keep their row and use the platform-access marker to reactivate without changing company access',async()=>{
 const workspace=staffWorkspace(),member=workspace.users.find(user=>user.id===5),f=fixture({workspace});f.mutation((_path,options)=>{if(options.method==='PATCH'&&Object.hasOwn(options.body,'is_active'))Object.assign(member,{is_master:options.body.is_active?1:0,platform_access_disabled:!options.body.is_active,is_active:1});return member;});await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-toggle-user="5"]');await tick();assert.equal(member.is_master,0);assert.equal(member.is_active,1);assert.equal(member.platform_access_disabled,true);assert.ok(f.view.root.querySelector('[data-platform-edit-user="5"]'));assert.match(f.view.root.innerHTML,/data-platform-toggle-user="5">Ativar/);assert.deepEqual(f.requests.find(request=>request.options.method==='PATCH').options.body,{is_active:false});await f.click('[data-platform-edit-user="5"]');assert.equal(f.form().elements.namedItem('is_active').value,'0');await f.click('[data-platform-cancel]');await f.click('[data-platform-toggle-user="5"]');await tick();assert.deepEqual(f.requests.filter(request=>request.options.method==='PATCH').at(-1).options.body,{is_active:true});assert.equal(member.platform_access_disabled,false);assert.match(f.view.root.innerHTML,/data-platform-toggle-user="5">Desativar/);
});

test('removing a dual-access staff member requires exact confirmation and reports preserved organization access',async()=>{
 const workspace=staffWorkspace(),member=workspace.users.find(user=>user.id===5),f=fixture({workspace});f.mutation((_path,options)=>{if(options.method==='DELETE'){Object.assign(member,{is_master:0,is_platform_staff:false,platform_access_disabled:false});return {deleted:true,preserved_company_access:true};}return {};});await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-delete-user="5"]');assert.match(f.view.modal.innerHTML,/acesso global à Equipe Atenva/);f.fill('confirmation','nome errado');await f.form().dispatch('submit');assert.equal(f.requests.some(request=>request.options.method==='DELETE'),false);f.fill('confirmation',member.name);await f.form().dispatch('submit');assert.equal(f.requests.find(request=>request.options.method==='DELETE').path,'/api/platform/users/5');assert.equal(f.view.root.querySelector('[data-platform-edit-user="5"]'),null);assert.match(f.toasts.at(-1)[1],/acesso próprio à organização/);assert.equal(member.is_active,1);
});

test('row capabilities and the platform-staff visual marker never grant global administration to other actors',async()=>{
 const workspace=staffWorkspace();workspace.platform.is_owner=false;workspace.capabilities.manage_staff=false;const f=fixture({owner:false,workspace});await f.controller.render();await f.click('#platform-tab-staff');for(const id of [3,5,9])for(const action of ['edit','toggle','delete'])assert.equal(f.view.root.querySelector(`[data-platform-${action}-user="${id}"]`),null);const denied=fixture({allowed:false});denied.state.user.is_platform_staff=true;await assert.rejects(()=>denied.controller.render(),/exclusivo/);assert.equal(denied.requests.length,0);
 const explicit=staffWorkspace();Object.assign(explicit.users[1],{can_set_password:false,can_delete:false});const g=fixture({workspace:explicit});await g.controller.render();await g.click('#platform-tab-staff');assert.equal(g.view.root.querySelector('[data-platform-delete-user="3"]'),null);await g.click('[data-platform-edit-user="3"]');assert.equal(g.form().elements.namedItem('password'),null);
});

test('staff password actions and late responses remain scoped to the initiating owner, company, session and navigation',async()=>{
 for(const invalidate of [f=>{f.state.user.companyId=2;f.scope.key='company2:user9';},f=>f.scope.csrf='session-two',f=>f.scope.navigation++,f=>f.state.user.id=10,f=>f.state.user.isPlatformOwner=false,f=>f.controller.destroy()]){
  const f=fixture({workspace:staffWorkspace()});await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-edit-user="5"]');f.fill('password','SenhaRestrita123!');invalidate(f);await f.form().dispatch('submit');assert.equal(f.requests.some(request=>request.options.method==='PATCH'),false);
  const pending=Promise.withResolvers(),g=fixture({workspace:staffWorkspace()});g.mutation(()=>pending.promise);await g.controller.render();await g.click('#platform-tab-staff');await g.click('[data-platform-edit-user="5"]');g.fill('password','SenhaRestrita123!');const submitting=g.form().dispatch('submit');invalidate(g);const before=g.view.root.innerHTML;pending.resolve({id:5});await submitting;assert.equal(g.view.root.innerHTML,before);assert.equal(g.toasts.length,0);
 }
});

test('destroying the staff workspace erases only its own password draft and never a replacement controller form',async()=>{
 const f=fixture({workspace:staffWorkspace()});await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-edit-user="5"]');f.fill('password','SenhaSomenteDaSessao123!');const oldInput=f.form().elements.namedItem('password');f.view.modal.innerHTML='<form class="platform-admin-form"><input name="password" type="password" value="ReplacementControllerSecret123!"></form>';const replacement=f.form().elements.namedItem('password');f.controller.destroy();assert.equal(oldInput.value,'');assert.equal(replacement.value,'ReplacementControllerSecret123!');
});

test('resend access is a separate action for allowed organization users and owner-self staff without changing credentials',async()=>{
 const workspace=data();for(const user of workspace.users)user.can_resend_access=true;
 const f=fixture({workspace});f.state.user.id=1;f.mutation(()=>({email_sent:true,status:'sent'}));await f.controller.render();await f.click('#platform-tab-access');await f.click('[data-platform-resend-access="4"]');await f.click('#platform-tab-staff');await f.click('[data-platform-resend-access="1"]');await f.click('[data-platform-resend-access="3"]');
 const writes=f.requests.filter(request=>request.options.method);assert.deepEqual(writes.map(request=>request.path),['/api/platform/users/4/resend-access','/api/platform/users/1/resend-access','/api/platform/users/3/resend-access']);for(const request of writes){assert.equal(request.options.method,'POST');assert.deepEqual(request.options.body,{});assert.match(request.options.headers['Idempotency-Key'],/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);}assert.equal(f.form(),null);assert.ok(f.toasts.every(([,message])=>/senha atual/.test(message)));assert.equal(f.view.root.querySelector('[data-platform-resend-status="1"]').textContent,'Link de acesso enviado. Use a senha atual.');
});

test('resend access stays guarded by explicit row permission, current platform authority, account activity and email setup',async()=>{
 const workspace=data();for(const user of workspace.users)user.can_resend_access=true;workspace.users.push({...workspace.users[2],id:5,name:'Pessoa desativada',is_active:0});
 const f=fixture({owner:false,workspace});await f.controller.render();await f.click('#platform-tab-staff');assert.equal(f.view.root.querySelector('[data-platform-resend-access="1"]'),null);assert.equal(f.view.root.querySelector('[data-platform-resend-access="3"]'),null);await f.click('#platform-tab-access');assert.ok(f.view.root.querySelector('[data-platform-resend-access="4"]'));assert.equal(f.view.root.querySelector('[data-platform-resend-access="5"]'),null);
 const denied=data();denied.users[2].can_resend_access=false;const noGrant=fixture({workspace:denied});await noGrant.controller.render();await noGrant.click('#platform-tab-access');assert.equal(noGrant.view.root.querySelector('[data-platform-resend-access="4"]'),null);
 const unavailable=data();unavailable.email={configured:false};unavailable.users[2].can_resend_access=true;const off=fixture({workspace:unavailable});await off.controller.render();await off.click('#platform-tab-access');const button=off.view.root.querySelector('[data-platform-resend-access="4"]');assert.equal(button.disabled,true);await button.dispatch('click');assert.equal(off.requests.filter(request=>request.options.method).length,0);
});

test('pending resend access survives tab repaint and duplicate clicks without creating a second delivery',async()=>{
 const workspace=data();workspace.users[2].can_resend_access=true;const pending=Promise.withResolvers(),f=fixture({workspace});f.mutation(()=>pending.promise);await f.controller.render();await f.click('#platform-tab-access');const original=f.view.root.querySelector('[data-platform-resend-access="4"]'),sending=original.dispatch('click');assert.equal(original.disabled,true);await original.dispatch('click');await f.click('#platform-tab-system');await f.click('#platform-tab-access');const replacement=f.view.root.querySelector('[data-platform-resend-access="4"]');assert.equal(replacement.disabled,true);await replacement.dispatch('click');assert.equal(f.requests.filter(request=>request.options.method).length,1);pending.resolve({email_sent:true,status:'sent'});await sending;assert.equal(replacement.disabled,false);assert.equal(f.view.root.querySelector('[data-platform-resend-status="4"]').textContent,'Link de acesso enviado. Use a senha atual.');
});

test('resend access retries retain the delivery key and never report an unconfirmed provider result as sent',async()=>{
 const workspace=data();workspace.users[2].can_resend_access=true;let attempts=0;const f=fixture({workspace});f.mutation(()=>{attempts++;if(attempts===1)throw Error('Resposta não confirmada');return attempts===2?{email_sent:false}:{email_sent:true,status:'sent'};});await f.controller.render();await f.click('#platform-tab-access');await f.click('[data-platform-resend-access="4"]');assert.match(f.view.root.querySelector('[data-platform-resend-status="4"]').textContent,/Resposta não confirmada/);await f.click('[data-platform-resend-access="4"]');assert.match(f.view.root.querySelector('[data-platform-resend-status="4"]').textContent,/não confirmou/);assert.ok(f.toasts.every(([title])=>title!=='Acesso reenviado'));await f.click('[data-platform-resend-access="4"]');const writes=f.requests.filter(request=>request.options.method);assert.equal(writes[0].options.headers['Idempotency-Key'],writes[1].options.headers['Idempotency-Key']);assert.equal(writes[1].options.headers['Idempotency-Key'],writes[2].options.headers['Idempotency-Key']);await f.click('[data-platform-resend-access="4"]');assert.notEqual(f.requests.at(-1).options.headers['Idempotency-Key'],writes[0].options.headers['Idempotency-Key']);
});

test('organization-filtered access links use only an active selected membership and fresh handlers stay scoped',async()=>{
 const workspace=data();workspace.users[2].can_resend_access=true;workspace.users[2].memberships.push({id:2,name:'Empresa Beta',role:'manager',is_active:0});const f=fixture({workspace});f.mutation(()=>({email_sent:true,status:'sent'}));await f.controller.render();await f.click('#platform-tab-access');const mode=f.view.root.querySelector('#platform-access-mode');mode.value='organizations';await mode.dispatch('change');let company=f.view.root.querySelector('#platform-access-company');company.value='2';await company.dispatch('change');assert.equal(f.view.root.querySelector('[data-platform-resend-access="4"]').disabled,true);await f.click('[data-platform-resend-access="4"]');assert.equal(f.requests.filter(request=>request.options.method).length,0);company=f.view.root.querySelector('#platform-access-company');company.value='1';await company.dispatch('change');await f.click('[data-platform-resend-access="4"]');assert.deepEqual(f.requests.at(-1).options.body,{company_id:1});
 for(const invalidate of [g=>g.scope.csrf='new-session',g=>g.scope.navigation++,g=>g.state.user.id++,g=>g.state.user.isPlatformAdmin=false,g=>g.controller.destroy()]){
  const w=data();w.users[2].can_resend_access=true;const pending=Promise.withResolvers(),g=fixture({workspace:w});g.mutation(()=>pending.promise);await g.controller.render();await g.click('#platform-tab-access');const button=g.view.root.querySelector('[data-platform-resend-access="4"]'),sending=button.dispatch('click');invalidate(g);await button.dispatch('click');assert.equal(g.requests.filter(request=>request.options.method).length,1);pending.resolve({email_sent:true,status:'sent'});await sending;assert.equal(g.toasts.length,0);assert.equal(button.disabled,true);
 }
});


test('access actions stay in one collapsed list per person and close after choosing an action or Escape',async()=>{
 const workspace=data();workspace.users.push({...workspace.users[2],id:5,name:'Outra pessoa'});
 const f=fixture({workspace});await f.controller.render();await f.click('#platform-tab-access');
 const lists=f.view.root.querySelectorAll('[data-access-actions]');assert.equal(lists.length,2);assert.ok(lists.every(list=>list.tag==='details'&&!list.open));assert.match(f.view.root.innerHTML,/<summary aria-label="Ações de Cliente &lt;Pessoa&gt;">Ações/);
 lists[0].open=true;await lists[0].dispatch('toggle');lists[1].open=true;await lists[1].dispatch('toggle');assert.equal(lists[0].open,false);
 const edit=lists[1].querySelector('[data-platform-edit-user="5"]');assert.ok(edit);await lists[1].dispatch('click',{target:{closest:selector=>selector==='button'?edit:null}});assert.equal(lists[1].open,false);await edit.dispatch('click');assert.ok(f.form());
 lists[1].open=true;let prevented=false;await lists[1].dispatch('keydown',{key:'Escape',preventDefault(){prevented=true;}});assert.equal(lists[1].open,false);assert.equal(prevented,true);assert.equal(lists[1].querySelector('summary').focused,true);
 await f.click('#platform-tab-staff');assert.ok(f.view.root.querySelector('[data-access-actions]'));assert.equal(f.view.root.querySelector('[data-platform-delete-user="1"]'),null);
});


function editableOwnerWorkspace(){const workspace=staffWorkspace();Object.assign(workspace.users.find(user=>user.id===9),{can_edit_email:true});return workspace;}

test('the authorized platform owner can update their email and reauthenticate without reading the revoked workspace',async()=>{
 const f=fixture({workspace:editableOwnerWorkspace()});f.mutation((_path,options)=>({id:9,email:String(options.body.email).trim().toLowerCase(),reauthenticate_required:true}));
 await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-edit-user="9"]');
 assert.equal(Object.hasOwn(f.form().elements.namedItem('email').attributes,'readonly'),false);
 for(const name of ['role','company_id','is_active'])assert.equal(f.form().elements.namedItem(name),null);
 assert.equal(f.view.root.querySelector('[data-platform-toggle-user="9"]'),null);assert.equal(f.view.root.querySelector('[data-platform-delete-user="9"]'),null);
 f.fill('email','  Novo.Proprietario@fixture.test  ');const form=f.form();await form.dispatch('submit');
 assert.equal(f.requests.filter(request=>request.path==='/api/platform/workspace').length,1);assert.equal(f.requests.filter(request=>request.options.method==='PATCH').length,1);
 assert.deepEqual(f.ownAccessChanges,[{email:'novo.proprietario@fixture.test',emailChanged:true,passwordChanged:false}]);assert.equal(form.querySelector('[data-platform-form-error]').hidden,true);assert.equal(f.toasts.length,0);
});

test('own password changes clear revealed secrets before reauthentication and never fetch with the revoked session',async()=>{
 const f=fixture({workspace:editableOwnerWorkspace()});f.mutation(()=>({id:9,email:'owner@fixture.test',reauthenticate_required:true}));
 await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-edit-user="9"]');const password=f.form().elements.namedItem('password');password.setAttribute('data-password-visibility-input','');password.setAttribute('type','text');f.fill('password','NovaSenhaDoProprietario123!');
 await f.form().dispatch('submit');assert.equal(password.value,'');assert.equal(f.requests.filter(request=>request.path==='/api/platform/workspace').length,1);assert.deepEqual(f.ownAccessChanges,[{email:'owner@fixture.test',emailChanged:false,passwordChanged:true}]);
});

test('own name-only updates, normalized unchanged email and a blank optional password preserve the current session',async()=>{
 const f=fixture({workspace:editableOwnerWorkspace()});f.mutation(()=>({id:9,email:'owner@fixture.test',reauthenticate_required:false}));
 await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-edit-user="9"]');f.fill('name','Proprietário com novo nome');f.fill('email',' OWNER@FIXTURE.TEST ');f.fill('password','');await f.form().dispatch('submit');
 const write=f.requests.find(request=>request.options.method==='PATCH');assert.equal(write.options.body.name,'Proprietário com novo nome');assert.equal(Object.hasOwn(write.options.body,'password'),false);assert.equal(f.ownAccessChanges.length,0);assert.equal(f.requests.filter(request=>request.path==='/api/platform/workspace').length,2);assert.equal(f.toasts.at(-1)[0],'Acesso atualizado');
});

test('editing another staff member email or password does not terminate the acting owner session',async()=>{
 const f=fixture({workspace:staffWorkspace()});f.mutation(()=>({id:3,email:'novo.membro@fixture.test',reauthenticate_required:false}));
 await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-edit-user="3"]');f.fill('email','novo.membro@fixture.test');f.fill('password','NovaSenhaDoMembro123!');const password=f.form().elements.namedItem('password');password.setAttribute('data-password-visibility-input','');password.setAttribute('type','text');await f.form().dispatch('submit');
 assert.equal(password.value,'');assert.equal(f.ownAccessChanges.length,0);assert.equal(f.requests.filter(request=>request.path==='/api/platform/workspace').length,2);assert.equal(f.toasts.at(-1)[0],'Acesso atualizado');
});

test('own email edits honor explicit identity and email capabilities without restoring protected role or deletion controls',async()=>{
 for(const flags of [{can_edit_email:false},{can_edit_identity:false,can_edit_email:true}]){
  const workspace=editableOwnerWorkspace();Object.assign(workspace.users.find(user=>user.id===9),flags);const f=fixture({workspace});await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-edit-user="9"]');assert.ok(Object.hasOwn(f.form().elements.namedItem('email').attributes,'readonly'));f.fill('email','forged@fixture.test');await f.form().dispatch('submit');assert.equal(Object.hasOwn(f.requests.find(request=>request.options.method==='PATCH').options.body,'email'),false);assert.equal(f.ownAccessChanges.length,0);
 }
});

test('a stale own email response never starts reauthentication or changes another current scope',async()=>{
 for(const invalidate of [f=>f.scope.csrf='another-session',f=>f.scope.navigation++,f=>{f.state.user.companyId=2;f.scope.key='company-two';},f=>f.state.user.id=10,f=>f.controller.destroy()]){
  const pending=Promise.withResolvers(),f=fixture({workspace:editableOwnerWorkspace()});f.mutation(()=>pending.promise);await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-edit-user="9"]');f.fill('email','nova.identidade@fixture.test');const form=f.form(),submitting=form.dispatch('submit');invalidate(f);pending.resolve({id:9,email:'nova.identidade@fixture.test',reauthenticate_required:true});await submitting;assert.equal(f.ownAccessChanges.length,0);assert.equal(f.requests.filter(request=>request.path==='/api/platform/workspace').length,1);assert.equal(form.querySelector('[data-platform-form-error]').hidden,true);assert.equal(f.toasts.length,0);
 }
});

test('cancel and destroy clear revealed password drafts while preserving a replacement controller form',async()=>{
 for(const cancel of [true,false]){
  const f=fixture({workspace:editableOwnerWorkspace()});await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-edit-user="9"]');const secret=f.form().elements.namedItem('password');secret.setAttribute('type','text');secret.setAttribute('data-password-visibility-input','');secret.value='RevealedSecretThatMustBeCleared123!';
  if(cancel)await f.click('[data-platform-cancel]');else{f.view.modal.innerHTML='<form class="platform-admin-form"><input name="password" type="text" data-password-visibility-input value="ReplacementSecret123!"></form>';f.controller.destroy();assert.equal(f.form().elements.namedItem('password').value,'ReplacementSecret123!');}
  assert.equal(secret.value,'');assert.equal(f.ownAccessChanges.length,0);
 }
});

test('own email change detection stops modal replay and post-save reads even before the runtime invalidates its session',async()=>{
 const f=fixture({workspace:editableOwnerWorkspace()}),changes=[];f.runtime.onOwnAccessChanged=async value=>changes.push(value);f.mutation(()=>({id:9}));await f.controller.render();await f.click('#platform-tab-staff');await f.click('[data-platform-edit-user="9"]');f.fill('email','without-refresh-flag@fixture.test');const form=f.form();await form.dispatch('submit');await form.dispatch('submit');
 assert.deepEqual(changes,[{email:'without-refresh-flag@fixture.test',emailChanged:true,passwordChanged:false}]);assert.equal(f.requests.filter(request=>request.options.method==='PATCH').length,1);assert.equal(f.requests.filter(request=>request.path==='/api/platform/workspace').length,1);assert.equal(form.querySelector('[data-platform-form-error]').hidden,true);assert.equal(f.toasts.length,0);
});

function metricWorkspace(owner=true){
 const workspace=data(owner);
 workspace.companies.push({id:7,name:'Avaliação <Empresa>',slug:'avaliacao',status:'trial',plan:'business',member_count:2,max_users:10,pending_invite_count:1,trial_ends_at:'2099-01-15T00:00:00.000Z'});
 workspace.users.find(user=>user.id===4).memberships.push({id:2,name:'Empresa <Beta>',role:'manager',is_active:1,status:'suspended'});
 workspace.users.push({id:5,name:'Cliente inativo',email:'inactive@fixture.test',is_active:0,memberships:[{id:1,name:'Organização Alpha',role:'agent',is_active:1}]});
 workspace.users.push({id:6,name:'Equipe desativada',email:'disabled-staff@fixture.test',is_active:1,is_master:0,is_platform_staff:true,platform_access_disabled:true,memberships:[{id:1,name:'Organização Alpha',role:'owner',is_active:1}]});
 workspace.metrics={...workspace.metrics,companies:3,active_companies:1,trial_companies:1,users:2,active_users:1,staff:3};
 return workspace;
}

test('all five platform metric buttons open exact read-only detail lists without requests or changing the current list',async()=>{
 const workspace=metricWorkspace(),f=fixture({workspace});await f.controller.render();const before=f.view.root.innerHTML;
 for(const [key,ids]of [['companies',[1,2,7]],['active_companies',[1]],['trial_companies',[7]],['active_users',[4]],['staff',[1,3,6]]]){
  const button=f.view.root.querySelector(`[data-platform-metric="${key}"]`);assert.equal(button.tag,'button');assert.equal(button.attributes.type,'button');assert.equal(button.attributes['aria-haspopup'],'dialog');assert.match(button.attributes['aria-label'],/Ver detalhes/);
  await button.dispatch('click');const detail=f.view.modal.querySelector('[data-platform-metric-detail]');assert.equal(detail.dataset.platformMetricDetail,key);
  assert.equal(Number(detail.querySelector('[data-platform-metric-total]').dataset.platformMetricTotal),workspace.metrics[key]);
  assert.deepEqual(detail.querySelectorAll('[data-platform-metric-row]').map(row=>Number(row.dataset.platformMetricRow)),ids);
  assert.equal(detail.querySelector('form'),null);assert.equal(detail.querySelectorAll('button').length,1);assert.equal(f.view.root.innerHTML,before);
  await detail.querySelector('[data-close-platform-metric]').dispatch('click');assert.equal(detail.isConnected,false);
 }
 assert.equal(f.requests.length,1);assert.deepEqual(f.activations,[]);
});

test('metric details retain independent organization roles, exclude staff from customers and escape supplied text',()=>{
 const workspace=metricWorkspace(),client=platformMetricDetails(workspace,'active_users'),team=platformMetricDetails(workspace,'staff');
 assert.deepEqual(client.entries.map(entry=>entry.id),[4]);assert.equal(client.count,1);assert.deepEqual(team.entries.map(entry=>entry.id),[1,3,6]);assert.equal(team.count,3);
 const markup=platformMetricDetailMarkup(workspace,'active_users',{escapeHtml});assert.match(markup,/Cliente &lt;Pessoa&gt;/);assert.match(markup,/Empresa &lt;Beta&gt;/);assert.match(markup,/Atendente/);assert.match(markup,/Gestor/);assert.match(markup,/Suspensa/);assert.doesNotMatch(markup,/Equipe Atenva|disabled-staff|Cliente inativo|<Pessoa>|<Beta>/);
 const companies=platformMetricDetailMarkup(workspace,'trial_companies',{escapeHtml});assert.match(companies,/Avaliação &lt;Empresa&gt;/);assert.match(companies,/Fim da avaliação/);assert.match(companies,/Convites pendentes/);assert.match(companies,/Profissional/);
 assert.equal(platformMetricDetails(workspace,'__proto__'),null);assert.equal(platformMetricDetailMarkup(workspace,'unknown',{escapeHtml}),'');
});

test('empty metric details and non-owner staff details remain informative and read-only',async()=>{
 const workspace=metricWorkspace(false),f=fixture({owner:false,workspace});await f.controller.render();await f.click('[data-platform-metric="staff"]');assert.match(f.view.modal.innerHTML,/Equipe desativada/);assert.match(f.view.modal.innerHTML,/Acesso inativo/);assert.equal(f.view.modal.querySelector('[data-platform-edit-user]'),null);assert.equal(f.requests.length,1);
 const empty=fixture({workspace:{...data(),companies:[],users:[],metrics:{companies:0,active_companies:0,trial_companies:0,users:0,active_users:0,staff:0}}});await empty.controller.render();
 for(const key of ['companies','active_companies','trial_companies','active_users','staff']){await empty.click(`[data-platform-metric="${key}"]`);assert.match(empty.view.modal.innerHTML,/Nenhum registro neste indicador/);assert.equal(empty.view.modal.querySelectorAll('[data-platform-metric-row]').length,0);assert.equal(empty.view.modal.querySelector('[data-platform-metric-total]').dataset.platformMetricTotal,'0');}
 assert.equal(empty.requests.length,1);
});

test('stale platform cards cannot open details after context or platform access changes',async()=>{
 for(const invalidate of [f=>f.state.user.isPlatformAdmin=false,f=>f.scope.navigation++,f=>f.scope.csrf='another-session',f=>f.state.view='overview']){
  const f=fixture({workspace:metricWorkspace()});await f.controller.render();const button=f.view.root.querySelector('[data-platform-metric="companies"]');invalidate(f);await button.dispatch('click');assert.equal(f.view.modal.innerHTML,'');assert.equal(f.requests.length,1);
 }
});


test('platform existing-access actions use the shared lazy organization selector and preserve direct creation',async()=>{
 const f=fixture({workspace:metricWorkspace()}),opens=[];
 f.runtime.loadCompanyMemberLink=async()=>({openCompanyMemberLink:options=>opens.push(options)});
 await f.controller.render();await f.click('[data-platform-link-company="1"]');
 assert.equal(opens.length,1);assert.equal(opens[0].platform,true);assert.equal(opens[0].companyId,1);assert.equal(opens[0].companyName,'Organização Alpha');assert.equal(opens[0].isCurrent(),true);assert.equal(opens[0].companies.length,3);
 assert.equal(f.view.root.querySelector('[data-platform-link-company="2"]'),null,'suspended organizations do not offer linking');
 await f.click('#platform-tab-access');assert.ok(f.view.root.querySelector('[data-platform-direct]'));assert.ok(f.view.root.querySelector('[data-platform-invite]'));await f.click('[data-platform-link-existing]');
 assert.equal(opens.length,2);assert.equal(opens[1].companyId,undefined);assert.equal(opens[0].isCurrent(),false,'reopening invalidates the earlier association dialog');
 await opens[1].onLinked();assert.equal(f.requests.filter(request=>request.path==='/api/platform/workspace').length,2);assert.equal(opens[1].isCurrent(),false);
});

test('late existing-access code imports and revoked capabilities cannot open a platform link dialog',async()=>{
 const pending=Promise.withResolvers(),f=fixture(),opens=[];
 f.runtime.loadCompanyMemberLink=()=>pending.promise;await f.controller.render();await f.click('#platform-tab-access');const opening=f.click('[data-platform-link-existing]');f.scope.csrf='other-session';pending.resolve({openCompanyMemberLink:options=>opens.push(options)});await opening;assert.equal(opens.length,0);assert.equal(f.requests.length,1);
 const denied=fixture({workspace:{...data(),capabilities:{...data().capabilities,direct_access:false}}});await denied.controller.render();assert.equal(denied.view.root.querySelector('[data-platform-link-company]'),null);await denied.click('#platform-tab-access');assert.equal(denied.view.root.querySelector('[data-platform-link-existing]'),null);
});

test('a protected organization may stay visible without offering the existing-access action',async()=>{
 const workspace=metricWorkspace();workspace.companies.find(company=>company.id===1).can_link_existing=false;
 const f=fixture({workspace});await f.controller.render();assert.equal(f.view.root.querySelector('[data-platform-link-company="1"]'),null);assert.ok(f.view.root.querySelector('[data-platform-open-company="1"]'));assert.ok(f.view.root.querySelector('[data-platform-link-company="7"]'));
});
