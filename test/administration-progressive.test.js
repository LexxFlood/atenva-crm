import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';

const source=readFileSync(new URL('../public/assets/administration-workspace.js',import.meta.url),'utf8');
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const captureContext=app.split('\n').find(line=>line.startsWith('function lazyWorkspaceContext('));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});return {promise,resolve,reject};};
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

// A small event/markup host runs the complete production renderer and its handlers.
// It does not supply loading state, permission decisions or request orchestration.
function dom(){
 let nodes=[],markup='',writes=0;
 const matches=(node,selector)=>selector.split(',').some(part=>{const value=part.trim();if(value.startsWith('#'))return node.id===value.slice(1);if(value.startsWith('.'))return node.classes.includes(value.slice(1));if(value.startsWith('[')){const m=value.match(/^\[([^=\]]+)(?:=[\"']?([^\"'\]]+)[\"']?)?\]$/);return m&&Object.hasOwn(node.attributes,m[1])&&(m[2]===undefined||node.attributes[m[1]]===m[2]);}return node.tag===value;});
 function node(tag='div',attributes={}){
  let html='';const events=new Map(),fields={};const item={tag,tagName:tag.toUpperCase(),attributes,classes:(attributes.class||'').split(' '),id:attributes.id||'',dataset:Object.fromEntries(Object.entries(attributes).filter(([key])=>key.startsWith('data-')).map(([key,value])=>[key.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),value])),isConnected:true,disabled:Object.hasOwn(attributes,'disabled'),open:false,textContent:'',value:attributes.value||'',children:[],elements:new Proxy(fields, {get(target,key){if(key==='namedItem')return name=>target[name]||=(node('input'));return target[key]||=(node('input'));}}),focus(){},reset(){this.resetCount=(this.resetCount||0)+1;},
   setAttribute(key,value){this.attributes[key]=String(value);},getAttribute(key){return this.attributes[key];},
   addEventListener(event,handler){const list=events.get(event)||[];list.push(handler);events.set(event,list);},
   async dispatch(event){const payload={currentTarget:this,target:this,preventDefault(){}};for(const handler of events.get(event)||[])await handler(payload);await this['on'+event]?.(payload);},
   querySelector(selector){if(this.id==='admin-users')return nodes.find(candidate=>matches(candidate,selector))||usersBody.children.find(candidate=>matches(candidate,selector))||null;return this.querySelectorAll(selector)[0]||null;},
   querySelectorAll(selector){const candidates=this.id==='admin-users'?usersBody.children:this.renderedChildren?this.children:this.ownerNodes?this.ownerNodes.filter(candidate=>candidate.start>this.start&&candidate.start<this.end):this.children;return candidates.filter(candidate=>matches(candidate,selector));},
   get innerHTML(){return html;},set innerHTML(value){this.children.forEach(child=>child.isConnected=false);html=String(value);this.children=parse(html);this.renderedChildren=true;},insertAdjacentHTML(position,value){if(position==='afterend'){const next=nodes.findIndex(candidate=>candidate.start>=this.end);nodes.splice(next<0?nodes.length:next,0,...parse(String(value)));return;}this.innerHTML=html+value;}};return item;
 }
 function parse(html){const result=[],stack=[],voids=new Set(['input','img','br','hr','meta','link']);for(const match of html.matchAll(/<(\/?)(\w+)\b([^>]*)>/g)){const[,closing,tag,text]=match;if(closing){for(let current=stack.length-1;current>=0;current--){const parent=stack.pop();parent.end=match.index;if(parent.tag===tag)break;}continue;}const item=node(tag,Object.fromEntries([...text.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([,key,value])=>[key,value||''])));item.start=match.index;item.end=html.length;item.ownerNodes=result;result.push(item);if(!voids.has(tag))stack.push(item);}return result;}

 const host=node(),usersBody=node('div',{'data-admin-users-body':''}),usersCount=node('span',{'data-admin-users-count':''});
 Object.defineProperty(host,'innerHTML',{get:()=>markup,set(value){markup=String(value);writes++;nodes.forEach(item=>item.isConnected=false);nodes=parse(markup);const body=nodes.find(item=>Object.hasOwn(item.attributes,'data-admin-users-body'));Object.assign(usersBody,{isConnected:true,children:[]});if(body)nodes[nodes.indexOf(body)]=usersBody;const count=nodes.find(item=>Object.hasOwn(item.attributes,'data-admin-users-count'));if(count)nodes[nodes.indexOf(count)]=usersCount;usersCount.textContent='Carregar ao abrir';usersBody.innerHTML='<p>Abra esta lista para carregar os acessos.</p>';}});
 const document={querySelector(selector){if(selector==='#view-administration')return host;if(selector.includes('.admin-section[open]'))return nodes.find(item=>item.classes.includes('admin-section')&&item.open)||null;if(selector==='#view-administration .deleted-profiles')return nodes.find(item=>item.classes.includes('deleted-profiles'))||null;if(selector.startsWith('#view-administration '))return nodes.find(item=>matches(item,selector.split(' ').at(-1)))||null;return nodes.find(item=>matches(item,selector))||null;},querySelectorAll(selector){if(selector==='#view-administration .admin-menu > .admin-section')return nodes.filter(item=>item.classes.includes('admin-section'));return nodes.filter(item=>matches(item,selector));},getElementById(id){return nodes.find(item=>item.id===id)||null;}};
 return {document,host,usersBody,usersCount,get writes(){return writes;},section:()=>document.getElementById('admin-users')};
}

function fixture({master=true,role='admin',allowView=role!=='agent',capabilities={}}={}){
 const view=dom(),reads=[],toasts=[],context={canAccessAgentKnowledge,isAgentKnowledgeView,administrationRenderVersion:0,navigationToken:1,csrfToken:'session-one',scope:'company1:user3',state:{view:'administration',user:{id:3,companyId:1,companyName:'Empresa atual',isMaster:master,isGeneralAdmin:master,role,companyRole:role},users:[{id:999,name:'Outro contexto',is_active:1}]},
  loadCompanyMemberLink:async()=>({openCompanyMemberLink:options=>{context.memberLink=options;}}),
  scopedPreference:()=>context.scope,companyRequestHeaders:()=>({'X-Atenva-Company':'1'}),document:view.document,escapeHtml,icon:()=>'<svg></svg>',location:{origin:'http://local'},canUse:(_user,key)=>key==='account.view'&&allowView,manageContactTypes:options=>{context.catalog=options;},manageLeadSources:options=>{context.catalog=options;},manageLossReasons:options=>{context.catalog=options;},manageCompanyTaskTypes:options=>{context.catalog=options;},applyCompanyBrand(){},initials:name=>name.slice(0,2),openTextSizeSettings(){context.readingOpens=(context.readingOpens||0)+1;},relativeTime:String,toast:(...args)=>toasts.push(args),
  api:(path,options={})=>{reads.push({path,options});if(path==='/api/users?scope=team'){const pending=deferred();reads.at(-1).pending=pending;return pending.promise;}if(options.method)return Promise.resolve({});if(path==='/api/administration/workspace')return Promise.resolve({company_id:1,company:{id:1,name:'Empresa atual'},capabilities:{view_settings:true,edit_profile:role==='admin',view_team:true,manage_team:role!=='agent',invite:role!=='agent',view_history:true,manage_permissions:role==='admin',manage_whatsapp:role!=='agent',invite_roles:role==='admin'?['admin','manager','agent']:['manager','agent'],...capabilities},companies:[{id:1,name:'Empresa atual',status:'active'}],profile:{id:1,name:'Empresa atual',theme_mode:'light'},email:{configured:true}});throw Error(`Unexpected Administration read: ${path}`);}};
 context.FormData=class{constructor(form){this.values=Object.entries(form.data||{});}[Symbol.iterator](){return this.values[Symbol.iterator]();}};
 const runtime={...context,get csrfToken(){return context.csrfToken;},get navigationToken(){return context.navigationToken;},captureContext:runInNewContext('('+captureContext+')',context)};
 const create=runInNewContext(source.replace('export function createAdministrationWorkspace','function createAdministrationWorkspace')+'\ncreateAdministrationWorkspace',context);
 const render=create(runtime).render;
 const accesses=()=>reads.filter(read=>read.path==='/api/users?scope=team');
 const open=async()=>{view.section().open=true;await view.section().dispatch('toggle');await tick();};
 return {context,render,view,reads,accesses,open,toasts};
}
const users=()=>[{id:3,name:'Titular',email:'titular@example.test',is_active:1,is_master:1,is_general_admin:1,can_manage_access:false,can_edit_identity:false},{id:7,name:'Atendente & equipe',email:'equipe@example.test',is_active:1,company_id:1,company_role:'agent',can_manage_access:true,can_edit_identity:true,can_edit_role:true,identity_editable:true},{id:8,name:'Inativo',is_active:0,company_id:1,company_role:'agent',can_manage_access:true,can_edit_role:true}];

test('Administration paints settings before requesting the collapsed access list',async()=>{
 const f=fixture();await f.render();assert.deepEqual(f.reads.map(read=>read.path),['/api/administration/workspace']);assert.equal(f.accesses().length,0);assert.match(f.view.host.innerHTML,/Empresa atual/);assert.match(f.view.host.innerHTML,/Preferências da empresa/);assert.ok(f.view.document.getElementById('admin-whatsapp-numbers'),'the lazy WhatsApp menu is available without a catalog request');assert.doesNotMatch(f.view.host.innerHTML,/Outro contexto|admin-users-table/);
 const writes=f.view.writes;await f.open();assert.equal(f.accesses().length,1);assert.equal(f.view.usersCount.textContent,'Carregando…');assert.match(f.view.usersBody.innerHTML,/Carregando acessos/);assert.equal(f.view.writes,writes);
 await f.open();assert.equal(f.accesses().length,1,'Repeated toggles share the same read');
 f.accesses()[0].pending.resolve(users());await tick();assert.equal(f.view.usersCount.textContent,'2 ativos');assert.match(f.view.usersBody.innerHTML,/Atendente &amp; equipe/);assert.equal(f.view.writes,writes,'Only the access body changes');assert.equal(f.view.usersBody.getAttribute('aria-busy'),'false');
 await f.open();assert.equal(f.accesses().length,1);assert.equal(f.accesses()[0].options.fresh,true);assert.equal(f.accesses()[0].options.headers['X-Atenva-Company'],'1');assert.equal(f.accesses()[0].options.headers['X-CSRF-Token'],'session-one');
});

test('a failed access read keeps settings usable and offers a fresh retry without fake zero counts',async()=>{
 const f=fixture();await f.render();await f.open();f.accesses()[0].pending.reject(Error('Sem conexão <offline>'));await tick();assert.equal(f.view.usersCount.textContent,'Não carregado');assert.match(f.view.usersBody.innerHTML,/Sem conexão &lt;offline&gt;/);assert.doesNotMatch(f.view.usersBody.innerHTML,/Nenhum acesso/);assert.match(f.view.host.innerHTML,/company-customization-form/);
 await f.view.usersBody.querySelector('[data-retry-admin-users]').dispatch('click');await tick();assert.equal(f.accesses().length,2);assert.equal(f.accesses()[1].options.fresh,true);f.accesses()[1].pending.resolve([]);await tick();assert.equal(f.view.usersCount.textContent,'0 ativos');assert.match(f.view.usersBody.innerHTML,/Nenhum acesso encontrado/);
});

test('late access responses cannot update DOM or shared data after scope, user, session, navigation or render changes',async()=>{
 for(const invalidate of [f=>f.context.scope='company2:user3',f=>f.context.scope='company1:user4',f=>f.context.csrfToken='session-two',f=>f.context.navigationToken++,f=>f.context.state.view='pipeline',f=>f.context.state.user.isMaster=false]){
  for(const failed of [false,true]){const f=fixture();await f.render();await f.open();const html=f.view.usersBody.innerHTML;invalidate(f);if(failed)f.accesses()[0].pending.reject(Error('Erro antigo'));else f.accesses()[0].pending.resolve(users());await tick();assert.equal(f.view.usersBody.innerHTML,html);assert.equal(f.context.state.users[0].id,999);}
 }
});

test('the fresh list keeps protected identities and tenant roles enforced, including stale action handlers',async()=>{
 const f=fixture({master:false});await f.render();await f.open();assert.equal(f.accesses()[0].path,'/api/users?scope=team');f.accesses()[0].pending.resolve(users());await tick();
 const protectedStatus=f.view.usersBody.children.find(item=>item.dataset.userStatus==='3');assert.equal(protectedStatus,undefined);assert.equal(f.reads.filter(read=>read.options.method).length,0);assert.match(f.view.usersBody.innerHTML,/data-access-actions/);
 assert.equal(f.view.usersBody.children.some(item=>item.dataset.deleteUser==='3'),false);const role=f.view.usersBody.children.find(item=>item.dataset.userRole==='7');role.value='manager';await role.dispatch('change');assert.equal(f.reads.at(-1).path,'/api/users/7');assert.equal(f.reads.at(-1).options.body.company_id,1);assert.equal(f.reads.at(-1).options.headers['X-CSRF-Token'],'session-one');
 f.context.csrfToken='session-two';role.value='admin';const before=f.reads.length;await role.dispatch('change');assert.equal(f.reads.length,before);
});

test('account view permission is required before rendering or requesting account data',async()=>{
 const f=fixture({master:false,role:'agent'});await assert.rejects(f.render(),/não tem acesso/);assert.equal(f.reads.length,0);assert.equal(f.view.host.innerHTML,'');
});

test('a successful access mutation keeps the section open and reads fresh rows without replaying old actions',async()=>{
 const f=fixture();await f.render();await f.open();f.accesses()[0].pending.resolve(users());await tick();
 const status=f.view.usersBody.children.find(item=>item.dataset.userStatus==='7');await status.dispatch('click');await tick();
 assert.equal(f.reads.find(read=>read.options.method==='PATCH').path,'/api/users/7');assert.equal(f.view.section().open,true);assert.equal(f.accesses().length,2);assert.equal(f.view.usersCount.textContent,'Carregando…');
 const changed=users().map(user=>({...user,is_active:user.id===7?0:user.is_active}));f.accesses()[1].pending.resolve(changed);await tick();assert.equal(f.view.usersCount.textContent,'1 ativos');
 const count=f.reads.length;await status.dispatch('click');assert.equal(f.reads.length,count,'The detached old handler cannot mutate');
});

test('the account workspace contains only the current organization and never loads platform administration',async()=>{
 const f=fixture();await f.render();assert.match(f.view.host.innerHTML,/Configurações da Conta/);assert.doesNotMatch(f.view.host.innerHTML,/Organização e ambientes|Criar acesso direto|Onboarding Manager|Todas as empresas/);
 await f.open();f.accesses()[0].pending.resolve(users().map(user=>({...user,company_name:'Nome externo que não deve ser usado',memberships:[{name:'Outra empresa'}]})));await tick();assert.doesNotMatch(f.view.usersBody.innerHTML,/Nome externo|Outra empresa/);assert.match(f.view.usersBody.innerHTML,/Empresa atual/);assert.equal(f.reads.some(read=>read.path.startsWith('/api/platform/')||read.path==='/api/companies'),false);
});

test('reading settings live in company preferences and keep the personal action available for every permitted account role',async()=>{
 for(const role of ['admin','manager','agent']){
  const f=fixture({master:false,role,allowView:true});await f.render();const button=f.view.document.getElementById('admin-text-size'),preferences=f.view.document.getElementById('admin-company-preferences'),personalization=f.view.document.getElementById('admin-customization');
  assert.equal(preferences.querySelector('#admin-text-size'),button);assert.equal(personalization.querySelector('#admin-text-size'),null);assert.equal(f.view.document.querySelectorAll('#admin-text-size').length,1);assert.equal(button.disabled,false);assert.match(f.view.host.innerHTML,/Configurações de leitura/);assert.match(f.view.host.innerHTML,/Personalize sua leitura neste dispositivo/);
  const user=JSON.stringify(f.context.state.user),reads=f.reads.length;await button.dispatch('click');assert.equal(f.context.readingOpens,1);assert.equal(JSON.stringify(f.context.state.user),user);assert.equal(f.reads.length,reads,'opening personal reading settings must not perform a company mutation');
 }
});

test('an explicitly permitted attendant reads account settings and catalogs without any mutation controls',async()=>{
 const f=fixture({master:false,role:'agent',allowView:true,capabilities:{edit_profile:true,manage_team:true,invite:true,manage_permissions:true}});await f.render();
 assert.doesNotMatch(f.view.host.innerHTML,/Salvar personalização|id="company-role-permissions"/);assert.match(f.view.host.innerHTML,/fieldset disabled/);assert.equal(f.view.document.getElementById('admin-invites').attributes.hidden,'');
 for(const id of ['company-loss-reasons','company-task-types','company-lead-sources','company-contact-types']){await f.view.document.getElementById(id).dispatch('click');assert.deepEqual(JSON.parse(JSON.stringify(f.context.catalog)),{readOnly:true});}
 const form=f.view.document.getElementById('company-customization-form');await form.dispatch('submit');assert.equal(f.reads.filter(read=>read.options.method).length,0);
 await f.open();f.accesses()[0].pending.resolve(users());await tick();assert.equal(f.view.usersBody.children.some(node=>node.dataset.deleteUser||node.dataset.accountUserEdit),false);assert.ok(f.view.usersBody.children.filter(node=>node.dataset.userRole||node.dataset.userStatus).every(node=>node.disabled));
});

test('manager profile stays read-only while delegated team and invite capabilities remain usable',async()=>{
 const f=fixture({master:false,role:'manager'});await f.render();assert.match(f.view.host.innerHTML,/fieldset disabled/);assert.doesNotMatch(f.view.host.innerHTML,/Salvar personalização|id="company-role-permissions"|value="master"/);assert.match(f.view.host.innerHTML,/name="organization"[^>]*readonly/);
 await f.open();f.accesses()[0].pending.resolve(users());await tick();assert.equal(f.view.usersBody.children.find(node=>node.dataset.userStatus==='7').disabled,false);
});

test('a contradictory foreign-company access DTO is rejected without leaking names or replacing shared users',async()=>{
 const f=fixture();await f.render();await f.open();f.accesses()[0].pending.resolve([{...users()[1],company_id:2,name:'Contato de outra organização'}]);await tick();assert.match(f.view.usersBody.innerHTML,/Não foi possível confirmar/);assert.doesNotMatch(f.view.usersBody.innerHTML,/Contato de outra/);assert.equal(f.context.state.users[0].id,999);assert.equal(f.view.usersCount.textContent,'Não carregado');
});

test('inviting binds the name and organization to the current account and preserves honest mail status',async()=>{
 const f=fixture();await f.render();const form=f.view.document.getElementById('admin-invite-form');form.data={name:'  Nova pessoa  ',email:' PESSOA@EXAMPLE.TEST ',role:'agent',company_id:'999',organization:'Outra empresa'};
 await form.dispatch('submit');const write=f.reads.find(read=>read.options.method==='POST');assert.equal(write.path,'/api/invitations');assert.deepEqual(JSON.parse(JSON.stringify(write.options.body)),{name:'Nova pessoa',email:'pessoa@example.test',role:'agent',company_id:1});assert.equal(write.options.headers['X-CSRF-Token'],'session-one');assert.equal(form.resetCount,1);
 assert.equal(f.view.document.getElementById('invite-result').querySelector('[data-invite-result-title]').textContent,'Convite criado · e-mail não enviado');assert.equal(f.toasts.at(-1)[2],'error');
});

test('read-only invite handlers, a forged platform role and stale sessions never send invitations',async()=>{
 for(const mode of ['attendant','role','session']){const f=fixture(mode==='attendant'?{master:false,role:'agent',allowView:true}:{});await f.render();const form=f.view.document.getElementById('admin-invite-form');form.data={name:'Pessoa de teste',email:'test@example.test',role:mode==='role'?'master':'agent'};if(mode==='session')f.context.csrfToken='another-session';await form.dispatch('submit');assert.equal(f.reads.filter(read=>read.options.method).length,0);}
});

test('a stale invitation acknowledgement cannot reset another account form or announce success',async()=>{
 const f=fixture();await f.render();const pending=deferred(),base=f.context.api;f.context.api=(path,options)=>options?.method==='POST'?(f.reads.push({path,options}),pending.promise):base(path,options);const form=f.view.document.getElementById('admin-invite-form');form.data={name:'Pessoa',email:'pessoa@example.test',role:'agent'};const submission=form.dispatch('submit');await tick();f.context.scope='company2:user3';pending.resolve({email_sent:true,invite_url:'https://local/convite'});await submission;assert.equal(form.resetCount,undefined);assert.equal(f.toasts.length,0);
});


test('adding an existing access is admin-only and does not fetch the team before opening the section',async()=>{
 for(const role of ['manager','agent']){
  const f=fixture({master:false,role,allowView:true,capabilities:{link_existing_access:true}});await f.render();
  assert.doesNotMatch(f.view.host.innerHTML,/data-add-existing-member/);
 }
 const f=fixture({master:false,capabilities:{link_existing_access:true}});await f.render();
 assert.match(f.view.host.innerHTML,/data-add-existing-member/);assert.equal(f.accesses().length,0);
 const button=f.view.document.querySelector('[data-add-existing-member]');
 await button.dispatch('click');assert.equal(f.context.memberLink.companyId,1);assert.equal(f.context.memberLink.companyName,'Empresa atual');
 assert.equal(f.context.memberLink.isCurrent(),true);f.context.csrfToken='new-session';assert.equal(f.context.memberLink.isCurrent(),false);
 assert.throws(()=>f.context.memberLink.api('/api/company/memberships',{method:'POST',body:{}}),/sessão mudou/);
});

test('a linked member forces a fresh undeduplicated team read and an older pending list cannot overwrite it',async()=>{
 const f=fixture({master:false,capabilities:{link_existing_access:true}});await f.render();await f.open();
 const old=f.accesses()[0];await f.view.document.querySelector('[data-add-existing-member]').dispatch('click');
 const refresh=f.context.memberLink.onLinked();assert.equal(f.accesses().length,2);
 const fresh=f.accesses()[1];assert.equal(fresh.options.fresh,true);assert.equal(fresh.options.dedupe,false);
 const linked={...users()[1],id:19,name:'Acesso vinculado em outra organização'};
 fresh.pending.resolve([...users(),linked]);await refresh;assert.equal(f.context.state.users.at(-1).id,19);
 old.pending.resolve(users());await tick();assert.equal(f.context.state.users.at(-1).id,19);assert.match(f.view.usersBody.innerHTML,/Acesso vinculado em outra organização/);
});
