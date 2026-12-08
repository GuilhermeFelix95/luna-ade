# Tarefas ao vivo no chat

Status: mockup aprovado; implementado, aguardando validação no app. Mockup: [chat-live-tasks](mockups/chat-live-tasks.html).
Escopo: desktop e web, layout não compacto. Validar primeiro no Windows desktop.

## O que muda

O Luna já converte o plano do agente em `todo_list` (Claude `TodoWrite`/`TaskCreate`/`TaskUpdate`, Codex, OpenCode, Pi, OMP, ACP) e já mostra o painel `AgentTaskList` no composer. Na timeline, porém, `appendTodoList` (`apps/ui/src/types/stream.ts`) empilha um item novo a cada mudança de status, cada um renderizado como badge recolhido (`TodoListCard`, `components/message.tsx`). A lista completa fica escondida atrás de um clique e se repete.

Passa a valer: um único card por turno, expandido, atualizado no lugar.

## Decisões

- **Card vivo único.** Mudanças de status, tarefas novas e tarefas removidas atualizam o mesmo item da timeline em vez de criar outro. Sem alteração de protocolo: a mudança é no reducer do cliente.
- **Um card por turno.** Uma mensagem do usuário depois do card encerra ele; a próxima lista cria um card novo. Hoje `appendTodoList` procura o último `todo_list` do provider em todo o histórico.
- **Expandido enquanto há trabalho.** Ao completar todas as tarefas, recolhe uma vez e vira resumo "N/N concluídas". Depois disso o usuário controla.
- **Painel do composer não muda.**

## Estados

| Estado           | Comportamento                                                            |
| ---------------- | ------------------------------------------------------------------------ |
| Criada           | Título "Tarefas", contador "0/N", barra de progresso, todas pendentes    |
| Em andamento     | Linha ativa usa `activeForm` e ícone azul; concluídas riscadas com check |
| Todas concluídas | Recolhe uma vez em "N/N concluídas"; clique reabre                       |
| Lista vazia      | Card removido da timeline                                                |
| Novo turno       | Card antigo permanece recolhido no histórico; novo card abaixo           |

## Textos

Reusa `message.todo.title` e `message.todo.tasksProgress`. Os textos de atividade (`message.todo.activity.*`) deixam de ser usados no card.

## Fora do escopo

Subagentes e tarefas aninhadas, mobile, mudança de protocolo, reordenação por arrastar.

## Testes

Casos no teste existente do reducer de stream: atualização no lugar sem item novo, novo card após mensagem do usuário, remoção na lista vazia.
