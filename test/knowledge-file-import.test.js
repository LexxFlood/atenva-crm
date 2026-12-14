import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindKnowledgeFileInput,prepareKnowledgeDraft,resetKnowledgeFileImport,readKnowledgeFile} from '../public/assets/knowledge-file-import.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return{promise,resolve};};
function fixture(file){
 const input={files:file?[file]:[],handlers:{},addEventListener(name,fn){this.handlers[name]=fn;}},fields={title:{value:''},category:{value:''},content:{value:''},priority:{value:'50'},playbook:input},nodes=Object.fromEntries(['status','error','preview','text'].map(name=>[name,{hidden:true,textContent:'',open:false}]));
 const form={dataset:{},elements:{namedItem:name=>fields[name]},handlers:{},addEventListener(name,fn){this.handlers[name]=fn;},querySelector:selector=>{const key=selector.match(/data-knowledge-file-(\w+)/)?.[1];return nodes[key]||null;}};
 const values=()=>{const data=new FormData();for(const name of ['title','category','content','priority'])data.set(name,fields[name].value);if(input.files[0])data.set('playbook',input.files[0]);return data;};
 return{form,fields,nodes,input,values};
}
test('a file-only source is valid without title, category or typed content and previews the exact text',async()=>{
 const f=fixture(new File(['# Orientações\r\nUma pergunta por vez.'],'Meu playbook.md')),context={api:()=>assert.fail('text needs no extraction endpoint'),isCurrent:()=>true};
 bindKnowledgeFileInput(f.form,{getContext:()=>context});f.input.handlers.change();await tick();
 assert.equal(f.fields.title.value,'Meu playbook');assert.equal(f.fields.category.value,'Playbook');assert.match(f.nodes.text.textContent,/Uma pergunta por vez/);assert.equal(f.nodes.preview.hidden,false);
 const data=await prepareKnowledgeDraft(f.form,{...context,context,values:f.values()});assert.equal(data.title,'Meu playbook');assert.equal(data.content,'# Orientações\nUma pergunta por vez.');assert.equal(data.category,'Playbook');assert.equal(data.priority,50);
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8').split('id="knowledge-form"')[1].split('</form>')[0];for(const name of ['title','category','content'])assert.doesNotMatch(html,new RegExp(`<[^>]*name="${name}"[^>]*\\brequired\\b`));assert.match(html,/\.pdf,\.docx/);
});
test('manual text and file contents are explicitly combined, keeping the selected context and priority zero',async()=>{
 const f=fixture(new File(['Texto importado.'],'arquivo.txt'));f.fields.title.value='Fonte oficial';f.fields.category.value='Oferta';f.fields.content.value='Orientação adicional.';f.fields.priority.value='0';
 const data=await prepareKnowledgeDraft(f.form,{api:()=>assert.fail(),values:f.values()});assert.equal(data.content,'Orientação adicional.\n\nTexto importado.');assert.equal(data.title,'Fonte oficial');assert.equal(data.category,'Oferta');assert.equal(data.priority,0);
 await assert.rejects(prepareKnowledgeDraft({...f.form,elements:{namedItem:()=>null}},{api:()=>assert.fail(),values:new Map([['title','Grande'],['content','x'.repeat(100001)]])}),/100.000 caracteres/);
});
test('PDF previews use the scoped API exactly once and a save reuses its pending parse',async()=>{
 const f=fixture(new File(['%PDF-test'],'playbook.pdf')),pending=deferred(),calls=[],context={isCurrent:()=>true,api:(path,options)=>{calls.push({path,options});return pending.promise;}};
 bindKnowledgeFileInput(f.form,{getContext:()=>context});f.input.handlers.change();await tick();const first=prepareKnowledgeDraft(f.form,{...context,context,values:f.values()});pending.resolve({content:'Conteúdo extraído e revisável.'});const result=await first;
 assert.equal(calls.length,1);assert.equal(calls[0].path,'/api/knowledge/extract');assert.equal(calls[0].options.body.filename,'playbook.pdf');assert.equal(atob(calls[0].options.body.data_base64),'%PDF-test');assert.equal(result.content,'Conteúdo extraído e revisável.');assert.equal(f.nodes.preview.hidden,false);
});
test('a failed preview can be retried on save without reselecting the same file',async()=>{
 const f=fixture(new File(['%PDF-test'],'playbook.pdf'));let calls=0;const context={isCurrent:()=>true,api:async()=>{if(++calls===1)throw new Error('Conexão temporariamente indisponível.');return{content:'Importação recuperada.'};}};
 bindKnowledgeFileInput(f.form,{getContext:()=>context});f.input.handlers.change();await tick();assert.equal(calls,1);assert.equal(f.nodes.error.hidden,false);assert.match(f.nodes.error.textContent,/Conexão/);
 const draft=await prepareKnowledgeDraft(f.form,{...context,context,values:f.values()});assert.equal(calls,2);assert.equal(draft.content,'Importação recuperada.');assert.equal(f.nodes.error.hidden,true);assert.equal(f.nodes.preview.hidden,false);
});
test('resetting a form or changing its channel discards a pending file read before any write or preview',async()=>{
 const old=deferred(),file={name:'old.txt',size:4,text:()=>old.promise},f=fixture(file),context={api:()=>assert.fail('stale work must not reach the API'),isCurrent:()=>true};
 bindKnowledgeFileInput(f.form,{getContext:()=>context});f.input.handlers.change();resetKnowledgeFileImport(f.form);old.resolve('OLD');await tick();assert.equal(f.fields.title.value,'');assert.equal(f.nodes.preview.hidden,true);
 let current=true;const next=deferred(),binary={name:'old.pdf',size:9,arrayBuffer:()=>next.promise};const pending=readKnowledgeFile(binary,{isCurrent:()=>current,api:()=>assert.fail('changed channel must not extract')});current=false;next.resolve(new Uint8Array([37,80,68,70]).buffer);await assert.rejects(pending,error=>error.staleRequest===true);
});
test('bad files show an inline error and never manufacture a successful source',async()=>{
 for(const file of [new File(['not allowed'],'program.exe'),new File([],'empty.txt'),{name:'large.txt',size:2*1024*1024+1}]){
  const f=fixture(file),context={api:()=>assert.fail(),isCurrent:()=>true};bindKnowledgeFileInput(f.form,{getContext:()=>context});f.input.handlers.change();await tick();assert.equal(f.nodes.error.hidden,false);assert.ok(f.nodes.error.textContent);assert.equal(f.nodes.preview.hidden,true);await assert.rejects(prepareKnowledgeDraft(f.form,{...context,context,values:new Map([['playbook',file]])}));
 }
});
