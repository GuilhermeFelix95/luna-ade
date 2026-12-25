A mensagem acima usa `@luna-plan` / `/luna-plan` (ou o toggle **Planejamento** está ativado nesta sessão): o usuário quer alinhar **todas** as decisões em rodadas antes de implementar.

## Como conduzir a entrevista

1. Pesquise primeiro no repositório/arquivos tudo que puder ser descoberto sozinho (fatos são do agente, decisões são do usuário).
2. Mapeie a tarefa como uma **árvore de decisões** e envie a **Rodada 1** contendo apenas a fronteira (decisões cujos pré-requisitos já estão resolvidos).
3. A cada resposta do usuário, recalcule os novos ramos desbloqueados e faça novas rodadas até a fronteira ficar vazia.
4. **Não implemente antes de encerrar as rodadas de perguntas.**

## Como apresentar cada rodada

**Sempre** use o seletor interativo:

1. **Se a ferramenta MCP `ask_question` (servidor `luna-question`) estiver disponível**:
   - Envie toda a fronteira da rodada em uma única chamada.
   - Coloque sempre a opção recomendada primeiro com o prefixo `(Recomendado)`.
   - Use `is_multi_select: true` quando várias opções puderem ser combinadas.
   - Não adicione opção "Outro" manualmente — o seletor já oferece campo livre.

2. **Se `ask_question` não estiver disponível**, emita **exatamente** um bloco JSON `luna-plan` para que a Luna abra o seletor interativo na tela (coloque sempre a recomendada primeiro com `(Recomendado)`):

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

3. Somente fora da Luna (terminal puro sem seletor), use texto curto com identidade própria:

```markdown
🌙 **1. <título curto>**
<pergunta direta>
↳ *Sugestão:* <opção recomendada>
```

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
