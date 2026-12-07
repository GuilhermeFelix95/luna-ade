# Produto e plataformas

## Objetivo

Manter a aplicação Electron Desktop nos sistemas operacionais suportados pelo pacote atual. Não distribuir cliente nativo Android/iOS nem cliente web independente. O renderer Expo Web usado dentro do Electron continua necessário para a aplicação desktop.

## Remover

- Alvos nativos Android e iOS, seus builds, configurações de loja, permissões mobile e dependências exclusivas.
- Cliente web independente, scripts de exportação/deploy web e UI web embutida no daemon quando não for necessária ao Electron.
- Fluxos de telefone: pareamento de dispositivo, leitura de QR, telas de celular e notificações push Expo.
- Serviço Luna Relay e seu transporte, configuração e acesso remoto via Relay. A decisão aceita perder conexão remota por esse serviço.
- Registro, envio, armazenamento e protocolo de tokens/subscrições push mobile.

## Manter

- Electron e o renderer Expo Web compilado para Electron.
- Notificações nativas do desktop.
- Conexões locais, conexões diretas e túneis SSH.
- Daemon local, CLI, workspaces, diretórios, sessões, provedores e plugins.
- Subagentes nativos oferecidos pelos próprios provedores.

## Limites técnicos

`apps/ui` fornece o renderer Expo Web usado pelo Electron. Não remover o pacote, Expo ou `expo export --platform web` usado por `packages/desktop`. Remover alvos nativos e o web standalone.

## Áreas a revisar na implementação

- `apps/ui/app.config.js` e scripts em `apps/ui/package.json`.
- Scripts de raiz, workflows, manifests e documentação de Android/iOS/web.
- `apps/ui/src/devices/**`, scanner/pareamento e `apps/ui/src/push-notifications/**`.
- Serviço/protocolo de push no servidor e protocolo/transporte/pacote do Relay.
- Configuração persistida `relay.enabled` e arquivos antigos de token Expo.
- Testes e fixtures exclusivos de Android, iOS, web standalone, Relay ou push.

Esta lista é um mapa de investigação, não autorização para remover módulos que o Electron ou conexões diretas/SSH ainda usam. Confira os imports e os targets de build antes de apagar cada área.
