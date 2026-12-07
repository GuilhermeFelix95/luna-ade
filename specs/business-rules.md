# Regras de produto

## Workspaces e onboarding

- Diretórios, projetos e workspaces continuam no produto e no fluxo de iniciar uma tarefa.
- Remover somente a etapa de Projetos do onboarding. Não apagar projetos/workspaces nem seu modelo, APIs ou configurações.
- O onboarding não deve desaparecer apenas porque já existe um projeto; sua conclusão continua persistida por cliente.
- O onboarding oferece configuração de provedor, pode ser pulado e termina com “Abrir uma pasta”. Usuários que já concluíram o onboarding abrem a área de trabalho.
- A conclusão do onboarding não depende da existência de projetos ou workspaces.
- Remover do onboarding o setup de ferramentas, skills e CLI. Manter essas capacidades em Configurações.

## Provedores

- Status e ações vêm da configuração e instalação real do provedor; o mockup não define provedores fixos.
- Conectar, configurar, ativar/desativar, ver modelos e tentar novamente continuam usando as operações atuais.
- A falha de um provedor não deve bloquear a grade nem ocultar os demais.

## Orquestração

- Manter a capacidade de orquestração existente e o suporte a subagentes nativos dos provedores.
- O fluxo atual de execução continua nesta etapa. O novo fluxo de plano com revisão e aprovação foi adiado; não alterar o comportamento de execução nem criar protocolo/modelo temporário.
- As regras de paralelismo, isolamento de arquivos, delegação de provedores, recuperação, retomada e cancelamento ainda não estão definidas. Fechar uma spec de API/regras antes de implementar o novo fluxo.
- A configuração de ferramentas, skills e CLI permanece em Configurações, fora do onboarding.

## Plataformas e conexões

- Sem apps nativos mobile, web standalone, push Expo, pairing de telefone ou Luna Relay.
- Perder acesso remoto via Luna Relay é uma consequência aceita.
- Preservar notificações nativas do desktop e conexões locais, diretas e SSH.
