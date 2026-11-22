import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
test('Contacts heading has no selector and preserves the selected lower view while navigating',()=>{
 const title={innerHTML:''},state={user:{},contactView:'companies'};
 const document={querySelector:query=>query==='#page-title'?title:null,createElement(){assert.fail('Heading must not create a selector');}};
 const context={state,document,titles:{contacts:'Contatos',tasks:'Tarefas'},icon:()=>'',escapeHtml:String};
 runInNewContext(app.slice(app.indexOf('function setPageHeading('),app.indexOf('async function loadTaskWindow('))+';this.heading=setPageHeading;',context);
 context.heading('contacts');assert.match(title.innerHTML,/Contatos/);assert.doesNotMatch(title.innerHTML,/<select/);
 context.heading('tasks');context.heading('contacts');assert.equal(state.contactView,'companies');assert.doesNotMatch(title.innerHTML,/<select/);
});

test('the single lower view selector defaults to a placeholder, preserves search scopes and ignores a stale tenant',()=>{
 const saved=new Map([['tenant:a',JSON.stringify({q:'Ana',scope:'name',page:2,companyQuery:'Atenva'})]]);
 const select={value:''},state={contactView:'people',contactViewChoice:false};let scope='tenant:a',renders=0;
 const context={state,document:{querySelector:query=>query==='#view-contacts #contact-view-selector'?select:null},localStorage:{getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)},scopedPreference:()=>scope,renderContacts:()=>renders++};
 runInNewContext(app.slice(app.indexOf('function contactViewSelectorHtml('),app.indexOf('async function renderContacts('))+';this.markup=contactViewSelectorHtml;this.bind=bindContactViewSelector;',context);
 assert.match(context.markup(),/<option value="" selected>- Selecione -<\/option>/);assert.match(context.markup(),/>Pessoas<\/option>/);assert.match(context.markup(),/>Empresas<\/option>/);
 context.bind(scope);select.value='companies';select.onchange();assert.equal(state.contactView,'companies');assert.equal(renders,1);assert.match(context.markup(),/<option value="companies" selected>/);
 assert.deepEqual(JSON.parse(saved.get(scope)),{q:'Ana',scope:'name',page:2,companyQuery:'Atenva',view:'companies'});
 select.value='people';select.onchange();assert.equal(state.contactView,'people');assert.equal(renders,2);
 select.value='';select.onchange();assert.equal(state.contactView,'people');assert.equal(state.contactViewChoice,false);
 scope='tenant:b';select.value='companies';select.onchange();assert.equal(renders,3);assert.equal(saved.has(scope),false);
});

test('contact export stays available with no selection while bulk actions reflect the whole cross-page selection',()=>{
 const fields=Object.fromEntries(['contacts-to-campaign','delete-contacts','export-contacts'].map(id=>[id,{disabled:false}]));fields['contact-toolbar-selection']={textContent:''};
 const state={selectedContacts:new Set()};const context={state,document:{querySelector:query=>fields[query.slice(1)]||null}};
 runInNewContext(app.slice(app.indexOf('function updateBulkActions()'),app.indexOf('function openContactDetail('))+';this.update=updateBulkActions;',context);
 context.update();assert.equal(fields['contacts-to-campaign'].disabled,true);assert.equal(fields['delete-contacts'].disabled,true);assert.equal(fields['export-contacts'].disabled,false);
 state.selectedContacts.add(1);state.selectedContacts.add(80);context.update();assert.equal(fields['contacts-to-campaign'].disabled,false);assert.equal(fields['delete-contacts'].disabled,false);assert.equal(fields['contact-toolbar-selection'].textContent,'2 selecionados');
});

test('current business fields distinguish a missing eligible deal from genuine zero values',()=>{
 const state={selectedContacts:new Set(),contacts:[],organizations:[]};const host={innerHTML:''};const context={state,contactAvatar:()=>'',escapeHtml:String,money:value=>`R$ ${Number(value||0)}`,parseJson:()=>({lead_temperature:'hot'}),document:{querySelector:query=>query==='#detail-modal-content'?host:{addEventListener:()=>{}}},openModal:()=>{}};
 runInNewContext(app.slice(app.indexOf('function contactRows('),app.indexOf('function bindContactRows('))+';this.rows=contactRows;'+app.slice(app.indexOf('function openContactDetail('),app.indexOf('function contactTransferIcon('))+';this.detail=openContactDetail;',context);
 const absent={id:1,name:'Colaborador sem negócio',deal_id:null,pipeline_name:'Histórico excluído',stage_name:'Etapa antiga',value_cents:90000,score:80,created_at:'2026-01-01'};
 const zero={id:2,name:'Lead com zero',deal_id:9,pipeline_name:'Comercial',stage_name:'Entrada',value_cents:0,score:0,lead_temperature:'cold',created_at:'2026-01-01'};
 const absentRow=context.rows([absent]),zeroRow=context.rows([zero]);assert.doesNotMatch(absentRow,/Histórico excluído|Etapa antiga|R\$|80%/);assert.match(absentRow,/score-pill">—/);assert.match(zeroRow,/Comercial/);assert.match(zeroRow,/R\$ 0/);assert.match(zeroRow,/0%/);
 state.contacts=[absent,zero];context.detail(1);assert.doesNotMatch(host.innerHTML,/Histórico excluído|Etapa antiga|R\$|Alta/);context.detail(2);assert.match(host.innerHTML,/R\$ 0/);assert.match(host.innerHTML,/Baixa/);
});
