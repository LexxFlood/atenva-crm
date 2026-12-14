import test from 'node:test';
import assert from 'node:assert/strict';
import {agentCommandActionDetails,createAgentWorkspace} from '../public/assets/agent-workspace.js';

test('communication action cards translate structured selections instead of exposing object strings or internal keys',()=>{
 const details=agentCommandActionDetails({tone:'Texto legado',behavior:{version:1,tone:'formal',humanization:'natural',message_length:'short',message_splitting:'split',emojis:'moderate',proactivity:'balanced',questions:'one',audio:'requested',identity:'when_asked'}});
 for(const value of ['Tom de voz: Formal','Humanização: Natural','Tamanho das mensagens: Curtas','Fracionamento: Dividida em mensagens menores','Uso de emojis: Moderado','Proatividade: Equilibrado','Perguntas por mensagem: Uma pergunta por vez','Envio de áudio: Quando solicitado','Identificação como IA: Informar quando questionado'])assert.ok(details.includes(value),value);
 assert.doesNotMatch(details,/\[object Object\]|message_length|message_splitting|humanization|when_asked|Texto legado|version|[{}]/);
});

test('timing, formatting, personalization, schedules and human intervention remain understandable',()=>{
 const details=agentCommandActionDetails({behavior:{grouping_seconds:7,response_time:{mode:'variable',min_seconds:2,max_seconds:5},formatting:{bold:false,lists:true,paragraphs:true,line_breaks:false},personalization:{name_frequency:'opening',adapt_language:true},operating_hours:{mode:'scheduled',weekdays:[1,3,5],intervals:[{start:'09:00',end:'18:00'}],timezone:'America/Sao_Paulo'},human_intervention:{auto_pause:true,pause_minutes:30,reactivation:'after_pause'}}});
 for(const text of ['Espera para agrupar mensagens: 7 s','Tempo de resposta: entre 2 e 5 s','Usar negrito: não','Usar listas: sim','Uso do nome do cliente: somente na abertura','Adaptar linguagem: sim','seg, qua, sex','09:00–18:00','horário de Brasília','Pausar quando uma pessoa assumir: sim','Tempo de pausa: 30 min','Reativar agente: após o tempo de pausa'])assert.ok(details.includes(text),text);
 assert.doesNotMatch(details,/\[object Object\]|fixed_seconds|adapt_language|pause_minutes|[{}]/);
 assert.equal(agentCommandActionDetails({behavior:{response_time:{mode:'fixed',fixed_seconds:10},operating_hours:{mode:'always'}}}),'Tempo de resposta: intervalo fixo de 10 s · Horário de funcionamento: 24 horas');
});

test('ordinary action fields remain readable and unknown nested metadata never leaks as implementation JSON',()=>{
 assert.equal(agentCommandActionDetails({instruction:'Sempre cumprimente.',applies_to:'Atendimento',name:'Atenva'}),'Nome: Atenva · Orientação: Sempre cumprimente. · Aplicação: Atendimento');
 assert.equal(agentCommandActionDetails({internal:{token:'invisible'},behavior:{unknown:{private:true}}}), '');assert.equal(agentCommandActionDetails(null),'');
});

test('the actual applied action card shows readable behavior and safely escapes user-provided text',async()=>{
 const host={isConnected:true,innerHTML:''},document={querySelector:selector=>selector==='#view-agent'?host:null,querySelectorAll:()=>[]};
 const workspace={config:{name:'Atenva',tone:'Formal',objective:'Atender',enabled:1},sessions:[{id:1}],learning:[],session:{title:'Ajuste',messages:[{id:2,role:'assistant',content:'Ajuste aplicado.',metadata:{}}],actions:[{id:3,message_id:2,action_type:'update_agent_config',status:'applied',label:'Formato de comunicação solicitado',arguments:{objective:'<script>alert(1)</script>',behavior:{tone:'formal',message_length:'short',message_splitting:'split'}}}]}};
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const state={view:'agent',user:{id:1,companyId:1,role:'admin',name:'Pessoa'},agentCommandSessionId:1},api=async()=>workspace;
 const ui=createAgentWorkspace({state,document,api,captureContext:()=>({api,isCurrent:()=>true}),scopedPreference:key=>key,setLoading(){},setPageHeading(){},updateAgentNavigation(){},bindViewLinks(){},escapeHtml:escape,relativeTime:()=>'',icon:()=>'',initials:()=>''});
 await ui.render();assert.match(host.innerHTML,/Formato de comunicação solicitado/);assert.match(host.innerHTML,/Tom de voz: Formal/);assert.match(host.innerHTML,/Tamanho das mensagens: Curtas/);assert.match(host.innerHTML,/Fracionamento: Dividida em mensagens menores/);assert.match(host.innerHTML,/&lt;script&gt;/);assert.doesNotMatch(host.innerHTML,/\[object Object\]|<script>/);
});
