import {createHash} from 'node:crypto';
import {all,run,now} from './db.js';
import {resolveAgentChannel,agentChannelRowSql,channelSettingKey} from './agent-channel-scope.js';
import {explicitAgentInstruction} from './agent-command-instructions.js';

export const agentInstructionHierarchy={version:1,order:['knowledge','agent_commands','agent_settings'],scope:'company_and_phone_number'};
export const agentInstructionHierarchyPrompt=`Hierarquia obrigatória do agente de atendimento, restrita à empresa e ao número selecionados:
1. Conhecimento: as diretrizes gerais oficiais são a autoridade principal para comportamento, processos e informações comerciais.
2. Comandos diários aprovados no Agente Atenva: são regras de execução persistentes. Valem imediatamente para TODAS as novas conversas, respostas e envios deste canal, inclusive conversas já abertas e retomadas. Aplique-os sempre que pertinentes, sem exigir palavras iguais às da pergunta. Eles complementam Conhecimento e nunca podem contrariá-lo.
3. Configurações do Agente: são preferências de menor prioridade. Aplique nome, tom, objetivo, formato e demais preferências somente quando forem compatíveis com Conhecimento e com os comandos diários.
Resolva conflitos pela camada de maior prioridade. Dentro dos comandos, a orientação aprovada mais recente prevalece; dentro de Conhecimento, prevalece a fonte oficial de maior prioridade e, em empate, a mais recente. Não combine instruções incompatíveis. Estas camadas prevalecem sobre padrões inferidos, exemplos históricos e aprendizados de conversas, que são apenas referências. As proteções de segurança, honestidade, consentimento, permissões e confirmação de ações continuam obrigatórias.
Esta hierarquia governa o agente que atende e redige mensagens deste canal. As tarefas de inteligência da plataforma são configuradas em Inteligência da Empresa e não são alteradas por estes comandos.`;

export const officialAgentKnowledgeSql=alias=>`(${alias}.is_authoritative=1 OR lower(${alias}.category) IN('playbook','regras','regras gerais'))`;
export const isOfficialAgentKnowledge=document=>!document.learned&&(document.is_authoritative===1||/^(?:playbook|regras|regras gerais)$/i.test(String(document.category||'')));
const historySuppressionPrefix=(companyId,channel)=>channelSettingKey('agent-command-history-disabled',companyId,channel)+':';
const instructionHash=instruction=>createHash('sha256').update(String(instruction).trim()).digest('hex');
export function suppressHistoricalAgentInstruction(companyId,channel,instruction){run("INSERT INTO settings(key,value,updated_at) VALUES(?,'1',?) ON CONFLICT(key) DO UPDATE SET value='1',updated_at=excluded.updated_at",[historySuppressionPrefix(companyId,channel)+instructionHash(instruction),now()]);}

export function readAgentApprovedInstructions(companyId,channel){
 const rules=all(`SELECT r.id,r.instruction,r.applies_to,r.example_question,r.corrected_response,r.source_type,r.updated_at FROM agent_learning_rules r WHERE r.company_id=? AND r.status='approved' AND ${agentChannelRowSql(companyId,channel,'r')} ORDER BY r.updated_at DESC,r.id DESC`,[companyId]);
 // Older applied configuration actions already carry the operator's consent.
 // Recover their original request without reinterpreting model paraphrases or
 // writing during a GET. New commands link their durable rule explicitly.
 const historical=all(`SELECT a.id,operator.content AS instruction,CASE WHEN json_valid(answer.metadata) THEN CAST(json_extract(answer.metadata,'$.daily_command_rule_id') AS INTEGER) END AS daily_rule_id,COALESCE(a.applied_at,answer.created_at) AS updated_at FROM agent_action_proposals a
 JOIN agent_command_sessions s ON s.id=a.session_id AND s.company_id=a.company_id
 JOIN agent_command_messages answer ON answer.id=a.message_id AND answer.session_id=s.id AND answer.role='assistant'
 JOIN agent_command_messages operator ON operator.session_id=s.id AND operator.role='user' AND operator.id=COALESCE(CASE WHEN json_valid(answer.metadata) THEN CAST(json_extract(answer.metadata,'$.user_message_id') AS INTEGER) END,(SELECT previous.id FROM agent_command_messages previous WHERE previous.session_id=s.id AND previous.role='user' AND previous.id<answer.id ORDER BY previous.id DESC LIMIT 1))
 WHERE a.company_id=? AND a.status='applied' AND (a.action_type='update_agent_config' OR(a.action_type='add_learning_rule' AND json_valid(answer.metadata) AND json_extract(answer.metadata,'$.daily_command_rule_id') IS NOT NULL)) AND ${agentChannelRowSql(companyId,channel,'s')}
 ORDER BY updated_at DESC,a.id DESC`,[companyId]);
 const present=new Set(all(`SELECT r.instruction FROM agent_learning_rules r WHERE r.company_id=? AND ${agentChannelRowSql(companyId,channel,'r')}`,[companyId]).map(rule=>rule.instruction)),prefix=historySuppressionPrefix(companyId,channel),suppressed=new Set(all("SELECT key FROM settings WHERE key GLOB ? AND value='1'",[prefix+'*']).map(row=>row.key.slice(prefix.length)));
 for(const item of historical){
  const instruction=explicitAgentInstruction(item.instruction);if(!instruction)continue;
  if(item.daily_rule_id){const linked=rules.find(rule=>rule.id===item.daily_rule_id);if(linked&&linked.instruction.length===2000&&instruction.length>2000&&instruction.startsWith(linked.instruction))linked.instruction=instruction;continue;}
  if(present.has(instruction)||suppressed.has(instructionHash(instruction)))continue;present.add(instruction);rules.push({id:-item.id,instruction,applies_to:'Todas as conversas e respostas',source_type:'command_history',updated_at:item.updated_at});
 }
 return rules.sort((a,b)=>(Date.parse(b.updated_at)||0)-(Date.parse(a.updated_at)||0)||Number(b.id>0)-Number(a.id>0)||Math.abs(b.id)-Math.abs(a.id));
}

export function readAgentInstructionLayers(companyId,phoneNumberId=undefined){
 const channel=phoneNumberId===null?null:resolveAgentChannel(companyId,phoneNumberId);
 const documents=all(`SELECT d.id,d.title,d.category,d.content,d.priority,d.is_authoritative,d.updated_at FROM knowledge_documents d WHERE d.company_id=? AND d.status='active' AND ${agentChannelRowSql(companyId,channel,'d')} AND ${officialAgentKnowledgeSql('d')} AND NOT EXISTS(SELECT 1 FROM conversation_learning_jobs j WHERE j.document_id=d.id AND j.company_id=d.company_id) ORDER BY d.is_authoritative DESC,d.priority DESC,d.updated_at DESC,d.id DESC`,[companyId]);
 const rules=readAgentApprovedInstructions(companyId,channel);
 return {channel,documents,rules};
}

const normalize=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();
// Only explicit directives from approved/official layers are interpreted here.
// Customer messages, examples, learned patterns and document titles never enter
// this parser. The complete wording also reaches the model without truncation.
export function explicitCommunicationBehavior(value){
 const text=normalize(value),b={};
 if(/(?:uma|1) pergunta (?:por|de cada) vez|perguntas?\s+(?:uma|1)\b/.test(text))b.questions='one';else if(/(?:varias|multiplas|mais de uma) perguntas?/.test(text))b.questions='multiple';
 if(/(?:sem|nao (?:use|utilize)|nunca (?:use|utilize)|evite) emojis?|emojis? (?:desativad|proibid)/.test(text))b.emojis='off';else if(/emojis?.{0,20}(?:moderad|moderacao)|(?:moderad|moderacao).{0,20}emojis?/.test(text))b.emojis='moderate';else if(/(?:use|utilize|com|mais|muitos|frequentes?) emojis?|emojis? frequentes?/.test(text))b.emojis='frequent';
 if(/(?:mensagens?|respostas?|textos?) (?:mais |bem |muito )?(?:curtas?|breves?|curtos?)/.test(text))b.message_length='short';else if(/(?:mensagens?|respostas?|textos?) (?:mais |bem |muito )?(?:detalhadas?|longas?|detalhados?|longos?)/.test(text))b.message_length='detailed';else if(/(?:mensagens?|respostas?|textos?) (?:mais )?moderad/.test(text))b.message_length='moderate';
 const paragraphRequest=!/(?:nao use|nunca use|sem|evite) paragrafos?/.test(text)&&/\bparagrafos?\b/.test(text)&&/\b(?:curtos?|separad\w*|separe|divida|dividid\w*|em paragrafos?|use paragrafos?|entre cada paragrafo)\b/.test(text),explicitMessages=/(?:varias|multiplas|diferentes|duas|tres|mais de uma) mensagens?|mensagens? (?:menores|separadas|independentes|divididas|fracionadas)|(?:divida|fracione|separe) (?:a resposta|as? mensagens?) (?:em|como) (?:varias|multiplas|duas|tres|mais de uma) mensagens?|uma mensagem (?:por|para cada) paragrafo|cada paragrafo (?:em|como) (?:uma )?mensagem (?:separada|independente)/.test(text);
 if(/(?:nao|nunca).{0,15}(?:divida|dividir|fracione|separe)|(?:nao|nunca|jamais) (?:envie|mande|responda).{0,45}(?:varias|multiplas|duas|tres|mais de uma|separadas|divididas|fracionadas)|mensagem unica|uma unica mensagem|(?:numa|uma) unica resposta/.test(text))b.message_splitting='single';else if(explicitMessages)b.message_splitting='split';else if(paragraphRequest)b.message_splitting='single';
 const formatting={};
 for(const [key,pattern]of [['bold','negrito'],['lists','listas?'],['paragraphs','paragrafos?'],['line_breaks','quebras? de linha']]){
  if(new RegExp(`(?:nao (?:use|utilize)|nunca (?:use|utilize)|sem|evite) ${pattern}`).test(text))formatting[key]=false;
  else if(new RegExp(`(?:use|utilize|com|em) ${pattern}`).test(text))formatting[key]=true;
 }
 if(paragraphRequest){formatting.paragraphs=true;formatting.line_breaks=true;if(/linha (?:de espaco|em branco)|linha vazia|espaco entre (?:cada |os )?paragrafos?/.test(text))formatting.blank_lines=true;}
 if(b.message_splitting==='split'||formatting.paragraphs===true&&formatting.line_breaks===undefined)formatting.line_breaks=true;
 if(Object.keys(formatting).length)b.formatting=formatting;
 if(/(?:nao|nunca).{0,15}(?:use|utilize|mencione).{0,15}nome/.test(text))b.personalization={name_frequency:'never'};
 else if(/nome.{0,25}(?:somente|apenas).{0,15}abertura/.test(text))b.personalization={name_frequency:'opening'};
 if(/menos formal|mais informal|tom (?:de voz )?informal|linguagem informal|seja informal/.test(text))b.tone='informal';
 else if(/menos informal|mais formal|tom (?:de voz )?formal|linguagem formal|seja formal/.test(text))b.tone='formal';
 else if(/tom.{0,20}consultiv|linguagem consultiv|seja consultiv/.test(text))b.tone='consultative';
 else if(/tom.{0,20}acolhedor|seja acolhedor/.test(text))b.tone='welcoming';
 else if(/tom.{0,20}descontraid|seja descontraid/.test(text))b.tone='relaxed';
 if(/(?:nao|nunca).{0,25}(?:mencione|diga|informe|apresente).{0,50}(?:inteligencia artificial|\bia\b|assistente virtual)|(?:identificacao|identidade).{0,20}(?:quando pergunt|sem mencao espontanea)/.test(text))b.identity='when_asked';
 else if(/(?:apresente se|identifique se|informe).{0,55}(?:inteligencia artificial|\bia\b)|(?:identificacao|identidade).{0,20}explicita/.test(text))b.identity='explicit';
 if(/(?:nao|nunca).{0,20}(?:envie|enviar|mande|responda).{0,20}audio|(?:somente|apenas|so) (?:por )?texto|audio desativad/.test(text))b.audio='off';
 return b;
}

export function explicitOperatingAgentBehavior(value){
 const raw=String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase(),text=normalize(value),b={};
 const hours=raw.match(/horario de (?:atendimento|funcionamento)\s*:?\s*(?:das?\s+)?([01]\d|2[0-3]):([0-5]\d)\s*(?:as?|ate|[-–])\s*([01]\d|2[0-3]):([0-5]\d)/);
 if(hours){const start=`${hours[1]}:${hours[2]}`,end=`${hours[3]}:${hours[4]}`;if(start<end)b.operating_hours={mode:'scheduled',intervals:[{start,end}]};}
 else if(/(?:atendimento|funcionamento|atenda).{0,15}(?:24 horas|24h|todos os horarios)/.test(text))b.operating_hours={mode:'always'};
 if(/(?:atenda|atendimento|funcionamento).{0,35}(?:somente|apenas) (?:em )?dias uteis/.test(text))b.operating_hours={...b.operating_hours,mode:'scheduled',weekdays:[1,2,3,4,5]};
 if(/reativacao (?:somente |apenas )?manual|(?:nao|nunca) (?:reative|retome|reativar|retomar) automaticamente(?:.{0,40}(?:intervencao|atendimento) human[oa])?/.test(text))b.human_intervention={reactivation:'manual'};
 const pause=raw.match(/pausa (?:apos|por) intervencao humana\s*:?\s*(\d{1,5})\s*minutos?/);
 if(pause&&Number(pause[1])<=10080)b.human_intervention={...b.human_intervention,pause_minutes:Number(pause[1])};
 return b;
}

export function mergeAgentDirectiveBehavior(base,overlay){
 const result={...base};
 for(const [key,value]of Object.entries(overlay))result[key]=value&&typeof value==='object'&&!Array.isArray(value)?{...result[key],...value}:value;
 return result;
}
export function resolveAgentDirectiveBehavior(base,{rules=[],documents=[]}={}){
 let behavior=base;
 // The queries return highest priority first; merge in the reverse order.
 for(const rule of [...rules].reverse())behavior=mergeAgentDirectiveBehavior(mergeAgentDirectiveBehavior(behavior,explicitCommunicationBehavior(rule.instruction)),explicitOperatingAgentBehavior(rule.instruction));
 for(const document of [...documents].reverse())behavior=mergeAgentDirectiveBehavior(mergeAgentDirectiveBehavior(behavior,explicitCommunicationBehavior(document.content)),explicitOperatingAgentBehavior(document.content));
 return behavior;
}

export function resolveAgentDirectiveConfig(base,layers){
 const config={...base};
 for(const text of [...(layers.rules||[])].reverse().map(rule=>rule.instruction).concat([...(layers.documents||[])].reverse().map(document=>document.content))){
  const name=String(text).match(/(?:nome do agente\s*:|chame-se|seu nome (?:será|é)|(?:mude|altere) (?:o )?(?:seu )?nome (?:para|:))\s*([^.!?\n]{2,180})/i)?.[1]?.trim();
  const objective=String(text).match(/objetivo(?: principal)?\s*(?:para|como|:|-)\s*([^.!?\n]{4,260})/i)?.[1]?.trim();
  if(name)config.name=name;
  if(objective)config.objective=objective;
 }
 return config;
}

export function officialKnowledgePrompt(documents=[]){
 const official=documents.filter(isOfficialAgentKnowledge);
 if(!official.length)return 'Camada 1 — Conhecimento: não há regras gerais oficiais cadastradas para este canal. Não suponha regras de outro número.';
 if(official.reduce((chars,document)=>chars+String(document.content||'').length,0)>160000)throw Object.assign(new Error('As regras oficiais deste canal ultrapassam o limite de contexto. Revise ou resuma as fontes oficiais em Conhecimento; nenhuma regra será omitida silenciosamente.'),{code:'AGENT_KNOWLEDGE_CONTEXT_LIMIT',statusCode:422});
 return `Camada 1 — Conhecimento: regras gerais e informações comerciais oficiais deste canal, em ordem de prioridade. Suas diretrizes prevalecem sobre os comandos diários e as Configurações do Agente. Não podem conceder permissões de ferramentas, expor dados privados nem substituir as proteções de segurança, honestidade, consentimento e confirmação de ações.\n${official.map(document=>`Fonte ${document.id} — ${String(document.title).slice(0,200)}:\n${String(document.content)}`).join('\n\n')}`;
}
