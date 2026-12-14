import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {contactType,contactTypes,contactTypeLabel} from '../public/assets/contact-type-policy.js';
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
 runInNewContext(app.slice(app.indexOf('function updateBulkActions()'),app.indexOf('async function openContactDetail('))+';this.update=updateBulkActions;',context);
 context.update();assert.equal(fields['contacts-to-campaign'].disabled,true);assert.equal(fields['delete-contacts'].disabled,true);assert.equal(fields['export-contacts'].disabled,false);
 state.selectedContacts.add(1);state.selectedContacts.add(80);context.update();assert.equal(fields['contacts-to-campaign'].disabled,false);assert.equal(fields['delete-contacts'].disabled,false);assert.equal(fields['contact-toolbar-selection'].textContent,'2 selecionados');
});

test('current business fields distinguish a missing eligible deal from genuine zero values',()=>{
 const state={selectedContacts:new Set(),contacts:[],organizations:[]};const host={innerHTML:''};const context={state,contactType,contactTypes,contactTypeLabel,contactAvatar:()=>'',escapeHtml:String,money:value=>`R$ ${Number(value||0)}`,parseJson:()=>({lead_temperature:'hot'}),document:{querySelector:query=>query==='#detail-modal-content'?host:{addEventListener:()=>{}}},openModal:()=>{}};
 runInNewContext(app.slice(app.indexOf('function contactRows('),app.indexOf('function bindContactRows('))+';this.rows=contactRows;',context);
 const absent={id:1,name:'Colaborador sem negócio',deal_id:null,pipeline_name:'Histórico excluído',stage_name:'Etapa antiga',value_cents:90000,score:80,created_at:'2026-01-01'};
 const zero={id:2,name:'Lead com zero',deal_id:9,pipeline_name:'Comercial',stage_name:'Entrada',value_cents:0,score:0,lead_temperature:'cold',created_at:'2026-01-01'};
 const absentRow=context.rows([absent]),zeroRow=context.rows([zero]);assert.doesNotMatch(absentRow,/Histórico excluído|Etapa antiga|R\$|80%/);assert.match(absentRow,/score-pill">—/);assert.match(zeroRow,/Comercial/);assert.match(zeroRow,/R\$ 0/);assert.match(zeroRow,/0%/);

});

test('contact type appears before company with canonical labels and preserves selected rows',()=>{
 const state={selectedContacts:new Set([3])},context={state,contactType,contactTypes,contactTypeLabel,contactAvatar:()=>'',escapeHtml:String,money:value=>`R$ ${Number(value||0)}`};
 runInNewContext(app.slice(app.indexOf('function contactRows('),app.indexOf('function bindContactRows('))+';this.rows=contactRows;',context);
 const types=[['lead','Lead'],['prospect','Prospect'],['customer','Cliente'],['employee','Colaborador'],['partner','Parceiro'],['other','Outros'],['new_type_before_catalog_refresh','new_type_before_catalog_refresh']];
 const records=types.map(([commercial_type],index)=>({id:index+1,name:'Person '+index,commercial_type,company:'Company '+index})),markup=context.rows(records),rows=[...markup.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)];
 assert.equal(rows.length,types.length);
 for(const [index,row] of rows.entries()){const cells=[...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)];assert.equal(cells.length,9);assert.equal(cells[2][1],types[index][1]);assert.equal(cells[3][1],records[index].company);assert.equal(/data-select-contact="3" checked/.test(row[1]),index===2);}
 const render=app.slice(app.indexOf('async function renderContacts()'),app.indexOf('\nfunction contactPage('));assert.match(render,/<th>Contato<\/th><th>Tipo de Contato<\/th><th>Empresa<\/th>/);assert.match(render,/colspan="9" class="empty-table"/);
});
