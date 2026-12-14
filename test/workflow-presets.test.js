import test from 'node:test';
import assert from 'node:assert/strict';
import {workflowPresetRule,workflowPresets} from '../public/assets/workflow-presets.js';
const stages=[
 {id:10,name:'Entrada',local_position:1,is_visible:1,policy:{stage_type:'ENTRY'}},
 {id:11,name:'Qualificado',local_position:2,is_visible:1,policy:{stage_type:'QUALIFIED'}},
 {id:12,name:'Reunião',local_position:3,is_visible:1,policy:{stage_type:'ACTIVE'}},
 {id:13,name:'Proposta',local_position:4,is_visible:1,policy:{stage_type:'PROPOSAL'}},
 {id:14,name:'Ganho',local_position:5,is_visible:1,policy:{stage_type:'WON'}}
];
test('regra pronta escolhe etapas adjacentes sem salto ou reabertura implícitos',()=>{const rule=workflowPresetRule('qualified',stages);assert.deepEqual([rule.from_stage_id,rule.to_stage_id],[10,11]);assert.equal(rule.event_type,'LEAD_QUALIFIED');assert.equal(rule.allow_skip,false);assert.equal(rule.allow_reopen,false);assert.equal(rule.allow_hold_override,false);assert.deepEqual(rule.conditions,[{field:'profile.need',operator:'exists'}]);});
test('reunião, proposta e pagamento preservam comprovações factuais nas regras simples',()=>{assert.deepEqual(workflowPresetRule('meeting',stages).required_evidence,['calendar_event_id']);assert.deepEqual(workflowPresetRule('proposal',stages).required_evidence,['document_id']);const payment=workflowPresetRule('payment',stages);assert.equal(payment.event_type,'PAYMENT_CONFIRMED');assert.equal(payment.to_stage_id,14);assert.deepEqual(payment.required_evidence,['transaction_id','value_cents','currency']);});
test('pagamento exige etapa de tipo ganho e não infere resultado apenas pelo nome',()=>{const configured=stages.map(stage=>stage.id===14?{...stage,policy:{stage_type:'ACTIVE'}}:stage);assert.equal(workflowPresetRule('payment',configured),null);});
test('modelos não inventam etapa de ganho, não usam etapas ocultas e não alteram dados existentes',()=>{assert.equal(workflowPresetRule('payment',stages.slice(0,4)),null);assert.equal(workflowPresetRule('qualified',stages.slice(0,1)),null);assert.equal(workflowPresetRule('unknown',stages),null);const snapshot=JSON.stringify(stages),first=workflowPresetRule('qualified',stages);first.conditions[0].field='changed';assert.equal(workflowPresetRule('qualified',stages).conditions[0].field,'profile.need');assert.equal(JSON.stringify(stages),snapshot);assert.equal(workflowPresets.length,4);const hidden=stages.map(stage=>({...stage,is_visible:stage.id===14?0:1}));assert.equal(workflowPresetRule('payment',hidden),null);});
