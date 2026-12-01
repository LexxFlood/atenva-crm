const responseSchema={
  type:'object',additionalProperties:false,required:['response','applied_rule_ids','source_ids','business_knowledge_required','business_evidence','analysis','contact_updates'],
  properties:{
    response:{type:'string'},applied_rule_ids:{type:'array',items:{type:'integer'}},source_ids:{type:'array',items:{type:'integer'}},
    business_knowledge_required:{type:'boolean'},business_evidence:{type:'array',items:{type:'object',additionalProperties:false,required:['source_id','excerpt'],properties:{source_id:{type:'integer'},excerpt:{type:'string'}}}},
    analysis:{type:'object',additionalProperties:false,required:['intent','confidence','handoff_reason','summary','stage_id','stage_evidence'],properties:{
      intent:{type:'string',enum:['saudacao','produto','preco','agendamento','duvida_geral','pedido_humano','reclamacao','desconto']},
      confidence:{type:'number'},handoff_reason:{type:['string','null'],enum:['pedido_humano','reclamacao','desconto','baixa_confianca',null]},
      summary:{type:'string'},stage_id:{type:['integer','null']},stage_evidence:{type:'string'}
    }},
    contact_updates:{type:'array',items:{type:'object',additionalProperties:false,required:['field','value','evidence'],properties:{
      field:{type:'string',enum:['name','email','company','segment','location','need','budget','timeframe','decision_role']},
      value:{type:'string'},evidence:{type:'string'}
    }}}
  }
};

export function modelRequestOptions(endpoint,model,{structuredLead=false}={}) {
  const isGroq=new URL(endpoint).hostname==='api.groq.com';
  const configured=Number(process.env.AI_MAX_OUTPUT_TOKENS||1200);
  const maxTokens=Number.isInteger(configured)?Math.min(2000,Math.max(256,configured)):1200;
  if(isGroq && /^openai\/gpt-oss-/.test(model))return {
    max_completion_tokens:maxTokens,reasoning_effort:'low',
    response_format:structuredLead?{type:'json_schema',json_schema:{name:'crm_lead_response',strict:true,schema:responseSchema}}:{type:'json_object'}
  };
  // The verified GPT-5.4 Gateway models support disabling reasoning. Routine
  // structured CRM replies must spend the small output budget on the answer,
  // rather than exhausting it on hidden reasoning and returning empty JSON.
  const gateway=new URL(endpoint).hostname==='ai-gateway.vercel.sh';
  return {max_tokens:maxTokens,...(gateway&&/^openai\/gpt-5\.4(?:-|$)/.test(model)?{reasoning_effort:'none'}:{}),response_format:{type:'json_object'}};
}

const intents = new Set(['saudacao','produto','preco','agendamento','duvida_geral','pedido_humano','reclamacao','desconto']);
const handoffReasons = new Set(['pedido_humano','reclamacao','desconto','baixa_confianca']);
const profileFields = new Set(['name','email','company','segment','location','need','budget','timeframe','decision_role']);

export function validateLeadResponse(value) {
  const invalid = () => { throw new Error('A IA retornou uma resposta inválida.'); };
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.response !== 'string'
    || !value.response.trim() || value.response.length > 6_000) invalid();
  if (value.analysis != null) {
    const analysis = value.analysis;
    if (typeof analysis !== 'object' || Array.isArray(analysis) || !intents.has(analysis.intent)
      || typeof analysis.confidence !== 'number' || !Number.isFinite(analysis.confidence)
      || analysis.confidence < 0 || analysis.confidence > 1
      || (analysis.handoff_reason != null && !handoffReasons.has(analysis.handoff_reason))
      || (analysis.stage_id != null && (!Number.isSafeInteger(analysis.stage_id) || analysis.stage_id <= 0))
      || (analysis.summary != null && (typeof analysis.summary !== 'string' || analysis.summary.length > 2_000))
      || (analysis.stage_evidence != null && typeof analysis.stage_evidence !== 'string')) invalid();
  }
  if (value.contact_updates != null && (!Array.isArray(value.contact_updates) || value.contact_updates.length > 20)) invalid();
  const contactUpdates = (value.contact_updates || []).filter(item => item && profileFields.has(item.field)
    && typeof item.value === 'string' && item.value.length <= 2_000
    && typeof item.evidence === 'string' && item.evidence.length <= 4_000);
  return { ...value, response: value.response.trim(), contact_updates: contactUpdates };
}
