# Seletor de branch no composer

Status: aguardando aprovação do mockup. Mockup: [composer-branch-switcher](mockups/composer-branch-switcher.html).
Escopo: desktop e web, layout não compacto. Validar primeiro no Windows desktop. Mobile e layout compacto ficam fora.

## O que muda

O `BranchSwitcher` (`apps/ui/src/components/branch-switcher.tsx`) hoje só existe na toolbar do painel Changes (`apps/ui/src/git/diff-pane.tsx:659`). Ele passa a aparecer também na toolbar do composer, logo à direita do `WorkspaceFolderControl` (`apps/ui/src/composer/index.tsx:2457`). O do painel Changes continua.

Trocar de branch muda o checkout do workspace atual (`git switch`). Não cria worktree.

## Visibilidade

Aparece só quando `!isFullscreen && !isCompactLayout`, `cwd` preenchido e o workspace é um checkout git com branch atual. Fora disso o componente retorna `null` (comportamento atual do `BranchSwitcher`).

## Reuso e o que já existe

| Item                                                         | Estado          |
| ------------------------------------------------------------ | --------------- |
| Gatilho com nome da branch, busca, lista local               | existe          |
| `checkout_switch_branch_request`                             | existe          |
| Stash e restauração ao trocar (`use-branch-switcher.ts:124`) | existe, mantido |
| Seção de branches remotas                                    | novo            |
| Criar branch nova                                            | novo            |
| Aviso de agente ativo                                        | novo            |

O composer precisa receber `workspaceId`, nome da branch e `isGitCheckout` do estado de checkout (`checkout_status_request`). `workspaceId` já chega ao composer (`composer/index.tsx:926`).

## Componentes

- Gatilho: `ToolbarLabelSelectTrigger` com ícone `GitBranch` e o nome da branch. Truncado com reticências, tooltip com o nome completo.
- Popover: `Combobox` pesquisável, `desktopPlacement="bottom-start"`, largura mínima 280.
- Seções: "Locais" e "Remotas". "Remotas" só aparece se houver itens.
- Rodapé fixo: "+ Nova branch…".
- Nova branch: campo de nome no próprio popover, base é a branch atual. Validação com `validate_branch_request`.

## Fluxos

1. **Trocar para branch local:** `switchBranch`. Sucesso: invalida queries de checkout e oferece restaurar stash da branch de destino, se existir.
2. **Trocar para remota:** cria a branch local de tracking a partir da remota e troca. Sem `git fetch` automático: a lista vem do que já está no repositório local.
3. **Nova branch:** valida o nome, cria a partir da branch atual e troca.
4. **Árvore suja:** se o switch falha por alterações não commitadas, abre o diálogo "stash and switch" atual.
5. **Agente ativo:** antes de qualquer troca, se há agente em execução ou aguardando permissão neste workspace, abre confirmação. Cancelar não altera nada.

## Estados

| Estado                    | Comportamento                       |
| ------------------------- | ----------------------------------- |
| Desconectado              | gatilho desabilitado                |
| Carregando                | "Carregando…" na lista              |
| Erro ao listar            | rodapé de alerta com mensagem       |
| Sem resultado na busca    | texto de lista vazia                |
| Trocando                  | gatilho desabilitado até terminar   |
| Falha ao trocar           | toast de erro com a mensagem do git |
| Sem git ou HEAD destacado | componente oculto                   |

## Textos (i18n, pt-BR primeiro)

Reusa `branchSwitcher.*`. Chaves novas:

- `branchSwitcher.sectionLocal`: "Locais"
- `branchSwitcher.sectionRemote`: "Remotas"
- `branchSwitcher.newBranch`: "Nova branch…"
- `branchSwitcher.newBranchPlaceholder`: "Nome da branch"
- `branchSwitcher.newBranchFrom`: "A partir de {{branchName}}"
- `branchSwitcher.create`: "Criar e trocar"
- `branchSwitcher.activeAgentsTitle`: "Há agentes em execução"
- `branchSwitcher.activeAgentsMessage`: "Trocar de branch altera os arquivos que os agentes estão usando. Continuar?"
- `branchSwitcher.activeAgentsConfirm`: "Trocar mesmo assim"

## Pendências a verificar na implementação

1. `branch_suggestions_response` devolve `string[]` e não indica se o item é local ou remoto. Confirmar se inclui `origin/*`. Se não incluir, estender a resposta com campo opcional (compatível com o protocolo, ver `docs/protocol-compatibility.md`) e gatear em `server_info.features.*`.
2. Criar branch nova: confirmar se há RPC de criação e troca. Se não houver, adicionar com nome em namespace pontilhado (`docs/rpc-namespacing.md`).
3. Como o composer descobre agentes ativos do workspace (fonte do aviso).
4. Orca: só fontes secundárias, não verificado no código. Ele bloqueia a troca com agente vivo e faz fetch ao escolher remota. Aqui a decisão é avisar e não fazer fetch.

## Testes

- Hook `use-branch-switcher`: aviso de agente ativo (confirma e cancela), seção de remotas, criação de branch.
- Composer: o seletor aparece ao lado da pasta no layout não compacto e some no compacto e em fullscreen.
