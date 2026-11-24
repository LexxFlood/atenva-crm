import test from 'node:test';
import assert from 'node:assert/strict';
import {matchLocalSearch,openRecordSearch} from '../public/assets/record-search.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const catalog=[{id:'automation',label:'Automações',keywords:['automação','regras','avançar etapa'],view:'automations',description:'Configure os próximos passos'},{id:'losses',label:'Motivos de perda',keywords:'perdido razões',view:'administration'},{id:'task',label:'Nova tarefa',keywords:'criar atividade',action:'create-task'}];

// The fixture implements DOM identity/focus and events; the real module owns all
// matching, debounce, callbacks, request ordering and rendering decisions.
function fixture({views=catalog,onResult,onNavigate,onAction}={}){
 let scope='company:1/session:1',open=false,replaced=false,markup='';const calls=[],navigations=[],selections=[];let closes=0;
 const document={activeElement:null,querySelector:()=>null};
 function node(attributes={}){const element={attributes,dataset:{},disabled:false,hidden:false,textContent:'',value:'',id:attributes.id||'',setAttribute(name,value){this.attributes[name]=String(value);},removeAttribute(name){delete this.attributes[name];},focus(){document.activeElement=this;},scrollIntoView(){},click(){return this.onclick?.({currentTarget:this,preventDefault(){}});}};for(const [name,value]of Object.entries(attributes))if(name.startsWith('data-'))element.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=value;return element;}
 const input=node({id:'record-search-input'}),status=node(),error=node(),retry=node(),results=node();let buttons=[];
 results.querySelectorAll=selector=>buttons.filter(button=>selector==='[data-search-key]'||selector==='[data-search-local]'&&Object.hasOwn(button.dataset,'searchLocal')||selector==='[data-search-result]'&&Object.hasOwn(button.dataset,'searchResult'));
 results.contains=element=>buttons.includes(element);
 Object.defineProperty(results,'innerHTML',{get:()=>markup,set(value){markup=String(value);buttons=[...markup.matchAll(/<button\b([^>]*)>/g)].map(([,text])=>node(Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map(([,key,value])=>[key,value]))));}});
 const host={isConnected:true,ownerDocument:document,innerHTML:'',querySelector(selector){if(selector==='#record-search-input')return replaced?{}:input;return {'#record-search-results':results,'#record-search-status':status,'[data-search-error]':error,'[data-search-retry]':retry}[selector]||null;}};
 const cleanup=openRecordSearch({host,document,api:(path,options)=>{const pending=deferred();calls.push({path,options,...pending});return pending.promise;},escapeHtml:escape,scopeKey:()=>scope,isOpen:()=>open,openModal(){open=true;},onClose(){open=false;closes++;},onResult:onResult|| (async item=>selections.push(item)),views,onNavigate:onNavigate|| ((view,item)=>navigations.push({view,item})),onAction,debounceMs:0});
 const type=value=>{input.focus();input.value=value;input.oninput();};
 const key=key=>{const event={key,prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}};host.onkeydown?.(event);return event;};
 return {host,input,results,status,error,retry,calls,navigations,selections,document,cleanup,type,key,buttons:()=>buttons,invalidate(){scope='company:2/session:2';},replace(){replaced=true;},get closes(){return closes;}};
}

test('local matches fold accents, punctuation and case, rank names first and keep all query terms',()=>{
 const items=[...catalog,{id:'stage',label:'Avançar etapa',keywords:'automação regras'}],before=structuredClone(items);
 assert.deepEqual(matchLocalSearch(items,'  AUTOMACOES '),[items[0]]);assert.equal(matchLocalSearch(items,'Avancar ETAPA')[0],items[3]);assert.equal(matchLocalSearch(items,'criar atividade')[0].id,'task');assert.equal(matchLocalSearch(items,'razoes perda')[0].id,'losses');assert.deepEqual(matchLocalSearch(items,'nenhuma opção'),[]);assert.deepEqual(matchLocalSearch(items,'%_'),[]);assert.deepEqual(matchLocalSearch(items,''),items);assert.deepEqual(items,before);
});

test('local results render immediately and remain grouped with remote records after debounce',async()=>{
 const f=fixture();assert.equal(f.calls.length,0);assert.match(f.results.innerHTML,/Acessos e opções/);f.type('a');assert.equal(f.calls.length,0);f.type('automacao');assert.equal(f.calls.length,0);assert.match(f.results.innerHTML,/Automações/);assert.equal(f.results.attributes['aria-busy'],'true');await tick();assert.equal(f.calls.length,1);
 f.calls[0].resolve({results:[{id:9,type:'contact',title:'Ana <contato>',company_name:'Empresa segura',deal_title:'Projeto Ana'},{id:10,type:'deal',title:'Projeto Ana',contact_name:'Ana',pipeline_name:'Consultivo',stage_name:'Qualificação'},{id:11,type:'stage',title:'Qualificação',pipeline_name:'Consultivo'}]});await tick();assert.match(f.results.innerHTML,/data-search-group="local"/);assert.match(f.results.innerHTML,/data-search-group="contact"/);assert.match(f.results.innerHTML,/data-search-group="stage"/);assert.match(f.results.innerHTML,/Ana &lt;contato&gt;/);assert.match(f.results.innerHTML,/Empresa segura · Projeto Ana/);assert.equal(f.document.activeElement,f.input);assert.equal(f.results.attributes['aria-busy'],'false');f.cleanup();
});

test('new queries remove old records immediately, abort old requests and ignore out-of-order responses',async()=>{
 const f=fixture();f.type('Ana');await tick();f.calls[0].resolve({results:[{id:1,type:'contact',title:'Ana antiga'}]});await tick();assert.match(f.results.innerHTML,/Ana antiga/);f.type('Bruna');assert.doesNotMatch(f.results.innerHTML,/Ana antiga/);assert.equal(f.calls[0].options.signal.aborted,true);await tick();f.type('Carla');await tick();assert.equal(f.calls[1].options.signal.aborted,true);f.calls[2].resolve({results:[{id:3,type:'contact',title:'Carla atual'}]});await tick();f.calls[1].resolve({results:[{id:2,type:'contact',title:'Bruna antiga'}]});await tick();assert.match(f.results.innerHTML,/Carla atual/);assert.doesNotMatch(f.results.innerHTML,/Bruna antiga/);f.cleanup();
});

test('remote errors preserve usable local options and retry the current query without a false empty state',async()=>{
 const f=fixture();f.type('automacao');await tick();f.calls[0].reject(Error('Falha temporária'));await tick();assert.match(f.results.innerHTML,/Automações/);assert.equal(f.retry.hidden,false);assert.equal(f.error.textContent,'Falha temporária');assert.match(f.status.textContent,/atalho continua disponível/);await f.retry.click();assert.equal(f.calls.length,2);f.calls[1].resolve({results:[]});await tick();assert.equal(f.retry.hidden,true);assert.match(f.results.innerHTML,/Automações/);await f.buttons()[0].click();assert.equal(f.navigations[0].view,'automations');assert.equal(f.navigations[0].item.id,'automation');f.cleanup();
});

test('keyboard wraps from the input and preserves a focused local identity when records arrive',async()=>{
 const f=fixture();f.key('ArrowUp');assert.equal(f.document.activeElement,f.buttons().at(-1));f.input.focus();f.key('ArrowDown');assert.equal(f.document.activeElement,f.buttons()[0]);f.type('automacao');await tick();f.key('ArrowDown');const key=f.document.activeElement.dataset.searchKey;f.calls[0].resolve({results:[{id:4,type:'pipeline',title:'Automação comercial'}]});await tick();assert.equal(f.document.activeElement.dataset.searchKey,key);assert.equal(f.document.activeElement.attributes['aria-selected'],'true');f.input.focus();f.key('Enter');await tick();assert.equal(f.navigations.length,1);const escape=f.key('Escape');assert.equal(f.closes,1);assert.equal(escape.prevented,true);assert.equal(escape.stopped,true);assert.equal(f.host.onkeydown,null);
});

test('selection validity follows the query and scope, and late ACKs cannot replace a new modal',async()=>{
 const navigation=deferred();let passedValidity,opened=false;const f=fixture({onResult:async(_item,valid)=>{passedValidity=valid;await navigation.promise;if(valid())opened=true;}});f.type('Ana');await tick();f.calls[0].resolve({results:[{id:1,type:'contact',title:'Ana'}]});await tick();const choosing=f.buttons()[0].click();assert.equal(passedValidity(),true);f.type('Bruna');assert.equal(passedValidity(),false);navigation.resolve();await choosing;assert.equal(opened,false);await tick();f.invalidate();const before=f.results.innerHTML;f.calls[1].resolve({results:[{id:2,type:'contact',title:'Outra empresa'}]});await tick();assert.equal(f.results.innerHTML,before);f.cleanup();
 const replaced=fixture();replaced.type('Ana');await tick();replaced.replace();const old=replaced.results.innerHTML;replaced.calls[0].resolve({results:[{id:99,type:'contact',title:'Não deve aparecer'}]});await tick();assert.equal(replaced.results.innerHTML,old);replaced.cleanup();
});

test('commands without a view retain their full action payload and cleanup aborts outstanding search',async()=>{
 let command;const f=fixture({onAction:async item=>{command=item;}});f.type('criar atividade');await tick();await f.buttons()[0].click();assert.equal(command.action,'create-task');f.cleanup();assert.equal(f.calls[0].options.signal.aborted,true);f.calls[0].resolve({results:[{id:1,type:'task',title:'Resposta descartada'}]});await tick();assert.doesNotMatch(f.results.innerHTML,/Resposta descartada/);
});
