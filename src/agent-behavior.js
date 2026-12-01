import {get,run,asJson,now} from './db.js';
import {createHash} from 'node:crypto';
import {resolveAgentChannel,channelSettingKey,isLegacyAgentChannel,readChannelAgentConfig} from './agent-channel-scope.js';
import {readAgentInstructionLayers,resolveAgentDirectiveBehavior,explicitCommunicationBehavior,explicitOperatingAgentBehavior} from './agent-instruction-hierarchy.js';

export const agentBehaviorChoices={tone:['formal','informal','consultative','welcoming','relaxed'],humanization:['objective','natural','expressive'],message_length:['short','moderate','detailed'],message_splitting:['single','split'],emojis:['off','moderate','frequent'],proactivity:['reactive','balanced','proactive'],questions:['one','multiple'],audio:['off','requested','context'],identity:['explicit','when_asked','no_spontaneous']};
const fail=message=>Object.assign(new Error(message),{statusCode:400});
const object=(value,label)=>{if(!value||typeof value!=='object'||Array.isArray(value))throw fail(`${label} inválido.`);return value;};
const keys=(value,allowed,label)=>{if(Object.keys(value).some(key=>!allowed.includes(key)))throw fail(`${label} contém uma opção desconhecida.`);};
const integer=(value,min,max,label)=>{if(!Number.isInteger(value)||value<min||value>max)throw fail(`${label} deve estar entre ${min} e ${max}.`);return value;};
const boolean=(value,label)=>{if(typeof value!=='boolean')throw fail(`${label} inválido.`);return value;};
const choice=(value,allowed,label)=>{if(!allowed.includes(value))throw fail(`${label} inválido.`);return value;};
const clock=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function defaultAgentBehavior(legacy={}){
 const hours=typeof legacy.business_hours==='string'?asJson(legacy.business_hours,{}):legacy.business_hours||{},tone=String(legacy.tone||'').toLowerCase();
 return {version:1,tone:/menos formal|mais informal/.test(tone)?'informal':/menos informal|mais formal/.test(tone)?'formal':/informal/.test(tone)?'informal':/formal/.test(tone)?'formal':/consultiv/.test(tone)?'consultative':/descontra/.test(tone)?'relaxed':'welcoming',humanization:'natural',message_length:'moderate',message_splitting:'single',response_time:{mode:'immediate',fixed_seconds:0,min_seconds:2,max_seconds:5},grouping_seconds:7,emojis:'moderate',formatting:{bold:true,lists:true,paragraphs:true,line_breaks:true,blank_lines:false},personalization:{name_frequency:'opening',adapt_language:true},proactivity:'balanced',questions:'one',audio:'off',identity:'explicit',operating_hours:{mode:hours.weekdays?.length&&clock(hours.start)&&clock(hours.end)?'scheduled':'always',timezone:hours.timezone||'America/Sao_Paulo',weekdays:hours.weekdays||[1,2,3,4,5],intervals:[{start:hours.start||'09:00',end:hours.end||'18:00'}]},human_intervention:{auto_pause:true,pause_minutes:30,reactivation:'manual'}};
}
export function validateAgentBehavior(input,existing=defaultAgentBehavior()){
 object(input,'Configuração do atendimento');keys(input,['version',...Object.keys(agentBehaviorChoices),'response_time','grouping_seconds','formatting','personalization','operating_hours','human_intervention'],'Configuração do atendimento');
 const result=structuredClone(existing);result.version=1;if(input.version!==undefined&&input.version!==1)throw fail('Versão da configuração do agente inválida.');
 for(const [key,allowed]of Object.entries(agentBehaviorChoices))if(input[key]!==undefined)result[key]=choice(input[key],allowed,key);
 if(input.grouping_seconds!==undefined)result.grouping_seconds=integer(input.grouping_seconds,0,60,'Espera de agrupamento em segundos');
 for(const [group,allowed]of [['response_time',['mode','fixed_seconds','min_seconds','max_seconds']],['formatting',['bold','lists','paragraphs','line_breaks','blank_lines']],['personalization',['name_frequency','adapt_language']],['operating_hours',['mode','timezone','weekdays','intervals']],['human_intervention',['auto_pause','pause_minutes','reactivation']]])if(input[group]!==undefined){object(input[group],group);keys(input[group],allowed,group);result[group]={...result[group],...input[group]};}
 const timing=result.response_time;choice(timing.mode,['immediate','fixed','variable'],'Tempo de resposta');for(const key of ['fixed_seconds','min_seconds','max_seconds'])integer(timing[key],0,120,'Tempo em segundos');if(timing.min_seconds>timing.max_seconds)throw fail('O intervalo mínimo deve ser menor ou igual ao máximo.');
 for(const key of ['bold','lists','paragraphs','line_breaks','blank_lines'])boolean(result.formatting[key],'Formatação');
 choice(result.personalization.name_frequency,['never','opening','occasionally','often'],'Uso do nome');boolean(result.personalization.adapt_language,'Adaptação da linguagem');
 const hours=result.operating_hours;choice(hours.mode,['always','scheduled'],'Horário de funcionamento');if(typeof hours.timezone!=='string'||hours.timezone.length>100)throw fail('Fuso horário inválido.');try{new Intl.DateTimeFormat('pt-BR',{timeZone:hours.timezone}).format();}catch{throw fail('Fuso horário inválido.');}
 if(!Array.isArray(hours.weekdays)||!hours.weekdays.length||hours.weekdays.some(day=>!Number.isInteger(day)||day<0||day>6))throw fail('Selecione os dias de atendimento.');hours.weekdays=[...new Set(hours.weekdays)].sort();
 if(!Array.isArray(hours.intervals)||!hours.intervals.length||hours.intervals.length>6)throw fail('Informe de um a seis períodos de atendimento.');
 hours.intervals=hours.intervals.map(interval=>{object(interval,'Período');keys(interval,['start','end'],'Período');if(!clock(interval.start)||!clock(interval.end)||interval.start>=interval.end)throw fail('Informe início e fim válidos para cada período.');return {start:interval.start,end:interval.end};}).sort((a,b)=>a.start.localeCompare(b.start));
 if(hours.intervals.some((interval,i)=>i&&hours.intervals[i-1].end>interval.start))throw fail('Os períodos de atendimento não podem se sobrepor.');
 boolean(result.human_intervention.auto_pause,'Pausa quando houver atendimento humano');integer(result.human_intervention.pause_minutes,0,10080,'Tempo de pausa em minutos');choice(result.human_intervention.reactivation,['manual','after_pause','new_message'],'Reativação do agente');
 return result;
}
function behaviorStorage(companyId,phoneNumberId){
 const channel=phoneNumberId===null?null:resolveAgentChannel(companyId,phoneNumberId),key=channelSettingKey('agent-behavior',companyId,channel);
 let saved=get('SELECT value FROM settings WHERE key=?',[key]);
 // Migration snapshots the original number. Later legacy/Instagram edits must
 // not leak into an already initialized WhatsApp channel's default behavior.
 if(!saved&&channel&&isLegacyAgentChannel(companyId,channel)&&!get('SELECT 1 FROM agent_channel_configs WHERE company_id=? AND phone_number_id=?',[companyId,channel]))saved=get('SELECT value FROM settings WHERE key=?',[channelSettingKey('agent-behavior',companyId,null)]);
 return {channel,key,saved};
}
const communicationKeys=['tone','humanization','message_length','message_splitting','emojis','formatting','personalization','proactivity','questions','identity'];
function communicationStorage(companyId,channel){const key=channelSettingKey('agent-communication',companyId,channel);return {key,saved:asJson(get('SELECT value FROM settings WHERE key=?',[key])?.value,{})};}
export function agentSettingsBehaviorConfigured(companyId,phoneNumberId=undefined){return Boolean(behaviorStorage(companyId,phoneNumberId).saved);}
export function agentOperatingBehaviorConfigured(companyId,phoneNumberId=undefined){const storage=behaviorStorage(companyId,phoneNumberId);if(storage.saved)return true;const layers=readAgentInstructionLayers(companyId,storage.channel);return layers.documents.some(document=>Object.keys(explicitOperatingAgentBehavior(document.content)).length)||layers.rules.some(rule=>Object.keys(explicitOperatingAgentBehavior(rule.instruction)).length);}
export function agentBehaviorConfigured(companyId,phoneNumberId=undefined){const storage=behaviorStorage(companyId,phoneNumberId);if(storage.saved||get('SELECT 1 FROM settings WHERE key=?',[channelSettingKey('agent-communication',companyId,storage.channel)]))return true;const layers=readAgentInstructionLayers(companyId,storage.channel);return layers.documents.some(document=>Object.keys(explicitCommunicationBehavior(document.content)).length)||layers.rules.some(rule=>Object.keys(explicitCommunicationBehavior(rule.instruction)).length);}
export function agentTimingSignature(companyId,phoneNumberId=undefined){if(!agentOperatingBehaviorConfigured(companyId,phoneNumberId))return null;const storage=behaviorStorage(companyId,phoneNumberId),b=readAgentBehavior(companyId,storage.channel);return createHash('sha256').update(JSON.stringify([storage.saved?.value,b.response_time,b.grouping_seconds,b.operating_hours,b.human_intervention])).digest('hex');}
export function readAgentSettingsBehavior(companyId,phoneNumberId=undefined){
 const storage=behaviorStorage(companyId,phoneNumberId),defaults=defaultAgentBehavior(readChannelAgentConfig(companyId,storage.channel)||{}),saved=asJson(storage.saved?.value,null);
 try{return saved?validateAgentBehavior(saved,defaults):defaults;}catch{return defaults;}
}
export function readAgentBehavior(companyId,phoneNumberId=undefined){
 const storage=behaviorStorage(companyId,phoneNumberId),legacy=readChannelAgentConfig(companyId,storage.channel)||{},defaults=defaultAgentBehavior(legacy),saved=asJson(storage.saved?.value,null),overlay=communicationStorage(companyId,storage.channel).saved,layers=readAgentInstructionLayers(companyId,storage.channel);
 // General wording alone must not silently activate batching or opening
 // identity. Operational controls require Settings or an explicit directive.
 const base=!saved&&(Object.keys(overlay).length||layers.documents.length||layers.rules.length)?{...defaults,identity:'when_asked',grouping_seconds:0,operating_hours:{...defaults.operating_hours,mode:'always'}}:defaults;
 let behavior;try{behavior=saved?validateAgentBehavior(saved,base):base;}catch{behavior=base;}
 const safeOverlay=Object.fromEntries(Object.entries(overlay).filter(([key])=>communicationKeys.includes(key)));
 try{behavior=validateAgentBehavior(safeOverlay,behavior);}catch{}
 // Adding a general rule must not activate the Settings-only opening prefix.
 if(!saved&&!Object.hasOwn(safeOverlay,'identity')&&(layers.documents.length||layers.rules.length))behavior={...behavior,identity:'when_asked'};
 return resolveAgentDirectiveBehavior(behavior,layers);
}
export function saveAgentCommunicationBehavior(companyId,input,phoneNumberId=undefined){
 object(input,'Ajuste de comunicação');keys(input,communicationKeys,'Ajuste de comunicação');
 const storage=behaviorStorage(companyId,phoneNumberId),current=communicationStorage(companyId,storage.channel),merged={...current.saved};delete merged.version;
 for(const [key,value]of Object.entries(input))merged[key]=value&&typeof value==='object'&&!Array.isArray(value)?{...(merged[key]||{}),...value}:value;
 validateAgentBehavior(merged,readAgentBehavior(companyId,storage.channel));
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[current.key,JSON.stringify({version:1,...merged}),now()]);return readAgentBehavior(companyId,storage.channel);
}
export function saveAgentBehavior(companyId,input,phoneNumberId=undefined,{communicationOnly=false}={}){
 if(communicationOnly)return saveAgentCommunicationBehavior(companyId,input,phoneNumberId);
 const storage=behaviorStorage(companyId,phoneNumberId),value=validateAgentBehavior(input,readAgentSettingsBehavior(companyId,storage.channel));
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[storage.key,JSON.stringify(value),now()]);
 // Daily commands are a stronger, durable layer. Saving weaker preferences
 // must neither erase their overlay nor bake it into the underlying settings.
 return readAgentBehavior(companyId,storage.channel);
}

const names={tone:{formal:'formal',informal:'informal',consultative:'consultivo',welcoming:'acolhedor',relaxed:'descontraído'},humanization:{objective:'objetivo',natural:'natural',expressive:'expressivo'},message_length:{short:'curtas, até cerca de 300 caracteres',moderate:'moderadas, até cerca de 700 caracteres',detailed:'detalhadas quando necessário, até cerca de 1600 caracteres'},proactivity:{reactive:'responda ao que foi perguntado, sem conduzir novas etapas por iniciativa própria',balanced:'sugira um próximo passo pertinente sem pressionar',proactive:'conduza a conversa e sugira próximos passos relevantes, sem inventar compromissos ou ações'},identity:{explicit:'Apresente-se na abertura como assistente de inteligência artificial.',when_asked:'Informe claramente que é inteligência artificial quando perguntarem; não precisa mencionar isso na abertura.',no_spontaneous:'Não mencione espontaneamente que é inteligência artificial; se perguntarem, responda com honestidade.'}};
export function agentBehaviorPrompt(behavior){
 const b=behavior;return `Preferências de atendimento efetivas após aplicar Conhecimento > comandos diários > Configurações do Agente. Use-as somente quando compatíveis com as diretrizes completas das camadas superiores:
Tom de voz: ${names.tone[b.tone]}. Nível de humanização: ${names.humanization[b.humanization]}; naturalidade não significa fingir ser uma pessoa.
Tamanho das mensagens: ${names.message_length[b.message_length]}. ${b.message_splitting==='split'?'Escreva pequenos parágrafos independentes, que serão enviados como mensagens separadas.':'Produza uma única mensagem.'}
Emojis: ${b.emojis==='off'?'não use emojis':b.emojis==='moderate'?'use com moderação, no máximo um por resposta':'pode usar com frequência, sem prejudicar a clareza'}.
Formatação permitida: negrito ${b.formatting.bold?'sim':'não'}; listas ${b.formatting.lists?'sim':'não'}; parágrafos ${b.formatting.paragraphs?'sim':'não'}; quebras de linha ${b.formatting.line_breaks?'sim':'não'}.${b.formatting.blank_lines?' Separe os parágrafos dentro da mesma resposta com exatamente uma linha em branco; isso não significa enviar mensagens separadas.':''}
Uso do nome do cliente: ${{never:'não usar',opening:'somente na abertura',occasionally:'ocasionalmente, sem repetir em toda mensagem',often:'frequentemente, sem repetir na mesma resposta'}[b.personalization.name_frequency]}. ${b.personalization.adapt_language?'Adapte vocabulário e nível de formalidade à linguagem do cliente, dentro do tom escolhido.':'Mantenha o tom e o vocabulário configurados sem imitar a linguagem do cliente.'}
Proatividade: ${names.proactivity[b.proactivity]}. Perguntas: ${b.questions==='one'?'faça uma pergunta por vez':'pode fazer mais de uma pergunta na mesma mensagem, com clareza'}.
Identificação: ${names.identity[b.identity]} Nunca afirme falsamente ser humano, nem negue sua natureza de IA.
Áudio: ${b.audio==='off'?'responda somente por texto':b.audio==='requested'?'o sistema pode entregar em áudio quando o cliente solicitar':'o sistema pode entregar em áudio quando solicitado ou quando o contexto for uma mensagem de voz'}. Não prometa que enviou áudio antes da confirmação do envio.`;
}
export function agentIdentityQuestion(text){return /(?:voc[eê].{0,20}(?:humano|rob[oô]|intelig[eê]ncia artificial|\bia\b)|[eé] (?:uma? )?(?:rob[oô]|humano|intelig[eê]ncia artificial))/i.test(String(text||''));}
export function formatAgentResponse(text,behavior,{contactName='',opening=false,askedIdentity=false}={}){
 let value=String(text||'').trim();const b=behavior;
 if(b.emojis==='off')value=value.replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D\u20E3]/gu,'');
 if(!b.formatting.bold)value=value.replace(/\*\*([^*]+)\*\*|\*([^*\n]+)\*/g,'$1$2');
 if(!b.formatting.lists)value=value.replace(/^\s*(?:[-•*]|\d+[.)])\s+/gm,'');
 if(!b.formatting.paragraphs)value=value.replace(/\n\s*\n/g,'\n');if(!b.formatting.line_breaks)value=value.replace(/\s*\n\s*/g,' ');else if(b.formatting.paragraphs&&b.formatting.blank_lines)value=value.replace(/\r\n/g,'\n').replace(/[ \t]*\n(?:[ \t]*\n)*[ \t]*/g,'\n\n');
 if(b.questions==='one'){const end=value.indexOf('?');if(end>=0){const tail=value.slice(end+1);if(tail.includes('?'))value=value.slice(0,end+1);}}
 if(b.personalization.name_frequency==='never'||b.personalization.name_frequency==='opening'&&!opening){const first=String(contactName).trim().split(/\s+/)[0];if(first.length>1){const escaped=first.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');value=value.replace(new RegExp(`(^|[.!?]\\s+)(Olá|Oi|Obrigado(?:a)?|Entendi),?\\s+${escaped}([,!])`,'gi'),'$1$2$3');}}
 value=value.replace(/\bn[aã]o sou (?:um[a]? )?(?:ia|intelig[eê]ncia artificial|rob[oô])\b|(?<!n[aã]o )\bsou (?:um[a]? )?(?:(?:atendente|assistente|profissional) )?(?:humano|humana|pessoa|ser humano)(?: real)?\b/gi,'Sou um assistente de inteligência artificial');
 if(askedIdentity){if(!/intelig[eê]ncia artificial|\bIA\b/i.test(value))value='Sou um assistente de inteligência artificial. '+value;}
 else if(opening&&b.identity==='explicit'&&!/intelig[eê]ncia artificial|\bIA\b/i.test(value))value='Sou um assistente de inteligência artificial. '+value;
 else if(opening&&b.identity!=='explicit')value=value.replace(/(?:Sou|sou) [^.!?\n]{0,80}(?:assistente virtual|inteligência artificial)[^.!?\n]*[.!]?\s*/g,'');
 return value.replace(/[ \t]{2,}/g,' ').trim()||'Como posso ajudar?';
}
export function splitAgentResponse(text,behavior){
 if(behavior.message_splitting!=='split')return [text];const limit={short:300,moderate:700,detailed:1600}[behavior.message_length],chunks=[];let current='';
 for(const paragraph of String(text).split(/\n\s*\n|\n/).filter(Boolean)){for(const sentence of paragraph.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[paragraph]){const part=sentence.trim();if(current&&current.length+part.length+1>limit){chunks.push(current);current='';}if(part.length>limit){for(const word of part.split(/\s+/)){if(current&&current.length+word.length+1>limit){chunks.push(current);current='';}current+=(current?' ':'')+word;}}else current+=(current?' ':'')+part;}if(current){chunks.push(current);current='';}}
 if(current)chunks.push(current);return chunks.length<=6?chunks:[...chunks.slice(0,5),chunks.slice(5).join('\n\n')];
}
export function agentResponseDelay(behavior,seed=''){
 const timing=behavior.response_time;if(timing.mode==='immediate')return 0;if(timing.mode==='fixed')return timing.fixed_seconds*1000;
 let hash=2166136261;for(const char of String(seed))hash=Math.imul(hash^char.charCodeAt(0),16777619);return (timing.min_seconds+(hash>>>0)%((timing.max_seconds-timing.min_seconds)+1))*1000;
}
