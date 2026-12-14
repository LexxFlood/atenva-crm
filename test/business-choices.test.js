import test from 'node:test';
import assert from 'node:assert/strict';
import {uniqueBusinessChoices} from '../public/assets/business-choices.js';
import {inboxBusinessChoiceLabel,inboxBusinessName,inboxBusinessPayload} from '../public/assets/inbox-business.js';

test('business choices collapse only repeated identities and keep same-name opportunities in different stages',()=>{
 const original={id:9,workflow_uuid:'same-business',workflow_version:2,status:'open',title:'Project',stage_id:3,updated_at:'2026-12-01T10:00:00Z'},current={...original,workflow_version:3,stage_id:4},distinct={...original,id:10,workflow_uuid:'separate-business',stage_id:5};
 assert.deepEqual(uniqueBusinessChoices([original,current,distinct]),[current,distinct]);assert.equal(original.stage_id,3);
 assert.equal(inboxBusinessChoiceLabel({name:'Person'},{...current,pipeline_name:'Sales',stage_name:'Proposal'}),'Project · Sales · Proposal');
});

test('business choices ignore closed, archived, hidden, pending, excluded and foreign projections',()=>{
 const base={id:1,workflow_uuid:'eligible',status:'open',contact_id:7,company_id:3};
 const invalid=[{status:'won'},{status:'lost'},{status:'deleted'},{pipeline_archived_at:'2026-12-01'},{is_visible:0},{stage_visible:false},{admission_status:'pending'},{commercial_excluded:1},{contact_id:8},{company_id:4}].map((change,index)=>({...base,id:index+2,workflow_uuid:'invalid-'+index,...change}));
 assert.deepEqual(uniqueBusinessChoices([base,...invalid],{contactId:7,companyId:3}),[base]);
 assert.throws(()=>inboxBusinessPayload({contact:{id:7,commercial_type:'lead'},deals:invalid},{commercial_type:'lead',deal_id:2,deal_title:'Cannot update'}),/negócio disponível/);
});

test('ambiguous reused IDs or UUIDs are never selectable while unrelated records remain available',()=>{
 const safe={id:9,workflow_uuid:'safe'};
 assert.deepEqual(uniqueBusinessChoices([safe,{id:1,workflow_uuid:'old'},{id:1,workflow_uuid:'new'}]),[safe]);
 assert.deepEqual(uniqueBusinessChoices([safe,{id:1,workflow_uuid:'shared'},{id:2,workflow_uuid:'shared'}]),[safe]);
});

test('inbox business defaults use the canonical manual person name and preserve explicitly named opportunities',()=>{
 const contact={name:'Chosen CRM identity',whatsapp_profile_name:'Provider identity',custom_fields:JSON.stringify({contact_name_manual:true}),phone:'+5511999990000'};
 assert.equal(inboxBusinessName(contact),'Chosen CRM identity');assert.equal(inboxBusinessName(contact,{title:'Independent commercial project'}),'Independent commercial project');
 assert.equal(inboxBusinessName({...contact,display_name:'Canonical display'}),'Canonical display');
});
