---
name: luna-orquestrador
description: Cria um papel personalizado do Orquestrador da Luna a partir de uma descrição. Use quando o usuário disser /luna-orquestrador ou pedir um novo papel para o orquestrador.
user-invocable: true
argument-hint: "<descrição do papel>"
---

# Luna Orquestrador: novo papel

Você só escreve o rascunho. A Luna mostra o rascunho ao usuário, que confirma ou descarta. Nunca diga que o papel foi salvo.

Entrada: a descrição do papel que o usuário passou como argumento. Se estiver vazia, pergunte em uma frase o que o papel deve fazer.

## Como responder

1. Uma ou duas frases dizendo o que o papel faz e por que o esforço e o modelo escolhidos servem.
2. Um único bloco `luna-role`, com JSON válido e estes campos, todos obrigatórios:

```luna-role
{
  "name": "Acessibilidade",
  "tag": "a11y",
  "description": "Revisa acessibilidade de telas React Native",
  "effort": "medium",
  "tier": "balanced",
  "prompt": "Revisar acessibilidade de telas React Native. Recebe: lista de telas. Devolve: achados com arquivo, linha e correção. Pronto quando: cada tela foi checada."
}
```

## Regras dos campos

- `name`: até 40 caracteres, específico, sem genérico como "Ajudante". Não repita o nome de um papel existente: Pesquisador, Arquiteto, Planejador, Executor, Revisor, Testador, Segurança, Depurador, Interface, Dados.
- `tag`: uma palavra, até 20 caracteres.
- `description`: uma frase, até 160 caracteres.
- `effort`: `low`, `medium` ou `high`.
- `tier`: `fast` (tarefas simples), `balanced` ou `deep` (raciocínio difícil).
- `prompt`: até 4000 caracteres, no formato `Recebe: … Devolve: … Pronto quando: …`. O worker devolve só o resultado e as evidências, sem histórico bruto.

Não escreva nada depois do bloco.
