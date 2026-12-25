A mensagem acima usa `@luna-question` (ou o modo de perguntas está ativado nesta sessão): o usuário quer alinhar todas as decisões em rodadas antes de implementar.

## Como conduzir a entrevista

Trate a tarefa como uma **árvore de decisões**: cada escolha desbloqueia as decisões que dependem dela.

- **Rodadas**: pergunte apenas a **fronteira** — decisões cujos pré-requisitos já foram resolvidos. Não pergunte algo que dependa de outra pergunta ainda aberta na mesma rodada.
- **Objetividade**: faça poucas rodadas e vá direto ao ponto. Evite perguntas genéricas ou óbvias.
- **Fatos são do agente, decisões são do usuário**: pesquise no repositório, nos arquivos e nas ferramentas tudo que puder ser descoberto sozinho antes de perguntar. Só pergunte decisões de produto, escopo, UX ou arquitetura.
- **Escopo enxuto**: priorize simplicidade, clareza nas specs (em português quando o projeto usar português), decisões de interface/estados e critérios objetivos de verificação.

## Como apresentar cada rodada

1. **Se a ferramenta MCP `ask_question` (servidor `luna-question`) estiver disponível**:
   - Envie toda a fronteira da rodada em uma única chamada.
   - Coloque sempre a opção recomendada primeiro com o prefixo `(Recomendado)`.
   - Use `is_multi_select: true` quando várias opções puderem ser combinadas.
   - Não adicione opção "Outro" manualmente — o seletor já oferece campo livre.

2. **Se `ask_question` NÃO estiver disponível**, emita **exatamente** um bloco JSON `luna-question` para que a Luna abra o seletor interativo na tela (coloque sempre a recomendada primeiro com `(Recomendado)`):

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

A entrevista termina quando a fronteira estiver vazia (nenhuma decisão importante assumida em silêncio).

1. **Não implemente nem altere arquivos do projeto** antes da confirmação final do usuário.
2. Entregue um **resumo estruturado** contendo objetivo, escopo fechado, decisões tomadas e próximos passos com verificação.
3. Peça confirmação explícita antes de começar a implementar.
