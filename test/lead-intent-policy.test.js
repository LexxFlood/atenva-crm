import test from 'node:test';
import assert from 'node:assert/strict';
import {leadIntentDefinition,leadIntentDot,temperatureOptions,dealLeadFields} from '../public/assets/deal-lead-fields.js';

test('intentions keep persisted business codes and their established green, yellow and blue colors',()=>{
 for(const [value,label,color] of [['hot','Alta','#2e8b57'],['warm','Média','#cc9031'],['cold','Baixa','#4b83c0']]){
  assert.deepEqual(leadIntentDefinition(value),{value,label,color});
  assert.match(temperatureOptions(value),new RegExp(`value="${value}" selected>${label}</option>`));
  assert.match(leadIntentDot(value),new RegExp(`aria-label="Intenção: ${label}"`));
  assert.ok(leadIntentDot(value).includes(`--lead-intent-color:${color}`));
 }
});
test('unknown intentions stay visibly unclassified and dot labels remain accessible and escaped',()=>{
 assert.equal(leadIntentDefinition(null).value,null);assert.equal(leadIntentDefinition('unknown').label,'Não definida');
 assert.match(leadIntentDot(null),/aria-label="Intenção: Não definida"/);
 assert.match(leadIntentDot('hot',{label:true}),/aria-label="Intenção: Alta"/);
 assert.match(leadIntentDot('warm',{label:'Intenção de "Ana"',className:'" onmouseover="unsafe'}),/Intenção de &quot;Ana&quot;: Média/);
 assert.ok(!leadIntentDot('warm',{className:'" onmouseover="unsafe'}).includes('class="lead-intent-dot " onmouseover="'));
});
test('business selectors present Origem and Intenção without changing saved source or intention values',()=>{
 const html=dealLeadFields({id:42,contact_name:'Pessoa <teste>',lead_source_id:3,lead_temperature:'cold',status:'open'},[{id:3,name:'Site',is_active:true,color:'#123abc',icon:'flag'}]);
 assert.match(html,/aria-label="Origem de Pessoa &lt;teste&gt;"/);assert.match(html,/aria-label="Intenção de Pessoa &lt;teste&gt;"/);
 assert.match(html,/value="3" selected>Site/);assert.match(html,/value="cold" selected>Baixa/);
 assert.doesNotMatch(html,/Temperatura|Canal de origem|Quente|Morno|Frio/);
});
