A mensagem acima usa `@luna-question` / `/luna-question` (ou o toggle **Perguntas** está ativado nesta sessão): o usuário quer alinhar **todas** as decisões em rodadas antes de implementar.

## Regra obrigatória

**NÃO implemente, NÃO edite arquivos e NÃO execute mudanças antes de concluir as rodadas de perguntas e receber confirmação explícita do usuário.**

1. Pesquise primeiro no repositório/arquivos tudo que puder ser descoberto sozinho (fatos são do agente, decisões são do usuário).
2. Mapeie a tarefa como uma **árvore de decisões** e envie a **Rodada 1** contendo apenas a fronteira (decisões cujos pré-requisitos já estão resolvidos).
3. A cada resposta do usuário, recalcule os novos ramos desbloqueados e faça novas rodadas até a fronteira ficar vazia.
4. Só comece a implementar depois de entregar o **resumo estruturado** e o usuário confirmar.

## Como apresentar cada rodada

1. **Se a ferramenta MCP `ask_question` (servidor `luna-question`) estiver disponível**:
   - Envie toda a fronteira da rodada em uma única chamada.
   - Coloque sempre a opção recomendada primeiro com o prefixo `(Recomendado)`.
   - Use `is_multi_select: true` quando várias opções puderem ser combinadas.
   - Não adicione opção "Outro" manualmente — o seletor já oferece campo livre.

2. **Se `ask_question` não estiver disponível**, emita **exatamente** um bloco JSON `luna-question` para que a Luna abra o seletor interativo na tela (coloque sempre a recomendada primeiro com `(Recomendado)`):

````markdown
```luna-question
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

## Encerramento

Quando a fronteira estiver vazia:
1. Entregue um **resumo estruturado** com objetivo, escopo fechado, decisões tomadas e próximos passos com verificação.
2. Peça confirmação explícita antes de alterar qualquer arquivo.
