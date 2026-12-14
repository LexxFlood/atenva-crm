import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {contactName} from '../public/assets/contact-name.js';
import {dealPersonName} from '../public/assets/deal-lead-fields.js';
import {createReportChangeChannel} from '../public/assets/report-sync.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const functionSource=(name,next)=>source.slice(source.indexOf(`function ${name}(`),source.indexOf(`\nfunction ${next}(`));

test('confirmed changes in another tab refresh only that organization through authenticated reads',()=>{
 let company=7,receive;const calls=[];
 const context={state:{user:{companyId:7},view:'inbox'},document:{hidden:false},navigator:{onLine:true},pipelineOrderVersion:'old',pipelineLiveRevision:2,
  invalidateViewData:()=>calls.push('invalidate'),scheduleInboxLive:delay=>calls.push(['inbox',delay]),schedulePipelineLive:delay=>calls.push(['pipeline',delay]),
  refreshVisibleContactPage:()=>calls.push('contacts'),dealWorkspaceController:{refreshExternal:()=>calls.push('deal')},overviewLayoutController:{isEditing:()=>false,isDirty:()=>false},renderOverview:async()=>calls.push('overview'),renderRelationships:async()=>calls.push('customers')};
 const refresh=runInNewContext(`(${functionSource('refreshOrganizationData','calendarCompanyKey')})`,context);
 class Channel {constructor(){receive=value=>this.onmessage({data:value});}close(){} postMessage(){assert.fail('A received change cannot publish a new one');}}
 const channel=createReportChangeChannel({getCompanyId:()=>company,onChange:refresh,target:{BroadcastChannel:Channel,addEventListener(){},removeEventListener(){}}});
 receive({type:'crm-changed',companyId:8});assert.deepEqual(calls,[]);
 receive({type:'crm-changed',companyId:7});assert.deepEqual(calls,['invalidate',['inbox',0]]);assert.equal(context.pipelineOrderVersion,'');assert.equal(context.pipelineLiveRevision,3);
 context.state.view='pipeline';receive({type:'crm-changed',companyId:7});assert.deepEqual(calls.slice(-2),['invalidate',['pipeline',0]]);
 context.state.view='contacts';receive({type:'crm-changed',companyId:7});assert.deepEqual(calls.slice(-2),['invalidate','contacts']);
 context.state.view='deal';receive({type:'crm-changed',companyId:7});assert.deepEqual(calls.slice(-2),['invalidate','deal']);
 context.state.view='automations';context.state.automationTab='relationships';receive({type:'crm-changed',companyId:7});assert.deepEqual(calls.slice(-2),['invalidate','customers']);
 context.document.querySelector=()=>({});receive({type:'crm-changed',companyId:7});assert.equal(context.organizationRefreshPending,true);assert.equal(calls.at(-1),'invalidate');
 company=8;receive({type:'crm-changed',companyId:7});assert.equal(calls.at(-1),'invalidate');channel.close();
});

test('hidden or offline pages invalidate stale data without loading or interrupting a layout edit',()=>{
 const calls=[],context={state:{user:{companyId:7},view:'overview'},document:{hidden:true},navigator:{onLine:true},pipelineOrderVersion:'old',pipelineLiveRevision:0,
  invalidateViewData:()=>calls.push('invalidate'),reportsSync:{schedule:delay=>calls.push(['reports',delay])},overviewLayoutController:{isEditing:()=>true,isDirty:()=>true},renderOverview:async()=>calls.push('render')};
 const refresh=runInNewContext(`(${functionSource('refreshOrganizationData','calendarCompanyKey')})`,context);
 refresh();assert.equal(context.organizationRefreshPending,true);context.document.hidden=false;context.navigator.onLine=false;refresh();assert.equal(context.organizationRefreshPending,true);context.navigator.onLine=true;refresh();assert.equal(context.organizationRefreshPending,false);
 assert.deepEqual(calls,['invalidate','invalidate','invalidate',['reports',0]]);
 context.state.user=null;refresh();assert.equal(calls.length,4);
});

test('conversation and deal labels honor the same manually edited contact identity',()=>{
 const display=runInNewContext(`(${functionSource('contactDisplayName','syncContactIdentity')})`,{contactName});
 const contact={name:'Nome atualizado',whatsapp_profile_name:'Nome antigo',custom_fields:JSON.stringify({contact_name_manual:true}),phone:'5511999990000'};
 assert.equal(display(contact),'Nome atualizado');assert.equal(dealPersonName({...contact,name:undefined,contact_name:contact.name}),'Nome atualizado');
 assert.equal(display({...contact,custom_fields:'{}'}),'Nome antigo');
});

test('live identity updates refresh the sidebar while preserving an open contact form draft',()=>{
 const title={},company={},avatar={getAttribute:()=> 'Nome antigo',querySelector:()=>null,outerHTML:''},fields=Array.from({length:4},()=>({})),name={value:'Rascunho não salvo'},email={value:'draft@example.test'},form={hidden:false,elements:{name,email}};
 const panel={querySelector:selector=>selector==='.detail-profile'?{querySelector:selector=>selector==='h3'?title:selector==='p'?company:selector==='.contact-avatar'?avatar:null}:selector==='#contact-side-form'?form:null,querySelectorAll:()=>fields};
 const context={state:{selectedConversation:{id:5}},document:{querySelector:()=>panel},contactDisplayName:contactName,parseJson:value=>{try{return JSON.parse(value||'{}');}catch{return {};}},contactAvatar:person=>`avatar:${contactName(person)}:${person.profile_picture_url||''}`};
 const sync=runInNewContext(`(${functionSource('syncContactIdentity','contactAvatar')})`,context);
 const contact={id:5,display_name:'Nome salvo',name:'Nome salvo',company:'Empresa',phone:'5511999990000',email:'saved@example.test',segment:'Serviços',location:'Brasília'};
 sync(contact);assert.equal(title.textContent,'Nome salvo');assert.equal(company.textContent,'Empresa');assert.equal(avatar.outerHTML,'avatar:Nome salvo:');assert.equal(fields[1].textContent,contact.email);assert.equal(name.value,'Rascunho não salvo');assert.equal(email.value,'draft@example.test');
 form.hidden=true;sync(contact);assert.equal(name.value,'Nome salvo');assert.equal(email.value,contact.email);
 sync({...contact,id:6,name:'Outra pessoa',display_name:'Outra pessoa'});assert.equal(title.textContent,'Nome salvo');
});
