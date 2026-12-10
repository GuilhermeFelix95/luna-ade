# Provedores padrão

Uma instalação nova do Luna lista os provedores mais usados sem o usuário precisar adicioná-los.

## Lista

Embutidos, sempre presentes: Claude, Codex, OpenCode, Copilot, Muse Code, Muse Web, Pi, Oh My Pi e Antigravity.

Vêm ativos no `config.json` criado em uma instalação nova, mesmo sem a CLI instalada:

| Provedor  | Entrada no config                            |
| --------- | -------------------------------------------- |
| Hermes    | `{ "enabled": true }` (provedor embutido)    |
| Devin CLI | `extends: "acp"`, comando `devin acp`        |
| Grok      | `extends: "acp"`, comando `grok agent stdio` |

Sem a CLI, cada um aparece como "Não instalado", com o guia de instalação do catálogo.

## Regras

- Só vale quando o `config.json` não existe. Um config existente nunca é alterado, para não sobrescrever escolhas do usuário. Quem já usa o Luna adiciona os três em "Adicionar provedor".
- Os comandos de Devin e Grok repetem os do catálogo da interface (`apps/ui/src/data/acp-provider-catalog.ts`). Os dois lugares devem mudar juntos.
- Não existe limite de provedores no código.

## Testes

- Config criado em um home vazio contém os três provedores.
- Config existente sem esses provedores continua sem eles.
