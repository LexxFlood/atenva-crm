import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const one=name=>source.split('\n').find(line=>line.startsWith(`function ${name}(`));
const section=(name,next)=>source.slice(source.indexOf(`function ${name}(`),source.indexOf(`\n${next}`));
function fixture(){
 const alpha={id:1,name:'Pessoa A',agent_name:'Agente Alpha',mode:'autopilot',agent_available:true},beta={id:2,name:'Pessoa B',agent_name:'Agente Beta',mode:'autopilot'},heading={},side={},banner={},state={agentConfig:{name:'Agente Beta'},selectedConversation:alpha,conversations:[alpha,beta]};
 const context={state,document:{querySelector:selector=>({'.chat-header-copy>span':heading,'#toggle-mode':side,'.mode-banner':banner})[selector]||null},escapeHtml:String,contactDisplayName:c=>c.name,contactAvatar:()=>'',relativeTime:()=> 'agora',inboxBusinessPill:()=>'',inboxFunnelPositionHtml:()=>'',canUse:()=>true,icon:()=>'',pendingTextByConversation:new Map(),draftKey:id=>id,contactDetailsAreOpen:()=>false};
 runInNewContext([one('agentLabel'),one('inboxRowRevision'),section('inboxMessagePreviewText','async function loadInboxHoveredMessage('),section('conversationRow','let olderMessageRequest='),one('conversationViewSignature'),section('syncConversationMode','function applyMediaDelivery('),"this.helpers={label:agentLabel,preview:inboxMessagePreviewText,row:conversationRow,revision:inboxRowRevision,signature:conversationViewSignature,sync:syncConversationMode};"].join('\n'),context);
 return{state,alpha,beta,heading,side,banner,...context.helpers};
}

test('inbox labels always use the conversation channel and never the most recently edited agent',()=>{
 const f=fixture();assert.equal(f.label(),'Agente Alpha');assert.equal(f.label(f.beta),'Agente Beta');assert.equal(f.label(null),'Atenva');f.state.agentConfig.name='Outro canal visitado';assert.equal(f.label(),'Agente Alpha');assert.equal(f.label({}), 'Atenva');
});

test('AI list previews and rows resolve each item independently from the selected conversation',()=>{
 const f=fixture();assert.equal(f.preview('Olá','ai',f.alpha),'Agente Alpha: Olá');assert.equal(f.preview('Oi','ai',f.beta),'Agente Beta: Oi');assert.equal(f.preview('Sem vínculo','ai',null),'Atenva: Sem vínculo');assert.equal(f.preview('Manual','human',f.beta),'Manual');
 const a=f.row({...f.alpha,last_message:'Mensagem A',last_sender:'ai'},1),b=f.row({...f.beta,last_message:'Mensagem B',last_sender:'ai'},1);assert.match(a,/Agente Alpha: Mensagem A/);assert.doesNotMatch(a,/Agente Beta/);assert.match(b,/Agente Beta: Mensagem B/);
});

test('row and cached chat signatures change only when their own agent name changes',()=>{
 const f=fixture(),row=f.revision(f.alpha),chat=f.signature(f.alpha);f.state.agentConfig.name='Canal C';assert.equal(f.revision(f.alpha),row);assert.equal(f.signature(f.alpha),chat);f.alpha.agent_name='Novo nome Alpha';assert.notEqual(f.revision(f.alpha),row);assert.notEqual(f.signature(f.alpha),chat);
});

test('mode changes keep the current conversation agent in the header and hand-back button',()=>{
 const f=fixture();f.sync();assert.equal(f.heading.textContent,'Agente Alpha está atendendo');f.alpha.mode='human';f.sync();assert.match(f.side.innerHTML,/Devolver para o Agente Alpha/);assert.doesNotMatch(f.side.innerHTML,/Beta/);f.alpha.agent_name=null;f.sync();assert.match(f.side.innerHTML,/Devolver para o Atenva/);f.alpha.mode='autopilot';f.alpha.agent_available=false;f.sync();assert.equal(f.heading.textContent,'Agente pausado neste número');
});
