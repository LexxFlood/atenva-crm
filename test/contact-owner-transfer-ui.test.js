import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createContactOwnerTransfer} from '../public/assets/contact-owner-transfer.js';
import {createReadCache} from '../public/assets/read-cache.js';
import {canUse} from '../public/assets/role-permission-policy.js';
import {isAgentKnowledgeView,canAccessAgentKnowledge} from '../public/assets/agent-knowledge-access-policy.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const choices=(owner_id=1)=>({conversation_id:14,contact_id:10,owner_id,owners:[{id:1,name:'Ana',role:'agent'},{id:2,name:'Bruno',role:'manager'},{id:3,name:'Carla',role:'admin'},{id:4,name:'Inativo',role:'agent',is_active:false},{id:5,name:'Plataforma',role:'master'}]});
const ack=(owner_id=2)=>({contact_id:10,owner_id,owner_name:owner_id===2?'Bruno':'Carla',conversation_ids:[14,15],deal_ids:[5,6],transfer:{contact_id:10,owner_id,owner_name:owner_id===2?'Bruno':'Carla',conversation_ids:[14,15],deal_ids:[5,6],task_ids:[9],changed:true},conversation:{id:14,contact_id:10,assigned_to:owner_id,name:'Contato atual',business:{owner_id,owner_name:'Bruno'},messages:[{id:900,content:'Mensagem da resposta parcial'}]}});
function dom(){
 const matches=(node,selector)=>{const attribute=selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);return attribute?Object.hasOwn(node.attrs,attribute[1])&&(attribute[2]===undefined||node.attrs[attribute[1]]===attribute[2]):selector[0]==='#'?node.attrs.id===selector.slice(1):node.tag===selector;};
 const disconnect=node=>{node.isConnected=false;node.children.forEach(disconnect);};
 function node(tag,attrs={}){let html='',value;return{tag,attrs,children:[],disabled:Object.hasOwn(attrs,'disabled'),hidden:Object.hasOwn(attrs,'hidden'),isConnected:true,textContent:'',dataset:{},get value(){if(value!==undefined)return value;const options=this.querySelectorAll('option');return(options.find(option=>Object.hasOwn(option.attrs,'selected'))||options[0])?.attrs.value||'';},set value(item){value=String(item);},get innerHTML(){return html;},set innerHTML(item){this.children.forEach(disconnect);html=String(item);this.children=parse(html);},descendants(){return this.children.flatMap(child=>[child,...child.descendants()]);},querySelectorAll(selector){return this.descendants().filter(child=>matches(child,selector));},querySelector(selector){return this.querySelectorAll(selector)[0]||null;},addEventListener(name,handler){this['on'+name]=handler;},async dispatch(name){return this['on'+name]?.({target:this,currentTarget:this,preventDefault(){}});},setAttribute(name,item){attrs[name]=String(item);}};}
 function parse(html){const roots=[],stack=[];for(const item of html.matchAll(/<\/?[a-z][^>]*>/gi)){const text=item[0],tag=text.match(/^<\/?([\w-]+)/)[1];if(text.startsWith('</')){while(stack.length&&stack.pop().tag!==tag){}continue;}const attrs=Object.fromEntries([...text.slice(tag.length+1,-1).matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([,key,value])=>[key,value??''])),child=node(tag,attrs);(stack.at(-1)?.children||roots).push(child);if(!['input','img','br'].includes(tag))stack.push(child);}return roots;}
 const root=node('div',{id:'contact-owner-transfer'}),fields=node('div',{id:'contact-business-fields'}),composer=node('textarea');composer.value='Rascunho preservado';const document={querySelector:selector=>selector==='#contact-owner-transfer'?root:selector==='#contact-business-fields'?fields:null};return{root,fields,composer,document};
}
function fixture(reader=(_path,options)=>options.method?ack():choices(),permission=true){const view=dom(),requests=[],changes=[],scope={current:true,permission};const controller=createContactOwnerTransfer({root:view.root,conversationId:14,ownerId:1,api:async(path,options)=>{requests.push({path,options});return reader(path,options);},isCurrent:()=>scope.current,canEdit:()=>scope.permission,escapeHtml,onChange:value=>changes.push(value)});return{...view,controller,requests,changes,scope,select:async(value='2')=>{const select=view.root.querySelector('[data-contact-owner]');select.value=value;await select.dispatch('change');},click:selector=>view.root.querySelector(selector).dispatch('click')};}

test('responsible user discovery selects the current organization member and a changed selection saves immediately once',async()=>{
 const pending=Promise.withResolvers(),f=fixture((_path,options)=>options.method?pending.promise:choices());await f.controller.load();
 assert.equal(f.requests.length,1);assert.deepEqual(f.requests[0],{path:'/api/conversations/14/transfer',options:{fresh:true}});assert.match(f.root.innerHTML,/Responsável do negócio/);assert.match(f.root.innerHTML,/Ana|Bruno|Carla/);assert.doesNotMatch(f.root.innerHTML,/Inativo|Plataforma/);assert.equal(f.root.querySelector('[data-owner-transfer]'),null);assert.equal(f.root.querySelector('[data-contact-owner]').value,'1');
 await f.select('1');assert.equal(f.requests.length,1);const saving=f.select();assert.equal(f.requests.length,2);assert.equal(f.root.querySelector('[data-contact-owner]').disabled,true);assert.equal(f.root.querySelector('[data-contact-owner]').value,'2');await f.select('3');assert.equal(f.requests.length,2);assert.deepEqual(f.requests[1],{path:'/api/conversations/14/transfer?compact=1',options:{method:'POST',body:{owner_id:2},timeoutMs:35000}});
 pending.resolve(ack());await saving;assert.equal(f.changes.length,1);assert.equal(f.root.querySelector('[data-contact-owner]').value,'2');assert.equal(f.root.querySelector('[data-contact-owner]').disabled,false);assert.equal(f.composer.value,'Rascunho preservado');assert.equal(f.composer.isConnected,true);
});

test('read-only users see the current responsible user without mutation and live changes select the current owner',async()=>{
 const readonly=fixture(undefined,false);await readonly.controller.load();assert.equal(readonly.root.querySelector('[data-contact-owner]').disabled,true);assert.equal(readonly.root.querySelector('[data-contact-owner]').value,'1');await readonly.select();assert.equal(readonly.requests.length,1);
 const f=fixture();await f.controller.load();f.controller.sync(2);assert.equal(f.root.querySelector('[data-contact-owner]').value,'2');assert.equal(f.requests.length,1);f.controller.sync(undefined);assert.equal(f.root.querySelector('[data-contact-owner]').value,'2');
});

test('the first option removes the responsible user immediately and confirms an explicit null acknowledgement',async()=>{
 const cleared={...ack(null),owner_name:null,transfer:{...ack(null).transfer,owner_name:null},conversation:{...ack(null).conversation,assigned_to:null}};
 const f=fixture((_path,options)=>options.method?cleared:choices());await f.controller.load();assert.equal(f.root.querySelector('option').disabled,false);
 await f.select('');assert.deepEqual(f.requests[1].options.body,{owner_id:null});assert.equal(f.changes.length,1);assert.equal(f.root.querySelector('[data-contact-owner]').value,'');assert.equal(f.root.querySelector('[data-contact-owner]').disabled,false);await f.select('');assert.equal(f.requests.length,2);
 const empty=fixture((_path,options)=>options.method?cleared:{...choices(),owners:[]});await empty.controller.load();assert.equal(empty.root.querySelector('[data-contact-owner]').disabled,false);await empty.select('');assert.equal(empty.requests.length,2);
 for(const bad of [{contact_id:10,conversation:{id:14,contact_id:10}},{...cleared,owner_id:undefined},{...cleared,owner_id:0}]){const invalid=fixture((_path,options)=>options.method?bad:choices());await invalid.controller.load();await invalid.select('');assert.equal(invalid.changes.length,0);assert.match(invalid.root.innerHTML,/confirmar a transferência/);assert.equal(invalid.root.querySelector('[data-contact-owner]').value,'1');}
});

test('an ambiguous automatic save rolls back the selection and requires a fresh ownership read without retrying',async()=>{
 let saved=false;const f=fixture((_path,options)=>{if(options.method){saved=true;throw Error('Conexão interrompida');}return choices(saved?2:1);});await f.controller.load();await f.select();
 assert.match(f.root.innerHTML,/Atualize os responsáveis antes/);assert.equal(f.root.querySelector('[data-contact-owner]').disabled,true);assert.equal(f.root.querySelector('[data-contact-owner]').value,'1');await f.select('3');assert.equal(f.requests.length,2);
 await f.click('[data-owner-refresh]');assert.equal(f.requests.length,3);assert.equal(f.root.querySelector('[data-contact-owner]').value,'2');assert.equal(f.root.querySelector('[data-contact-owner]').disabled,false);assert.equal(f.changes.length,0);await f.select('2');assert.equal(f.requests.length,3);
});

test('foreign contacts, foreign conversations and incomplete acknowledgements never confirm an automatic transfer',async()=>{
 for(const bad of [{...ack(),owner_id:3},{...ack(),contact_id:99},{...ack(),conversation:{id:99}},{owner_id:2}]){const f=fixture((_path,options)=>options.method?bad:choices());await f.controller.load();await f.select();assert.equal(f.changes.length,0);assert.match(f.root.innerHTML,/confirmar a transferência/);assert.equal(f.root.querySelector('[data-contact-owner]').value,'1');assert.equal(f.root.querySelector('[data-contact-owner]').disabled,true);}
 for(const bad of [{...choices(),conversation_id:99},{...choices(),owner_id:undefined},{owners:[]}]){const f=fixture(()=>bad);await f.controller.load();assert.match(f.root.innerHTML,/carregar os responsáveis/);assert.equal(f.root.querySelector('[data-contact-owner]').disabled,true);}
});

test('late discovery and automatic save responses cannot update another conversation or a revoked scope',async()=>{
 for(const method of ['GET','POST']){const pending=Promise.withResolvers(),f=fixture((_path,options)=>method==='GET'||options.method?pending.promise:choices());let operation;if(method==='GET')operation=f.controller.load();else{await f.controller.load();operation=f.select();}f.scope.current=false;const before=f.root.innerHTML;pending.resolve(method==='GET'?choices():ack());await operation;assert.equal(f.root.innerHTML,before);assert.equal(f.changes.length,0);}
 const f=fixture();await f.controller.load();f.scope.permission=false;await f.select();assert.equal(f.requests.length,1);
});

test('inactive integer flags and missing current owners cannot become selectable destinations',async()=>{
 const f=fixture(()=>({...choices(9),owners:[...choices().owners,{id:6,name:'Também inativo',role:'agent',is_active:0}]}));await f.controller.load();assert.doesNotMatch(f.root.innerHTML,/Também inativo/);assert.equal(f.root.querySelector('[data-contact-owner]').value,'9');assert.match(f.root.innerHTML,/Responsável indisponível/);await f.select('6');assert.equal(f.requests.length,1);assert.equal(f.root.querySelector('[data-contact-owner]').value,'9');
});


const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const lazyContext=source.split('\n').find(line=>line.startsWith('function lazyWorkspaceContext('));
const mountSource=source.slice(source.indexOf('async function mountContactOwnerTransfer('),source.indexOf('\nconst conversationChatbotBindings=')).replace("await import('./assets/contact-owner-transfer.js')",'await loadOwnerTransfer()');
function appFixture(reader=(_path,options)=>options.method?ack():choices()){
 const view=dom(),requests=[],scheduled=[],toasts=[],identities=[],bindings=new WeakMap(),reads=createReadCache(),snapshots=createReadCache(),messages=[{id:7,content:'Histórico que não deve ser substituído'}],state={view:'inbox',user:{id:8,companyId:1,role:'agent',companyRole:'agent',permissions:{'conversations.edit':true}},selectedConversation:{id:14,contact_id:10,assigned_to:1,messages},conversations:[{id:14,contact_id:10,assigned_to:1},{id:15,contact_id:10,assigned_to:1,business:{owner_id:1}},{id:16,contact_id:20,assigned_to:1}],inboxListVersion:'old',conversationsLoadedAt:10};
 const context={state,document:view.document,csrfToken:'session-a',navigationToken:1,canUse,isAgentKnowledgeView,canAccessAgentKnowledge,escapeHtml,icon:()=>'',contactOwnerTransferBindings:bindings,conversationReads:reads,conversationSnapshots:snapshots,conversationSnapshotRevision:0,contactDetailsAreOpen:()=>true,conversationReadPrefix:id=>'conversation:'+id+':',scopedPreference:key=>`${key}:${state.user.id}:${state.user.companyId}`,scheduleInboxLive:value=>scheduled.push(value),toast:(...args)=>toasts.push(args),syncContactIdentity:value=>identities.push(value),contactBusinessFields:()=>'<p>Negócio atualizado</p>',loadOwnerTransfer:async()=>({createContactOwnerTransfer}),api:async(path,options)=>{requests.push({path,options});return reader(path,options);}};
 const actions=runInNewContext(`${lazyContext}\n${mountSource}\n({mount:mountContactOwnerTransfer})`,context);return{...view,state,context,actions,requests,scheduled,toasts,identities,reads,snapshots,messages};
}

test('the actual sidebar transfer updates linked inbox assignments and invalidates their caches while preserving the composer and loaded history',async()=>{
 const f=appFixture();for(const id of [14,15,16]){f.reads.put(`conversation:${id}:old`,{});f.snapshots.put(`conversation:${id}:old`,{});}await f.actions.mount();const select=f.root.querySelector('[data-contact-owner]');select.value='2';await select.dispatch('change');assert.equal(f.state.selectedConversation.assigned_to,2);assert.equal(f.state.selectedConversation.messages,f.messages);assert.equal(f.state.selectedConversation.name,'Contato atual');assert.equal(f.state.conversations[0].assigned_to,2);assert.equal(f.state.conversations[1].assigned_to,2);assert.equal(f.state.conversations[1].business.owner_id,2);assert.equal(f.state.conversations[2].assigned_to,1);assert.equal(f.reads.get('conversation:14:old'),undefined);assert.equal(f.snapshots.get('conversation:15:old'),undefined);assert.ok(f.reads.get('conversation:16:old'));assert.deepEqual(f.scheduled,[0]);assert.equal(f.state.inboxListVersion,'');assert.equal(f.state.conversationsLoadedAt,0);assert.equal(f.identities.length,1);assert.equal(f.toasts[0][0],'Contato transferido');assert.equal(f.composer.value,'Rascunho preservado');
});

test('the sidebar clears linked assignments as null and keeps another contact and drafts intact',async()=>{
 const cleared={...ack(null),owner_name:null,transfer:{...ack(null).transfer,owner_name:null},conversation:{...ack(null).conversation,assigned_to:null}};
 const f=appFixture((_path,options)=>options.method?cleared:choices());await f.actions.mount();const select=f.root.querySelector('[data-contact-owner]');select.value='';await select.dispatch('change');
 assert.equal(f.state.selectedConversation.assigned_to,null);assert.equal(f.state.conversations[0].assigned_to,null);assert.equal(f.state.conversations[1].business.owner_id,null);assert.equal(f.state.conversations[2].assigned_to,1);assert.equal(f.state.selectedConversation.messages,f.messages);assert.equal(f.composer.value,'Rascunho preservado');
});

test('the actual lazy binding rejects late company, user, session, navigation, conversation and permission responses',async()=>{
 for(const invalidate of [f=>f.state.user.companyId++,f=>f.state.user.id++,f=>f.context.csrfToken='session-b',f=>f.context.navigationToken++,f=>f.state.selectedConversation={id:15},f=>f.state.user.permissions['conversations.edit']=false]){const pending=Promise.withResolvers(),f=appFixture(()=>pending.promise),mounting=f.actions.mount();await tick();invalidate(f);const before=f.root.innerHTML;pending.resolve(choices());await mounting;assert.equal(f.root.innerHTML,before);assert.equal(f.scheduled.length,0);assert.equal(f.toasts.length,0);}
});

test('the transfer field remains immediately below the deal section in every conversation channel',()=>{
 const markup=source.slice(source.indexOf('function renderContactDetail('),source.indexOf('\nconst contactOwnerTransferBindings='));assert.ok(markup.indexOf('data-contact-business-section')<markup.indexOf('id="contact-owner-transfer"'));assert.ok(markup.indexOf('id="contact-owner-transfer"')<markup.indexOf('data-contact-summary'));assert.doesNotMatch(markup.slice(markup.indexOf('data-contact-business-section'),markup.indexOf('id="contact-owner-transfer"')),/channel==='instagram'/);
});


test('a local membership alone cannot expose platform staff or submit it as a conversation owner',async()=>{
 const f=fixture((_path,options)=>options.method?ack(6):{...choices(),owners:[...choices().owners,{id:6,name:'Membro Atenva local',role:'admin',company_role:'owner',is_master:1,is_active:1}]});await f.controller.load();assert.doesNotMatch(f.root.innerHTML,/Membro Atenva local/);await f.select('6');assert.equal(f.requests.length,1);assert.equal(f.changes.length,0);assert.equal(f.root.querySelector('[data-contact-owner]').value,'1');
});

test('the backend-authorized operational staff exception remains selectable within the conversation owner field',async()=>{
 const f=fixture((_path,options)=>options.method?ack(6):{...choices(),owners:[...choices().owners,{id:6,name:'Responsável autorizado',role:'admin',company_role:'owner',is_master:1,is_active:1,owner_assignment_allowed:1,operational_assignment_exception:1}]});await f.controller.load();assert.match(f.root.innerHTML,/Responsável autorizado · Administrador/);await f.select('6');assert.equal(f.requests[1].options.body.owner_id,6);assert.equal(f.changes.length,1);assert.equal(f.root.querySelector('[data-contact-owner]').value,'6');
});
