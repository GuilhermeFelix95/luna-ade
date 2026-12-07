# Contratos de API

O conector pessoal do Muse e sua proteção contra exposição direta de ambiente são definidos em [muse-connector.md](muse-connector.md).

## Preservar

- APIs/protocolos de sessão de agente, workspaces, diretórios, provedores, instalação, modelos e configurações usados pelo Electron.
- APIs de conexão local, direta e SSH.
- Subagentes de provedor e operações de orquestração já usadas pelos agentes.
- Contratos de notificações do desktop; eles são distintos do push Expo.

## Remover

- Mensagens `register_push_token` e `push.unregister.*`, handlers de preferências push mobile, envio para Expo e armazenamento de inscrições de telefone.
- Endpoints, mensagens, handshake, ingress e transporte do Luna Relay. A perda de acesso remoto por Relay no desktop foi aceita.
- Fluxos de pareamento de telefone e scanning QR.

## Dependência do desktop

O bundle Expo Web para Electron permanece. Não remover schemas, transportes ou dependências apenas por conterem “web” no nome: primeiro confirmar se são usados pelo renderer desktop, por conexões diretas/SSH ou por plugins.

## Contrato pendente: revisão de plano

O mockup introduz planejamento, edição e aprovação antes da execução. O código atual configura ferramentas/skills/CLI e não fornece esse contrato de UI. Antes de implementar, definir mensagens de proposta/edição/aprovação, identidade e versão do plano, início/cancelamento, progresso por etapa, falha, pausa e retomada. Não criar um protocolo ad hoc durante a implementação da tela.
