import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/assets/pipeline-workflow.js',import.meta.url),'utf8');
const functions=['readConditions','readActions','readStage'].map(name=>source.split('\n').find(line=>line.startsWith('function '+name+'('))).join('\n');
const context={structuredClone};runInNewContext(functions+'\nthis.read={conditions:readConditions,actions:readActions,stage:readStage};',context);
const plain=value=>JSON.parse(JSON.stringify(value));
const field=(value,edited=false)=>({value:String(value??''),checked:Boolean(value),dataset:edited?{workflowEdited:'true'}:{}});
function row(prior,values={},edited=[]){const controls=Object.fromEntries(Object.entries(values).map(([name,value])=>[name,field(value,edited.includes(name))]));return {__workflowOriginal:prior,querySelector:selector=>controls[selector.match(/name=([^\]]+)/)?.[1]],querySelectorAll:()=>Object.values(controls)};}
const conditions=rows=>({querySelectorAll:()=>rows});

test('opening advanced conditions preserves strings that resemble numbers or booleans',()=>{
 const prior=[{field:'profile.code',operator:'eq',value:'0012'},{field:'profile.answer',operator:'eq',value:'true'}];
 const nodes=prior.map(item=>row(item,{field:item.field,operator:item.operator,value:item.value,compare_to:''}));
 assert.deepEqual(plain(context.read.conditions(conditions(nodes))),prior);
 nodes[0].querySelector('[name=value]').dataset.workflowEdited='true';nodes[0].querySelector('[name=value]').value='24';
 const saved=context.read.conditions(conditions(nodes));assert.equal(saved[0].value,24);assert.equal(saved[1].value,'true');
});

test('editing an advanced condition field leaves an untouched typed value intact',()=>{
 const prior={field:'profile.legacy_code',operator:'eq',value:'0012'},node=row(prior,{field:'profile.new_code',operator:'eq',value:'0012',compare_to:''},['field']);
 assert.deepEqual(plain(context.read.conditions(conditions([node]))),[{field:'profile.new_code',operator:'eq',value:'0012'}]);
});

test('opening advanced actions cannot replace custom task types, unavailable owners or message templates',()=>{
 const prior=[{action:'CREATE_TASK',title:'Visita ao local',due_in_minutes:60,type:'visita_tecnica',context_managed:true},{action:'ASSIGN_OWNER',strategy:'fixed',owner_id:90},{action:'SEND_MESSAGE',template_id:70,delay_minutes:25},{action:'RECORD_CONVERSION',event_name:'schedule'}];
 const nodes=prior.map(item=>row(item,{action:item.action,title:item.title||'',due_in_minutes:item.due_in_minutes??item.delay_minutes??15,owner_id:'',template_id:'',event_name:item.event_name||'qualified_lead'}));
 assert.deepEqual(plain(context.read.actions({querySelectorAll:()=>nodes})),prior);
 nodes[0].querySelector('[name=title]').value='Visita atualizada';nodes[0].querySelector('[name=title]').dataset.workflowEdited='true';
 const saved=context.read.actions({querySelectorAll:()=>nodes});assert.deepEqual(plain(saved[0]),{...prior[0],title:'Visita atualizada'});assert.deepEqual(plain(saved.slice(1)),prior.slice(1));
});

test('changing one advanced stage field preserves thresholds, eligible owners, conditions and every entry action',()=>{
 const prior={team:'Equipe anterior',confidence_threshold:.855,suggestion_threshold:.725,default_owner_id:90,eligible_owner_ids:[90,91],required_evidence:['document_id'],entry_conditions:[{field:'profile.code',operator:'eq',value:'0012'}],exit_conditions:[{field:'profile.answer',operator:'eq',value:'true'}],on_enter:[{action:'CREATE_TASK',title:'Visita',due_in_minutes:30,type:'visita_tecnica'},{action:'SEND_MESSAGE',template_id:70,delay_minutes:20}]};
 const entry=conditions(prior.entry_conditions.map(item=>row(item,{field:item.field,operator:item.operator,value:item.value,compare_to:''}))),exit=conditions(prior.exit_conditions.map(item=>row(item,{field:item.field,operator:item.operator,value:item.value,compare_to:''}))),actions=prior.on_enter.map(item=>row(item,{action:item.action,title:item.title||'',due_in_minutes:item.due_in_minutes??item.delay_minutes,template_id:''})),team=field('Nova equipe',true);
 const root={querySelector:selector=>selector==='[name=team]'?team:selector==='[data-conditions=entry]'?entry:selector==='[data-conditions=exit]'?exit:undefined,querySelectorAll:()=>actions};
 assert.deepEqual(plain(context.read.stage(root,prior)),{...prior,team:'Nova equipe'});assert.equal(prior.team,'Equipe anterior');
});
