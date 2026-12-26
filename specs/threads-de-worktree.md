# Threads de worktree

Plugin oficial `worktree-por-conversa`, versão 2. **Status: texto e mockup aguardam aprovação. Não implementado.**

Ao entrar em vigor, substitui [worktree-threads.md](worktree-threads.md) e [worktree-branch-per-request.md](worktree-branch-per-request.md).

## Regra principal

Plugin ligado = tudo automático. O usuário só faz o pedido: a Luna divide em tarefas e cria branch, worktree e thread de cada uma, **sem tela de aprovação**. Vale para projeto na raiz de um repositório git com commit e agente de conversa; fora disso, e nas sessões de CLI no terminal, nada muda.

## Interface: o que muda

Nenhuma tela, botão ou painel novo. Planejar, "Implementar após o planejamento", painel direito e botão Worktree ficam como estão.

| Onde | Hoje | Muda para |
|---|---|---|
| Barra lateral | conversa em worktree já aparece abaixo da principal, com ícone e grupo recolhível | igual; só passa a ser criada pela Luna, uma por tarefa |
| Cartões das threads na principal, com **↳ Responder** | já existem | igual |
| Conversa principal | resposta do agente | o agente informa em texto o que criou, o que foi mergeado e o que ficou pendente |

Mockup: a interface real com dados de exemplo. `node specs/mockup/threads-de-worktree/serve.mjs` e abrir `http://127.0.0.1:5199/?cena=antes`, `?cena=rodando` ou `?cena=depois`.

## Papéis

- **Principal**: coordenadora. Trabalha na pasta do projeto e não edita código. Divide o pedido e responde perguntas.
- **Thread**: uma por tarefa de código, mesmo que o pedido tenha uma só. Worktree e branch `<tipo>/<slug>`, com o agente, modelo e effort da principal.
- Pergunta sem mudança de código não cria thread.

## Criação

A coordenadora chama a ferramenta `create_threads` (MCP `luna-plugins`): para cada tarefa, `tipo`, `slug`, `título`, `descrição`, `arquivos` e `depende_de`. A Luna valida (nome de branch válido e livre, sem ciclo, no máximo 10) e cria. A thread recebe o pedido original na íntegra, a descrição e os arquivos, sem o histórico da principal. Pedido novo acrescenta threads ao mesmo grupo.

## Execução

No máximo 3 threads com turno em andamento; as demais esperam. Thread com `depende_de` só é criada depois do merge das anteriores, já a partir da `main` atualizada.

## Conversa

- Com **↳ Responder** num cartão, a mensagem da principal vai literal e com anexos para a thread, sem turno da coordenadora (já funciona assim). Substitui o `@tarefa` combinado antes.
- Sem isso, vai para a coordenadora, que consulta as threads sob demanda (`thread_status`).
- Também se conversa abrindo a thread na barra.

## Espera e aviso de conclusão

- Depois de `create_threads` o turno da coordenadora **termina**. Ela fica ociosa: sem turno de modelo, não gasta token. Nunca espera nem consulta as threads em laço.
- Quem acompanha é a Luna (Go), pelo fim de turno de cada thread.
- Quando nenhuma thread está trabalhando nem na fila, a Luna escreve na principal um aviso dela mesma, **sem acordar o agente** (custo zero): o que terminou, o que falhou e o que espera merge para começar. Sem perguntar nada; o usuário decide o próximo pedido.
- Thread que pede permissão não conta como terminada; segue aparecendo na barra.
- No pedido seguinte, a coordenadora lê o estado com `thread_status`.

## Merge e limpeza

Nada vai ao remoto sem pedido. Commit, push e PR: pelo painel direito, como hoje, ou pedindo no chat. Merge: pedindo no chat (com aprovação) ou no GitHub.

A Luna detecta a cada 15 s: PR `MERGED` (`gh`, cobre squash) ou ponta da branch contida na `main`/`master` local. Só limpa se a thread não tiver turno nem fila, não houver mudança não commitada ou arquivo novo não ignorado, a ponta local for o commit mergeado e a worktree for a que a Luna criou.

1. Encerra o agente e o terminal.
2. Remove a worktree, **inclusive ignorados** (`node_modules`, build, `.env`), sem recuperação.
3. Apaga a branch local e a remota (a remota só se ainda apontar para o commit mergeado).
4. Avança a `main` local por fast-forward; se não der, não mexe e avisa.
5. Arquiva a thread, que sai da barra.

Se uma condição falhar, nada é apagado e a principal informa o motivo. PR fechado sem merge: a thread continua.

## Dados e núcleo

- `sessions`: `parent_id`, `task_brief`, `depends_on`. O vínculo sai do `localStorage` (`luna:parent:`), migrado na primeira abertura.
- Saem o toggle **Criar branches por pedido**, a ferramenta `rename_worktree` e a worktree criada ao abrir a conversa.
- Excluir a principal com threads abertas pede confirmação listando o que será perdido.

## Segurança

- Textos do agente são dados: branch validada com `git check-ref-format`, argumentos separados, nunca shell.
- Caminho conferido antes de remover.
- A verificar antes de implementar: como impedir de fato que a coordenadora edite código em cada CLI.

## Entrega em PRs

1. `parent_id` no SQLite.
2. `create_threads`, fila e dependências.
3. Detecção por PR, limpeza e branches.
