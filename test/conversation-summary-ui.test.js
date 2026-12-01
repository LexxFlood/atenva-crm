import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {canUse} from '../public/assets/role-permission-policy.js';
import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const between=(start,end)=>{
 const from=source.indexOf(start),to=source.indexOf(end,from+start.length);
 assert.ok(from>=0&&to>from,`actual application helpers must exist: ${start}`);
 return source.slice(from,to);
};
const summaryFunctions=between('function contactSummaryProgressText(','async function classifySidebarContact(');
const lazyStart=source.indexOf('function lazyWorkspaceContext('),lazyContext=source.slice(lazyStart,source.indexOf('\n',lazyStart));
const scopeStart=source.indexOf('function scopedPreference('),scopedPreference=source.slice(scopeStart,source.indexOf('\n',scopeStart));
const plain=value=>JSON.parse(JSON.stringify(value));
function node(text=''){
 return {textContent:text,hidden:false,dataset:{},isConnected:true,
  set innerHTML(_value){assert.fail('Summary text must update through textContent, without rebuilding the sidebar or composer');},
  contains(){return false;}
 };
}
function fixture({progress=null,disabled=false}={}){
 const message={id:9,content:'Mensagem atual'},messages=[message],tasks=[{id:2,title:'Tarefa preservada'}],schedules=[{id:3,status:'scheduled'}];
 const captured={id:44,commercial_type:'lead',grounded_summary:'Resumo anterior',summary:'Resumo anterior',summary_next_action:'Próxima ação anterior',summary_progress:progress,messages,tasks,schedules};
 const state={view:'inbox',user:{id:8,companyId:2,role:'manager',companyRole:'manager',permissions:{'conversations.edit':true}},selectedConversation:captured};
 const summary=node(captured.grounded_summary),action=node(captured.summary_next_action),heading=node('Próxima ação'),progressNode=node(),business=node(),activity=node();
 activity.dataset.activityKey=JSON.stringify([schedules,tasks]);
 const attributes=new Map(),button={innerHTML:'<svg>spark</svg> Atualizar resumo',disabled,isConnected:true,hasAttribute:key=>attributes.has(key),setAttribute:(key,value)=>attributes.set(key,value),removeAttribute:key=>attributes.delete(key)};
 const composer={value:'Rascunho preservado',selectionStart:4,selectionEnd:7,scrollTop:31},scroll={scrollTop:188},calls=[],toasts=[],pending=[];
 const nodes=new Map([['[data-contact-summary]',summary],['[data-contact-next-action]',action],['[data-contact-next-action-heading]',heading],['#refresh-summary',button],['[data-contact-summary-progress]',progressNode],['#contact-activity-list',activity],['[data-contact-business-section]',business]]);
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state,csrfToken:'csrf-current',navigationToken:5,canUse,icon:()=>'<svg>spark</svg>',
  document:{activeElement:composer,querySelector(selector){assert.ok(nodes.has(selector),`unexpected DOM query ${selector}`);return nodes.get(selector);}},
  companyRequestHeaders:()=>({'X-Atenva-Company':`company-${state.user?.companyId}`,'X-CSRF-Token':context.csrfToken}),
  api(path,options){const deferred=Promise.withResolvers();calls.push({path,options});pending.push(deferred);return deferred.promise;},
  toast:(...args)=>toasts.push(args),contactType:value=>value.commercial_type,
  syncConversationChatbot:()=>assert.fail('Summary refresh must not rebuild chatbot controls'),
  contactActivityList:()=>assert.fail('Unchanged activities must not be rebuilt'),bindContactActivityActions:()=>assert.fail('Unchanged task actions must not be rebound'),
  renderInbox:()=>assert.fail('The chat must not be rerendered'),paintInbox:()=>assert.fail('The chat must not be repainted'),renderContactDetail:()=>assert.fail('The contact panel must not be remounted')
 };
 const exported=runInNewContext(`${scopedPreference}\n${lazyContext}\n${summaryFunctions}\n({contactSummaryProgressText,syncContactSummary,refreshContactSummary,lazyWorkspaceContext})`,context);
 exported.syncContactSummary(captured);
 return {state,context,captured,messages,tasks,schedules,summary,action,heading,progressNode,business,activity,button,attributes,composer,scroll,calls,toasts,pending,...exported,
  refresh:()=>exported.refreshContactSummary({currentTarget:button})};
}
const response=(text,progress)=>({summary:text,grounded_summary:text,summary_next_action:'Confirmar a próxima etapa',summary_updated_at:'2026-11-29T18:00:00Z',summary_method:'model',summary_progress:progress});

test('disabled intelligence hides the summary action and an older response cannot re-enable it',async()=>{
 const f=fixture(),draft={...f.composer},pending=f.refresh();
 f.captured.summary_enabled=false;f.syncContactSummary(f.captured);
 assert.match(f.summary.textContent,/desativado/);assert.equal(f.action.hidden,true);assert.equal(f.heading.hidden,true);assert.equal(f.button.hidden,true);assert.equal(f.button.disabled,true);
 f.pending[0].resolve({...response('Resposta anterior à desativação',{complete:true}),summary_enabled:true});await pending;
 assert.equal(f.captured.summary_enabled,false);assert.match(f.summary.textContent,/desativado/);assert.equal(f.button.disabled,true);assert.deepEqual(f.composer,draft);
 await f.refresh();assert.equal(f.calls.length,1,'disabled summaries cannot call the model endpoint');
 f.captured.summary_enabled=true;f.captured.grounded_summary='Resumo reativado';f.syncContactSummary(f.captured);assert.equal(f.heading.hidden,false);assert.equal(f.button.hidden,false);assert.equal(f.button.disabled,false);assert.equal(f.summary.textContent,'Resumo reativado');
});

test('the real summary action uses a 90-second POST, resumes saved progress, stays single-flight and updates captured/current objects without repainting the composer',async()=>{
 const f=fixture(),originalMessages=f.messages,composerBefore={...f.composer};
 const first=f.refresh();assert.equal(f.calls.length,1);assert.equal(f.calls[0].path,'/api/conversations/44/summary');
 assert.deepEqual(plain(f.calls[0].options),{method:'POST',headers:{'X-Atenva-Company':'company-2','X-CSRF-Token':'csrf-current'},timeoutMs:90000,body:{resume:false}});
 assert.equal(f.button.disabled,true);assert.equal(f.attributes.get('aria-busy'),'true');assert.match(f.button.innerHTML,/Atualizando/);
 await f.refresh();assert.equal(f.calls.length,1,'a second click while busy must not start another summary');
 const replacement={...f.captured,mode:'human',live_revision:9};f.state.selectedConversation=replacement;
 f.pending[0].resolve(response('Resumo parcial atual',{complete:false,total_characters:10000,processed_characters:4200}));await first;
 for(const conversation of [f.captured,replacement]){assert.equal(conversation.grounded_summary,'Resumo parcial atual');assert.equal(conversation.summary_progress.complete,false);}
 assert.equal(f.summary.textContent,'Resumo parcial atual');assert.equal(f.action.textContent,'Confirmar a próxima etapa');assert.match(f.progressNode.textContent,/42%/);assert.equal(f.progressNode.hidden,false);
 assert.equal(f.button.disabled,false);assert.equal(f.attributes.has('aria-busy'),false);assert.match(f.button.innerHTML,/Atualizar resumo/);assert.equal(f.toasts[0][0],'Resumo em atualização');
 assert.equal(f.state.selectedConversation,replacement);assert.equal(replacement.live_revision,9);assert.equal(replacement.messages,originalMessages);assert.equal(replacement.tasks,f.tasks);assert.equal(replacement.schedules,f.schedules);
 assert.deepEqual(f.composer,composerBefore);assert.equal(f.scroll.scrollTop,188);
 const second=f.refresh();assert.equal(f.calls.length,2);assert.equal(f.calls[1].options.body.resume,true);assert.equal(f.calls[1].options.timeoutMs,90000);
 f.pending[1].resolve(response('Resumo completo atual',{complete:true,total_characters:10000,processed_characters:10000}));await second;
 assert.equal(f.summary.textContent,'Resumo completo atual');assert.equal(f.progressNode.hidden,true);assert.equal(f.progressNode.textContent,'');assert.equal(f.toasts[1][0],'Resumo atualizado');assert.match(f.button.innerHTML,/Atualizar resumo/);assert.deepEqual(f.composer,composerBefore);
});

test('the actual progress formatter prefers characters, supports message counts and keeps partial percentages conservative',()=>{
 const f=fixture();
 for(const value of [null,undefined,{}, {complete:true}])assert.equal(f.contactSummaryProgressText(value),'');
 for(const [progress,percent] of [
  [{complete:false,total_characters:1000,processed_characters:435,total_messages:10,processed_messages:1},43],
  [{complete:false,total_messages:20,processed_messages:7},35],
  [{complete:false,total_characters:100,processed_characters:150},99],
  [{complete:false,total_characters:100,processed_characters:-20},0],
  [{complete:false},0]
 ])assert.match(f.contactSummaryProgressText(progress),new RegExp(`Analisado: ${percent}%.*Atualize novamente`));
 f.syncContactSummary({...f.captured,grounded_summary:'<script>texto literal</script>',summary_progress:{complete:false,total_messages:8,processed_messages:2}});
 assert.equal(f.summary.textContent,'<script>texto literal</script>');assert.match(f.progressNode.textContent,/25%/);assert.equal(f.progressNode.hidden,false);
});

test('unavailable, failed and local summaries are labelled honestly and cannot show a successful update toast',async()=>{
 const f=fixture();assert.match(f.contactSummaryProgressText({status:'pending',complete:false},'local'),/aguardando processamento automático/);assert.match(f.contactSummaryProgressText({status:'completed',complete:true},'local'),/Informações locais/);
 assert.match(f.contactSummaryProgressText({status:'unavailable',complete:true},'model'),/último resumo concluído foi preservado/);assert.match(f.contactSummaryProgressText({status:'failed',complete:false},'local'),/análise por IA ainda não foi concluída/);
 const pending=f.refresh();f.pending[0].resolve({...response('Síntese anterior preservada',{status:'unavailable',complete:false,total_messages:12,processed_messages:0}),summary_stale:true,summary_fallback_reason:'SUMMARY_MODEL_UNAVAILABLE'});await pending;
 assert.equal(f.captured.summary_stale,true);assert.match(f.progressNode.textContent,/indisponível/);assert.match(f.progressNode.textContent,/preservado/);assert.equal(f.toasts[0][0],'Resumo por IA indisponível');assert.equal(f.toasts[0][2],'error');assert.equal(f.button.disabled,false);
});

test('late summary responses are rejected by the real workspace context for user, company, CSRF, navigation, permissions and selected conversation changes',async()=>{
 const changes=[
  f=>{f.state.user=null;},f=>{f.state.user={...f.state.user,id:99};},f=>{f.state.user={...f.state.user,companyId:3};},
  f=>{f.context.csrfToken='new-csrf';},f=>{f.context.navigationToken++;},f=>{f.state.view='pipeline';},
  f=>{f.state.user={...f.state.user,permissions:{'conversations.edit':false}};},f=>{f.state.user={...f.state.user,role:'agent',companyRole:'agent'};},
  f=>{f.state.user={...f.state.user,isPlatformAdmin:true};},f=>{f.state.selectedConversation={...f.captured,id:45};}
 ];
 for(const change of changes){
  const f=fixture(),before={...f.captured},operation=f.refresh();assert.equal(f.calls.length,1);change(f);
  f.pending[0].resolve(response('Resposta de contexto antigo',{complete:false,total_messages:9,processed_messages:8}));await operation;
  assert.equal(f.captured.grounded_summary,before.grounded_summary);assert.equal(f.summary.textContent,'Resumo anterior');assert.equal(f.action.textContent,'Próxima ação anterior');assert.equal(f.progressNode.hidden,true);assert.equal(f.toasts.length,0);
  if(f.state.selectedConversation?.id===45)assert.equal(f.state.selectedConversation.grounded_summary,'Resumo anterior');
 }
});

test('request errors preserve the previous summary, next action, progress and draft while restoring the existing action button',async()=>{
 const f=fixture({progress:{complete:false,total_messages:10,processed_messages:3}}),before={...f.composer};
 const operation=f.refresh();assert.equal(f.calls[0].options.body.resume,true);
 f.pending[0].reject(Error('A conexão demorou demais.'));await operation;
 assert.equal(f.captured.grounded_summary,'Resumo anterior');assert.equal(f.summary.textContent,'Resumo anterior');assert.equal(f.action.textContent,'Próxima ação anterior');assert.match(f.progressNode.textContent,/30%/);assert.equal(f.progressNode.hidden,false);
 assert.equal(f.button.disabled,false);assert.equal(f.attributes.has('aria-busy'),false);assert.match(f.button.innerHTML,/Atualizar resumo/);assert.deepEqual(f.toasts,[['Não foi possível atualizar o resumo','A conexão demorou demais.','error']]);assert.deepEqual(f.composer,before);
 const disabled=fixture({disabled:true});await disabled.refresh();assert.equal(disabled.calls.length,0);assert.match(disabled.button.innerHTML,/Atualizar resumo/);
});
