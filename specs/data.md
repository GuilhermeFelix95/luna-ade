# Dados e migração

## Preservar

- Projetos, diretórios, workspaces, sessões, histórico, configurações de provedores, autenticação, skills e preferências de tema/idioma.
- Registro de conclusão do onboarding desktop; a remoção das etapas não deve reabrir onboarding já concluído.
- Configurações de notificações nativas do desktop.

## Dados mobile obsoletos

- Tokens Expo e inscrições/subscrições push deixam de ser lidos ou enviados.
- Na primeira inicialização desta versão, apagar o armazenamento privado de tokens Expo e inscrições push do servidor; não reutilizar tokens antigos.
- Remover `relay.enabled` e qualquer configuração exclusiva do serviço Relay. Ao ler uma config antiga, ignorar o campo; a gravação subsequente não deve persistir uma opção sem efeito.

## Orquestração adiada

O novo fluxo de revisão de plano está fora desta etapa. Preservar o estado e armazenamento atuais da orquestração; não introduzir modelo de plano temporário. Fechar ciclo de vida, formato, retenção e migração antes de implementar esse fluxo.

## Integridade

Remover cliente mobile/web não deve apagar workspaces, projetos, agentes ou credenciais. A remoção de Relay deve apagar somente configuração e estado pertencentes ao serviço Relay, sem alterar hosts diretos/SSH.
