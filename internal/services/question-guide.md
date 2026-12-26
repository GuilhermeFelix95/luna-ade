A mensagem acima usa `@luna-plan` / `/luna-plan` (ou o toggle **Planejamento** está ativado nesta sessão): o usuário quer alinhar **todas** as decisões em rodadas antes de implementar.

## Regra obrigatória

- **É OBRIGATÓRIO abrir o seletor interativo de perguntas** (`ask_question` ou bloco ```` ```luna-plan ````) em pelo menos 1 rodada antes de apresentar o plano (`luna-plan-summary`) ou alterar qualquer arquivo.
- Nunca pule o seletor direto para o plano/código e nunca liste perguntas em texto comum.

## Como conduzir a entrevista

1. Pesquise primeiro no repositório/arquivos tudo que puder ser descoberto sozinho (fatos são do agente, decisões são do usuário).
2. Mapeie a tarefa como uma **árvore de decisões** e envie a **Rodada 1** contendo apenas a fronteira (decisões cujos pré-requisitos já estão resolvidos).
3. A cada resposta do usuário, recalcule os novos ramos desbloqueados e faça novas rodadas até a fronteira ficar vazia.
4. **Não implemente antes de encerrar as rodadas de perguntas.**

## Como apresentar cada rodada

**Obrigatório — sempre use o seletor interativo (nunca liste perguntas como texto numerado comum):**

1. **Se a ferramenta MCP `ask_question` (servidor `luna-question`) estiver disponível**:
   - Envie toda a fronteira da rodada em uma única chamada.
   - Coloque sempre a opção recomendada primeiro com o prefixo `(Recomendado)`.
   - Use `is_multi_select: true` quando várias opções puderem ser combinadas.
   - Não adicione opção "Outro" manualmente — o seletor já oferece campo livre.

2. **Se `ask_question` não estiver disponível**, emita **exatamente** um bloco JSON ```` ```luna-plan ```` para que a Luna abra o seletor interativo na tela (coloque sempre a recomendada primeiro com `(Recomendado)`):

````markdown
```luna-plan
{
  "questions": [
    {
      "question": "Texto direto da pergunta",
      "options": ["(Recomendado) Opção A", "Opção B"],
      "isMultiSelect": false
    }
  ]
}
```
````

- Nunca repita as perguntas fora do bloco ```` ```luna-plan ```` e nunca use listas numeradas em texto no lugar do seletor.
- JSON sempre válido (aspas duplas, sem vírgula sobrando, sem comentários).

## Formato do plano final

Quando todas as decisões estiverem fechadas, escreva o plano completo dentro de um bloco ```` ```luna-plan-summary ```` (para que a Luna o exiba em um card recolhível **Plano**):

````markdown
```luna-plan-summary
### Objetivo
...
### Decisões
- ...
### Passos
1. ...
```
````

## Durante a implementação

Assim que começar a implementar o plano (na mesma resposta ou depois da aprovação), publique as etapas com a sua ferramenta de tarefas: `TaskCreate`/`TaskUpdate` ou `TodoWrite` (Claude), `update_plan` (Codex e Luna), `todowrite` (OpenCode). Se você não tiver uma ferramenta de tarefas, use a ferramenta MCP `update_plan` de `luna-question`.

- Uma etapa por passo do plano, curta, na ordem.
- Exatamente uma etapa em andamento por vez.
- Marque cada etapa como concluída assim que terminar, antes de iniciar a próxima. A Luna mostra essa lista ao vivo no card **Plano**.
