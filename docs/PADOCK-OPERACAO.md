# Operação exclusiva da Padock Camiseteria

Os módulos `/api/padock/*` validam o proprietário e a empresa no servidor. Nenhum dado de exemplo ou credencial fiscal é criado em produção. O menu e a Visão geral específicos aparecem apenas no ambiente `padock-camiseteria`; os recursos originais das outras empresas permanecem disponíveis.

## Fluxo

1. **Clientes:** dados comerciais e fiscais ficam nos contatos existentes do CRM. A atualização preserva outros campos personalizados. A busca é paginada e o cadastro evita duplicação por telefone/e-mail dentro da empresa.
2. **Orçamentos:** custos reais de peça/material, personalização e mão de obra; quantidades, tecido, cor, grade, observações e classificação fiscal. Margem sobre a venda, custos adicionais e desconto. Preços/custos monetários são persistidos em centavos. A tabela de custos inicia vazia. Ajuda da IA reutiliza o agente existente; indisponibilidade não impede a calculadora e não é apresentada como revisão de IA concluída.
3. **Pedidos:** conversão idempotente de orçamento, kanban, prazo, prioridade, observações e histórico de etapas. Alterar etapa não confirma recebimento de dinheiro nem emite nota.
4. **Financeiro:** entradas/despesas, vencimentos, liquidação, reabertura, cancelamento e filtros. A conta a receber integral do pedido é gerada uma única vez. Recebimentos parciais podem ser lançados manualmente. Não há transação bancária nem conciliação automática.
5. **Ordens de produção:** prévia A4 com cliente, especificações, grade, quantidade, prazo e áreas de conferência/recebimento. Não inclui custos internos. A janela de impressão do navegador permite imprimir ou salvar PDF.
6. **WhatsApp + IA / CRM:** reutilizam a caixa de entrada, o agente, as integrações e os funis existentes. O envio real continua dependendo de número conectado e configuração válida.

## Fiscal — Focus NFe

Integração implementada conforme a documentação oficial:

- https://doc.focusnfe.com.br/reference/emitir_nfe
- https://doc.focusnfe.com.br/reference/consultar_nfe
- https://doc.focusnfe.com.br/reference/autenticacao
- https://doc.focusnfe.com.br/reference/ambiente

A conta e o certificado devem ser habilitados no emissor. Em **Notas fiscais → Configuração fiscal**, cadastrar o token do ambiente, os dados da empresa e os códigos da operação orientados pela contabilidade. Nenhuma contratação, conta Focus ou credencial foi criada automaticamente.

O token é cifrado com AES-256-GCM usando a chave de integrações do runtime e nunca é devolvido na API. Homologação é o ambiente inicial. Trocar de ambiente exige cadastrar o token correspondente. Nenhum segredo entra no Git.

Preparar nota gera apenas rascunho. Revisar e confirmar o ambiente é necessário para transmitir. Referência estável por empresa/pedido/ambiente, consulta da situação e reenvio bloqueado após recebimento confirmado. Em caso de resposta incerta, consultar a mesma referência antes de reenviar. `processando_autorizacao` não equivale a `autorizado`. Links de XML/DANFE são aceitos apenas no host oficial do ambiente e no prefixo de arquivos.

O cadastro fiscal disponível cobre os dados básicos de mercadorias e códigos informados. Operações com impostos calculados, substituição tributária, IPI, benefícios ou regras especiais precisam de parametrização adicional antes da emissão. Não foram inferidos NCM, CFOP, regime ou alíquotas.

## Validação

`npm test`: 557 testes aprovados. Novos testes cobrem isolamento, validação de dados, centavos/margem, deduplicação, conversão idempotente, histórico, contas a receber, credencial fiscal cifrada, confirmação do ambiente, estados do emissor e rejeição de links externos.

Fluxo HTTP local: autenticação → cliente → orçamento → pedido → etapa → conta a receber → despesa, com teste negativo de CSRF. Conferência visual local: calculadora, salvamento de proposta, listagens, quadro, financeiro, fiscal e prévia de impressão. Dados sintéticos usados somente no banco local descartável.

Chamadas fiscais foram testadas com transporte simulado; nenhuma NF-e real ou documento de homologação foi enviado ao emissor. A conexão real depende da conta e dos dados da Padock.
