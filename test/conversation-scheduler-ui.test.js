import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleDateTimeParts,scheduleDateTimeIso,scheduleTemplateVariableCount,conversationScheduleDialogMarkup,bindConversationScheduleRow,collectConversationSchedules,openConversationScheduleDialog} from '../public/assets/conversation-scheduler.js';
const template={id:17,body:'Olá {{1}}, pedido {{2}}.',display_name:'Pedido <VIP>',status:'approved',source:'meta'};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function rowFixture(){
 const nodes={kind:{value:'followup'},date:{value:'2035-02-01'},time:{value:'09:30'},select:{value:'',disabled:false},content:{value:'Minha mensagem',required:true,readOnly:false},help:{textContent:'',hidden:true},options:{hidden:false},label:{textContent:''},remove:{disabled:false}};
 let variableInputs=[];const variables={dataset:{},hidden:true,querySelectorAll:()=>variableInputs,set innerHTML(value){this.markup=value;variableInputs=[...value.matchAll(/data-schedule-variable /g)].map(()=>({value:'',disabled:false}));},get innerHTML(){return this.markup||'';}};
 const selectors={'[data-schedule-kind]':nodes.kind,'[data-schedule-date]':nodes.date,'[data-schedule-time]':nodes.time,'[data-schedule-template]':nodes.select,'[data-schedule-content]':nodes.content,'[data-schedule-variables]':variables,'[data-schedule-help]':nodes.help,'[data-followup-options]':nodes.options,'[data-schedule-content-label]':nodes.label,'[data-remove-schedule]':nodes.remove};
 const row={dataset:{},querySelector:selector=>selectors[selector],querySelectorAll:selector=>selector==='[data-schedule-variable]'?variableInputs:[],remove(){}};
 return {row,nodes,variables,inputs:()=>variableInputs};
}
function dialogFixture(){
 const fields=rowFixture(),rows={children:[fields.row],querySelectorAll:selector=>selector==='[data-schedule-row]'?[fields.row]:selector==='[data-schedule-template]'?[fields.nodes.select]:[]},submit={disabled:false,textContent:'Agendar mensagem'},error={hidden:true,textContent:''},add={disabled:false},cancel={disabled:false};
 const controls=[submit,add,cancel,...Object.values(fields.nodes)],form={querySelector:selector=>selector==='[type=submit]'?submit:null,querySelectorAll:()=>controls};
 const host={innerHTML:'',querySelector:selector=>({'#conversation-schedule-form':form,'#conversation-schedule-rows':rows,'#schedule-form-error':error,'#add-conversation-schedule':add}[selector]||null),querySelectorAll:selector=>selector==='[data-close-modal]'?[cancel]:[]};
 return {...fields,host,form,submit,error,add,cancel,submitForm:()=>form.onsubmit({preventDefault(){}})};
}

test('São Paulo scheduling round trips across midnight independently of the device timezone',()=>{
 assert.deepEqual(scheduleDateTimeParts('2030-07-01T01:15:00Z'),{date:'2030-06-30',time:'22:15'});
 assert.equal(scheduleDateTimeIso('2030-06-30','22:15'),'2030-07-01T01:15:00.000Z');
 const before=process.env.TZ;try{for(const zone of ['UTC','Asia/Tokyo','America/Los_Angeles']){process.env.TZ=zone;assert.equal(scheduleDateTimeIso('2030-12-01','09:30'),'2030-12-01T12:30:00.000Z');}}finally{if(before===undefined)delete process.env.TZ;else process.env.TZ=before;}
 for(const [date,time] of [['2030-02-30','09:00'],['2030-13-01','09:00'],['2030-01-01','24:00'],['2030-01-01','9:00'],['','09:00']])assert.throws(()=>scheduleDateTimeIso(date,time),/válidos/);
});

test('send-message modal shows a focused form and explains the 24-hour rule once',()=>{
 const markup=conversationScheduleDialogMarkup({conversation:{name:'Pessoa <VIP>'},messageOnly:true});
 assert.match(markup,/Pessoa &lt;VIP&gt;/);assert.match(markup,/Horário de Brasília/);assert.match(markup,/>Data<input type="date"/);assert.match(markup,/>Horário<input type="time"/);assert.match(markup,/type="hidden" data-schedule-kind value="followup"/);assert.match(markup,/data-schedule-variables hidden/);
 assert.equal((markup.match(/24 horas/g)||[]).length,1);assert.doesNotMatch(markup,/Lembrete interno|Compromisso no Google|Valores das variáveis|executor/);
 const generic=conversationScheduleDialogMarkup({conversation:{name:'Pessoa'},messageOnly:false});assert.match(generic,/Lembrete interno/);assert.match(generic,/Compromisso/);
});

test('template fields appear only for required values, preview them, and restore free text',()=>{
 const f=rowFixture(),templates=[template,{id:18,body:'Olá, bom dia.',source:'meta',status:'approved'}];
 bindConversationScheduleRow(f.row,{templates});assert.equal(f.variables.hidden,true);assert.equal(f.inputs().length,0);assert.equal(f.nodes.content.readOnly,false);
 f.nodes.select.value='17';f.nodes.select.onchange();assert.equal(f.variables.hidden,false);assert.equal(f.inputs().length,2);assert.equal(f.nodes.content.readOnly,true);assert.equal(f.nodes.content.value,template.body);
 f.inputs()[0].value='Maria';f.inputs()[1].value='123';f.variables.oninput();assert.equal(f.nodes.content.value,'Olá Maria, pedido 123.');
 const host={querySelectorAll:()=>[f.row]},items=collectConversationSchedules(host,{templates,now:Date.parse('2035-01-01T00:00:00Z')});assert.deepEqual(items,[{kind:'followup',send_at:'2035-02-01T12:30:00.000Z',template_id:17,variables:['Maria','123'],content:template.body}]);
 f.nodes.select.value='18';f.nodes.select.onchange();assert.equal(f.variables.hidden,true);assert.equal(f.inputs().length,0);assert.equal(f.nodes.content.value,'Olá, bom dia.');
 f.nodes.select.value='';f.nodes.select.onchange();assert.equal(f.nodes.content.value,'Minha mensagem');assert.equal(f.nodes.content.readOnly,false);
 f.nodes.select.value='17';f.nodes.select.onchange();assert.throws(()=>collectConversationSchedules(host,{templates,now:Date.parse('2035-01-01T00:00:00Z')}),/preencha os valores/);
 assert.equal(scheduleTemplateVariableCount({body:'{{1}} / {{1}} / {{3}}'}),3);
});

test('internal options disable model values and future validation uses the same São Paulo instant',()=>{
 const f=rowFixture(),host={querySelectorAll:()=>[f.row]};bindConversationScheduleRow(f.row,{templates:[template]});f.nodes.kind.value='reminder';f.nodes.kind.onchange();assert.equal(f.nodes.options.hidden,true);assert.equal(f.nodes.select.disabled,true);assert.equal(f.nodes.content.required,true);
 assert.equal(collectConversationSchedules(host,{now:Date.parse('2035-02-01T12:29:29Z')})[0].kind,'reminder');assert.throws(()=>collectConversationSchedules(host,{now:Date.parse('2035-02-01T12:29:31Z')}),/futuros/);
});

test('dialog suppresses double submit and reuses request id after a failed response',async()=>{
 const dom=dialogFixture(),calls=[],toasts=[];let rejectFirst,attempt=0,closed=0,saved=0;
 const dialog=openConversationScheduleDialog({conversation:{id:44,name:'Maria'},messageOnly:true,host:dom.host,headers:{'X-Company-Id':'7'},toast:(...args)=>toasts.push(args),close:()=>closed++,onSaved:()=>saved++,api:async(path,options={})=>{
  calls.push({path,options});if(!options.method)return [template];if(++attempt===1)return new Promise((resolve,reject)=>rejectFirst=reject);return {created:[{id:91}]};
 }});await turn();
 const pending=dom.submitForm();await dom.submitForm();assert.equal(calls.filter(call=>call.options.method).length,1);assert.equal(dom.submit.disabled,true);
 rejectFirst(Error('Resposta indisponível'));await pending;assert.equal(dom.error.hidden,false);assert.equal(dom.submit.disabled,false);
 await dom.submitForm();const writes=calls.filter(call=>call.options.method);assert.equal(writes.length,2);assert.equal(writes[0].options.body.client_request_id,writes[1].options.body.client_request_id);assert.equal(writes[0].path,'/api/conversations/44/schedules');assert.deepEqual(writes[0].options.headers,{'X-Company-Id':'7'});assert.equal(closed,1);assert.equal(saved,1);assert.equal(dialog.current(),false);assert.equal(toasts.at(-1)[0],'Mensagem agendada');
});

test('switching organization ignores a late save result and blocks stale submissions',async()=>{
 const dom=dialogFixture(),calls=[],toasts=[];let current=true,resolveSave,closed=0,saved=0;
 openConversationScheduleDialog({conversation:{id:44,name:'Maria'},messageOnly:true,host:dom.host,isCurrent:()=>current,toast:(...args)=>toasts.push(args),close:()=>closed++,onSaved:()=>saved++,api:async(path,options={})=>{calls.push({path,options});if(!options.method)return [];return new Promise(resolve=>resolveSave=resolve);}});await turn();
 const pending=dom.submitForm();current=false;resolveSave({created:[{id:5}]});await pending;await dom.submitForm();assert.equal(calls.filter(call=>call.options.method).length,1);assert.equal(toasts.length,0);assert.equal(closed,0);assert.equal(saved,0);
});
