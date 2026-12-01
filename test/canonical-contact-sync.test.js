import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCanonicalContactToState} from '../public/assets/canonical-contact-sync.js';

test('canonical contact edits refresh existing contact, inbox, primary/secondary business and task projections',()=>{
 const before={id:7,company_id:1,name:'Old',display_name:'Old',organization_id:3,company:'Old company'},person={...before,name:'Canonical CRM identity',display_name:'Canonical CRM identity',email:'new@example.test',phone:'+5511999999999',job_title:'Director',notes:'Person note',organization_id:4,company:'New company',company_record:{id:4,name:'New company'},updated_at:'2026-12-01T12:00:00.001Z',related_deal_ids:[41,42]},primary={id:41,contact_id:7,title:'Independent opportunity',status:'open',organization_id:3,company:'Old company',value_cents:1200,stage_id:9,workflow_uuid:'stable',workflow_version:2,record_version:'old',people:[{...before}],person:{...before}},secondary={id:42,contact_id:8,title:'Another independent opportunity',people:[{...before}],contact_name:'Other primary'},conversation={id:99,contact_id:7,name:'Old',last_message_at:'2026-12-01T11:00:00Z',last_inbound_id:17,business:{...primary,people:[]}},selected={...conversation,id:100,business:null},task={id:1,contact_id:7,contact_name:'Old',title:'Independent task',deal_title:'Independent opportunity'};
 const state={user:{companyId:1},contacts:[{...before}],conversations:[conversation],selectedConversation:selected,pipeline:{deals:[primary,secondary]},tasks:[task],dashboard:{tasks:[{...task,id:2}],recentActivities:[{contact_id:7,contact_name:'Old',description:'Historical action'}]}};
 const result=applyCanonicalContactToState(state,person);
 assert.deepEqual(new Set(result.dealIds),new Set([41,42]));assert.deepEqual(new Set(result.conversationIds),new Set([99,100]));assert.equal(state.contacts[0].name,person.name);assert.equal(conversation.name,person.name);assert.equal(selected.email,person.email);assert.equal(primary.contact_name,person.name);assert.equal(primary.contact_display_name,person.display_name);assert.equal(primary.person.name,person.name);assert.equal(primary.people[0].job_title,'Director');assert.equal(secondary.people[0].name,person.name);assert.equal(secondary.contact_name,'Other primary');assert.equal(task.contact_name,person.name);assert.equal(state.dashboard.tasks[0].contact_name,person.name);assert.equal(state.dashboard.recentActivities[0].contact_name,person.name);
 assert.equal(primary.company,'New company');assert.equal(primary.organization_id,4);assert.equal(primary.record_version,null);assert.equal(primary.workflow_uuid,'stable');assert.equal(primary.workflow_version,2);assert.equal(primary.title,'Independent opportunity');assert.equal(primary.stage_id,9);assert.equal(primary.value_cents,1200);assert.equal(task.title,'Independent task');assert.equal(task.deal_title,'Independent opportunity');assert.equal(conversation.last_message_at,'2026-12-01T11:00:00Z');assert.equal(conversation.last_inbound_id,17);
});

test('canonical person synchronization preserves explicit independent companies and closed historical company links',()=>{
 const contact={id:7,company_id:1,name:'Old',organization_id:3},independent={id:41,contact_id:7,status:'open',organization_id:8,company:'Independent company',company_record:{id:8,name:'Independent company'},person:{...contact}},closed={id:42,contact_id:7,status:'won',organization_id:3,company:'Historical company',person:{...contact}},person={...contact,name:'Updated',organization_id:4,company:'New employer',company_record:{id:4,name:'New employer'}};
 applyCanonicalContactToState({user:{companyId:1},contacts:[contact],pipeline:{deals:[independent,closed]}},person);
 assert.equal(independent.company,'Independent company');assert.equal(independent.organization_id,8);assert.equal(closed.company,'Historical company');assert.equal(closed.organization_id,3);assert.equal(independent.person.organization_id,4);assert.equal(closed.person.organization_id,4);
});

test('foreign canonical records and foreign cached projections never cross the active company boundary',()=>{
 const contact={id:7,company_id:1,name:'Local'},foreign={id:7,company_id:2,name:'Foreign'},state={user:{companyId:1},contacts:[contact,foreign],conversations:[{id:9,contact_id:7,company_id:2,name:'Foreign inbox'}],pipeline:{deals:[{id:41,contact_id:7,company_id:2,contact_name:'Foreign business'}]}};
 assert.deepEqual(applyCanonicalContactToState(state,{id:7,company_id:2,name:'Rejected'}),{contactId:null,dealIds:[],conversationIds:[]});assert.equal(contact.name,'Local');
 applyCanonicalContactToState(state,{id:7,company_id:1,name:'New local',display_name:'New local'});assert.equal(contact.name,'New local');assert.equal(foreign.name,'Foreign');assert.equal(state.conversations[0].name,'Foreign inbox');assert.equal(state.pipeline.deals[0].contact_name,'Foreign business');
});

test('Instagram projections keep their CRM identity when an unrelated person field changes',()=>{
 const row={id:9,contact_id:7,channel:'instagram',name:'Instagram identity',display_name:'Instagram identity',last_message_id:4},state={user:{companyId:1},conversations:[row]};
 applyCanonicalContactToState(state,{id:7,company_id:1,name:'Instagram identity',display_name:'WhatsApp provider identity',email:'new@example.test'});
 assert.equal(row.display_name,'Instagram identity');assert.equal(row.email,'new@example.test');assert.equal(row.last_message_id,4);
});
