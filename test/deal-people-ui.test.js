import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import {personFieldsMarkup,readPersonFields,companyFieldsMarkup,readCompanyFields} from '../public/assets/contact-record-fields.js';

const source=readFileSync(new URL('../public/assets/deal-workspace.js',import.meta.url),'utf8');
const section=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)+from.length));
const plain=value=>JSON.parse(JSON.stringify(value));
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const form=values=>({elements:{namedItem:name=>values[name]===undefined?null:typeof values[name]==='object'?values[name]:{value:values[name]}}});

test('the shared person form exposes personal data, preserves legacy social/address and never presents commercial qualification fields',()=>{
 const markup=personFieldsMarkup({contact_name:'Ana <Silva>',email:'ana@example.test',phone:'+5511990000000',location:'Brasília',custom_fields:JSON.stringify({social:'https://example.test/ana',job_title:'Diretora',payment_method:'Não expor',objective:'Não expor',budget:'Não expor'})},{nameField:'contact_name'});
 for(const key of ['contact_name','email','phone','social','address','job_title'])assert.match(markup,new RegExp(`name="${key}"`));
 assert.match(markup,/Ana &lt;Silva&gt;/);assert.match(markup,/Brasília/);assert.match(markup,/Diretora/);
 assert.doesNotMatch(markup,/Segmento|Forma de pagamento|Objetivo|Orçamento|Tipo de cliente|name="location"|name="company"/);
 assert.doesNotMatch(personFieldsMarkup({name:'Ana',phone:'manual:1:2'}),/manual:1:2/);
 const optional=personFieldsMarkup({name:'Ana',notes:'Nota',profile_picture_url:'https://example.test/a.png'},{includeNotes:true,includePhoto:true});assert.match(optional,/name="notes"/);assert.match(optional,/name="profile_picture_url"/);
});

test('person readers submit only present enabled canonical fields with the same shape in a deal and contact editor',()=>{
 const view=form({contact_name:' Ana ',email:' ana@example.test ',phone:{value:'instagram:123',disabled:true},social:' @ana ',address:' Rua A ',job_title:' Diretora ',payment_method:'Ignorar'});
 assert.deepEqual(readPersonFields(view,{nameField:'contact_name'}),{name:'Ana',email:'ana@example.test',social:'@ana',address:'Rua A',job_title:'Diretora'});
 assert.deepEqual(readPersonFields(form({p_name:'Bia',p_phone:'+5511990000000',p_notes:'Nota'}),{prefix:'p_',includeNotes:true}),{name:'Bia',phone:'+5511990000000',notes:'Nota'});
});

test('company fields are separated from person details and read a single canonical company payload',()=>{
 const company={name:'Empresa & Filhos',legal_name:'Razão',cnpj:'12.345.678/0001-90',domain:'example.test',email:'empresa@example.test',phone:'+5511991111111',website:'https://example.test',socials:'@empresa',address:'Rua B',segment:'Serviços'};
 const markup=companyFieldsMarkup(company);assert.match(markup,/Empresa &amp; Filhos/);assert.match(markup,/name="company_legal_name"[^>]+maxlength="160"/);assert.match(markup,/name="company_segment"/);
 assert.deepEqual(readCompanyFields(form(Object.fromEntries(Object.entries(company).map(([key,value])=>['company_'+key,value])))),company);
});

function noteFixture({valid=true,canEdit=true}={}){
 const note={id:4,text:'Texto anterior',version:'note-version-a',author_name:'Ana',created_at:'2026-11-30T10:00:00Z'},other={...note,id:5,text:'Outra anotação'},pending=[],calls=[],events=[];
 const context={record:{id:41,workflow_uuid:'business-identity'},canEdit,busy:false,noteBusy:false,current:valid,noteWriteKeys:new Map(),noteEditing:{id:4,text:'Texto novo',original:note.text,version:note.version},noteDraft:'Nova anotação em rascunho',resources:{notes:{notes:[note,other]}},crypto:{randomUUID},valid:()=>context.current,
  api:(path,options)=>{calls.push({path,options});const next=Promise.withResolvers();pending.push(next);return next.promise;},refreshNotes:()=>events.push('refresh'),resumeMovementRefresh:()=>events.push('resume'),onSaved:()=>events.push('saved'),notify:()=>events.push('notify'),status:()=>events.push('error')};
 const change=runInNewContext(`(${section(' async function changeNote(','\n function openOwnerPicker(').trim()})`,context);return {context,note,other,calls,pending,events,change};
}

test('note editing sends the note version independently of stage and replaces only its authoritative note',async()=>{
 const f=noteFixture(),operation=f.change(f.note,'PATCH',' Texto novo ');assert.equal(f.calls.length,1);const request=f.calls[0];assert.equal(request.path,'/api/deals/41/notes/4');assert.equal(request.options.method,'PATCH');assert.ok(request.options.headers['Idempotency-Key']);assert.deepEqual(plain(request.options.body),{expected_deal_uuid:'business-identity',expected_note_version:'note-version-a',text:'Texto novo'});
 const saved={...f.note,text:'Texto novo',version:'note-version-b',updated_at:'2026-11-30T10:01:00Z'};f.pending[0].resolve({deal_id:41,deal_uuid:'business-identity',note:saved});await operation;
 assert.equal(f.context.resources.notes.notes[0],saved);assert.equal(f.context.resources.notes.notes[1],f.other);assert.equal(f.context.noteEditing,null);assert.equal(f.context.noteDraft,'Nova anotação em rascunho');assert.equal(f.context.noteBusy,false);
});

test('ambiguous note errors preserve the edit and retry the same operation key; stale and read-only edits never paint',async()=>{
 const f=noteFixture(),first=f.change(f.note,'PATCH','Texto novo');f.pending[0].reject(Error('Conexão interrompida'));await first;assert.equal(f.context.noteEditing.text,'Texto novo');assert.match(f.context.noteEditing.error,/Conexão/);assert.equal(f.context.resources.notes.notes[0],f.note);
 const retry=f.change(f.note,'PATCH','Texto novo');assert.equal(f.calls[1].options.headers['Idempotency-Key'],f.calls[0].options.headers['Idempotency-Key']);f.context.current=false;f.pending[1].resolve({deal_id:41,deal_uuid:'business-identity',note:{...f.note,text:'Tardio'}});await retry;assert.equal(f.context.resources.notes.notes[0],f.note);
 const readonly=noteFixture({canEdit:false});await readonly.change(readonly.note,'DELETE');assert.equal(readonly.calls.length,0);
});

test('note deletion removes only the matching note after a confirmed scoped acknowledgement',async()=>{
 const f=noteFixture(),operation=f.change(f.note,'DELETE');assert.deepEqual(plain(f.calls[0].options.body),{expected_deal_uuid:'business-identity',expected_note_version:'note-version-a'});f.pending[0].resolve({deal_id:41,deal_uuid:'business-identity',note_id:4,deleted:true});await operation;assert.deepEqual(f.context.resources.notes.notes,[f.other]);assert.equal(f.context.noteDraft,'Nova anotação em rascunho');
});

function noteInteractionFixture({hasMore=false}={}){
 const clone=value=>JSON.parse(JSON.stringify(value)),state={notes:[{id:4,text:'Histórico inicial',version:'version-4',can_edit:true,author_name:'Ana',created_at:'2026-11-30T10:00:00Z'}],nextId:5},calls=[];
 let editButtons=[],deleteButtons=[],editForm=null,olderButton=null;
 const addButton={disabled:false},feedback={textContent:''},composer={elements:{text:{value:'',disabled:false}},querySelector:()=>addButton,reset(){this.elements.text.value='';}};
 const button=(id,kind,attrs)=>({disabled:/\bdisabled\b/.test(attrs),dataset:{[kind]:id}});
 const list={set innerHTML(html){this.html=html;editButtons=[...html.matchAll(/<button\b([^>]*\bdata-edit-deal-note="(\d+)"[^>]*)>/g)].map(match=>button(match[2],'editDealNote',match[1]));deleteButtons=[...html.matchAll(/<button\b([^>]*\bdata-delete-deal-note="(\d+)"[^>]*)>/g)].map(match=>button(match[2],'deleteDealNote',match[1]));olderButton=html.includes('data-earlier-deal-notes')?{disabled:false}:null;const match=html.match(/<form data-edit-deal-note-form="(\d+)">[\s\S]*?<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/);editForm=match?{elements:{text:{value:match[3],disabled:/\bdisabled\b/.test(match[2]),focus(){}}},cancel:{},reportValidity:()=>true,querySelector(){return this.cancel;}}:null;}};
 const root={querySelector(selector){return{'[data-deal-note-list]':list,'[data-deal-note-form]':composer,'[data-deal-note-form] button':addButton,'[data-deal-note-feedback]':feedback,'[data-edit-deal-note-form]':editForm,'[data-edit-deal-note-form] textarea':editForm?.elements.text,'[data-earlier-deal-notes]':olderButton}[selector]??null;},querySelectorAll(selector){return selector==='[data-edit-deal-note]'?editButtons:selector==='[data-delete-deal-note]'?deleteButtons:[];}};
 const response=()=>({deal_id:41,deal_uuid:'business-identity',notes:clone(state.notes),has_more:hasMore,next_before_id:hasMore?4:null});
 const context={record:{id:41,workflow_uuid:'business-identity',workflow_version:1},root,canEdit:true,busy:false,noteBusy:false,noteKey:null,noteDraft:'',noteEditing:null,noteWriteKeys:new Map(),resources:{notes:response(),notesStatus:'ready'},crypto:{randomUUID},valid:()=>true,esc:escape,date:value=>value,icon:()=>'',etag:value=>value.workflow_uuid+':'+value.workflow_version,confirm:()=>true,resumeMovementRefresh(){},onSaved(){},notify(){},status(){},apiError(error){throw error;},loadNotes(){},async api(path,options={}){calls.push({path,options});const method=options.method||'GET';if(method==='POST'){const note={...state.notes[0],id:state.nextId++,text:options.body.text,version:randomUUID()};state.notes.push(note);return{deal_id:41,deal_uuid:'business-identity',note:clone(note)};}if(path.includes('/notes/')){const id=Number(path.split('/').at(-1));if(method==='DELETE'){state.notes=state.notes.filter(note=>note.id!==id);return{deal_id:41,deal_uuid:'business-identity',note_id:id,deleted:true};}const note=state.notes.find(note=>note.id===id);Object.assign(note,{text:options.body.text,version:randomUUID(),updated_at:'2026-11-30T11:00:00Z'});return{deal_id:41,deal_uuid:'business-identity',note:clone(note)};}if(path.includes('before_id=')){hasMore=false;const note={...state.notes[0],id:2,text:'Anotação antiga',version:'version-2'};state.notes.unshift(note);return{...response(),notes:[clone(note)]};}return response();}};
 for(const [name,start,end] of [['refreshNotes',' function refreshNotes(','\n function primaryPerson('],['notesHtml',' function notesHtml(','\n function bindNoteEdits('],['bindNoteEdits',' function bindNoteEdits(','\n async function changeNote('],['changeNote',' async function changeNote(','\n function openOwnerPicker('],['bindNotesPagination',' function bindNotesPagination(','\n await load();']])context[name]=runInNewContext(`(${section(start,end).trim()})`,context);
 composer.onsubmit=runInNewContext(`(${section("  root.querySelector('[data-deal-note-form]').onsubmit=","\n  const noteForm=").split('.onsubmit=')[1].trim().replace(/;$/,'')})`,context);
 context.refreshNotes();
 return{context,state,calls,composer,list,async add(text){composer.elements.text.value=text;context.noteDraft=text;await composer.onsubmit({preventDefault(){},currentTarget:composer});},editButton(id){return editButtons.find(item=>Number(item.dataset.editDealNote)===id);},deleteButton(id){return deleteButtons.find(item=>Number(item.dataset.deleteDealNote)===id);},get editForm(){return editForm;},get olderButton(){return olderButton;}};
}
const flushNoteInteraction=()=>new Promise(resolve=>setImmediate(resolve));

test('adding a note keeps edit and delete enabled for a complete add → edit → delete interaction without reloading',async()=>{
 const f=noteInteractionFixture();await f.add('Nova anotação');assert.equal(f.composer.elements.text.disabled,false);assert.equal(f.context.noteDraft,'');assert.equal(f.editButton(5).disabled,false);assert.equal(f.deleteButton(5).disabled,false);
 f.editButton(5).onclick();f.editForm.elements.text.value='Nova anotação corrigida';f.editForm.oninput();f.editForm.onsubmit({preventDefault(){}});await flushNoteInteraction();assert.equal(f.state.notes.find(note=>note.id===5).text,'Nova anotação corrigida');assert.equal(f.deleteButton(5).disabled,false);
 f.deleteButton(5).onclick();await flushNoteInteraction();assert.equal(f.state.notes.some(note=>note.id===5),false);assert.equal(f.editButton(5),undefined);assert.equal(f.editButton(4).disabled,false);assert.deepEqual(f.calls.filter(call=>call.options.method).map(call=>call.options.method),['POST','PATCH','DELETE']);
});

test('loading an older note page re-enables and binds editing on both old and current notes',async()=>{
 const f=noteInteractionFixture({hasMore:true});await f.olderButton.onclick();assert.equal(f.editButton(2).disabled,false);assert.equal(f.editButton(4).disabled,false);f.editButton(2).onclick();f.editForm.elements.text.value='Histórico antigo corrigido';f.editForm.oninput();f.editForm.onsubmit({preventDefault(){}});await flushNoteInteraction();assert.equal(f.state.notes.find(note=>note.id===2).text,'Histórico antigo corrigido');assert.equal(f.editButton(2).disabled,false);assert.equal(f.olderButton,null);
});


test('refreshing notes after a loss keeps older pages and note drafts while merging the new history entry',async()=>{
 const old={id:2,text:'Nota antiga',version:'old'},recent={id:4,text:'Nota recente',version:'recent'},added={id:6,text:'Perda registrada: Outros — Motivo informado',version:'loss'},pending=[],context={record:{workflow_uuid:'business-identity'},dealId:41,loadEpoch:7,resources:{notes:{deal_uuid:'business-identity',notes:[old,recent],has_more:true,next_before_id:2},notesStatus:'ready'},noteEditing:{id:2,text:'Rascunho antigo'},valid:()=>true,refreshNotes(){},api:()=>{const result=Promise.withResolvers();pending.push(result);return result.promise;}};
 const loadNotes=runInNewContext(`(${section(' async function loadNotes(','\n function refreshNotes(').trim()})`,context),success=loadNotes(7,{merge:true});pending[0].resolve({deal_uuid:'business-identity',notes:[recent,added],has_more:false,next_before_id:null});await success;assert.deepEqual(plain(context.resources.notes.notes),[old,recent,added]);assert.equal(context.resources.notes.has_more,true);assert.equal(context.resources.notes.next_before_id,2);assert.equal(context.noteEditing.text,'Rascunho antigo');
 const failure=loadNotes(7,{merge:true});pending[1].reject(Error('Rede indisponível'));await failure;assert.equal(context.resources.notesStatus,'ready');assert.deepEqual(plain(context.resources.notes.notes),[old,recent,added]);assert.equal(context.noteEditing.text,'Rascunho antigo');
});
