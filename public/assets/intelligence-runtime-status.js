const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const intelligenceRuntimeFeatures=['conversation_summary','channel_attribution','automatic_advancement','qualification'];
const statuses=['disabled','idle','pending','running','completed','failed','unavailable'];
const reasons={
 disabled:'Esta função está desativada na configuração.',
 provider_unavailable:'O serviço de IA está indisponível. Verifique a configuração do serviço e atualize o status.',
 no_sources:'Cadastre ou ative ao menos um Canal de Origem para permitir a categorização.',
 no_history:'Ainda não há mensagens suficientes para realizar a análise.',
 no_evidence:'A análise não encontrou evidências suficientes para fazer uma alteração.',
 low_confidence:'A análise não encontrou certeza suficiente para alterar a origem.',
 protected_source:'A origem existente foi preservada porque foi definida manualmente ou comprovada pelo rastreamento.',
 not_configured:'Conclua a configuração desta função para permitir a execução.',
 no_rules:'Configure uma regra válida e as etapas de destino do funil.',
 no_eligible_rules:'Configure uma regra válida entre etapas disponíveis do funil.',
 workflow_disabled:'Ative o fluxo do funil para permitir o avanço automático.',
 workflow_required:'O avanço automático precisa de um fluxo ativo e de regras válidas no funil.',
 context_analysis_disabled:'Ative a análise de contexto no funil para executar esta função.',
 auto_move_disabled:'O avanço automático está desativado. A pontuação continua sendo calculada pelas regras.',
 analysis_failed:'A análise não foi concluída. Verifique a configuração e atualize o status.',
 invalid_evidence:'A análise foi descartada porque as evidências não puderam ser confirmadas.',
 qualification_policy_blocked:'O avanço automático foi bloqueado pelas regras vigentes do funil.',
 qualification_paused:'O avanço automático está pausado pelas condições de atendimento do negócio.',
 qualification_stale:'Uma avaliação anterior ficou desatualizada após mudanças no negócio e precisa ser atualizada.',
 executor_unavailable:'O processamento do avanço automático está indisponível. Verifique a configuração e atualize o status.',
 failed:'A última execução falhou. Confira a configuração e atualize o status antes de tentar novamente.'
};
const reasonAliases={SUMMARY_MODEL_UNAVAILABLE:'provider_unavailable',SUMMARY_PROCESSING_FAILED:'failed',WORKFLOW_CONTEXT_INVALID_EVIDENCE:'invalid_evidence'};
const timestamp=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[zZ]|[+-]\d{2}:?\d{2})?$/.test(value))return null;
 const text=/[zZ]|[+-]\d{2}:?\d{2}$/.test(value)?value:value.replace(' ','T')+'Z',instant=Date.parse(text);return Number.isFinite(instant)?new Date(instant).toISOString():null;
};
export function readIntelligenceRuntimeMetadata(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const reason=Object.hasOwn(reasonAliases,value.reason)?reasonAliases[value.reason]:value.reason;
 const result={status:statuses.includes(value.status)?value.status:'unknown',reason:Object.hasOwn(reasons,reason)?reason:null};
 for(const key of ['pending_count','running_count','failed_count','blocked_count','suggested_count','enabled_pipelines','configured_pipelines'])result[key]=Number.isSafeInteger(value[key])&&value[key]>=0?value[key]:null;
 for(const key of ['last_completed_at','last_failed_at','last_evaluated_at','next_retry_at','last_applied_at'])result[key]=timestamp(value[key]);
 if(typeof value.auto_move_enabled==='boolean')result.auto_move_enabled=value.auto_move_enabled;if(typeof value.enabled==='boolean')result.enabled=value.enabled;
 return result;
}
export function readIntelligenceRuntime(value){
 const source=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 return Object.fromEntries(intelligenceRuntimeFeatures.map(key=>[key,readIntelligenceRuntimeMetadata(source[key])]));
}
const descriptions={
 disabled:['Desativada','Esta função está desativada na configuração.','muted'],
 idle:['Pronta','Nenhuma análise está aguardando processamento no momento.','ready'],
 pending:['Na fila','Há análises aguardando processamento.','pending'],
 running:['Em andamento','Há análises em processamento.','pending'],
 completed:['Análise concluída','A análise foi concluída. Alterações dependem das evidências e das regras configuradas.','ready'],
 failed:['Falha na execução','A análise não foi concluída. Verifique a configuração e atualize o status.','failed'],
 unavailable:['Indisponível','Não é possível executar esta função no momento. Verifique a configuração.','unavailable'],
 unknown:['Execução não verificada','Atualize o status para consultar a disponibilidade e o processamento desta função.','muted']
};
export function intelligenceRuntimePresentation(value,{enabled,feature}={}){
 const metadata=readIntelligenceRuntimeMetadata(value),status=metadata?.status|| (enabled===false?'disabled':'unknown'),[label,description,tone]=descriptions[status]||descriptions.unknown;
 if(status==='idle'&&['not_configured','no_rules','no_eligible_rules'].includes(metadata?.reason))return {metadata,status,label:'Configuração pendente',description:reasons[metadata.reason],tone:'pending'};
 if(status==='idle'&&metadata?.reason==='no_history')return {metadata,status,label:'Aguardando conversas',description:reasons.no_history,tone:'pending'};
 return {metadata,status,label:feature==='qualification'&&status==='unavailable'&&metadata?.auto_move_enabled?'Avanço indisponível':label,description:reasons[metadata?.reason]||description,tone};
}
const dates=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
export function intelligenceRuntimeMarkup(value,{enabled,feature,refresh=true}={}){
 const state=intelligenceRuntimePresentation(value,{enabled,feature}),metadata=state.metadata;
 const counts=[['pending_count','Na fila'],['running_count','Em andamento'],['failed_count','Com falha'],['blocked_count','Bloqueadas'],['suggested_count','Sugestões'],['enabled_pipelines','Funis com análise ativa'],['configured_pipelines','Funis com regras']].filter(([key])=>metadata?.[key]>0);
 const observed=[['last_completed_at','Última análise concluída'],['last_failed_at','Última falha'],['last_evaluated_at','Última atualização da qualificação'],['next_retry_at','Nova tentativa a partir de'],['last_applied_at','Último avanço aplicado']].filter(([key])=>metadata?.[key]);
 return `<section class="intelligence-runtime-panel" data-runtime-state="${state.status}" aria-label="Estado de execução"><header><strong class="intelligence-runtime-badge is-${state.tone}">${escape(state.label)}</strong>${refresh?'<button type="button" class="ghost-button" data-refresh-intelligence-runtime>Atualizar status</button>':''}</header><p>${escape(state.description)}</p>${typeof metadata?.auto_move_enabled==='boolean'?`<p class="intelligence-runtime-scope">Avanço pelas regras de qualificação: ${metadata.auto_move_enabled?'ativado':'desativado'}. O cálculo da pontuação usa os critérios da organização.</p>`:''}${counts.length?`<dl class="intelligence-runtime-counts">${counts.map(([key,label])=>`<div><dt>${label}</dt><dd>${metadata[key].toLocaleString('pt-BR')}</dd></div>`).join('')}</dl>`:''}${observed.length?`<dl class="intelligence-runtime-dates">${observed.map(([key,label])=>`<div><dt>${label}</dt><dd><time datetime="${metadata[key]}">${dates.format(new Date(metadata[key]))}</time></dd></div>`).join('')}</dl>`:''}</section>`;
}
