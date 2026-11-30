import test from 'node:test';
import assert from 'node:assert/strict';
import {readIntelligenceRuntime,intelligenceRuntimePresentation,intelligenceRuntimeMarkup} from '../public/assets/intelligence-runtime-status.js';

test('saved activation never substitutes for verified execution availability',()=>{
 const unavailable=intelligenceRuntimePresentation({status:'unavailable',reason:'SUMMARY_MODEL_UNAVAILABLE'},{enabled:true});assert.equal(unavailable.label,'Indisponível');assert.match(unavailable.description,/serviço de IA/);
 assert.equal(intelligenceRuntimePresentation(null,{enabled:true}).label,'Execução não verificada');assert.equal(intelligenceRuntimePresentation(null,{enabled:false}).label,'Desativada');
 const noRules=intelligenceRuntimePresentation({status:'idle',reason:'no_rules'});assert.equal(noRules.label,'Configuração pendente');assert.match(noRules.description,/regra válida/);
 const qualification=intelligenceRuntimePresentation({status:'unavailable',reason:'executor_unavailable',auto_move_enabled:true},{feature:'qualification'});assert.equal(qualification.label,'Avanço indisponível');
});

test('runtime normalization whitelists operational metadata and drops messages, IDs, malformed counts and timestamps',()=>{
 const raw={conversation_summary:{status:'completed',reason:'<secret-contact>',message:'secret customer text',provider_key:'secret credential',conversation_id:555,pending_count:'4',running_count:-1,failed_count:0,last_completed_at:'2026-11-30 15:00:00',last_failed_at:'secret email@example.test'},channel_attribution:{status:'provider-secret-state',reason:'SUMMARY_PROCESSING_FAILED',pending_count:2}};
 const result=readIntelligenceRuntime(raw);assert.deepEqual(Object.keys(result),['conversation_summary','channel_attribution','automatic_advancement','qualification']);assert.equal(result.conversation_summary.last_completed_at,'2026-11-30T15:00:00.000Z');assert.equal(result.conversation_summary.pending_count,null);assert.equal(result.conversation_summary.running_count,null);assert.equal(result.conversation_summary.failed_count,0);assert.equal(result.conversation_summary.last_failed_at,null);assert.equal(result.channel_attribution.status,'unknown');assert.equal(result.channel_attribution.reason,'failed');assert.equal(result.qualification,null);
 assert.doesNotMatch(JSON.stringify(result),/secret|555|message|provider_key|conversation_id/);
});

test('a completed analysis is described independently from an applied advance and only real supplied dates are displayed',()=>{
 const empty=intelligenceRuntimeMarkup({status:'pending',pending_count:3},{feature:'channel_attribution'});assert.match(empty,/Na fila/);assert.match(empty,/>3<\/dd>/);assert.doesNotMatch(empty,/<time|Último avanço aplicado/);
 const analysis=intelligenceRuntimeMarkup({status:'completed',reason:'no_evidence',last_completed_at:'2026-11-30T15:00:00Z'},{feature:'automatic_advancement'});assert.match(analysis,/Análise concluída/);assert.match(analysis,/não encontrou evidências/);assert.match(analysis,/Última análise concluída/);assert.match(analysis,/12:00/);assert.doesNotMatch(analysis,/Último avanço aplicado/);
 const applied=intelligenceRuntimeMarkup({status:'completed',last_applied_at:'2026-11-30T15:01:00Z'});assert.match(applied,/Último avanço aplicado/);assert.match(applied,/12:01/);
});

test('qualification status explains local scoring, blocked advancement and scheduled retries without inventing a successful effect',()=>{
 const html=intelligenceRuntimeMarkup({status:'failed',reason:'qualification_paused',auto_move_enabled:true,blocked_count:2,failed_count:1,next_retry_at:'2026-11-30T16:00:00Z'},{feature:'qualification'});assert.match(html,/Falha na execução/);assert.match(html,/pausado pelas condições/);assert.match(html,/Bloqueadas/);assert.match(html,/>2<\/dd>/);assert.match(html,/Nova tentativa a partir de/);assert.match(html,/cálculo da pontuação usa os critérios/);
 assert.doesNotMatch(html,/movido|aplicado|gerado com sucesso/);
});
