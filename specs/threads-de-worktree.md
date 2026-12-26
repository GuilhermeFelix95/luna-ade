# Worktree por conversa

Plugin oficial `worktree-por-conversa`, versão 2. **Status: plano aprovado em 2026-12-26; fases 0 a 2 implementadas, menos o estado na barra.** Substitui o modelo anterior desta spec (conversa principal coordenadora, sem edição).

Ao entrar em vigor, substitui também [worktree-threads.md](worktree-threads.md) e [worktree-branch-per-request.md](worktree-branch-per-request.md).

## Regra

Com o plugin ligado: **uma conversa, uma worktree, uma branch**. Divisão em threads **só quando o usuário pede** ("faz em paralelo", "divide em threads"). Vale para projeto na raiz de um repositório git com commit; fora disso nada muda.

## Por que mudou

- Anthropic, OpenAI e Google tratam worktree como uma por sessão e a divisão em paralelo como pedido explícito ([agentes](https://code.claude.com/docs/en/agents), [Codex](https://learn.chatgpt.com/docs/environments/git-worktrees), [Antigravity](https://antigravity.google/docs/projects/)).
- No teste com agente real, a principal coordenadora ignorou a instrução e editou a pasta do projeto.
- O custo do paralelo é revisar e mergear; dividir sempre gera branch e PR para ajuste pequeno.

## Conversa nova

- O botão **Worktree** da sessão nova vem marcado (o usuário pode desmarcar). Também vale para CLI no terminal.
- A worktree é criada no primeiro envio. Branch `luna/<slug>-<id>`, renomeada pelo agente para `<tipo>/<slug>` no primeiro turno (`rename_worktree`).
- Parte da branch base do projeto; o que não está commitado na pasta principal fica fora.
- O agente edita só a própria worktree.

## Ambiente

- Usa o **Preparo da worktree** que já existe ([ui.md](ui.md#preparar-a-worktree)): copia os arquivos marcados e roda o comando confirmado pelo usuário, uma vez por projeto.
- Dependências vêm do cache do gerenciador (pnpm, Bun, Go, Cargo). **Não** se compartilha `node_modules` por link: instalar em uma conversa mudaria as outras.
- Com o plugin ligado e sem preparo salvo, a primeira conversa do projeto sugere configurar; não bloqueia o envio.
- Porta própria: variável `LUNA_PORT` por worktree, para o projeto usar no comando de desenvolvimento (fase 3).

## Threads

- O agente chama `create_threads` só se o pedido do usuário mandar dividir. Cada tarefa: `tipo`, `slug`, `título`, `descrição`. Máximo 10; 3 com turno em andamento, as demais na fila.
- **Sem dependências** (`depends_on` sai): tarefa que depende de outra fica na própria conversa, em sequência.
- A thread parte da **branch base** (PR independente), com o agente, modelo e effort da conversa. Recebe **só a sua tarefa**, sem o pedido inteiro, e não pode criar outras threads (a chamada é recusada).
- A conversa continua livre; não precisa encerrar o turno nem esperar.
- Ao terminar tudo, a Luna escreve na conversa o resumo, sem acordar o agente.

### Estado da thread

Na barra lateral, ao lado do ícone de worktree: `trabalhando`, `na fila`, `pronta`, `sem alterações`, `falhou`. **Pronta** exige mudança em relação à base; sem mudança é `sem alterações`.

As threads aparecem na barra assim que criadas, sem recarregar.

## Interface

| Onde | Muda |
|---|---|
| Sessão nova | **Worktree** vem marcado |
| Barra lateral | threads abaixo da conversa de origem, mesmo ela tendo branch (hoje `families.ts` exige origem sem branch); com o estado |
| Conversa de origem | sai a lista de threads com **↳ Responder** (repete a barra); fala-se com a thread abrindo-a. **Proposta, falta aprovar** |
| Ações do agente | grupo "Concluído" em uma linha recolhida, sem cartão dentro de cartão. **Proposta, falta aprovar** |

Mockup: `node specs/mockup/threads-de-worktree/serve.mjs` e `http://127.0.0.1:5199/?cena=antes`, `?cena=conversa`, `?cena=rodando` ou `?cena=depois`. A linha recolhida das ações não está no mockup.

## Merge e limpeza

Nada vai ao remoto sem pedido. Commit, push e PR pelo painel direito ou pelo chat; merge pelo chat (com aprovação) ou no GitHub.

A Luna detecta PR `MERGED` (`gh`, cobre squash) ou ponta da branch contida na `main`/`master` local. Limpa só se: sem turno nem fila, sem mudança não commitada nem arquivo novo não ignorado, ponta local igual ao commit mergeado, worktree criada pela Luna.

1. Encerra agente e terminal.
2. Remove a worktree. Ignorados que vieram do preparo ou de instalação saem junto; se houver outro ignorado, mostra a lista e pede confirmação.
3. Apaga a branch local e a remota (a remota só se apontar para o commit mergeado).
4. Avança a `main` local por fast-forward; se não der, avisa.
5. Arquiva a conversa ou thread. Conversa com threads abertas não é arquivada.

Condição falhou: nada é apagado e a conversa informa o motivo. PR fechado sem merge: nada muda.

## Segurança

- Textos do agente são dados: branch validada com `git check-ref-format`, argumentos separados, nunca shell.
- Caminho conferido antes de remover.
- O comando de preparo roda scripts do repositório: só o que o usuário confirmou, guardado fora do repositório.

## Dados

`sessions.parent_id` (feito). Lista de tarefas em `settings` (`threads:<id da conversa de origem>`).

## Fases (uma PR cada)

| Fase | Entrega | Estado |
|---|---|---|
| 0 | `parent_id` no SQLite | na `main` |
| 1 | Conversa nova em worktree; sai a coordenadora | feito |
| 2 | Threads sob pedido, estado na barra, atualização sem recarregar | feito; falta o estado na barra |
| 3 | Sugestão de preparo e `LUNA_PORT` | a fazer |
| 4 | Detecção por PR e limpeza | a fazer |

Cartões (lista de threads e linha de ações) entram como PR próprio, se aprovados.
