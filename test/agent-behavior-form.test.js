import test from 'node:test';
import assert from 'node:assert/strict';
import {agentBehaviorFormValue,agentBehaviorFields,readAgentBehaviorFields,bindAgentBehaviorFields} from '../public/assets/agent-behavior-form.js';

const control=(value='',checked=false)=>({value,checked,disabled:false,validationMessage:'',setCustomValidity(message){this.validationMessage=message;}});
function formFixture(values={}){
 const elements=Object.fromEntries(Object.entries(values).map(([key,value])=>[key,typeof value==='boolean'?control('',value):control(String(value))])),listeners=new Map(),form={elements,addEventListener(type,handler){const handlers=listeners.get(type)||[];handlers.push(handler);listeners.set(type,handlers);}};
 const change=()=>{for(const handler of listeners.get('change')||[])handler({target:form});};return {form,elements,change};
}

test('the structured settings cover communication, timing, voice, hours and handoff without the old autonomy or followup fields',()=>{
 const value=agentBehaviorFormValue({tone:'Informal',business_hours:{timezone:'America/Manaus',weekdays:[2,4],start:'08:00',end:'17:00'}}),html=agentBehaviorFields(value);
 assert.equal(value.tone,'informal');assert.equal(value.operating_hours.mode,'scheduled');assert.deepEqual(value.operating_hours.weekdays,[2,4]);
 for(const label of ['Tom de voz','Nível de humanização','Tamanho das mensagens','Fracionamento das mensagens','Tempo de resposta','Agrupamento de mensagens recebidas','Uso de emojis','Formatação','Uso do nome do cliente','Proatividade','Quantidade de perguntas','Envio de áudio','Identificação como IA','Horário de funcionamento','Intervenção humana'])assert.ok(html.includes(label),label);
 assert.match(html,/nunca afirma ser humano/);assert.match(html,/data-add-hour/);assert.match(html,/data-remove-hour/);assert.doesNotMatch(html,/autonomy_level|confidence_threshold|followup_enabled|followup_delays|followup_max_attempts/);
});

test('reading active settings preserves all selected values and booleans without mutating the loaded configuration',()=>{
 const previous=agentBehaviorFormValue(),original=structuredClone(previous),f=formFixture({behavior_tone:'consultative',humanization:'expressive',message_length:'detailed',message_splitting:'split',response_mode:'variable',response_min_seconds:3,response_max_seconds:8,grouping_seconds:12,emojis:'off',bold:false,lists:true,paragraphs:false,line_breaks:true,name_frequency:'often',adapt_language:false,proactivity:'proactive',questions:'multiple',audio:'requested',identity:'when_asked',operating_mode:'scheduled',operating_timezone:'America/Recife',day_0:false,day_1:true,day_2:false,day_3:true,day_4:false,day_5:false,day_6:false,interval_0_start:'09:00',interval_0_end:'12:00',interval_2_start:'13:30',interval_2_end:'18:00',human_auto_pause:true,human_pause_minutes:45,human_reactivation:'new_message'}),value=readAgentBehaviorFields(f.form,previous);
 assert.deepEqual(previous,original);assert.equal(value.tone,'consultative');assert.equal(value.grouping_seconds,12);assert.deepEqual(value.response_time,{mode:'variable',fixed_seconds:0,min_seconds:3,max_seconds:8});assert.deepEqual(value.formatting,{bold:false,lists:true,paragraphs:false,line_breaks:true});assert.deepEqual(value.personalization,{name_frequency:'often',adapt_language:false});assert.deepEqual(value.operating_hours,{mode:'scheduled',timezone:'America/Recife',weekdays:[1,3],intervals:[{start:'09:00',end:'12:00'},{start:'13:30',end:'18:00'}]});assert.deepEqual(value.human_intervention,{auto_pause:true,pause_minutes:45,reactivation:'new_message'});
});

test('inactive timing, schedule and pause controls cannot submit hidden invalid numeric or period values',()=>{
 const f=formFixture({response_mode:'immediate',response_fixed_seconds:'',response_min_seconds:99,response_max_seconds:2,operating_mode:'always',operating_timezone:'invalid/timezone',day_0:false,day_1:false,day_2:false,day_3:false,day_4:false,day_5:false,day_6:false,interval_0_start:'',interval_0_end:'',human_auto_pause:false,human_pause_minutes:'',human_reactivation:'invalid'}),value=readAgentBehaviorFields(f.form,agentBehaviorFormValue());
 assert.deepEqual(value.response_time,{mode:'immediate',fixed_seconds:0,min_seconds:2,max_seconds:5});assert.deepEqual(value.operating_hours,{mode:'always',timezone:'America/Sao_Paulo',weekdays:[1,2,3,4,5],intervals:[{start:'09:00',end:'18:00'}]});assert.deepEqual(value.human_intervention,{auto_pause:false,pause_minutes:0,reactivation:'manual'});assert.ok(!JSON.stringify(value).includes('null'));
});

test('conditional inputs disable native required validation while hidden and restore meaningful range/day validation when active',()=>{
 const f=formFixture({response_mode:'immediate',response_fixed_seconds:'',response_min_seconds:12,response_max_seconds:2,operating_mode:'always',operating_timezone:'',day_0:false,day_1:false,day_2:false,day_3:false,day_4:false,day_5:false,day_6:false,interval_0_start:'',interval_0_end:'',human_auto_pause:false,human_pause_minutes:'',human_reactivation:'manual'});bindAgentBehaviorFields(f.form);
 for(const key of ['response_fixed_seconds','response_min_seconds','response_max_seconds','operating_timezone','day_0','interval_0_start','interval_0_end','human_pause_minutes','human_reactivation'])assert.equal(f.elements[key].disabled,true,key);
 f.elements.response_mode.value='variable';f.elements.operating_mode.value='scheduled';f.elements.human_auto_pause.checked=true;f.change();assert.equal(f.elements.response_fixed_seconds.disabled,true);assert.equal(f.elements.response_min_seconds.disabled,false);assert.match(f.elements.response_max_seconds.validationMessage,/máximo/);assert.match(f.elements.day_0.validationMessage,/dia/);assert.equal(f.elements.human_pause_minutes.disabled,false);
 f.elements.response_max_seconds.value='15';f.elements.day_1.checked=true;f.change();assert.equal(f.elements.response_max_seconds.validationMessage,'');assert.equal(f.elements.day_0.validationMessage,'');
 f.elements.response_mode.value='fixed';f.elements.response_fixed_seconds.value='9';f.change();assert.equal(f.elements.response_fixed_seconds.disabled,false);assert.equal(f.elements.response_max_seconds.disabled,true);assert.deepEqual(readAgentBehaviorFields(f.form,agentBehaviorFormValue()).response_time,{mode:'fixed',fixed_seconds:9,min_seconds:2,max_seconds:5});
});
