import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const directory=mkdtempSync(join(tmpdir(),'atenva-interactive-replies-'));
process.env.DATABASE_PATH=join(directory,'fixture.db');process.env.WHATSAPP_SIMULATE='true';
const {closeDatabase}=await import('../src/db.js');
const {extractWebhookEvents}=await import('../src/whatsapp.js');
after(()=>{closeDatabase();rmSync(directory,{recursive:true,force:true});});
const payload=message=>({entry:[{id:'business-a',changes:[{field:'messages',value:{metadata:{phone_number_id:'phone-a'},contacts:[{wa_id:'5511999999999',profile:{name:'Pessoa'}}],messages:[{id:'wamid.inbound',from:'5511999999999',timestamp:'1795900000',...message}]}}]}]});

test('native button and list replies preserve exact opaque IDs, display text and quoted provider message IDs',()=>{
 for(const type of ['button_reply','list_reply']){
  const input=payload({type:'interactive',context:{id:'wamid.prompt-a'},interactive:{type,[type]:{id:'bot:run-a:node-b:nonce-c:option-2',title:'Quero conhecer as opções'}}}),copy=structuredClone(input),[event]=extractWebhookEvents(input);
  assert.equal(event.type,'interactive');assert.equal(event.content,'Quero conhecer as opções');assert.deepEqual(event.interactiveReply,{type,id:'bot:run-a:node-b:nonce-c:option-2',title:'Quero conhecer as opções'});assert.equal(event.replyTo,'wamid.prompt-a');assert.equal(event.phoneNumberId,'phone-a');assert.equal(event.businessAccountId,'business-a');assert.deepEqual(input,copy);
 }
});

test('malformed interactive IDs retain a reply marker and never gain authority from their titles',()=>{
 for(const id of [null,42,{},'',`id\nforged`,'x'.repeat(1025)]){
  const [event]=extractWebhookEvents(payload({type:'interactive',interactive:{type:'list_reply',list_reply:{id,title:'1'}}}));
  assert.deepEqual(event.interactiveReply,{type:'list_reply',id:null,title:'1'});assert.equal(event.content,'1');
 }
 const [spaced]=extractWebhookEvents(payload({type:'interactive',interactive:{type:'button_reply',button_reply:{id:' valid-id ',title:'Same title'}}}));assert.equal(spaced.interactiveReply.id,' valid-id ','opaque IDs must not be normalized into another valid option');
 const [ambiguous]=extractWebhookEvents(payload({type:'interactive',interactive:{type:'button_reply',button_reply:{id:'a',title:'1'},list_reply:{id:'b',title:'2'}}}));assert.deepEqual(ambiguous.interactiveReply,{type:'unsupported',id:null,title:''});assert.notEqual(ambiguous.content,'[interactive]');
});

test('template quick-reply payloads are structured while ordinary text and status events keep their existing meanings',()=>{
 const [quick]=extractWebhookEvents(payload({type:'button',button:{payload:'signed-template-option',text:'Falar com a equipe'},context:{id:'wamid.template'}}));assert.deepEqual(quick.interactiveReply,{type:'button_reply',id:'signed-template-option',title:'Falar com a equipe'});assert.equal(quick.replyTo,'wamid.template');
 const input=payload({type:'text',text:{body:'1'},context:{id:'wamid.previous'}});input.entry[0].changes[0].value.statuses=[{id:'wamid.sent',status:'read',timestamp:'1795900001'}];const [text,status]=extractWebhookEvents(input);
 assert.equal(text.content,'1');assert.equal(Object.hasOwn(text,'interactiveReply'),false);assert.equal(text.replyTo,'wamid.previous');assert.equal(status.kind,'status');assert.equal(status.status,'read');assert.equal(Object.hasOwn(status,'interactiveReply'),false);
});

test('separate webhook recipients never share a reply ID or provider context',()=>{
 const one=payload({type:'interactive',context:{id:'wamid.a'},interactive:{type:'list_reply',list_reply:{id:'run-a:choice',title:'Mesmo rótulo'}}}),two=payload({type:'interactive',context:{id:'wamid.b'},interactive:{type:'list_reply',list_reply:{id:'run-b:choice',title:'Mesmo rótulo'}}});two.entry[0].id='business-b';two.entry[0].changes[0].value.metadata.phone_number_id='phone-b';
 const events=extractWebhookEvents({entry:[...one.entry,...two.entry]});assert.deepEqual(events.map(event=>[event.businessAccountId,event.phoneNumberId,event.interactiveReply.id,event.replyTo]),[['business-a','phone-a','run-a:choice','wamid.a'],['business-b','phone-b','run-b:choice','wamid.b']]);
});
