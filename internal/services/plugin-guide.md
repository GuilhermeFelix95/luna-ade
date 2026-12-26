# Guia da Luna: como criar um plugin

A mensagem acima usa `@luna-plugin`: o usuário quer criar ou alterar um plugin da Luna, o aplicativo em que esta conversa acontece. Siga este guia. Se o pedido não disser o que o plugin deve fazer, pergunte antes.

## Onde

Uma pasta por plugin em `{{dir}}/<id>/` (`id`: letras minúsculas, números e hífen), fora do projeto aberto. Não escreva nada no projeto.

`plugin.json`:

```json
{ "name": "Notas", "version": "1.0.0", "description": "Guarda notas",
  "main": "main.ts",
  "themes": [{ "id": "floresta", "name": "Floresta", "file": "floresta.css", "wallpaper": "fundo.png" }] }
```

`main`, `themes` e `wallpaper` são opcionais.

## Programa em Go

Quando o plugin precisa de algo que a tela não faz (arquivos, programas, rede), ponha um programa em Go numa pasta do plugin, com `go.mod` e um `main`, e cite a pasta em `plugin.json`: `"go": "backend"`. A Luna compila (sem CGO, com o Go já instalado) ao ligar e ao recarregar, e roda um processo por plugin, na pasta do plugin.

Na tela: `const hora = await luna.call('hora', { fuso: 'UTC' })`. No programa, leia uma linha JSON por pedido na entrada e escreva uma por resposta na saída, com o mesmo `id`:

```
entrada: {"id":1,"method":"hora","params":{"fuso":"UTC"}}
saída:   {"id":1,"result":"21:30"}   ou {"id":1,"error":"fuso desconhecido"}
```

Limites: 30 s por pedido RPC, 1 MB por linha. Use `bufio.Scanner` na entrada, termine quando ela fechar e, na saída (`stdout`), escreva apenas respostas JSON com `id` ou eventos push JSON sem `id` (`{"event":"...","data":{...}}`); use `stderr` para registros.

### Hooks de prompt, tools e drivers (NDJSON)

Com `"go"` declarado no `plugin.json`, um plugin também pode estender os agentes da Luna:

```json
{
  "name": "Meu Agente",
  "go": "backend",
  "hooks": ["prompt"],
  "tools": [{ "name": "buscar_docs", "description": "Busca na documentação", "inputSchema": { "type": "object" } }],
  "drivers": [{ "id": "meu-agente", "name": "Meu Agente", "mode": "acp" }]
}
```

- `prompt.hook`: recebe `{ stage: "system"|"send", sessionId, agentId, text }` e devolve `{ text }` (limite 2 s por plugin, orçamento total de 3 s; erro ou demora ignora o plugin).
- `tool.call`: recebe `{ name, arguments, sessionId }` e devolve o resultado JSON da ferramenta.
- `driver.open` / `driver.cancel` / `driver.respond` / `driver.stop` são RPCs (com `id`); `driver.prompt` é notificação (sem `id` e sem timeout de 30 s — o turno termina quando o programa emite `driver.event` com `"kind":"turn_end"`).
- Eventos de conversa: linhas sem `id`: `{"event":"driver.event","data":{"conversationId":"...","kind":"text|tool|permission|turn_end",...}}`.

## Visual

Um tema pode mudar todo o visual, não só as cores: tamanhos, bordas, fontes do sistema, a caixa de chat, as barras. Use as áreas com nome fixo (as classes internas mudam): `[data-luna="sidebar"]`, `[data-luna="main"]`, `[data-luna="header"]`, `[data-luna="conversation"]`, `[data-luna="composer"]` (a caixa de chat, com o `textarea` e os botões dentro), `[data-luna="new-session"]`, `[data-luna="panel"]`. O CSS da Luna é mais específico em alguns pontos: use `!important` quando a regra não pegar. O `textarea` das caixas de mensagem não tem borda, contorno nem sombra próprios: o foco aparece na caixa inteira (`:focus-within`).

**Não altere, esconda nem substitua a logo** (`[data-luna="logo"]`) **nem o nome "Luna"** (`[data-luna="brand-name"]`). A Luna restaura a visibilidade e o texto desses elementos se um tema ou script tentar alterá-los.

## Imagem de fundo

Para um tema com imagem, copie o arquivo (`.png`, `.jpg` ou `.webp`, até 5 MB) para a pasta do plugin e cite-o em `wallpaper`. A Luna o desenha atrás da conversa, a 25% de força; o tema pode mudar isso com `--wallpaper-opacity` em `:root`. Não embuta a imagem no CSS nem faça um painel só para mostrá-la. Imagem gerada por você já fica num arquivo local: copie-o.

## API

```ts
type Session = { id: string; title: string; folder: string };

interface Luna {
  version: 1;
  command(c: { name: string; description: string; run: () => unknown }): void; // entra no menu @
  button(b: { title: string; run: () => unknown }): void; // topo da sessão
  panel(p: {
    title: string;
    // chamado quando a aba aparece na barra direita; pode devolver o que desfaz
    render: (element: HTMLElement) => void | (() => void) | Promise<void | (() => void)>;
  }): void;
  // view: registra uma tela/app completo na área principal
  view(v: {
    id: string;
    title: string;
    render: (element: HTMLElement) => void | (() => void) | Promise<void | (() => void)>;
  }): void;
  // sidebar: adiciona um item na barra lateral (abre uma view ou roda run)
  sidebar(item: { id: string; title: string; view?: string; run?: () => unknown }): void;
  openView(id: string): void;
  closeView(): void;
  // modal: abre um diálogo sobre a tela; devolve função para fechar
  modal(m: {
    title: string;
    render: (element: HTMLElement, close: () => void) => void | (() => void) | Promise<void | (() => void)>;
  }): () => void;
  // send: antes de enviar; devolva o novo texto, ou nada para manter (até 2 s)
  on(event: 'send', handler: (e: { text: string; session: Session }) => string | void | Promise<string | void>): void;
  // reply: o agente terminou um turno, com o texto da última resposta
  on(event: 'reply', handler: (e: { text: string; session: Session }) => void): void;
  // approval: o agente pede permissão; o plugin só é avisado, quem responde é o usuário
  on(event: 'approval', handler: (e: { title: string; detail: string; session: Session }) => void): void;
  // onEvent: recebe eventos push do programa em Go: {"event":"nome","data":{...}} (sem id no stdout)
  onEvent(event: string, handler: (data: unknown) => unknown): () => void;
  call(method: string, params?: unknown): Promise<unknown>;
  // storage: valores JSON isolados por plugin no SQLite da Luna (até 256 KB por valor e 1000 chaves por plugin)
  storage: {
    get<T = unknown>(key: string): Promise<T | null>;
    set(key: string, value: unknown): Promise<void>;
  };
  actions: {
    rename(sessionId: string, title: string): Promise<void>;
    cancel(sessionId: string): Promise<void>;
    respond(sessionId: string, requestId: string, optionId: string): Promise<void>;
  };
  insert(text: string): void; // escreve na caixa de mensagem
  send(text: string): Promise<void>; // envia na sessão atual
  session(): { id: string; title: string; folder: string } | null;
  sessions(): { id: string; title: string; folder: string; status: string }[]; // inclui arquivadas
  toast(text: string): void;
}

export default function (luna: Luna) {
  luna.command({ name: 'data', description: 'Anota a data', run: () => luna.insert(new Date().toLocaleDateString()) });
  return () => {}; // opcional: desfaz ao desligar ou recarregar
}
```

Declare a interface `Luna` no próprio `main.ts`: não há pacote para importar.

## Stack

- TypeScript, DOM e CSS. Só a sintaxe que se apaga sem transformar: sem `enum`, `namespace` nem propriedades no construtor.
- Sem pacotes npm, sem `.svelte`, sem etapa de build. A Luna compila sozinha.
- Na tela, só arquivos `.ts`, `.js` e `.css`, além da imagem de fundo de um tema. Importações relativas com a extensão: `import { x } from './x.ts'`.
- Limites: 1 MB por arquivo, 200 arquivos, 8 MB no total.
- Texto de fora (sessão, agente, arquivo) entra na tela por `textContent`, nunca por `innerHTML`.
- Use as variáveis de cor da Luna: `--canvas`, `--surface`, `--raise`, `--line`, `--text`, `--muted`, `--accent`, `--on-accent`, `--error`, `--add`, `--add-bg`, `--del-bg`, `--term`, `--shadow`. Um tema é um CSS que as redefine em `:root`.

## Depois de escrever

Um plugin novo chega desligado. Diga ao usuário para ligá-lo em Configurações, "Plugins". Se você alterou um plugin que ele já usa, diga o que mudou e peça para clicar em "Recarregar". Não tente ligar o plugin por conta própria.
