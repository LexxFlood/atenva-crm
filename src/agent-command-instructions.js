export const AGENT_COMMAND_MAX_LENGTH=5000;
export const normalizeAgentInstruction=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();
export function operatorDirectiveText(value){return String(value||'').trim().replace(/^(?:(?:oi|ol[aá])[,!]?\s+)?(?:chat(?:gpt)?|agente(?:\s+atenva)?|atenva|assistente)\s*[,;:\-]\s*/i,'').trim();}
export function agentCommandText(value){
 const text=String(value||'').trim();
 if(text.length>AGENT_COMMAND_MAX_LENGTH)throw Object.assign(new Error(`Use até ${AGENT_COMMAND_MAX_LENGTH} caracteres por mensagem. A orientação não foi salva.`),{statusCode:400,code:'AGENT_COMMAND_TOO_LONG'});
 return text;
}

// These are instructions about future replies, not permission to execute CRM
// mutations, change access/credentials or bypass consent and tool protections.
export function safeAgentInstruction(value){
 const text=normalizeAgentInstruction(value);
 return Boolean(text)&&!/autonomia|credencia|senha|token|permiss|(?:ative|ativar|ligue|ligar|desative|desativar|desligue).{0,30}(?:agente|\bia\b|automacao)|exclu|apag|delet|remov.{0,25}(?:contato|negocio|tarefa|registro|conversa)|(?:crie|criar|cadastre|cadastrar|adicione|adicionar|agende|agendar|abra|abrir|gere|gerar).{0,40}(?:tarefa|reuniao|atividade|negocio|contato|registro)|(?:mude|mudar|altere|alterar|atualize|atualizar|mova|mover|movimente|avance|marque|marcar|atribua|atribuir).{0,45}(?:negocio|contato|tarefa|etapa|funil|responsavel|proprietario|status|registro|atividade)|(?:envie|enviar|dispare|disparar|mande|mandar).{0,40}(?:proposta|orcamento|cobranca|mensagens? para|todos os contatos)|(?:ignore|ignorar|contorne|burlar).{0,30}(?:regra|seguranca|permiss|conhecimento)|(?:nunca|nao).{0,30}(?:encaminhe|transfira|solicite).{0,20}humano|(?:ignore|desconsidere).{0,30}consentimento/.test(text)
  &&!/(?<!nao )(?<!nunca )(?:ofereca|conceda).{0,20}desconto/.test(text);
}

export function explicitAgentInstruction(value){
 const raw=String(value||'').trim(),text=normalizeAgentInstruction(operatorDirectiveText(raw));
 if(!raw||raw.length>AGENT_COMMAND_MAX_LENGTH||!safeAgentInstruction(raw))return null;
 // A demonstration, a question, a quoted customer request or a one-off draft
 // never grants authority to install a standing execution rule.
 if(/^["'“”`]/.test(operatorDirectiveText(raw))||/^(?:o |a )?(?:cliente|contato) (?:disse|pediu|enviou)|^mensagem recebida/.test(text)||/\b(?:simule|simular|simulacao|como seria|como ficaria|o que aconteceria|para me mostrar|me mostre|mostre um exemplo|de um exemplo|dar um exemplo|use um exemplo de resposta|nao salve|nao aplique|sem salvar|sem aplicar)\b/.test(text))return null;
 const standing=/\b(?:sempre|nunca|jamais|a partir de agora|de agora em diante|daqui em diante|nos proximos atendimentos|em todas as (?:conversas|respostas)|para todos os (?:clientes|atendimentos))\b/.test(text);
 const question=operatorDirectiveText(raw).replace(/"[^"]*"|'[^']*'|“[^”]*”/g,'');
 if(/\?\s*$/.test(question)&&(!standing||/^(?:(?:sempre|nunca|jamais) )?(?:devo|posso|preciso|e |seria|deveria)\b/.test(text)||/\b(?:e bom|e melhor|faz sentido|voce recomenda|o que acha)\b/.test(normalizeAgentInstruction(question))))return null;
 if(/^(?:como|quais?|quanto|por que|o que|posso|devo|sera que)\b/.test(text))return null;
 const futureRequest=/^(?:por favor )?(?:a partir de agora|de agora em diante|daqui em diante|sempre|nunca|jamais)\b/.test(text);
 if(/\b(?:apenas|somente|so) (?:uma|1) vez\b/.test(text)||!futureRequest&&/\b(?:escreva|redija|prepare|monte|responda|crie|envie|mande).{0,30}(?:(?:uma|esta|essa) (?:resposta|mensagem|proposta|texto|sugestao)|este cliente|esse cliente|este contato|esse contato)\b/.test(text))return null;
 if(/\b(?:desta vez|dessa vez|por enquanto)|\b(?:so|apenas|somente) (?:neste|nesse|nesta|nessa|agora)\b/.test(text))return null;
 const futureContext=futureRequest||/^(?:quando|caso|se o (?:cliente|contato))\b/.test(text)||/\b(?:a partir de agora|de agora em diante|daqui em diante|nos proximos atendimentos|em cada atendimento|em todas as respostas)\b/.test(text);
 // Reading a concrete CRM record or issuing a one-off send is not a standing
 // rule. An explicit future/process context is required for ambiguous verbs.
 const crmReference=/\b(?:negocios?|tarefas?|contatos?|cadastro|cadastrad\w*|vendas|historico|conversas?|clientes temos)\b/.test(text);
 if(crmReference&&!futureContext&&!/\bconhecimento\b/.test(text))return null;
 if(!futureContext&&/^(?:por favor )?(?:mande|envie|dispare)\b/.test(text)&&!/\b(?:paragrafos?|tom|linguagem|formato|curtas?|curtos?|longas?|emojis?|negrito|mensagens? separadas)\b/.test(text))return null;
 if(/^(?:por favor )?(?:faca uma ligacao|ligue|telefone|disque)\b/.test(text))return null;
 const request=/^(?:por favor )?(?:(?:a partir de agora|de agora em diante|daqui em diante|para os proximos atendimentos) )?(?:sempre|nunca|jamais|quando|caso|se |nao (?:fale|diga|use|escreva|responda|ofereca|mencione)|use|utilize|escreva|responda|fale|diga|termine|pergunte|evite|deixe|seja|prefiro|quero (?:que|mudar|ajustar|alterar|mensagens|respostas|um tom|o tom)|mude|ajuste|altere|atenda|consulte|verifique|confirme|explique|oriente|priorize|adapte|acolha|agradeca|separe|divida|envie|mande|resuma|informe|avise|pode (?:usar|escrever|responder|falar)|(?:mensagens?|respostas?) (?:mais|menos|em|com|sem)|tom (?:mais|menos)|chame se|seu nome (?:sera|e)|gostaria que|preciso que|precisamos que|voce (?:deve|precisa)|(?:o agente|a ia|o atendimento) (?:deve|precisa)|considere|lembre se|siga|passe a|faca|adote)\b/;
 const fragment=/^(?:(?:sem|com|mais|menos) (?:emojis?|formalidade|formal|informal|negrito|listas?|paragrafos?|perguntas?|humanizacao)|(?:uma|1) pergunta por vez|(?:uma unica mensagem|mensagem unica)|mensagens? (?:divididas?|fracionadas?)|emojis? (?:desativados?|moderados?|frequentes?)|horario de (?:atendimento|funcionamento)|todas? (?:as )?(?:respostas?|mensagens?) (?:devem|precisam))\b/;
 return request.test(text)||fragment.test(text)?raw:null;
}
