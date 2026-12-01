export const missingBusinessKnowledge = 'Ainda não tenho informações confirmadas para responder. Qual serviço ou detalhe você gostaria de confirmar?';

export const businessKnowledgeInstructions = `Use business_knowledge_required=true ao responder ou redigir detalhes comerciais deste canal, como descrição do serviço, benefícios, preços, condições ou integrações. Isso vale também para perguntas indiretas ou incompletas cujo contexto seja comercial. Confirme esses detalhes exclusivamente em trechos pertinentes das fontes cadastradas deste canal, com learned=false. Objetivo do agente, títulos, histórico, exemplos, padrões aprendidos e suposições não são evidência comercial. Para uma resposta comercial, business_evidence deve conter até dois objetos {"source_id":123,"excerpt":"trecho literal e completo da fonte, adequado para mostrar ao cliente"}. Escolha somente trechos que respondam à pergunta, sem expor anotações internas ou dados privados. O servidor usará os trechos em lugar da resposta livre. Se as fontes não confirmarem o que foi perguntado, use business_knowledge_required=true e business_evidence=[]. Para saudações, esclarecimentos operacionais ou consultas comuns ao CRM que não afirmam detalhes comerciais, use business_knowledge_required=false e business_evidence=[].`;

export function asksAboutBusinessOffer(text) {
  const normalized = String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return /\b(?:quanto (?:custa|fica)|qual (?:e )?o (?:preco|valor)|o que voces (?:fazem|oferecem|vendem|entregam)|como voces (?:trabalham|atendem)|voces (?:trabalham com|oferecem|vendem|fazem))\b/.test(normalized)
    || (/\b(?:como|quais?|quanto|saber|entender|conhec\w*|explica\w*|descrev\w*|detalh\w*|informac\w*)\b/.test(normalized)
      && /\b(?:servicos?|produtos?|solucao|solucoes|planos?|pacotes?|precos?|mensalidades?|beneficios?|funcionalidades?|integracao|integracoes)\b/.test(normalized));
}

export function verifiedBusinessReply(parsed, documents, required) {
  if (!required && parsed.business_knowledge_required !== true) return null;

  const excerpts = new Set();
  const sourceIds = new Set();
  const evidence = Array.isArray(parsed.business_evidence) ? parsed.business_evidence.slice(0, 2) : [];
  for (const item of evidence) {
    if (!Number.isSafeInteger(item?.source_id) || typeof item.excerpt !== 'string') continue;
    const excerpt = item.excerpt.trim().replace(/\s+/g, ' ');
    if (excerpt.length < 3 || excerpt.length > 600) continue;
    const document = documents.find(source => source.id === item.source_id && !source.learned);
    if (!document || !String(document.content ?? '').replace(/\s+/g, ' ').includes(excerpt)) continue;
    excerpts.add(excerpt);
    sourceIds.add(document.id);
  }

  return { text: [...excerpts].join('\n\n') || missingBusinessKnowledge, sourceIds: [...sourceIds] };
}
