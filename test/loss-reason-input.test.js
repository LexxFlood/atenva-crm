import test from 'node:test';
import assert from 'node:assert/strict';
import {lossReasonNeedsDetails,lossReasonFieldsMarkup,bindLossReasonFields,readLossReasonFields} from '../public/assets/loss-reason-input.js';

const reasons=[{id:1,name:'Preço'},{id:2,name:'Outros',requires_details:true}];
function fields(id='',details='',strategy='arquivar'){
 const listeners={},select={value:id,addEventListener:(name,callback)=>listeners[name]=callback},label={hidden:true},text={value:details,required:false,disabled:false},recovery={value:strategy};
 const root={querySelector:key=>({'[name=lost_reason_id]':select,'[data-loss-details]':label,'[name=lost_reason_details]':text,'[name=recovery_strategy]':recovery})[key]||null};return {root,select,label,text,change:()=>listeners.change()};
}
test('Outros requires a description even with a legacy catalog, while configured specific reasons remain selectable',()=>{
 for(const reason of [{name:'OUTROS'},{name:'  outro  '},{name:'Outra categoria',requires_details:true}])assert.equal(lossReasonNeedsDetails(reason),true);
 for(const reason of [null,{name:'Preço'},{name:'Outros serviços'}])assert.equal(lossReasonNeedsDetails(reason),false);
 const f=fields('1','Descrição anterior');bindLossReasonFields(f.root,reasons);assert.equal(f.label.hidden,true);assert.equal(f.text.disabled,true);f.select.value='2';f.change();assert.equal(f.label.hidden,false);assert.equal(f.text.required,true);assert.equal(f.text.disabled,false);f.select.value='1';f.change();assert.equal(f.text.value,'Descrição anterior');assert.equal(f.text.required,false);
});
test('loss form does not trust a foreign choice or allow an empty or oversized Other description',()=>{
 for(const value of ['',999])assert.throws(()=>readLossReasonFields(fields(value).root,reasons),/Selecione um motivo/);
 assert.throws(()=>readLossReasonFields(fields('2','  ').root,reasons),/Descreva/);
 assert.throws(()=>readLossReasonFields(fields('2','x'.repeat(4001)).root,reasons),/4.000/);
 assert.deepEqual(readLossReasonFields(fields('2','  Projeto adiado  ','retomada').root,reasons),{lost_reason_id:2,lost_reason_details:'Projeto adiado',recovery_strategy:'retomada'});
 assert.deepEqual(readLossReasonFields(fields('1','Detalhe de uma seleção anterior').root,reasons),{lost_reason_id:1,recovery_strategy:'arquivar'});
});
test('catalog names and typed explanations are escaped, and an empty catalog cannot masquerade as a selected reason',()=>{
 const html=lossReasonFieldsMarkup([{id:3,name:'<img src=x onerror=alert(1)>'}],{initial:{lost_reason_id:3,lost_reason_details:'</textarea><script>bad()</script>'}});
 assert.doesNotMatch(html,/<img|<script>|<\/textarea><script>/);assert.match(html,/&lt;img/);assert.match(html,/maxlength="4000"/);assert.match(lossReasonFieldsMarkup([]),/Nenhum motivo disponível/);
});
