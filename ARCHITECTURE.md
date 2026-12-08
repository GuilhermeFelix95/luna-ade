# Luna ADE — Arquitetura e Convenção de Pastas

Este documento define a organização oficial do monorepo e a regra para novos módulos, garantindo escalabilidade sem acumular arquivos soltos.

## 1. Visão Geral do Monorepo (`packages/`)

| Pacote             | Responsabilidade                                                                  |
| ------------------ | --------------------------------------------------------------------------------- |
| `apps/ui`          | Interface Expo / React Native Web (renderer do Desktop e Web).                    |
| `packages/desktop` | Processo principal Electron (janelas, atalhos nativos, updates, IPC, hot-reload). |
| `core/daemon`      | Daemon local de agentes, sessões, agendamentos, terminais e provedores.           |
| `core/cli`         | CLI `luna` para automação e gerenciamento do daemon.                              |
| `core/client`      | Cliente tipado WebSocket/RPC para comunicação com o daemon.                       |
| `core/protocol`    | Schemas Zod, validadores AOT e tipos compartilhados do protocolo.                 |
| `core/highlight`   | Realce de sintaxe e renderização de diffs/código.                                 |
| `core/plugin`      | SDK e contratos internos de extensões/provedores.                                 |
| `plugins/`         | Provedores embutidos (ex.: `antigravity-provider`).                               |

## 2. Organização em `apps/ui/src/`

### Regra de Ouro para Novos Códigos

**Não adicione novos arquivos soltos** na raiz de `src/components/`, `src/hooks/` ou `src/utils/`.

1. **Novas funcionalidades (`src/<domínio>/`):**
   - Agrupe componentes, hooks, modelos e testes dentro da pasta do domínio (como já fazem `schedules/`, `usage/`, `composer/`, `workspace-tabs/`, `provider-settings/`).
   - Estrutura recomendada dentro de um domínio:
     ```text
     src/<dominio>/
       components/     # Componentes específicos do domínio
       hooks/          # Hooks específicos do domínio
       model.ts        # Tipos, estado puro e regras de negócio
       format.ts       # Formatadores específicos
       *.test.ts       # Testes unitários co-localizados
     ```
2. **Rotas e Telas (`src/app/` e `src/screens/`):**
   - `src/app/` contém apenas arquivos de roteamento do Expo Router.
   - `src/screens/` contém apenas telas de nível de página, compondo módulos de domínio.
3. **Design System e Primitivos (`src/components/ui/`):**
   - Apenas componentes genéricos reutilizáveis em todo o app (`Button`, `SelectField`, `DropdownMenu`, `PressHighlight`, `StatusBadge`, `FormField`, etc.).
4. **Estilos e Tokens (`src/styles/`):**
   - Use sempre tokens do tema (`theme.colors`, `theme.spacing`, `theme.fontSize`, `theme.borderRadius`) via `react-native-unistyles`.
5. **Traduções (`src/i18n/`):**
   - Mantenha `en.ts` e `pt-BR.ts` sempre sincronizados (sem fallbacks `en.*` em `pt-BR.ts`).
