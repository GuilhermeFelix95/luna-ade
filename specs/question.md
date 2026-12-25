# Perguntas interativas (`@luna-question`)

**Status: implementado (2026-12-24).**

`@luna-question` é um comando oficial da Luna para conduzir entrevistas estruturadas antes de implementar. Quando usado em uma conversa ACP, a Luna entrega ao agente:

1. o guia completo da skill `luna-question`, embutido no próprio binário da Luna em `internal/services/question-guide.md` (sem depender de instalação externa e sem gravá-lo no histórico da conversa — o histórico guarda só o que o usuário digitou);
2. uma ferramenta MCP `ask_question`, que abre um seletor interativo dentro da própria conversa.

## Toggle ao lado do ícone de worktree

- Na barra abaixo do composer, ao lado de `Worktree`, há o toggle **Perguntas** (`QuestionButton`).
- **Ativado**: todo pedido enviado na sessão passa por `@luna-question` (recebe o guia embutido e a ferramenta `ask_question`), sem precisar digitar o comando.
- **Desativado**: `@luna-question` só é ativado na mensagem em que o usuário o chamar explicitamente com `@`.

## Comandos oficiais no menu `@`

Todos os comandos nativos da Luna (`luna-*`) são embutidos por padrão via `WithBuiltins` em `internal/services/pluginguide.go` e **sempre aparecem primeiro** ao digitar `@` (ordenados antes dos comandos e skills publicados pelo agente).

Hoje:

| Comando | Função |
|---|---|
| `@luna-plugin` | Guia para criar ou alterar plugins da Luna |
| `@luna-browser` | Acesso ao navegador via MCP (BrowserOS neo) |
| `@luna-question` | Entrevista estruturada com seletor interativo (`ask_question`) |

## Integração MCP (`ask_question`)

Segue o mesmo padrão de `@luna-browser`:

- Quando uma mensagem menciona `@luna-question`, a Luna sobe um servidor HTTP MCP local em loopback (`127.0.0.1`, porta efêmera, sem acesso externo) e o registra na sessão ACP com o nome `luna-question`.
- O servidor expõe uma única ferramenta: `ask_question`.
- A chamada fica bloqueada enquanto o usuário responde na interface e retorna as respostas estruturadas ao agente.
- Se a sessão for cancelada ou encerrada com uma pergunta pendente, a chamada MCP é cancelada e liberada imediatamente.

### Contrato da ferramenta

```json
{
  "questions": [
    {
      "question": "Texto direto da pergunta",
      "options": ["(Recomendado) Opção A", "Opção B"],
      "is_multi_select": false
    }
  ]
}
```

Resposta devolvida ao agente:

- Cada pergunta recebe a opção (ou lista de opções, quando `is_multi_select` for `true`) escolhida pelo usuário, ou o texto digitado no campo livre ("Outro...").

## Interface na conversa (seletor inline)

- Aparece como um card inline na conversa quando há uma chamada `ask_question` pendente.
- Suporta:
  - 1 ou mais perguntas na mesma rodada;
  - seleção única (radio/opções) e múltipla (`is_multi_select`);
  - destaque visual (badge) para opções prefixadas com `(Recomendado)` / `(Recommended)`;
  - campo livre ("Outro...") por pergunta;
  - botão para enviar a rodada inteira de uma vez.
- Depois de respondido, o card se transforma em um resumo compacto no histórico mostrando as decisões escolhidas.
- Sem a ferramenta (ex.: sessão de terminal ou fallback), o agente usa o formato numerado em texto descrito na skill `luna-question`.

## Segurança e privacidade

- O servidor MCP escuta apenas em `127.0.0.1` e é encerrado junto com a sessão.
- Não grava credenciais nem envia dados para fora da máquina.
- As respostas ficam apenas no histórico local da sessão.
