# Escopo das atualizações do Atenva

Por instrução do usuário, toda atualização solicitada deve valer para todos os perfis, clientes e acessos do Atenva, incluindo clientes criados no futuro. Restrinja uma alteração a um perfil somente quando o usuário especificar isso explicitamente.

Implemente as melhorias na aplicação compartilhada e publique a versão correspondente. Preserve o isolamento dos dados, permissões e integrações de cada empresa.

## Skills do projeto

- `conectar-meta-whatsapp-atenva`: conexão e diagnóstico de Meta/WhatsApp, com escopo por empresa e BM. Para tarefas desse tipo, leia [.agents/skills/conectar-meta-whatsapp-atenva/SKILL.md](.agents/skills/conectar-meta-whatsapp-atenva/SKILL.md) e use as referências pertinentes. A instalação da skill, por si só, não autoriza executar o onboarding ou alterar integrações.
