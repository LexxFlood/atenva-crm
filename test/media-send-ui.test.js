import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {dateFromUtc} from '../public/date-utils.js';
import {linkifyMessageText} from '../public/assets/message-links.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const helper=source.slice(source.indexOf('function applyMediaDelivery('),source.indexOf('\nasync function sendMessage('));
const textSender=source.slice(source.indexOf('async function sendMessage('),source.indexOf('\nasync function toggleConversationMode('));
const statusRenderer=source.slice(source.indexOf('function messageDeliveryStatus('),source.indexOf('\nasync function openMessageSignature('));
const scopeHelper=source.slice(source.indexOf('function scopedPreference('),source.indexOf('\nfunction setPageHeading('));
const previewHelper=source.slice(source.indexOf('function inboxMessagePreviewText('),source.indexOf('\nasync function loadInboxHoveredMessage('));
const bindings=['voice-recorder','chat-tools'].map(key=>source.split('\n').find(line=>line.includes(`scope=scopedPreference('${key}'),session=csrfToken`)));
assert.ok(helper.startsWith('function applyMediaDelivery('));
assert.ok(bindings.every(Boolean),'exercise the actual audio and attachment callbacks');
const plain=value=>JSON.parse(JSON.stringify(value));
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const message=(id,overrides={})=>({id,conversation_id:7,direction:'outbound',sender_type:'human',type:'audio',content:'Mensagem de voz',status:'sent',created_at:'2026-11-23 12:02:00',metadata:{audio_delivery:{state:'accepted'}},...overrides});

// Only the DOM operations used by incremental delivery are implemented. A whole
// history/list/composer replacement deliberately fails instead of hiding a repaint.
function fixture({messages=[],rendered=messages,conversation={},row={}}={}){
 const calls={scheduled:[],paint:0,players:0,mode:0,toasts:[],rendered:[],replacements:[]},nodes=[],renderedMessages=new Map();
 const composer={value:'Resposta ainda não enviada',selectionStart:8,selectionEnd:13,focus(){throw Error('The composer must retain its existing focus.');}};
 const form={elements:{content:composer}};
 const root={id:'view-inbox'},preview={textContent:'Prévia anterior',dataset:{inboxPreviewMessage:String(row.last_message_id||10)}};
 const forbid=()=>{calls.paint++;throw Error('A media acknowledgement must not repaint the workspace.');};
 const list={querySelector:selector=>selector==='[data-inbox-row="7"] .inbox-row-preview p'?preview:null,set innerHTML(_value){forbid();}};
 const history={scrollTop:140,clientHeight:400,get scrollHeight(){return 1000+nodes.length*100;},
  querySelector:selector=>nodes.find(node=>selector===`[data-message-id="${node.id}"]`)||null,
  insertAdjacentHTML(position,html){assert.equal(position,'beforeend');nodes.push(makeNodeFromHtml(html));},
  set innerHTML(_value){forbid();}};
 function makeNode(item){
  const time={textContent:'09:02'},reactions={textContent:[item.metadata?.reaction,item.metadata?.reaction_received].filter(Boolean).join(' ')},audio={currentTime:4,paused:false},avatar={textContent:item.sender_avatar||'AM'};
  let caption=item.metadata?.media?.caption?makeCaption(linkifyMessageText(item.metadata.media.caption)):null;
  function makeCaption(html){return {innerHTML:html,matches:selector=>selector==='p',remove(){caption=null;}};}
  const media=item.metadata?.media,link=media?{download:media.filename||'arquivo',textContent:`Baixar ${media.filename||'arquivo'}`}:null;
  const mediaNode=media?{dataset:{filename:media.filename||'arquivo'},querySelector:selector=>selector==='.chat-file-link'?link:null,get nextElementSibling(){return caption;},insertAdjacentHTML(position,html){assert.equal(position,'afterend');assert.match(html,/^<p>[\s\S]*<\/p>$/);caption=makeCaption(html.slice(3,-4));}}:null;
  const info={time,statusMarkup:'',statuses:[{}],querySelectorAll(selector){assert.equal(selector,'.message-delivery,.message-status');return this.statuses.map(entry=>({remove:()=>{this.statuses=this.statuses.filter(value=>value!==entry);}}));},insertAdjacentHTML(position,html){assert.equal(position,'beforeend');this.statusMarkup=html;this.statuses.push({html});}};
  const node={id:item.id,renderedMessage:item,info,time,reactions,audio,avatar,mediaNode,querySelector:selector=>({'.message-info':info,'.message-reactions':reactions,'.avatar':avatar,'[data-chat-media]':mediaNode,audio,time}[selector]||null),
   insertAdjacentHTML(position,html){assert.equal(position,'beforebegin');nodes.splice(nodes.indexOf(node),0,makeNodeFromHtml(html));},
   set innerHTML(_value){forbid();},set outerHTML(html){const index=nodes.indexOf(node);assert.ok(index>=0,'replace only a currently mounted message bubble');const replacement=makeNodeFromHtml(html);assert.ok(replacement.id===node.id||String(node.id).startsWith('pending-'),'only an optimistic text placeholder may change message ID');nodes.splice(index,1,replacement);calls.replacements.push(node.id);}};
  return node;
 }
 function makeNodeFromHtml(html){const rawId=html.match(/data-message-id="([^"]+)"/)?.[1],id=/^\d+$/.test(rawId)?Number(rawId):rawId;assert.ok(id,'an inserted bubble has a message id');return makeNode(renderedMessages.get(id)||{id});}
 rendered.forEach(item=>nodes.push(makeNode(item)));
 const selected={id:7,channel:'whatsapp',mode:'autopilot',messages:[...messages],message_preferences:{hidden:[]},inbox_preferences:{clear_before:0},...conversation};
 const summary={id:7,last_message_id:10,last_message:'Prévia anterior',last_message_at:'2026-11-23 12:00:00',last_inbound_at:'2026-11-23 12:00:00',last_inbound_id:10,inbound_sort_ms:1795435200000,...row};
 const state={view:'inbox',user:{id:3,companyId:1},selectedConversation:selected,conversations:[summary]},captured={};
 const document={activeElement:composer,querySelector:selector=>({'#conversation-list':list,'#message-scroll':history,'#view-inbox':root,'#message-form':form,'#message-form textarea':composer}[selector]||history.querySelector(selector))};
 const context={state,inboxComposerBinding:null,conversationViewportBinding:null,csrfToken:'session-a',document,dateFromUtc,linkifyMessageText,escapeHtml:escape,
  messageSummary:item=>item.content,scheduleInboxLive:delay=>calls.scheduled.push(delay),syncConversationMode:()=>calls.mode++,
  bindVoicePlayers:target=>{assert.equal(target,root);calls.players++;return ()=>{};},voicePlayersCleanup:()=>{throw Error('Existing audio playback must not be disposed.');},
  renderMessage:item=>{calls.rendered.push(item.id);renderedMessages.set(item.id,plain(item));return `<div data-message-id="${item.id}"></div>`;},
  renderInbox:forbid,paintInbox:forbid,redrawMessageHistory:forbid,api:()=>{throw Error('A delivery callback must not fetch the workspace.');},
  bindVoiceRecorder:options=>{captured.audio=options;return ()=>{};},bindChatTools:options=>{captured.attachment=options;return ()=>{};},
  rememberConversation:conversation=>{calls.remembered=plain(conversation);},toast:(...args)=>calls.toasts.push(args)};
 runInNewContext(`${scopeHelper}\n${statusRenderer}\n${previewHelper}\n${helper}\nthis.apply=applyMediaDelivery;${bindings.join('\n')}`,context);
 return {context,state,selected,summary,history,nodes,preview,list,composer,form,calls,captured,apply:delivery=>context.apply(delivery,7,captured.audio.isCurrent)};
}
function assertComposerUnchanged(f){assert.equal(f.context.document.activeElement,f.composer);assert.equal(f.context.document.querySelector('#message-form'),f.form);assert.equal(f.form.elements.content,f.composer);assert.equal(f.composer.value,'Resposta ainda não enviada');assert.equal(f.composer.selectionStart,8);assert.equal(f.composer.selectionEnd,13);assert.equal(f.calls.paint,0);}

test('the actual media callbacks ignore late company, user, session, view and conversation responses',()=>{
 const changes=[f=>f.state.user.companyId++,f=>f.state.user.id++,f=>f.context.csrfToken='new-session',f=>f.state.view='tasks',f=>f.state.selectedConversation={id:8,messages:[]}];
 for(const kind of ['audio','attachment'])for(const change of changes){
  const f=fixture(),list=f.state.conversations;change(f);const before=plain(f.state);f.captured[kind].onSent({message:message(20)});
  assert.deepEqual(plain(f.state),before);assert.equal(f.state.conversations,list);assert.equal(f.nodes.length,0);assert.equal(f.calls.toasts.length,0);assert.equal(f.calls.mode,0);assert.deepEqual(f.calls.scheduled,[]);assertComposerUnchanged(f);
 }
});

test('checking an accepted attachment history only schedules the current scoped poll and never claims delivery success',()=>{
 const f=fixture(),before=plain(f.state);f.captured.attachment.onReconcile();assert.deepEqual(f.calls.scheduled,[0]);assert.deepEqual(plain(f.state),before);assert.equal(f.calls.toasts.length,0);assertComposerUnchanged(f);
 for(const change of [f=>f.state.user.companyId++,f=>f.state.user.id++,f=>f.context.csrfToken='another-session',f=>f.state.view='tasks',f=>f.state.selectedConversation={id:8,messages:[]}]){
  const stale=fixture();change(stale);stale.captured.attachment.onReconcile();assert.deepEqual(stale.calls.scheduled,[]);assert.equal(stale.calls.toasts.length,0);assertComposerUnchanged(stale);
 }
});

test('malformed or mismatched media acknowledgements request only incremental reconciliation',()=>{
 const invalid=[undefined,{}, {status:'sent'}, {message:null},{message:message(0)},{message:message(Number.MAX_SAFE_INTEGER+1)},{message:message('20')},{message:message(20,{conversation_id:8})},{message:message(20,{direction:'inbound'})}];
 for(const delivery of invalid){const f=fixture(),before=plain(f.state);assert.equal(f.apply(delivery),null);assert.deepEqual(plain(f.state),before);assert.deepEqual(f.calls.scheduled,[0]);assert.equal(f.calls.players,0);assert.equal(f.calls.mode,0);assert.equal(f.nodes.length,0);assertComposerUnchanged(f);}
});

test('queued media remains visibly queued and the callbacks preserve the current composer and inbound ordering',()=>{
 for(const kind of ['audio','attachment']){
  const f=fixture(),rows=f.state.conversations,inbound=plain(f.summary);f.captured[kind].onSent({status:'sent',message:message(20,{status:'queued',metadata:{audio_delivery:{state:'sending'}}})});
  assert.equal(f.selected.messages.length,1);assert.equal(f.selected.messages[0].status,'queued');assert.equal(f.nodes.length,1);assert.equal(f.calls.toasts[0][0],'Envio em andamento');assert.equal(f.summary.last_message_id,20);assert.equal(f.preview.textContent,'Mensagem de voz');assert.equal(Object.hasOwn(f.preview.dataset,'inboxPreviewMessage'),false,'the acknowledged preview no longer points at the previous message');assert.equal(f.state.conversations,rows);
  for(const key of ['last_inbound_at','last_inbound_id','inbound_sort_ms'])assert.equal(f.summary[key],inbound[key]);
  // Reconciliation updates only the existing delivery marker, using the real renderer.
  f.apply({message:message(20,{status:'queued'})});assert.match(f.nodes[0].info.statusMarkup,/status-queued/);assert.match(f.nodes[0].info.statusMarkup,/Na fila/);assert.equal(f.nodes[0].info.statuses.length,1);assert.equal(f.calls.players,1);assertComposerUnchanged(f);
 }
});

test('a poll echo already read keeps its reactions, identity, playback and delivery state without duplicate bubbles',()=>{
 const echo=message(20,{status:'read',metadata:{reaction:'👍',reaction_received:'❤️',delivery_times:{read:'2026-11-23 12:04:00'}}});
 const f=fixture({messages:[echo]}),node=f.nodes[0],audio=node.audio,reactions=node.reactions,time=node.time,originalMessages=f.selected.messages,top=f.history.scrollTop;
 for(let i=0;i<2;i++)assert.equal(f.apply({message:message(20,{status:'sent',metadata:{reaction:'',reaction_received:'',delivery_times:{sent:'2026-11-23 12:02:01'}}})}).status,'read');
 assert.equal(f.selected.messages,originalMessages);assert.equal(f.selected.messages.length,1);assert.equal(f.selected.messages[0],echo);assert.equal(echo.metadata.reaction,'👍');assert.equal(echo.metadata.reaction_received,'❤️');assert.equal(echo.metadata.delivery_times.read,'2026-11-23 12:04:00');assert.equal(echo.metadata.delivery_times.sent,'2026-11-23 12:02:01');
 assert.equal(f.nodes.length,1);assert.equal(f.nodes[0],node);assert.equal(node.audio,audio);assert.equal(audio.currentTime,4);assert.equal(audio.paused,false);assert.equal(node.reactions,reactions);assert.equal(reactions.textContent,'👍 ❤️');assert.equal(node.time,time);assert.match(node.info.statusMarkup,/status-read/);assert.equal(node.info.statuses.length,1);assert.equal(f.calls.players,0);assert.equal(f.history.scrollTop,top);assertComposerUnchanged(f);
});

test('an accepted media acknowledgement advances sending metadata while retaining later poll reactions and transcription',()=>{
 const echo=message(20,{status:'queued',metadata:{audio_delivery:{state:'sending'},reaction:'👍',reaction_received:'❤️',transcript:'Transcrição recebida depois do envio',transcribed:true,delivery_times:{queued:'2026-11-23 12:02:00'}}});
 const f=fixture({messages:[echo]});const result=f.apply({message:message(20,{status:'sent',metadata:{audio_delivery:{state:'accepted',provider_message_id:'wamid.accepted'},reaction:'',transcript:'',transcribed:false,delivery_times:{sent:'2026-11-23 12:02:01'}}})});
 assert.equal(result.status,'sent');assert.equal(result.metadata.audio_delivery.state,'accepted');assert.equal(result.metadata.audio_delivery.provider_message_id,'wamid.accepted');assert.equal(result.metadata.reaction,'👍');assert.equal(result.metadata.reaction_received,'❤️');assert.equal(result.metadata.transcribed,true);assert.equal(result.metadata.transcript,'Transcrição recebida depois do envio');assert.equal(result.metadata.delivery_times.queued,'2026-11-23 12:02:00');assert.equal(result.metadata.delivery_times.sent,'2026-11-23 12:02:01');assert.equal(f.selected.messages.length,1);assert.equal(f.nodes.length,1);assert.match(f.nodes[0].info.statusMarkup,/status-sent/);assertComposerUnchanged(f);
});

test('an early generic document echo gains its filename and caption in place without replacing existing players or composer',()=>{
 const playing=message(10),echo=message(20,{type:'document',content:'[document]',sender_avatar:'AM',status:'read',metadata:{media:{filename:'arquivo',caption:''},reaction:'👍'}});
 const f=fixture({messages:[playing,echo],conversation:{rich_media_enabled:true},row:{last_message_id:20,last_message:'[document]'}}),playerNode=f.nodes[0],player=playerNode.audio,documentNode=f.nodes[1],media=documentNode.mediaNode,download=media.querySelector('.chat-file-link');
 const ack=message(20,{type:'document',sender_avatar:'SO',content:'Contrato atualizado',status:'sent',metadata:{media:{filename:'Contrato final.pdf',caption:'Veja <contrato> https://example.com/contrato'}}});
 f.apply({message:ack});
 assert.equal(f.nodes.length,2);assert.equal(f.nodes[0],playerNode);assert.equal(f.nodes[0].audio,player);assert.equal(player.currentTime,4);assert.equal(player.paused,false);assert.equal(f.nodes[1],documentNode);assert.equal(documentNode.mediaNode,media);assert.equal(media.querySelector('.chat-file-link'),download);assert.equal(media.dataset.filename,'Contrato final.pdf');assert.equal(download.download,'Contrato final.pdf');assert.equal(download.textContent,'Baixar Contrato final.pdf');assert.equal(documentNode.avatar.textContent,'SO');assert.equal(f.preview.textContent,'Contrato atualizado');assert.equal(f.summary.last_message,'Contrato atualizado');assert.match(media.nextElementSibling.innerHTML,/&lt;contrato&gt;/);assert.match(media.nextElementSibling.innerHTML,/href="https:\/\/example.com\/contrato"/);assert.equal(f.selected.messages[1].status,'read');assert.equal(f.selected.messages[1].metadata.reaction,'👍');assert.match(documentNode.info.statusMarkup,/status-read/);assert.deepEqual(f.calls.replacements,[]);assert.equal(f.calls.players,0);assertComposerUnchanged(f);
 // Later acknowledgements can edit or remove the caption without recreating media.
 f.apply({message:{...ack,metadata:{media:{filename:'Contrato final.pdf',caption:'Nova legenda'}}}});assert.equal(media.nextElementSibling.innerHTML,'Nova legenda');
 f.apply({message:{...ack,metadata:{media:{filename:'Contrato final.pdf',caption:''}}}});assert.equal(media.nextElementSibling,null);assert.equal(f.nodes[1],documentNode);assert.deepEqual(f.calls.replacements,[]);assertComposerUnchanged(f);
});

test('an incomplete plaintext echo enriches exactly one bubble while keeping read status, sibling players and chat identity',()=>{
 for(const type of ['image','sticker','video','document']){
  const playing=message(10),echo=message(20,{type,content:`[${type}]`,status:'read',metadata:{reaction_received:'❤️'}}),later=message(30,{direction:'inbound',type:'text',content:'Resposta posterior',created_at:'2026-11-23 12:03:00'});
  const f=fixture({messages:[playing,echo,later],conversation:{rich_media_enabled:true}}),oldNode=f.nodes[1],before=f.nodes[0],after=f.nodes[2],audio=before.audio,top=f.history.scrollTop;
  const ack=message(20,{type,content:'Arquivo com legenda',metadata:{media:{filename:`enviado.${type==='document'?'pdf':type==='video'?'mp4':'png'}`,caption:'Legenda completa'}}});
  f.apply({message:ack});assert.equal(f.nodes.length,3);assert.deepEqual(f.nodes.map(node=>node.id),[10,20,30]);assert.equal(f.nodes[0],before);assert.equal(f.nodes[2],after);assert.equal(before.audio,audio);assert.equal(audio.currentTime,4);assert.equal(audio.paused,false);assert.notEqual(f.nodes[1],oldNode);assert.ok(f.nodes[1].mediaNode);assert.equal(f.nodes[1].renderedMessage.status,'read');assert.equal(f.nodes[1].renderedMessage.metadata.reaction_received,'❤️');assert.equal(f.nodes[1].renderedMessage.metadata.media.caption,'Legenda completa');assert.equal(f.selected.messages.filter(item=>item.id===20).length,1);assert.deepEqual(f.calls.replacements,[20]);assert.equal(f.calls.players,1);assert.equal(f.history.scrollTop,top);assertComposerUnchanged(f);
  const enrichedNode=f.nodes[1];f.apply({message:ack});assert.equal(f.nodes[1],enrichedNode);assert.deepEqual(f.calls.replacements,[20]);assert.equal(f.nodes.length,3);assert.equal(f.calls.players,1);assert.match(enrichedNode.info.statusMarkup,/status-read/);assertComposerUnchanged(f);
 }
});

test('delayed media is inserted chronologically before a later inbound node without disturbing its preview or focus',()=>{
 const earlier=message(10,{created_at:'2026-11-23 12:00:00'}),inbound=message(30,{direction:'inbound',sender_type:'contact',type:'text',content:'Mensagem mais recente',created_at:'2026-11-23 12:03:00'});
 const f=fixture({messages:[earlier,inbound],row:{last_message_id:30,last_message:inbound.content}}),laterNode=f.nodes[1],top=f.history.scrollTop,summary=plain(f.summary);
 f.apply({message:message(20)});assert.deepEqual(f.selected.messages.map(item=>item.id),[10,20,30]);assert.deepEqual(f.nodes.map(node=>node.id),[10,20,30]);assert.equal(f.nodes[2],laterNode);assert.deepEqual(plain(f.summary),summary);assert.equal(f.preview.textContent,'Prévia anterior');assert.equal(f.history.scrollTop,top);
 // SQLite timestamps omit UTC; ties still use numeric message IDs.
 f.apply({message:message(19)});assert.deepEqual(f.nodes.map(node=>node.id),[10,19,20,30]);assert.equal(f.nodes[3],laterNode);assertComposerUnchanged(f);
});

test('active message filters, hidden IDs and cleared history prevent media bubbles from bypassing visibility',()=>{
 const cases=[...['favorites','pinned','hidden','search'].map(message_filter=>({message_filter,filtered_messages:[message(2)]})),{message_preferences:{hidden:[20]}},{inbox_preferences:{clear_before:20}},{inbox_preferences:{clear_before:30}}];
 for(const conversation of cases){const f=fixture({conversation}),filtered=f.selected.filtered_messages;assert.equal(f.apply({message:message(20)}).id,20);assert.equal(f.selected.messages.length,1);assert.equal(f.nodes.length,0);assert.equal(f.calls.players,0);assert.equal(f.selected.filtered_messages,filtered);assert.deepEqual(f.calls.rendered,[]);assertComposerUnchanged(f);}
});

test('a new media bubble follows the bottom only when the reader was already there',()=>{
 for(const atBottom of [false,true]){const f=fixture();f.history.scrollTop=atBottom?f.history.scrollHeight-f.history.clientHeight:100;const top=f.history.scrollTop;f.apply({message:message(20)});assert.equal(f.history.scrollTop,atBottom?f.history.scrollHeight:top);assertComposerUnchanged(f);}
});

test('the actual text sender confirms an HTTP-success acknowledgement with a mounted preview and no obsolete cache global',async()=>{
 for(const status of ['sent','queued']){
  const f=fixture(),form=f.form,composer=f.composer,requests=[],pending=new Map(),drafts=new Map();let focused=0,prevented=0;
  const confirmed=message(20,{type:'text',content:'Resposta ainda não enviada',status,metadata:{}});
  Object.assign(f.context,{crypto:{randomUUID:()=> 'local-text'},pendingTextByConversation:pending,messageDrafts:drafts,replyTargets:new Map(),draftKey:id=>`draft:${id}`,companyRequestHeaders:()=>({'X-Atenva-Company':'company-1'}),updateReplyPreview:()=>{},api:async(path,options)=>{requests.push({path,options});return {message:confirmed};}});
  composer.focus=()=>focused++;
  assert.equal(Object.hasOwn(f.context,'inboxListMarkup'),false);
  runInNewContext(`${textSender}\nthis.send=sendMessage;`,f.context);
  await f.context.send({preventDefault:()=>prevented++,currentTarget:form});
  assert.equal(prevented,1);assert.equal(requests.length,1);assert.equal(requests[0].path,'/api/conversations/7/messages');assert.equal(requests[0].options.method,'POST');assert.equal(requests[0].options.body.content,'Resposta ainda não enviada');assert.equal(requests[0].options.headers['X-Atenva-Company'],'company-1');
  assert.equal(f.selected.messages.length,1);assert.equal(f.selected.messages[0],confirmed);assert.equal(f.selected.messages[0].status,status);assert.deepEqual(f.nodes.map(node=>node.id),[20]);assert.equal(f.nodes[0].renderedMessage.status,status);assert.deepEqual(f.calls.replacements,['pending-local-text']);assert.equal(pending.size,0);assert.equal(f.preview.textContent,'Resposta ainda não enviada');assert.equal(f.summary.last_message_id,20);assert.equal(f.calls.toasts.length,0,'a successful send must not be mislabeled Envio não confirmado');assert.equal(f.calls.paint,0);assert.equal(f.context.document.querySelector('#message-form'),form);assert.equal(form.elements.content,composer);assert.equal(f.context.document.activeElement,composer);assert.equal(composer.value,'');assert.equal(focused,1);
  assert.equal(f.calls.remembered.messages.at(-1).id,20,'switching back reuses the confirmed history');
 }
});

test('a text sent while switching chats refreshes its own cache without repainting the new chat',async()=>{
 const f=fixture(),gate=Promise.withResolvers();
 Object.assign(f.context,{crypto:{randomUUID:()=> 'background-text'},pendingTextByConversation:new Map(),messageDrafts:new Map(),replyTargets:new Map(),draftKey:id=>`draft:${id}`,companyRequestHeaders:()=>({'X-Atenva-Company':'company-1'}),updateReplyPreview:()=>{},api:()=>gate.promise});
 f.composer.focus=()=>{};runInNewContext(`${textSender}\nthis.send=sendMessage;`,f.context);
 const sending=f.context.send({preventDefault(){},currentTarget:f.form});
 const next={id:8,messages:[]};f.state.selectedConversation=next;f.composer.value='Rascunho da outra conversa';
 gate.resolve({message:message(20,{type:'text',content:'Mensagem confirmada'})});await sending;
 assert.equal(f.state.selectedConversation,next);assert.equal(f.composer.value,'Rascunho da outra conversa');assert.equal(f.calls.paint,0);
 assert.equal(f.calls.remembered.id,7);assert.equal(f.calls.remembered.messages.at(-1).id,20);assert.deepEqual(f.calls.replacements,[]);
});

test('late text success or failure cannot change a new session for the same user and company',async()=>{
 for(const failed of [false,true])for(const replaceUser of [false,true]){
  const f=fixture(),pending=new Map(),drafts=new Map(),gate=Promise.withResolvers();
  Object.assign(f.context,{crypto:{randomUUID:()=> 'old-session'},pendingTextByConversation:pending,messageDrafts:drafts,replyTargets:new Map(),draftKey:id=>`draft:${id}`,companyRequestHeaders:()=>({'X-Atenva-Company':'company-1'}),updateReplyPreview:()=>{},api:()=>gate.promise});
  f.composer.focus=()=>{};
  runInNewContext(`${textSender}\nthis.send=sendMessage;`,f.context);
  const sending=f.context.send({preventDefault(){},currentTarget:f.form});
  if(replaceUser)f.state.user={...f.state.user};else f.context.csrfToken='new-session';
  const currentPending=[{id:'pending-new-session'}];pending.set('draft:7',currentPending);
  f.composer.value='New session draft';f.preview.textContent='Current preview';
  if(failed)gate.reject(Error('Old send failed'));else gate.resolve({message:message(20,{type:'text',content:'Old session message'})});
  await sending;
  assert.equal(f.selected.messages.length,0);assert.equal(f.summary.last_message_id,10);assert.equal(f.preview.textContent,'Current preview');
  assert.equal(f.composer.value,'New session draft');assert.equal(pending.get('draft:7'),currentPending);
  assert.deepEqual(f.calls.replacements,[]);assert.equal(f.calls.toasts.length,0);assert.equal(f.calls.mode,0);
 }
});

