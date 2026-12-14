import {all,get,run,asJson,now,transaction} from './db.js';
import {metaConfig,metaIsConfigured} from './integrations.js';
import {whatsappNumberNames,whatsappNumberNamesKey,withWhatsAppNumberNames} from './whatsapp-number-names.js';
import {defaultWorkflowStage} from '../public/assets/pipeline-workflow-policy.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const positive=value=>['number','string'].includes(typeof value)&&/^[1-9]\d*$/.test(String(value))&&Number.isSafeInteger(Number(value))?Number(value):null;
const companyId=value=>{const id=positive(value);if(!id)throw fail('Empresa inválida.');return id;};
const phoneId=value=>['number','string'].includes(typeof value)&&/^\d{1,40}$/.test(String(value))&&(typeof value!=='number'||Number.isSafeInteger(value))?String(value):null;
const key=company=>`whatsapp-number-routing:${company}`;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);

function routesFor(company){
 const saved=get('SELECT value FROM settings WHERE key=?',[key(company)]);
 if(!saved)return {routes:{},invalid:false};
 const stored=asJson(saved.value,null);
 return object(stored)&&stored.version===1&&object(stored.routes)?{routes:stored.routes,invalid:false}:{routes:{},invalid:true};
}
function numbersFor(company){
 const config=metaConfig(company),numbers=Array.isArray(config.numbers)?config.numbers:[];
 // Keep the single-number/environment installation compatible with the catalog.
 const candidates=numbers.length?numbers:config.phoneNumberId?[{phoneNumberId:config.phoneNumberId,displayPhoneNumber:config.displayPhoneNumber,verifiedName:config.verifiedName}]:[];
 return {config,numbers:[...new Map(candidates.filter(number=>phoneId(number.phoneNumberId)).map(number=>[String(number.phoneNumberId),number])).values()]};
}
function stagesFor(company){
 return all(`SELECT s.id,s.pipeline_id,COALESCE(ps.display_name,s.display_name,s.name) AS name,
 p.name AS pipeline_name,p.kind AS pipeline_kind,p.is_default,
 COALESCE(ps.local_position,s.local_position,s.position) AS position,s.is_closed,
 COALESCE(ps.is_visible,1) AS visible,w.config
 FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=s.company_id
 LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=s.company_id
 LEFT JOIN workflow_stage_policies w ON w.stage_id=s.id AND w.company_id=s.company_id
 WHERE s.company_id=? AND p.archived_at IS NULL AND p.kind<>'customers'
 ORDER BY p.is_default DESC,p.id,position,s.id`,[company]).filter(stage=>{
  const policy=asJson(stage.config,null),type=(object(policy)?policy.stage_type:null)||defaultWorkflowStage(stage).stage_type;
  return !stage.is_closed&&stage.visible===1&&!['WON','LOST','ARCHIVED'].includes(type);
 });
}
const selectedRoute=(stages,route)=>object(route)&&positive(route.pipeline_id)&&positive(route.stage_id)?stages.find(stage=>stage.id===Number(route.stage_id)&&stage.pipeline_id===Number(route.pipeline_id)):null;
const publicRoute=stage=>stage?{pipeline_id:stage.pipeline_id,stage_id:stage.id,pipeline_name:stage.pipeline_name,stage_name:stage.name}:null;

export function whatsappNumberRouting(company){
 company=companyId(company);
 const {config,numbers}=numbersFor(company),stored=routesFor(company),stages=stagesFor(company),pipelines=new Map();
 for(const stage of stages){if(!pipelines.has(stage.pipeline_id))pipelines.set(stage.pipeline_id,{id:stage.pipeline_id,name:stage.pipeline_name,stages:[]});pipelines.get(stage.pipeline_id).stages.push({id:stage.id,name:stage.name});}
 return {numbers:withWhatsAppNumberNames(company,numbers.map(number=>{
  const phone=String(number.phoneNumberId),configured=Object.hasOwn(stored.routes,phone),route=configured?selectedRoute(stages,stored.routes[phone]):null;
  return {phone_number_id:phone,display_phone_number:number.displayPhoneNumber||null,verified_name:number.verifiedName||null,
   connected:metaIsConfigured(company,phone)||(!config.numbers?.length&&phone===config.phoneNumberId&&metaIsConfigured(company)),
   active:phone===String(config.activePhoneNumberId||config.phoneNumberId||''),route:publicRoute(route),
   route_state:stored.invalid||configured&&!route?'invalid':configured?'configured':'default'};
 })),pipelines:[...pipelines.values()]};
}

export function saveWhatsAppNumberRoute(company,phone,body){return transaction(()=>{
 company=companyId(company);phone=phoneId(phone);
 if(!phone)throw fail('Número de WhatsApp inválido.');
 if(!numbersFor(company).numbers.some(number=>String(number.phoneNumberId)===phone))throw fail('Este número não pertence à empresa ativa.',404);
 if(!object(body))throw fail('Informe o funil e a etapa de entrada.');
 const stored=routesFor(company),routes={...stored.routes};
 if(body.pipeline_id===null&&body.stage_id===null)delete routes[phone];
 else{
  if(!positive(body.pipeline_id)||!positive(body.stage_id))throw fail('Selecione um funil e uma etapa válidos.');
  const stage=selectedRoute(stagesFor(company),body);
  if(!stage)throw fail('Selecione uma etapa aberta e visível de um funil comercial desta empresa.');
  routes[phone]={pipeline_id:stage.pipeline_id,stage_id:stage.id};
 }
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key(company),JSON.stringify({version:1,routes}),now()]);
 return whatsappNumberRouting(company);
});}

export function saveWhatsAppNumberName(company,phone,body){return transaction(()=>{
 company=companyId(company);phone=phoneId(phone);
 if(!phone)throw fail('Número de WhatsApp inválido.');
 if(!numbersFor(company).numbers.some(number=>String(number.phoneNumberId)===phone))throw fail('Este número não pertence à empresa ativa.',404);
 if(!object(body)||typeof body.friendly_name!=='string')throw fail('Informe um nome para este número.');
 const name=body.friendly_name.normalize('NFKC').trim().replace(/\s+/g,' ');
 if(name.length>80||/[\u0000-\u001f\u007f]/.test(body.friendly_name))throw fail('Use um nome de até 80 caracteres, sem quebras de linha.');
 const names=whatsappNumberNames(company);if(name)names[phone]=name;else delete names[phone];
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[whatsappNumberNamesKey(company),JSON.stringify({version:1,names}),now()]);
 return whatsappNumberRouting(company);
});}

export function inboundWhatsAppStage(company,phone){
 company=companyId(company);
 const stages=stagesFor(company),number=phoneId(phone),stored=routesFor(company);
 const owned=number&&numbersFor(company).numbers.some(item=>String(item.phoneNumberId)===number);
 const selected=owned&&!stored.invalid?selectedRoute(stages,stored.routes[number]):null;
 // Invalid/removed destinations must not stop receipt of existing WhatsApp traffic.
 const stage=selected||stages.find(candidate=>candidate.pipeline_kind==='sales');
 return stage?{id:stage.id,pipeline_id:stage.pipeline_id,name:stage.name}:null;
}
