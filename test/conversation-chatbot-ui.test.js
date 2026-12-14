import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createConversationChatbot} from '../public/assets/conversation-chatbot.js';
import {createReadCache} from '../public/assets/read-cache.js';
import {canUse} from '../public/assets/role-permission-policy.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const result=(run=null)=>({bots:[{id:3,name:'Boas-vindas',enabled:true},{id:4,name:'Inativo',enabled:false}],run});
const run=(status='waiting',version=1)=>({id:8,bot_id:3,bot_name:'Boas-vindas',conversation_id:14,status,version});
function dom(){
 const matches=(node,selector)=>{const attribute=selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);return attribute?Object.hasOwn(node.attrs,attribute[1])&&(attribute[2]===undefined||node.attrs[attribute[1]]===attribute[2]):selector[0]==='#'?node.attrs.id===selector.slice(1):node.tag===selector;};
 const disconnect=node=>{node.isConnected=false;node.children.forEach(disconnect);};
 function node(tag,attrs={}){let html='',value;return{tag,attrs,children:[],disabled:Object.hasOwn(attrs,'disabled'),hidden:Object.hasOwn(attrs,'hidden'),isConnected:true,textContent:'',dataset:{},get value(){if(value!==undefined)return value;const options=this.querySelectorAll('option');return(options.find(option=>Object.hasOwn(option.attrs,'selected'))||options[0])?.attrs.value||'';},set value(item){value=String(item);},get innerHTML(){return html;},set innerHTML(item){this.children.forEach(disconnect);html=String(item);this.children=parse(html);},descendants(){return this.children.flatMap(child=>[child,...child.descendants()]);},querySelectorAll(selector){return this.descendants().filter(child=>matches(child,selector));},querySelector(selector){return this.querySelectorAll(selector)[0]||null;},addEventListener(name,handler){this['on'+name]=handler;},async dispatch(name){return this['on'+name]?.({target:this,currentTarget:this,preventDefault(){}});},setAttribute(name,item){attrs[name]=String(item);}};}
 function parse(html){const roots=[],stack=[];for(const item of html.matchAll(/<\/?[a-z][^>]*>/gi)){const text=item[0],tag=text.match(/^<\/?([\w-]+)/)[1];if(text.startsWith('</')){while(stack.length&&stack.pop().tag!==tag){}continue;}const attrs=Object.fromEntries([...text.slice(tag.length+1,-1).matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([,key,value])=>[key,value??''])),child=node(tag,attrs);(stack.at(-1)?.children||roots).push(child);if(!['input','img','br'].includes(tag))stack.push(child);}return roots;}
 const root=node('div',{id:'conversation-chatbot'}),composer=node('textarea',{id:'message-draft'}),side=node('button',{id:'toggle-mode'}),switcher=node('button',{id:'conversation-ai-switch'});composer.value='Rascunho que deve continuar aqui';const document={querySelector:selector=>selector==='#conversation-chatbot'?root:selector==='#toggle-mode'?side:selector==='#conversation-ai-switch'?switcher:null};return{root,composer,side,switcher,document};
}
function fixture(reader=()=>result(),permission=true){const view=dom(),requests=[],changes=[],scope={current:true,permission};const controller=createConversationChatbot({root:view.root,conversationId:14,isCurrent:()=>scope.current,canEdit:()=>scope.permission,escapeHtml,api:async(path,options)=>{requests.push({path,options});return reader(path,options);},onChange:value=>changes.push(value)});return{...view,controller,requests,changes,scope,select:async()=>{const select=view.root.querySelector('[data-chatbot-select]');select.value='3';await select.dispatch('change');},click:selector=>view.root.querySelector(selector).dispatch('click')};}

test('chatbot discovery and selection never start a flow; only an explicit start sends one POST for an active choice',async()=>{
 const pending=Promise.withResolvers(),f=fixture((path,options)=>options.method?pending.promise:result());await f.controller.load();assert.equal(f.requests.length,1);assert.equal(f.requests[0].options.fresh,true);assert.doesNotMatch(f.root.innerHTML,/Inativo/);assert.equal(f.root.querySelector('[data-chatbot-start]').disabled,true);await f.select();assert.equal(f.requests.length,1);const saving=f.click('[data-chatbot-start]');assert.equal(f.root.querySelector('[data-chatbot-start]').disabled,true);await f.click('[data-chatbot-start]');assert.equal(f.requests.length,2);assert.deepEqual(f.requests[1],{path:'/api/conversations/14/chatbot',options:{method:'POST',body:{bot_id:3},timeoutMs:35000}});pending.resolve(result(run()));await saving;assert.match(f.root.innerHTML,/Aguardando resposta|Boas-vindas/);assert.ok(f.root.querySelector('[data-chatbot-stop]'));assert.equal(f.changes.length,1);assert.equal(f.composer.value,'Rascunho que deve continuar aqui');assert.equal(f.composer.isConnected,true);
});

test('only permitted users can start or stop; failed active runs can be stopped without starting another bot',async()=>{
 const readonly=fixture(()=>result(run()),false);await readonly.controller.load();assert.equal(readonly.root.querySelector('[data-chatbot-stop]').disabled,true);await readonly.click('[data-chatbot-stop]');assert.equal(readonly.requests.length,1);
 const f=fixture((path,options)=>options.method?result(run('cancelled',2)):result(run('failed')));await f.controller.load();assert.equal(f.root.querySelector('[data-chatbot-select]').disabled,true);assert.ok(f.root.querySelector('[data-chatbot-stop]'));await f.click('[data-chatbot-stop]');assert.equal(f.requests[1].options.method,'DELETE');assert.equal(f.requests[1].options.body,undefined);assert.match(f.root.innerHTML,/Interrompido/);assert.equal(f.root.querySelector('[data-chatbot-stop]'),null);assert.equal(f.requests.filter(request=>request.options.method==='POST').length,0);
});

test('the final runtime status contract keeps unknown deliveries stoppable and all handoffs terminal',async()=>{
 for(const status of ['running','sending','waiting','delayed','unknown','failed']){const f=fixture(()=>result(run(status)));await f.controller.load();assert.ok(f.root.querySelector('[data-chatbot-stop]'),status);assert.equal(f.root.querySelector('[data-chatbot-start]'),null);}
 for(const status of ['completed','handoff_ai','handoff_human','canceled']){const f=fixture(()=>result(run(status)));await f.controller.load();assert.equal(f.root.querySelector('[data-chatbot-stop]'),null,status);assert.ok(f.root.querySelector('[data-chatbot-start]'));assert.doesNotMatch(f.root.innerHTML,/Status indisponível/);}
});

test('an uncertain start is not repeated until a fresh status read reconciles the execution',async()=>{
 let discovered=null;const f=fixture((path,options)=>{if(options.method){discovered=run();throw Object.assign(Error('Resposta interrompida'),{status:503});}return result(discovered);});await f.controller.load();await f.select();await f.click('[data-chatbot-start]');assert.match(f.root.innerHTML,/Resposta interrompida|Atualize o status/);assert.equal(f.root.querySelector('[data-chatbot-start]').disabled,true);await f.click('[data-chatbot-start]');assert.equal(f.requests.length,2);await f.click('[data-chatbot-refresh]');assert.equal(f.requests.length,3);assert.ok(f.root.querySelector('[data-chatbot-stop]'));assert.equal(f.changes.length,0,'A recovery read does not start or cancel anything');
});

test('malformed or foreign-conversation responses never confirm a start and discovery failures can be retried',async()=>{
 for(const bad of [result(null),result({...run(),conversation_id:99}),{bots:[],run:{id:8,bot_id:3}}]){const f=fixture((path,options)=>options.method?bad:result());await f.controller.load();await f.select();await f.click('[data-chatbot-start]');assert.equal(f.changes.length,0);assert.equal(f.root.querySelector('[data-chatbot-start]').disabled,true);assert.match(f.root.innerHTML,/confirmar|outra conversa/);}
 let failed=true;const f=fixture(()=>{if(failed)throw Error('Sem conexão');return result();});await f.controller.load();assert.match(f.root.innerHTML,/Sem conexão/);failed=false;await f.click('[data-chatbot-refresh]');assert.ok(f.root.querySelector('[data-chatbot-select]'));assert.doesNotMatch(f.root.innerHTML,/Sem conexão/);
});

test('live status updates need no GET, preserve selected drafts and reject stale profiles after a newer terminal result',async()=>{
 const f=fixture();await f.controller.load();await f.select();const select=f.root.querySelector('[data-chatbot-select]');f.controller.sync(null);assert.equal(f.root.querySelector('[data-chatbot-select]'),select);assert.equal(select.value,'3');f.controller.sync(run());assert.equal(f.requests.length,1);f.controller.sync(run('cancelled',2));assert.equal(f.root.querySelector('[data-chatbot-stop]'),null);f.controller.sync(run('waiting',1));f.controller.sync(null);assert.match(f.root.innerHTML,/Interrompido/);assert.equal(f.requests.length,1);f.controller.sync({...run(),id:9,version:1});assert.ok(f.root.querySelector('[data-chatbot-stop]'));assert.equal(f.composer.value,'Rascunho que deve continuar aqui');
 const pending=Promise.withResolvers(),g=fixture(()=>pending.promise),loading=g.controller.load();g.controller.sync(run('completed',3));pending.resolve(result(run('running',1)));await loading;assert.match(g.root.innerHTML,/Concluído/);
});

test('a delayed start ACK cannot resurrect a run already cancelled by taking over the conversation',async()=>{
 const pending=Promise.withResolvers(),f=fixture((path,options)=>options.method?pending.promise:result());await f.controller.load();await f.select();const saving=f.click('[data-chatbot-start]');f.controller.sync(run('cancelled',2));pending.resolve(result(run('waiting',1)));await saving;assert.match(f.root.innerHTML,/Interrompido/);assert.equal(f.changes[0].run.status,'cancelled');assert.equal(f.root.querySelector('[data-chatbot-stop]'),null);
});

test('late read, start and stop callbacks cannot paint, mutate another draft or call change handlers after losing their scope',async()=>{
 for(const method of ['GET','POST','DELETE']){
  const pending=Promise.withResolvers(),f=fixture((path,options)=>method==='GET'||options.method?pending.promise:result(method==='DELETE'?run():null));let operation;
  if(method==='GET')operation=f.controller.load();else{await f.controller.load();if(method==='POST')await f.select();operation=f.click(method==='POST'?'[data-chatbot-start]':'[data-chatbot-stop]');}
  f.scope.current=false;const before=f.root.innerHTML;pending.resolve(result(run(method==='DELETE'?'cancelled':'waiting')));await operation;assert.equal(f.root.innerHTML,before);assert.equal(f.changes.length,0);assert.equal(f.composer.value,'Rascunho que deve continuar aqui');
 }
 const f=fixture();await f.controller.load();await f.select();f.scope.permission=false;await f.click('[data-chatbot-start]');assert.equal(f.requests.length,1);
});

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const lazyContext=source.split('\n').find(line=>line.startsWith('function lazyWorkspaceContext('));
const mountSource=source.slice(source.indexOf('async function mountConversationChatbot('),source.indexOf('\nasync function mountBusinessContext(')).replace("await import('./assets/conversation-chatbot.js')",'await loadConversationChatbot()');
const toggleSource=source.slice(source.indexOf('async function toggleConversationMode('),source.indexOf('\nlet pipelineSelected'));
function appFixture(reader=()=>result()){
 const view=dom(),requests=[],scheduled=[],toasts=[],syncs=[],bindings=new WeakMap(),reads=createReadCache(),snapshots=createReadCache(),state={view:'inbox',user:{id:7,companyId:1,role:'agent',companyRole:'agent',permissions:{'conversations.edit':true}},selectedConversation:{id:14,channel:'whatsapp',mode:'human'},conversations:[{id:14}],inboxListVersion:'old',conversationsLoadedAt:10};
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state,document:view.document,csrfToken:'session-a',navigationToken:1,canUse,escapeHtml,icon:()=>'',conversationChatbotBindings:bindings,conversationReads:reads,conversationSnapshots:snapshots,conversationSnapshotRevision:0,contactDetailsAreOpen:()=>true,conversationReadPrefix:id=>'conversation:'+id+':',scopedPreference:key=>`${key}:${state.user.id}:${state.user.companyId}`,companyRequestHeaders:()=>({'X-Atenva-Company':String(state.user.companyId)}),scheduleInboxLive:value=>scheduled.push(value),toast:(...args)=>toasts.push(args),syncConversationMode:()=>syncs.push(state.selectedConversation.mode),syncConversationChatbot:conversation=>bindings.get(view.root)?.sync(conversation.chatbot_run),loadConversationChatbot:async()=>({createConversationChatbot}),api:async(path,options)=>{requests.push({path,options});return reader(path,options);}};
 const actions=runInNewContext(`${lazyContext}\n${mountSource}\n${toggleSource}\n({mount:mountConversationChatbot,toggle:toggleConversationMode})`,context);return{...view,state,context,actions,requests,scheduled,toasts,syncs,reads,snapshots,bindings};
}

test('the actual conversation sidebar binding invalidates only its cached conversation after explicit start and leaves the composer mounted',async()=>{
 const f=appFixture((path,options)=>options.method?result(run()):result());f.reads.put('conversation:14:old',{});f.snapshots.put('conversation:14:old',{});f.reads.put('conversation:99:other',{});await f.actions.mount();const select=f.root.querySelector('[data-chatbot-select]');select.value='3';await select.dispatch('change');await f.root.querySelector('[data-chatbot-start]').dispatch('click');assert.equal(f.reads.get('conversation:14:old'),undefined);assert.equal(f.snapshots.get('conversation:14:old'),undefined);assert.ok(f.reads.get('conversation:99:other'));assert.deepEqual(f.scheduled,[0]);assert.equal(f.state.inboxListVersion,'');assert.equal(f.state.conversationsLoadedAt,0);assert.equal(f.state.selectedConversation.chatbot_run.id,8);assert.equal(f.composer.isConnected,true);assert.equal(f.composer.value,'Rascunho que deve continuar aqui');
});

test('actual lazy sidebar actions reject old company, user, session, navigation, conversation and permission responses',async()=>{
 for(const invalidate of [f=>f.state.user.companyId++,f=>f.state.user.id++,f=>f.context.csrfToken='session-b',f=>f.context.navigationToken++,f=>f.state.selectedConversation={id:15},f=>f.state.user.permissions['conversations.edit']=false]){
  const pending=Promise.withResolvers(),f=appFixture(()=>pending.promise),mounting=f.actions.mount();await tick();invalidate(f);const before=f.root.innerHTML;pending.resolve(result());await mounting;assert.equal(f.root.innerHTML,before);assert.equal(f.scheduled.length,0);
 }
});

test('actual take-over mode handler syncs cancelled bots and ignores late PATCHes from another session or conversation',async()=>{
 const f=appFixture((_path,options)=>options.method?{mode:'human',agent_available:true,chatbot_run:run('cancelled',2)}:result(run()));f.state.selectedConversation.mode='autopilot';await f.actions.mount();await f.actions.toggle();assert.equal(f.state.selectedConversation.mode,'human');assert.equal(f.state.selectedConversation.chatbot_run.status,'cancelled');assert.equal(f.syncs.length,1);assert.match(f.toasts[0][0],/pausada/);
 for(const invalidate of [g=>g.context.csrfToken='session-b',g=>g.state.user.companyId++,g=>g.state.selectedConversation={id:15,mode:'human'}]){const pending=Promise.withResolvers(),g=appFixture(()=>pending.promise);g.state.selectedConversation.mode='autopilot';const sending=g.actions.toggle();invalidate(g);pending.resolve({mode:'human',agent_available:true,chatbot_run:run('cancelled',2)});await sending;assert.equal(g.syncs.length,0);assert.equal(g.toasts.length,0);}
});
