import {get,run,transaction,asJson,now} from './db.js';

const fail=(message,statusCode=400,code='INTELLIGENCE_SETTINGS_INVALID')=>Object.assign(new Error(message),{statusCode,code});
const key=companyId=>`platform-intelligence:v1:${companyId}`;
const text=value=>String(value??'').trim();
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
export const intelligenceDefaults=Object.freeze({conversation_summary:Object.freeze({enabled:true,detail:'balanced',focus:''}),channel_attribution:Object.freeze({enabled:false,min_confidence:.85,instructions:''})});
function ownedCompany(companyId){if(!Number.isSafeInteger(Number(companyId))||Number(companyId)<1||!get('SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL',[Number(companyId)]))throw fail('Empresa não encontrada.',404,'INTELLIGENCE_COMPANY_NOT_FOUND');return Number(companyId);}
export function intelligenceSettings(companyId){
 companyId=ownedCompany(companyId);const saved=asJson(get('SELECT value FROM settings WHERE key=?',[key(companyId)])?.value,{});
 return {revision:Number.isSafeInteger(saved?.revision)&&saved.revision>=0?saved.revision:0,conversation_summary:{enabled:typeof saved?.conversation_summary?.enabled==='boolean'?saved.conversation_summary.enabled:true,detail:['brief','balanced','detailed'].includes(saved?.conversation_summary?.detail)?saved.conversation_summary.detail:'balanced',focus:text(saved?.conversation_summary?.focus).slice(0,500)},channel_attribution:{enabled:saved?.channel_attribution?.enabled===true,min_confidence:typeof saved?.channel_attribution?.min_confidence==='number'&&saved.channel_attribution.min_confidence>=.6&&saved.channel_attribution.min_confidence<=1?saved.channel_attribution.min_confidence:.85,instructions:text(saved?.channel_attribution?.instructions).slice(0,500)}};
}
export function saveIntelligenceSettings(companyId,actorId,body){return transaction(()=>{
 const current=intelligenceSettings(companyId);
 if(!object(body)||Object.keys(body).some(name=>!['revision','conversation_summary','channel_attribution'].includes(name)))throw fail('Informe somente as configurações de inteligência.');
 if(!Number.isSafeInteger(body.revision)||body.revision!==current.revision)throw fail('As configurações foram alteradas. Atualize antes de salvar.',409,'INTELLIGENCE_SETTINGS_CONFLICT');
 const summary=body.conversation_summary,channel=body.channel_attribution;
 if(!object(summary)||Object.keys(summary).length!==3||Object.keys(summary).some(name=>!['enabled','detail','focus'].includes(name))||typeof summary.enabled!=='boolean'||!['brief','balanced','detailed'].includes(summary.detail)||typeof summary.focus!=='string'||summary.focus.length>500)throw fail('Configure o resumo com ativação, nível de detalhe e orientação de até 500 caracteres.');
 if(!object(channel)||Object.keys(channel).length!==3||Object.keys(channel).some(name=>!['enabled','min_confidence','instructions'].includes(name))||typeof channel.enabled!=='boolean'||typeof channel.min_confidence!=='number'||!Number.isFinite(channel.min_confidence)||channel.min_confidence<.6||channel.min_confidence>1||typeof channel.instructions!=='string'||channel.instructions.length>500)throw fail('Configure a atribuição com ativação, confiança de 60% a 100% e orientação de até 500 caracteres.');
 const value={revision:current.revision+1,conversation_summary:{enabled:summary.enabled,detail:summary.detail,focus:summary.focus.trim()},channel_attribution:{enabled:channel.enabled,min_confidence:channel.min_confidence,instructions:channel.instructions.trim()}};
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key(companyId),JSON.stringify(value),now()]);
 if(current.channel_attribution.enabled&&!value.channel_attribution.enabled){
  run('DELETE FROM settings WHERE key=?',[`channel-intelligence-seed:v1:${Number(companyId)}`]);
  run("UPDATE settings SET value=json_set(value,'$.status','disabled','$.claim_token',NULL,'$.claimed_at',NULL),updated_at=? WHERE key LIKE ? AND json_valid(value) AND json_extract(value,'$.status') IN('queued','processing','failed')",[now(),`channel-intelligence-job:v1:${Number(companyId)}:%`]);
 }
 if(actorId)run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'platform_intelligence_updated',?)",[actorId,JSON.stringify({company_id:Number(companyId),revision:value.revision,summary_enabled:value.conversation_summary.enabled,channel_enabled:value.channel_attribution.enabled})]);
 return value;
});}
export function summaryIntelligence(companyId){return intelligenceSettings(companyId).conversation_summary;}
export function channelIntelligence(companyId){return intelligenceSettings(companyId).channel_attribution;}
